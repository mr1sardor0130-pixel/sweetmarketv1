import crypto from "crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { ensureDatabaseReady, getDb } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  cartItems,
  mediaFiles,
  OrderAttachmentSnapshot,
  orders,
  products,
  promoCodes,
  promoRedemptions,
  restaurants,
  storeSettings,
  users,
} from "../db/schema.ts";
import { getEnvAdminTelegramIds } from "./auth.ts";
import {
  computeAuthoritativeOrderCharges,
  DeliverySpeedTier,
  normalizeDeliverySpeed,
} from "./aiCakeMatcher.ts";
import {
  computeBirthdayExtrasSummary,
  normalizeOnlinePaymentMethod,
  validateConfectioneryPrompt,
} from "./cakeRules.ts";
import { MAX_MONEY_UZS } from "./security.ts";
import {
  escapeTelegramHtml,
  isTelegramConfigured,
  resolveTelegramPhotoUrl,
  sendTelegramMessage,
  sendTelegramPhoto,
} from "./telegramHelpers.ts";
import { createTolovGoPayment, isTolovGoConfigured } from "./tolovgo.ts";

export interface CheckoutItemInput {
  productId?: number | null;
  aiCakeId?: number | null;
  name?: string;
  quantity?: number;
}

export interface CreateOrderParams {
  userId: number;
  items: CheckoutItemInput[];
  deliverySpeed?: DeliverySpeedTier | string;
  scheduledDeliveryAt?: string | null;
  scheduledDate?: string | null;
  scheduledTimeSlot?: string | null;
  useBonus?: boolean;
  promoCode?: string | null;
  deliveryAddress?: string | null;
  phone?: string | null;
  paymentMethod?: string | null;
  customerNote?: string | null;
  cakeInscription?: string | null;
  birthdayExtras?: string[] | null;
  attachmentMediaIds?: number[] | null;
  attachmentUrls?: string[] | null;
  notifyTelegram?: boolean;
  publicOrigin?: string | null;
}

/**
 * Atomically and idempotently credits cashback + pickup bonus ONLY after payment is verified as "paid".
 * Prevents unpaid bonus-farming and double-crediting across concurrent TolovGo callbacks / polling.
 */
export async function awardOrderCompletionRewards(orderId: number): Promise<{
  credited: boolean;
  amount: number;
  bonusCoins: number | null;
}> {
  await ensureDatabaseReady();
  const db = getDb();

  const claimed = await db
    .update(orders)
    .set({ rewardsCredited: true, updatedAt: new Date() })
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.paymentStatus, "paid"),
        eq(orders.rewardsCredited, false),
        ne(orders.status, "cancelled")
      )
    )
    .returning();

  if (!claimed.length) {
    return { credited: false, amount: 0, bonusCoins: null };
  }

  const ord = claimed[0];
  const cashbackAmt = Math.max(0, Math.min(MAX_MONEY_UZS, Number(ord.cashbackAwarded || 0)));
  const pickupBonusAmt = Math.max(0, Math.min(500_000, Number(ord.pickupBonusAwarded || 0)));
  const totalReward = cashbackAmt + pickupBonusAmt;

  if (totalReward <= 0) {
    return { credited: false, amount: 0, bonusCoins: null };
  }

  const updatedUsers = await db
    .update(users)
    .set({
      bonusCoins: sql`${users.bonusCoins} + ${totalReward}`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, ord.userId))
    .returning({ bonusCoins: users.bonusCoins });

  await db.insert(auditLogs).values({
    actor: "System",
    action: "order_rewards_credited",
    entityType: "orders",
    entityId: String(ord.id),
    details: `${ord.orderNumber}: to'lov tasdiqlandi, +${totalReward.toLocaleString()} so'm (keshbek: ${cashbackAmt.toLocaleString()}, olib ketish: ${pickupBonusAmt.toLocaleString()})`,
  });

  return {
    credited: true,
    amount: totalReward,
    bonusCoins: updatedUsers[0]?.bonusCoins ?? null,
  };
}

export async function validatePromoPreview(params: {
  code: string;
  userId: number;
  subtotalAmount: number;
}) {
  const cleanCode = params.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!cleanCode || cleanCode.length < 3) {
    return { valid: false as const, error: "Yaroqli promokod kiriting." };
  }
  const safeSubtotal = Math.max(0, Math.round(Number(params.subtotalAmount || 0)));

  await ensureDatabaseReady();
  const db = getDb();
  const promoRows = await db
    .select()
    .from(promoCodes)
    .where(and(eq(promoCodes.code, cleanCode), eq(promoCodes.isActive, true)))
    .limit(1);

  if (!promoRows.length) {
    return { valid: false as const, error: "Bunday faol promokod topilmadi." };
  }
  const p = promoRows[0];
  if (p.expiresAt && new Date(p.expiresAt) <= new Date()) {
    return { valid: false as const, error: "Promokod muddati tugagan." };
  }
  if (p.usedCount >= p.maxUses) {
    return { valid: false as const, error: "Promokod limiti tugagan." };
  }
  if (safeSubtotal < p.minOrderAmount) {
    return {
      valid: false as const,
      error: `Minimal buyurtma summasi: ${p.minOrderAmount.toLocaleString()} so'm.`,
    };
  }
  const alreadyRedeemed = await db
    .select()
    .from(promoRedemptions)
    .where(and(eq(promoRedemptions.promoId, p.id), eq(promoRedemptions.userId, params.userId)))
    .limit(1);

  if (alreadyRedeemed.length > 0) {
    return { valid: false as const, error: "Siz bu promokoddan allaqachon foydalangansiz." };
  }

  if (p.discountType === "bonus_coins") {
    return {
      valid: false as const,
      error: "Bu promokod bonus tanga beradi (buyurtma chegirmasi uchun emas).",
    };
  }

  const rawValue = Math.max(0, Number(p.value || 0));
  const discount =
    p.discountType === "percent"
      ? Math.round((safeSubtotal * Math.min(95, rawValue)) / 100)
      : Math.min(safeSubtotal, rawValue);

  return {
    valid: true as const,
    promo: p,
    discount: Math.max(0, Math.min(safeSubtotal, discount)),
  };
}

export async function createAuthoritativeOrderForUser(params: CreateOrderParams) {
  await ensureDatabaseReady();
  const db = getDb();
  const { userId } = params;

  const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRows.length) {
    throw Object.assign(new Error("Foydalanuvchi topilmadi."), { statusCode: 404 });
  }
  const user = userRows[0];
  if (user.isBlocked) {
    throw Object.assign(
      new Error("Hisobingiz bloklangan. Administratorga murojaat qiling."),
      { statusCode: 403 }
    );
  }

  const itemsInput = Array.isArray(params.items) ? params.items : [];
  const [allDbProducts, userCartRows, userAiCakeRows, userMediaRows] = await Promise.all([
    db.select().from(products).where(eq(products.isActive, true)),
    db.select().from(cartItems).where(eq(cartItems.userId, userId)),
    db.select().from(aiCakes).where(eq(aiCakes.userId, userId)),
    db
      .select()
      .from(mediaFiles)
      .where(and(eq(mediaFiles.userId, userId), eq(mediaFiles.deletedByUser, false))),
  ]);

  const productMap = new Map(allDbProducts.map((p) => [p.id, p]));
  const productByNameMap = new Map(allDbProducts.map((p) => [p.name.trim().toLowerCase(), p]));
  const aiCakeMap = new Map(userAiCakeRows.map((c) => [c.id, c]));
  const cartByTitleMap = new Map(
    userCartRows.filter((c) => c.customTitle).map((c) => [String(c.customTitle).trim(), c])
  );

  // Deduplicate line items by productId / aiCakeId so attackers cannot split rows to bypass stock or qty limits
  const dedupedMap = new Map<
    string,
    {
      productId: number | null;
      aiCakeId: number | null;
      restaurantId: number | null;
      name: string;
      quantity: number;
      unitPrice: number;
      image?: string;
    }
  >();

  for (const it of itemsInput.slice(0, 30)) {
    const rawQty = Number(it?.quantity ?? 1);
    if (!Number.isFinite(rawQty) || rawQty < 1) {
      throw Object.assign(new Error("Mahsulot soni noto'g'ri ko'rsatilgan."), { statusCode: 400 });
    }
    const qty = Math.max(1, Math.min(50, Math.floor(rawQty)));
    const prodId =
      it?.productId != null && Number.isInteger(Number(it.productId)) && Number(it.productId) > 0
        ? Number(it.productId)
        : null;
    const aiCakeId =
      it?.aiCakeId != null && Number.isInteger(Number(it.aiCakeId)) && Number(it.aiCakeId) > 0
        ? Number(it.aiCakeId)
        : null;
    const reqName = String(it?.name || "").trim().slice(0, 120);

    let resolvedProd = prodId ? productMap.get(prodId) : undefined;
    let resolvedCake = aiCakeId ? aiCakeMap.get(aiCakeId) : undefined;
    let displayTitle: string | null = null;
    let displayImage: string | undefined = undefined;

    if (!resolvedProd && !resolvedCake && reqName) {
      const cartMatch = cartByTitleMap.get(reqName);
      if (cartMatch?.productId && productMap.has(cartMatch.productId)) {
        resolvedProd = productMap.get(cartMatch.productId)!;
        displayImage = cartMatch.imageUrl || undefined;
      } else if (cartMatch?.aiCakeId && aiCakeMap.has(cartMatch.aiCakeId)) {
        resolvedCake = aiCakeMap.get(cartMatch.aiCakeId)!;
        displayTitle = cartMatch.customTitle || null;
        displayImage = cartMatch.imageUrl || undefined;
      } else if (productByNameMap.has(reqName.toLowerCase())) {
        resolvedProd = productByNameMap.get(reqName.toLowerCase())!;
      }
    }

    if (resolvedProd) {
      const livePrice = Math.round(Number(resolvedProd.price));
      if (!Number.isFinite(livePrice) || livePrice < 1000 || livePrice > MAX_MONEY_UZS) {
        throw Object.assign(
          new Error(`"${resolvedProd.name}" narxi yaroqsiz. Administratorga murojaat qiling.`),
          { statusCode: 400 }
        );
      }
      const key = `product:${resolvedProd.id}`;
      const prev = dedupedMap.get(key);
      const nextQty = Math.min(50, (prev?.quantity || 0) + qty);
      if (Number(resolvedProd.stock) < nextQty) {
        throw Object.assign(
          new Error(
            `"${resolvedProd.name}" omborda yetarli emas (mavjud qoldiq: ${Math.max(
              0,
              Number(resolvedProd.stock)
            )} dona).`
          ),
          { statusCode: 409 }
        );
      }
      dedupedMap.set(key, {
        productId: resolvedProd.id,
        aiCakeId: null,
        restaurantId: resolvedProd.restaurantId ?? null,
        name: resolvedProd.name,
        quantity: nextQty,
        unitPrice: livePrice,
        image: displayImage || resolvedProd.imageUrl,
      });
    } else if (resolvedCake) {
      if (resolvedCake.deletedByUser) {
        throw Object.assign(
          new Error(`AI tort (#${resolvedCake.id}) o'chirilgan va buyurtma qilinmaydi.`),
          { statusCode: 400 }
        );
      }
      if (
        resolvedCake.quoteStatus !== "quoted" ||
        !resolvedCake.ownerQuotedPrice ||
        Number(resolvedCake.ownerQuotedPrice) < 50000 ||
        Number(resolvedCake.ownerQuotedPrice) > MAX_MONEY_UZS
      ) {
        throw Object.assign(
          new Error(`AI tort (#${resolvedCake.id}) uchun restoran egasi narxi hali tasdiqlanmagan.`),
          { statusCode: 400 }
        );
      }
      const key = `ai:${resolvedCake.id}`;
      const prev = dedupedMap.get(key);
      dedupedMap.set(key, {
        productId: null,
        aiCakeId: resolvedCake.id,
        restaurantId: resolvedCake.matchedRestaurantId || null,
        name: displayTitle || `AI Tort: ${resolvedCake.flavor} (${resolvedCake.size})`,
        quantity: Math.min(20, (prev?.quantity || 0) + qty),
        unitPrice: Math.round(Number(resolvedCake.ownerQuotedPrice)),
        image:
          displayImage ||
          resolvedCake.imageUrl ||
          "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      });
    } else if (reqName || prodId || aiCakeId) {
      throw Object.assign(
        new Error(
          `"${reqName || `#${prodId || aiCakeId}`}" hozir sotuvda mavjud emas yoki narxi tasdiqlanmadi.`
        ),
        { statusCode: 400 }
      );
    }
  }

  const sanitizedItems = Array.from(dedupedMap.values());
  if (!sanitizedItems.length) {
    throw Object.assign(
      new Error("Savatchadagi mahsulotlar narxi tasdiqlanmadi yoki savatcha bo'sh."),
      { statusCode: 400 }
    );
  }

  // Validate birthday inscription & compute authoritative extras fee
  const rawInscription =
    typeof params.cakeInscription === "string" ? params.cakeInscription.trim() : "";
  if (rawInscription) {
    const check = validateConfectioneryPrompt({ inscriptionText: rawInscription });
    if (!check.ok) {
      throw Object.assign(new Error(check.error), { statusCode: 400 });
    }
  }
  const cleanInscription = rawInscription ? rawInscription.slice(0, 40) : null;
  const extrasSummary = computeBirthdayExtrasSummary(
    Array.isArray(params.birthdayExtras) ? params.birthdayExtras : []
  );

  const settingsRows = await db.select().from(storeSettings).limit(1);
  const settings = settingsRows[0];
  const freeThreshold = Math.max(0, Number(settings?.freeDeliveryThreshold ?? 200000));
  const cashbackPct = Math.max(0, Math.min(30, Number(settings?.cashbackPercent ?? 5)));
  const pickupBonusSetting = Math.max(0, Math.min(500_000, Number(settings?.pickupBonusAmount ?? 3400)));
  const readyMinMinutes = Math.max(15, Math.min(180, Number(settings?.readyCakeMinMinutes ?? 45)));
  const minHoursStd = Math.max(3, Number(settings?.selfDeliveryMinHours ?? 3));
  const maxDaysStd = Math.max(1, Number(settings?.selfDeliveryMaxDays ?? 10));
  const deliverySpeed = normalizeDeliverySpeed(params.deliverySpeed);

  const hasCustomAiCake = sanitizedItems.some((item) => Boolean(item.aiCakeId));
  const inferredRestaurantId = sanitizedItems.find((item) => item.restaurantId != null)?.restaurantId || null;
  let restaurantMinCustomHours = minHoursStd;
  if (hasCustomAiCake && inferredRestaurantId) {
    const restLeadRows = await db
      .select({ customDeliveryHoursMin: restaurants.customDeliveryHoursMin })
      .from(restaurants)
      .where(eq(restaurants.id, inferredRestaurantId))
      .limit(1);
    if (restLeadRows[0]?.customDeliveryHoursMin) {
      restaurantMinCustomHours = Math.max(minHoursStd, Number(restLeadRows[0].customDeliveryHoursMin));
    }
  }

  if (hasCustomAiCake && (deliverySpeed === "fast" || deliverySpeed === "medium" || deliverySpeed === "slow")) {
    throw Object.assign(
      new Error(
        `Maxsus AI tort tayyorlashga kamida ${restaurantMinCustomHours} soat va yetkazib berishga qo'shimcha ~${readyMinMinutes} daqiqa ketadi (jami ${restaurantMinCustomHours} soat ${readyMinMinutes} daqiqadan ko'p). Iltimos, 'O'zimiz yetkazamiz' (vaqt belgilash) yoki 'O'zim olib ketaman' usulini tanlang.`
      ),
      { statusCode: 400 }
    );
  }

  // Maxsus AI tort: tayyorlash (>= 3 soat) + yetkazish (~45 daq) > 3 soat; olib ketishda faqat tayyorlash vaqti
  const customTotalDeliveryMinutes = restaurantMinCustomHours * 60 + readyMinMinutes;
  const effectiveMinLeadMinutes = hasCustomAiCake
    ? deliverySpeed === "pickup"
      ? restaurantMinCustomHours * 60
      : customTotalDeliveryMinutes
    : readyMinMinutes;

  let resolvedScheduledDeliveryAt: string | null = null;
  if (deliverySpeed === "scheduled") {
    const rawDate = typeof params.scheduledDate === "string" ? params.scheduledDate.trim() : "";
    const rawSlot =
      typeof params.scheduledTimeSlot === "string" ? params.scheduledTimeSlot.trim().slice(0, 40) : "";
    const rawLabel =
      typeof params.scheduledDeliveryAt === "string"
        ? params.scheduledDeliveryAt.trim().slice(0, 100)
        : "";

    if (rawDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        throw Object.assign(new Error("Yetkazib berish sanasi noto'g'ri formatda."), { statusCode: 400 });
      }
      const nowMs = Date.now();
      const tashkentOffsetMs = 5 * 60 * 60 * 1000;
      const todayStr = new Date(nowMs + tashkentOffsetMs).toISOString().slice(0, 10);
      const maxDateStr = new Date(nowMs + tashkentOffsetMs + maxDaysStd * 86400000)
        .toISOString()
        .slice(0, 10);

      if (rawDate < todayStr || rawDate > maxDateStr) {
        throw Object.assign(
          new Error(`Yetkazib berish sanasi bugundan boshlab maksimal ${maxDaysStd} kun ichida bo'lishi kerak.`),
          { statusCode: 400 }
        );
      }

      const isQuickReadySlot = /45\s*daq|tezkor/i.test(rawSlot);
      if (hasCustomAiCake && isQuickReadySlot) {
        throw Object.assign(
          new Error(
            `Maxsus AI tort tezkor 45 daqiqada yetkazilmaydi — tayyorlash (${restaurantMinCustomHours} soat) va yetkazib berish (~${readyMinMinutes} daqiqa) talab qilinadi.`
          ),
          { statusCode: 400 }
        );
      }

      const hourMatch = rawSlot.match(/(\d{1,2}):(\d{2})/);
      if (rawDate === todayStr && !isQuickReadySlot && hourMatch) {
        const endHourMatch = rawSlot.match(/[–-]\s*(\d{1,2}):(\d{2})/);
        const checkHour = endHourMatch ? Number(endHourMatch[1]) : Number(hourMatch[1]);
        const checkMin = endHourMatch ? Number(endHourMatch[2]) : Number(hourMatch[2]);
        const selectedUtcMs =
          Date.parse(`${rawDate}T00:00:00Z`) - tashkentOffsetMs + (checkHour * 60 + checkMin) * 60000;
        const requiredLeadMs = hasCustomAiCake
          ? customTotalDeliveryMinutes * 60000
          : readyMinMinutes * 60000;
        if (selectedUtcMs < nowMs + requiredLeadMs) {
          throw Object.assign(
            new Error(
              hasCustomAiCake
                ? `Maxsus AI tort tayyorlash (${restaurantMinCustomHours} soat) + yetkazish (~${readyMinMinutes} daq) uchun kamida ${restaurantMinCustomHours} soat ${readyMinMinutes} daqiqadan keyingi vaqtni tanlang.`
                : `Tayyor tortlar uchun minimal yetkazish vaqti ${readyMinMinutes} daqiqa.`
            ),
            { statusCode: 400 }
          );
        }
      }

      resolvedScheduledDeliveryAt = rawSlot ? `${rawDate} | ${rawSlot}` : rawDate;
    } else if (rawLabel) {
      resolvedScheduledDeliveryAt = rawLabel;
    } else {
      resolvedScheduledDeliveryAt = hasCustomAiCake
        ? `Maxsus (${restaurantMinCustomHours} soat + ~${readyMinMinutes} daq yetkazish)`
        : `Tayyor tort (${readyMinMinutes} daqiqadan boshlab)`;
    }
  } else if (deliverySpeed === "pickup") {
    const rawLabel =
      typeof params.scheduledDeliveryAt === "string"
        ? params.scheduledDeliveryAt.trim().slice(0, 100)
        : "";
    const minNote = hasCustomAiCake ? `${restaurantMinCustomHours} soat` : `${readyMinMinutes} daqiqa`;
    resolvedScheduledDeliveryAt = rawLabel || `O'zim olib ketaman (${minNote}da tayyor)`;
  }

  const itemsSubtotal = sanitizedItems.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );
  const subtotalAmount = itemsSubtotal + extrasSummary.totalAmount;
  if (!Number.isSafeInteger(subtotalAmount) || subtotalAmount <= 0 || subtotalAmount > MAX_MONEY_UZS * 2) {
    throw Object.assign(new Error("Buyurtma summasi ruxsat etilgan chegaradan oshdi."), { statusCode: 400 });
  }

  const { deliveryFee, serviceFee } = computeAuthoritativeOrderCharges({
    subtotalAmount,
    deliverySpeed,
    freeDeliveryThreshold: freeThreshold,
    expressDeliveryFee: settings?.expressDeliveryFee ?? 35000,
    standardDeliveryFee: settings?.standardDeliveryFee ?? settings?.deliveryFee ?? 15000,
    slowDeliveryFee: settings?.slowDeliveryFee ?? 8000,
    scheduledDeliveryFee: settings?.scheduledDeliveryFee ?? 12000,
    serviceFeePercent: settings?.serviceFeePercent ?? 5,
    serviceFeeMax: settings?.serviceFeeMax ?? 35000,
  });

  const useBonus = Boolean(params.useBonus);
  let bonusUsed = useBonus
    ? Math.min(Math.max(0, Number(user.bonusCoins || 0)), Math.floor(subtotalAmount * 0.5))
    : 0;

  // Pre-validate promo code before atomic resource claims
  const promoInput =
    typeof params.promoCode === "string"
      ? params.promoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "")
      : "";
  let validatedPromo: typeof promoCodes.$inferSelect | null = null;
  let promoDiscount = 0;
  let promoCodeApplied: string | null = null;

  if (promoInput) {
    const check = await validatePromoPreview({
      code: promoInput,
      userId,
      subtotalAmount,
    });
    if (!check.valid) {
      throw Object.assign(new Error(check.error), { statusCode: 400 });
    }
    validatedPromo = check.promo;
    promoDiscount = check.discount;
    promoCodeApplied = check.promo.code;
  }

  // Ensure bonusUsed cannot push payable total into sub-1000 UZS TolovGo invalid zone (unless totalAmount is 0)
  const rawAfterPromo = Math.max(0, subtotalAmount - promoDiscount);
  bonusUsed = Math.min(bonusUsed, rawAfterPromo);
  let discountedSubtotal = Math.max(0, subtotalAmount - bonusUsed - promoDiscount);
  let totalAmount = discountedSubtotal + deliveryFee + serviceFee;

  if (totalAmount > 0 && totalAmount < 1000 && bonusUsed > 0) {
    const adjust = Math.min(bonusUsed, 1000 - totalAmount);
    bonusUsed = Math.max(0, bonusUsed - adjust);
    discountedSubtotal = Math.max(0, subtotalAmount - bonusUsed - promoDiscount);
    totalAmount = discountedSubtotal + deliveryFee + serviceFee;
  }

  // Track atomic mutations so any failure rolls back prior claims cleanly
  const claimedProducts: Array<{ id: number; qty: number }> = [];
  const claimedAiCakeIds: number[] = [];
  let claimedPromo: { promoId: number; redemptionId: number } | null = null;
  let deductedBonus = 0;

  const rollbackClaims = async () => {
    for (const p of claimedProducts) {
      await db
        .update(products)
        .set({
          stock: sql`${products.stock} + ${p.qty}`,
          salesCount: sql`GREATEST(0, ${products.salesCount} - ${p.qty})`,
        })
        .where(eq(products.id, p.id))
        .catch(() => {});
    }
    for (const cid of claimedAiCakeIds) {
      await db
        .update(aiCakes)
        .set({ quoteStatus: "quoted", status: "quoted" })
        .where(eq(aiCakes.id, cid))
        .catch(() => {});
    }
    if (claimedPromo) {
      await db
        .delete(promoRedemptions)
        .where(eq(promoRedemptions.id, claimedPromo.redemptionId))
        .catch(() => {});
      await db
        .update(promoCodes)
        .set({ usedCount: sql`GREATEST(0, ${promoCodes.usedCount} - 1)` })
        .where(eq(promoCodes.id, claimedPromo.promoId))
        .catch(() => {});
    }
    if (deductedBonus > 0) {
      await db
        .update(users)
        .set({
          bonusCoins: sql`${users.bonusCoins} + ${deductedBonus}`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .catch(() => {});
    }
  };

  let createdOrder: typeof orders.$inferSelect;
  let authoritativeBonus = Number(user.bonusCoins || 0);
  let tolovgoRes: {
    configured: boolean;
    ok: boolean;
    tolovgoOrderId: string | null;
    payUrl: string | null;
    error?: string;
  };
  let telegramNotified = false;
  let deliveryAddress = "";
  let phone: string | null = null;
  let paymentMethod = "";
  let orderNumber = "";
  const pickupBonusAwarded = deliverySpeed === "pickup" ? pickupBonusSetting : 0;
  const earnedCashback = bonusUsed > 0 ? 0 : Math.round((totalAmount * cashbackPct) / 100);

  const speedLabels: Record<string, string> = {
    fast: "Tez (Ekspress)",
    medium: "O'rtacha (Standart)",
    slow: "Loob (Rejali)",
    scheduled: `O'zimiz yetkazamiz (Min ${effectiveMinLeadMinutes >= 60 ? `${minHoursStd} soat` : `${readyMinMinutes} daq`})`,
    pickup: "O'zim olib ketaman",
  };

  try {
    // 1) Atomically lock promo redemption & usage count (unique index prevents concurrent duplicate redemptions)
    if (validatedPromo) {
      const redemptionRows = await db
        .insert(promoRedemptions)
        .values({ promoId: validatedPromo.id, userId })
        .onConflictDoNothing()
        .returning({ id: promoRedemptions.id });

      if (!redemptionRows.length) {
        throw Object.assign(new Error("Siz bu promokoddan allaqachon foydalangansiz."), {
          statusCode: 409,
        });
      }

      const incremented = await db
        .update(promoCodes)
        .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
        .where(
          and(
            eq(promoCodes.id, validatedPromo.id),
            eq(promoCodes.isActive, true),
            sql`${promoCodes.usedCount} < ${promoCodes.maxUses}`
          )
        )
        .returning({ id: promoCodes.id });

      if (!incremented.length) {
        await db.delete(promoRedemptions).where(eq(promoRedemptions.id, redemptionRows[0].id));
        throw Object.assign(new Error("Promokoddan foydalanish limiti tugagan."), {
          statusCode: 409,
        });
      }

      claimedPromo = { promoId: validatedPromo.id, redemptionId: redemptionRows[0].id };
    }

    // 2) Atomically claim product stock & quoted AI cakes
    for (const item of sanitizedItems) {
      if (item.productId) {
        const claimedProd = await db
          .update(products)
          .set({
            salesCount: sql`${products.salesCount} + ${item.quantity}`,
            stock: sql`${products.stock} - ${item.quantity}`,
          })
          .where(
            and(
              eq(products.id, item.productId),
              eq(products.isActive, true),
              sql`${products.stock} >= ${item.quantity}`
            )
          )
          .returning({ id: products.id });

        if (!claimedProd.length) {
          throw Object.assign(
            new Error(`"${item.name}" omborda yetarli emas yoki sotuvdan olingan.`),
            { statusCode: 409 }
          );
        }
        claimedProducts.push({ id: item.productId, qty: item.quantity });
      }
      if (item.aiCakeId) {
        const claimedCake = await db
          .update(aiCakes)
          .set({ quoteStatus: "ordered", status: "ordered" })
          .where(
            and(
              eq(aiCakes.id, item.aiCakeId),
              eq(aiCakes.userId, userId),
              eq(aiCakes.quoteStatus, "quoted")
            )
          )
          .returning({ id: aiCakes.id });

        if (!claimedCake.length) {
          throw Object.assign(
            new Error(`AI tort (#${item.aiCakeId}) allaqachon buyurtma qilingan yoki narxi bekor qilingan.`),
            { statusCode: 409 }
          );
        }
        claimedAiCakeIds.push(item.aiCakeId);
      }
    }

    // 3) Atomically deduct bonus coins if requested
    if (bonusUsed > 0) {
      const deductedUser = await db
        .update(users)
        .set({
          bonusCoins: sql`${users.bonusCoins} - ${bonusUsed}`,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, user.id), sql`${users.bonusCoins} >= ${bonusUsed}`))
        .returning({ bonusCoins: users.bonusCoins });

      if (!deductedUser.length) {
        throw Object.assign(new Error("Bonus balansingiz yetarli emas."), { statusCode: 409 });
      }
      deductedBonus = bonusUsed;
      authoritativeBonus = deductedUser[0].bonusCoins;
    }

    deliveryAddress =
      deliverySpeed === "pickup"
        ? typeof params.deliveryAddress === "string" && params.deliveryAddress.trim()
          ? `O'zim olib ketaman (${params.deliveryAddress.trim().slice(0, 140)})`
          : "O'zim olib ketaman (Restoran manzilidan)"
        : typeof params.deliveryAddress === "string" && params.deliveryAddress.trim()
        ? params.deliveryAddress.trim().slice(0, 200)
        : user.address;
    const rawPhone =
      typeof params.phone === "string" && params.phone.trim() && params.phone.trim() !== "Kiritilmagan"
        ? params.phone.trim().slice(0, 32)
        : typeof user.phone === "string" && user.phone.trim() && user.phone.trim() !== "Kiritilmagan"
        ? user.phone.trim().slice(0, 32)
        : "";
    const phoneDigits = rawPhone.replace(/\D/g, "");
    if (phoneDigits.length < 9) {
      throw Object.assign(
        new Error("Yetkazib berishda kuryer qo'ng'iroq qilishi uchun ishlab turgan telefon raqamni kiriting (masalan: +998 90 123 45 67)."),
        { statusCode: 400 }
      );
    }
    phone = rawPhone;

    paymentMethod = normalizeOnlinePaymentMethod(params.paymentMethod || user.preferredPayment);
    const customerNote =
      typeof params.customerNote === "string" && params.customerNote.trim()
        ? params.customerNote.trim().slice(0, 300)
        : null;
    orderNumber = `#SW-${crypto.randomInt(100000, 999999)}`;

    const origin = (params.publicOrigin || process.env.APP_URL || "").replace(/\/$/, "");
    const cleanOrderCode = orderNumber.replace(/^#/, "");
    const callbackUrl = origin
      ? `${origin}/api/payments/tolovgo/callback?order=${encodeURIComponent(orderNumber)}`
      : "";
    const returnUrl = origin ? `${origin}/?paid=${encodeURIComponent(cleanOrderCode)}` : "";

    tolovgoRes =
      totalAmount > 0 && origin
        ? await createTolovGoPayment({
            amountUzs: totalAmount,
            orderNumber,
            note: `SweetMarket ${orderNumber} · ${sanitizedItems.map((i) => i.name).join(", ")}`,
            callbackUrl,
            returnUrl,
          })
        : {
            configured: isTolovGoConfigured(),
            ok: false,
            tolovgoOrderId: null,
            payUrl: null,
          };

    const snapshotItems = sanitizedItems.map((i) => ({
      productId: i.productId,
      aiCakeId: i.aiCakeId,
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      image: i.image,
    }));
    const primaryRestaurantId = sanitizedItems.find((i) => i.restaurantId)?.restaurantId || null;

    const attachmentMap = new Map<string, OrderAttachmentSnapshot>();
    const requestedMediaIds = new Set(
      (Array.isArray(params.attachmentMediaIds) ? params.attachmentMediaIds : [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0)
    );
    const requestedUrls = new Set(
      (Array.isArray(params.attachmentUrls) ? params.attachmentUrls : [])
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean)
    );
    for (const m of userMediaRows) {
      if (requestedMediaIds.has(m.id) || requestedUrls.has(m.blobUrl)) {
        attachmentMap.set(m.blobUrl, {
          mediaId: m.id,
          url: m.blobUrl,
          fileName: m.fileName,
          contentType: m.contentType,
          kind: m.purpose === "custom_cake" ? "reference" : "file",
        });
      }
    }
    for (const it of sanitizedItems) {
      if (it.aiCakeId && aiCakeMap.has(it.aiCakeId)) {
        const cake = aiCakeMap.get(it.aiCakeId)!;
        if (cake.imageUrl && !attachmentMap.has(cake.imageUrl)) {
          attachmentMap.set(cake.imageUrl, {
            mediaId: null,
            url: cake.imageUrl,
            fileName: `ai-tort-${cake.id}.png`,
            contentType: "image/png",
            kind: "ai_cake",
          });
        }
        if (cake.referenceImageUrl && !attachmentMap.has(cake.referenceImageUrl)) {
          attachmentMap.set(cake.referenceImageUrl, {
            mediaId: null,
            url: cake.referenceImageUrl,
            fileName: `namuna-${cake.id}.jpg`,
            contentType: "image/jpeg",
            kind: "reference",
          });
        }
      }
    }
    const orderAttachments = Array.from(attachmentMap.values()).slice(0, 10);

    // Note: if totalAmount === 0 (100% covered by verified discount/promo), order settles cleanly without TolovGo invoice
    const initialPaymentStatus = totalAmount === 0 ? "paid" : "pending";

    const created = await db
      .insert(orders)
      .values({
        orderNumber,
        userId,
        restaurantId: primaryRestaurantId,
        itemsJson: snapshotItems,
        subtotalAmount,
        deliverySpeed,
        deliveryFee,
        scheduledDeliveryAt: resolvedScheduledDeliveryAt,
        pickupBonusAwarded,
        cashbackAwarded: earnedCashback,
        rewardsCredited: false,
        serviceFee,
        bonusUsed,
        promoCode: promoCodeApplied,
        promoDiscount,
        totalAmount,
        status: "pending",
        paymentMethod,
        paymentStatus: initialPaymentStatus,
        tolovgoOrderId: tolovgoRes.tolovgoOrderId,
        tolovgoPayUrl: tolovgoRes.payUrl,
        cakeInscription: cleanInscription,
        birthdayExtrasJson: extrasSummary.ids,
        birthdayExtrasTotal: extrasSummary.totalAmount,
        deliveryAddress,
        phone,
        customerNote,
        attachmentsJson: orderAttachments,
        telegramNotified: false,
      })
      .returning();

    createdOrder = created[0];
  } catch (err) {
    await rollbackClaims();
    throw err;
  }

  // Update contact info (NEVER credit unpaid bonuses!)
  await db
    .update(users)
    .set({
      phone: phone || user.phone,
      address: deliverySpeed === "pickup" ? user.address : deliveryAddress,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));

  // If 100% covered (totalAmount === 0), credit any eligible reward atomically once
  let finalBonus = authoritativeBonus;
  if (createdOrder.paymentStatus === "paid") {
    const rewardRes = await awardOrderCompletionRewards(createdOrder.id);
    if (rewardRes.bonusCoins !== null) {
      finalBonus = rewardRes.bonusCoins;
    }
  }

  // Clear cart & record audit trail
  await db.delete(cartItems).where(eq(cartItems.userId, userId));
  await db.insert(auditLogs).values({
    actor: user.firstName || "Mijoz",
    action: "order_created",
    entityType: "orders",
    entityId: String(createdOrder.id),
    details: `${orderNumber} (${totalAmount.toLocaleString()} so'm · ${speedLabels[deliverySpeed]} · ${paymentMethod} · payment=${createdOrder.paymentStatus})`,
  });

  // Notify customer on Telegram
  if (params.notifyTelegram !== false && user.telegramId && isTelegramConfigured()) {
    const lines = sanitizedItems.map(
      (i) =>
        `• ${escapeTelegramHtml(i.name)} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString()} so'm`
    );
    const receiptExtra = [
      cleanInscription ? `✍️ <b>Tortga yozuv:</b> "${escapeTelegramHtml(cleanInscription)}"` : "",
      extrasSummary.labels.length > 0
        ? `🕯 <b>Bayram qo'shimchalari:</b> ${escapeTelegramHtml(extrasSummary.labels.join(", "))} (+${extrasSummary.totalAmount.toLocaleString()} so'm)`
        : "",
      resolvedScheduledDeliveryAt
        ? `📅 <b>Belgilangan vaqt:</b> ${escapeTelegramHtml(resolvedScheduledDeliveryAt)}`
        : "",
      pickupBonusAwarded > 0
        ? `🎁 <b>Olib ketish bonusi:</b> +${pickupBonusAwarded.toLocaleString()} so'm <i>(to'lov tasdiqlangach hisobga tushadi)</i>`
        : "",
      promoCodeApplied ? `🎟 <b>Promokod (${escapeTelegramHtml(promoCodeApplied)}):</b> -${promoDiscount.toLocaleString()} so'm` : "",
      bonusUsed > 0 ? `🪙 <b>Bonus ishlatildi:</b> -${bonusUsed.toLocaleString()} so'm` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const tgOpts = tolovgoRes.payUrl
      ? {
          reply_markup: {
            inline_keyboard: [[{ text: "💳 TolovGo orqali to'lash", url: tolovgoRes.payUrl }]],
          },
        }
      : undefined;

    const sent = await sendTelegramMessage(
      user.telegramId,
      `🎉 <b>Yangi buyurtma qabul qilindi: ${orderNumber}</b>\n\n${lines.join("\n")}\n\n🚚 <b>Usul (${speedLabels[deliverySpeed]}):</b> ${deliveryFee === 0 ? "Bepul (0 so'm)" : deliveryFee.toLocaleString() + " so'm"}\n🛡 <b>Xizmat haqi:</b> ${serviceFee.toLocaleString()} so'm${receiptExtra ? "\n" + receiptExtra : ""}\n💳 <b>To'lov:</b> ${escapeTelegramHtml(paymentMethod)}\n💰 <b>Jami:</b> ${totalAmount.toLocaleString()} so'm\n📍 <b>Manzil:</b> ${escapeTelegramHtml(deliveryAddress)}${tolovgoRes.payUrl ? `\n\n💳 <i>Buyurtma tasdiqlanishi uchun quyidagi TolovGo tugmasi orqali onlayn to'lang:</i>` : ""}`,
      tgOpts
    );
    telegramNotified = Boolean(sent);
    if (telegramNotified) {
      await db
        .update(orders)
        .set({ telegramNotified: true })
        .where(eq(orders.id, createdOrder.id))
        .catch(() => {});
    }
  }

  // Notify partner restaurant (if assigned) and Admin with order details + attached files
  if (isTelegramConfigured()) {
    const primaryRestaurantId = createdOrder.restaurantId;
    const orderAttachments = Array.isArray(createdOrder.attachmentsJson)
      ? createdOrder.attachmentsJson
      : [];
    const restRows = primaryRestaurantId
      ? await db.select().from(restaurants).where(eq(restaurants.id, primaryRestaurantId)).limit(1)
      : [];
    const partnerChatId = restRows[0]?.ownerTelegramId
      ? String(restRows[0].ownerTelegramId).trim()
      : null;
    const adminChatIds = getEnvAdminTelegramIds();
    const attachmentLine =
      orderAttachments.length > 0
        ? `\n📎 Biriktirilgan fayllar: <b>${orderAttachments.length} ta</b>`
        : "";
    const scheduleLine = resolvedScheduledDeliveryAt
      ? `\n📅 Vaqt: <b>${escapeTelegramHtml(resolvedScheduledDeliveryAt)}</b>`
      : "";
    const inscriptionLine = cleanInscription
      ? `\n✍️ Yozuv: <b>"${escapeTelegramHtml(cleanInscription)}"</b>`
      : "";
    const extrasLine =
      extrasSummary.labels.length > 0
        ? `\n🕯 Qo'shimchalar: <b>${escapeTelegramHtml(extrasSummary.labels.join(", "))}</b>`
        : "";

    if (partnerChatId) {
      await sendTelegramMessage(
        partnerChatId,
        `🔔 <b>Yangi buyurtma ${orderNumber}!</b>\n🏪 ${escapeTelegramHtml(restRows[0].name)}\n👤 Mijoz: ${escapeTelegramHtml(user.firstName)} (${escapeTelegramHtml(phone || "Raqamsiz")})\n🚚 Usul: ${speedLabels[deliverySpeed]}${scheduleLine}${inscriptionLine}${extrasLine}${attachmentLine}\n💰 Jami: <b>${totalAmount.toLocaleString()} so'm</b> (${escapeTelegramHtml(paymentMethod)})\n📍 ${escapeTelegramHtml(deliveryAddress)}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "👨‍🍳 Tayyorlanmoqda",
                  callback_data: `partner_order_status:${createdOrder.id}:preparing`,
                },
                {
                  text: "🚚 Yo'lda",
                  callback_data: `partner_order_status:${createdOrder.id}:delivering`,
                },
              ],
            ],
          },
        }
      );
    }

    if (orderAttachments.length > 0) {
      const origin = (params.publicOrigin || process.env.APP_URL || "").replace(/\/$/, "");
      const targetStaffIds = new Set<string>(
        [partnerChatId, adminChatIds[0]].filter((v): v is string => Boolean(v))
      );
      for (const targetId of targetStaffIds) {
        for (const att of orderAttachments.slice(0, 5)) {
          if (att.contentType === "application/pdf") {
            await sendTelegramMessage(
              targetId,
              `📄 <b>${orderNumber} buyurtma fayli:</b> ${escapeTelegramHtml(att.fileName || "Hujjat")}\n🔗 ${escapeTelegramHtml(att.url)}`
            ).catch(() => {});
          } else {
            const photoUrl = resolveTelegramPhotoUrl(att.url, origin || null);
            await sendTelegramPhoto(
              targetId,
              photoUrl,
              `📎 <b>${orderNumber}</b> (${att.kind === "ai_cake" ? "AI Tort dizayni" : "Mijoz yuklagan rasm"}): ${escapeTelegramHtml(att.fileName || "")}`
            ).catch(() => {});
          }
        }
      }
    }
  }

  return {
    order: createdOrder,
    bonusCoins: finalBonus,
    earnedCashback,
    pickupBonusAwarded,
    rewardsPendingPayment: createdOrder.paymentStatus !== "paid" && earnedCashback + pickupBonusAwarded > 0,
    payUrl: tolovgoRes.payUrl,
    tolovgoConfigured: tolovgoRes.configured,
    paymentError: tolovgoRes.error || null,
  };
}
