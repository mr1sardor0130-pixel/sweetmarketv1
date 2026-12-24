import crypto from "crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  cartItems,
  checkoutSessions,
  mediaFiles,
  OrderAttachmentSnapshot,
  OrderItemSnapshot,
  orders,
  products,
  promoCodes,
  promoRedemptions,
  restaurants,
  storeSettings,
  users,
} from "../db/schema.ts";
import {
  getEnvAdminTelegramIds,
  signInternalHmac,
  verifyInternalHmac,
} from "./auth.ts";
import {
  computeAuthoritativeOrderCharges,
  type DeliverySpeedTier,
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
import {
  checkTolovGoPaymentStatus,
  createTolovGoPayment,
  isTolovGoConfiguredAsync,
} from "./tolovgo.ts";
import { validatePromoPreview, verifyPromoToken } from "./promoService.ts";
import {
  buildGoogleMapsUrl,
  buildYandexMapsUrl,
  extractCoordsFromAddress,
  isValidLatLng,
} from "./locationGeo.ts";

export { validatePromoPreview };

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
  promoToken?: string | null;
  deliveryAddress?: string | null;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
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

export async function createAuthoritativeOrderForUser(params: CreateOrderParams) {
  await ensureDatabaseReady();
  const db = getDb();
  const { userId } = params;

  const globalSettings = await getCanonicalStoreSettings(db);
  if (globalSettings?.platformPaused) {
    throw Object.assign(
      new Error(
        globalSettings.platformPauseMessage ||
          "Platforma faoliyati vaqtincha to'xtatilgan. Tez orada qaytamiz!"
      ),
      { statusCode: 503 }
    );
  }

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

  const settings = await getCanonicalStoreSettings(db);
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

  // Pre-validate promo code or encrypted user-bound promoToken before atomic resource claims
  let promoInput =
    typeof params.promoCode === "string"
      ? params.promoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "")
      : "";
  if (!promoInput && typeof params.promoToken === "string" && params.promoToken.trim()) {
    const resolvedFromToken = verifyPromoToken(params.promoToken.trim(), userId);
    if (!resolvedFromToken) {
      throw Object.assign(
        new Error("Chegirma kaliti muddati tugagan yoki hisobingizga tegishli emas."),
        { statusCode: 400 }
      );
    }
    promoInput = resolvedFromToken;
  }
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

  const rawAddressInput =
    typeof params.deliveryAddress === "string" ? params.deliveryAddress.trim() : "";
  deliveryAddress =
    deliverySpeed === "pickup"
      ? rawAddressInput
        ? `O'zim olib ketaman (${rawAddressInput.slice(0, 140)})`
        : "O'zim olib ketaman (Restoran manzilidan)"
      : rawAddressInput
      ? rawAddressInput.slice(0, 200)
      : user.address;

  let resolvedDeliveryLatitude: number | null = null;
  let resolvedDeliveryLongitude: number | null = null;
  if (deliverySpeed !== "pickup") {
    if (isValidLatLng(params.deliveryLatitude, params.deliveryLongitude)) {
      resolvedDeliveryLatitude = Number(params.deliveryLatitude);
      resolvedDeliveryLongitude = Number(params.deliveryLongitude);
    } else {
      const fromText = extractCoordsFromAddress(deliveryAddress);
      if (fromText) {
        resolvedDeliveryLatitude = fromText.latitude;
        resolvedDeliveryLongitude = fromText.longitude;
      } else if (
        (!rawAddressInput || rawAddressInput === user.address) &&
        isValidLatLng(user.latitude, user.longitude)
      ) {
        resolvedDeliveryLatitude = Number(user.latitude);
        resolvedDeliveryLongitude = Number(user.longitude);
      }
    }
  }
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

  const snapshotItems: OrderItemSnapshot[] = sanitizedItems.map((i) => ({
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

  // PAYMENT-FIRST RULE:
  // If totalAmount > 0, TolovGo invoice MUST be created from authoritative DB pricing + service/delivery fees.
  // Order is staged ONLY in checkout_sessions and NEVER saved into `orders` until payment is confirmed!
  if (totalAmount > 0) {
    const origin = (params.publicOrigin || process.env.APP_URL || "").replace(/\/$/, "");
    const tolovgoConfiguredNow = await isTolovGoConfiguredAsync();
    if (!tolovgoConfiguredNow) {
      throw Object.assign(
        new Error("TolovGo to'lov tizimi hozir sozlanmagan. To'lovsiz buyurtma rasmiylashtirilmaydi."),
        { statusCode: 503 }
      );
    }
    if (!origin) {
      throw Object.assign(
        new Error("Server manzili (origin) aniqlanmadi. TolovGo to'lov havolasini yaratib bo'lmadi."),
        { statusCode: 400 }
      );
    }

    const cleanOrderCode = orderNumber.replace(/^#/, "");
    const callbackUrl = `${origin}/api/payments/tolovgo/callback?order=${encodeURIComponent(orderNumber)}`;
    const returnUrl = `${origin}/?paid=${encodeURIComponent(cleanOrderCode)}`;

    const tolovgoRes = await createTolovGoPayment({
      amountUzs: totalAmount,
      orderNumber,
      note: `SweetMarket ${orderNumber} · ${sanitizedItems.map((i) => i.name).join(", ")}`,
      callbackUrl,
      returnUrl,
    });

    if (!tolovgoRes.ok || !tolovgoRes.payUrl || !tolovgoRes.tolovgoOrderId) {
      throw Object.assign(
        new Error(
          tolovgoRes.error ||
            "TolovGo to'lov sahifasini yaratib bo'lmadi. To'lov yaratilmagani uchun buyurtma saqlanmadi."
        ),
        { statusCode: 502 }
      );
    }

    const integrityPayload = buildCheckoutIntegrityPayload({
      orderNumber,
      userId,
      restaurantId: primaryRestaurantId,
      subtotalAmount,
      deliveryFee,
      serviceFee,
      bonusUsed,
      promoCode: promoCodeApplied,
      promoDiscount,
      totalAmount,
      tolovgoOrderId: tolovgoRes.tolovgoOrderId,
      itemsJson: snapshotItems,
      birthdayExtrasJson: extrasSummary.ids,
      birthdayExtrasTotal: extrasSummary.totalAmount,
    });
    const integritySig = signInternalHmac(integrityPayload);
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

    await db.insert(checkoutSessions).values({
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
      serviceFee,
      bonusUsed,
      promoCode: promoCodeApplied,
      promoDiscount,
      totalAmount,
      paymentMethod,
      tolovgoOrderId: tolovgoRes.tolovgoOrderId,
      tolovgoPayUrl: tolovgoRes.payUrl,
      cakeInscription: cleanInscription,
      birthdayExtrasJson: extrasSummary.ids,
      birthdayExtrasTotal: extrasSummary.totalAmount,
      deliveryAddress,
      deliveryLatitude: resolvedDeliveryLatitude,
      deliveryLongitude: resolvedDeliveryLongitude,
      phone,
      customerNote,
      attachmentsJson: orderAttachments,
      notifyTelegram: params.notifyTelegram !== false,
      integritySig,
      status: "awaiting_payment",
      expiresAt,
    });

    await db.insert(auditLogs).values({
      actor: user.firstName || "Mijoz",
      action: "tolovgo_checkout_created",
      entityType: "checkout_sessions",
      entityId: orderNumber,
      details: `${orderNumber}: TolovGo to'lovi yaratildi (${totalAmount.toLocaleString()} so'm = mahsulot ${subtotalAmount.toLocaleString()} + yetkazish ${deliveryFee.toLocaleString()} + xizmat ${serviceFee.toLocaleString()}). Buyurtma to'lov tasdiqlangach saqlanadi.`,
    });

    return {
      order: null as any,
      orderSaved: false,
      requiresPaymentRedirect: true,
      pendingSession: {
        orderNumber,
        subtotalAmount,
        deliveryFee,
        serviceFee,
        bonusUsed,
        promoDiscount,
        totalAmount,
        paymentMethod,
        paymentStatus: "awaiting_payment",
        tolovgoOrderId: tolovgoRes.tolovgoOrderId,
        tolovgoPayUrl: tolovgoRes.payUrl,
        pickupBonusAwarded,
        earnedCashback,
        expiresAt: expiresAt.toISOString(),
      },
      bonusCoins: Number(user.bonusCoins || 0),
      earnedCashback,
      pickupBonusAwarded,
      rewardsPendingPayment: earnedCashback + pickupBonusAwarded > 0,
      payUrl: tolovgoRes.payUrl,
      tolovgoConfigured: true,
      paymentError: null,
    };
  }

  // ZERO-SUM CASE (100% covered by verified promo/bonus): commits immediately as paid
  let createdOrder: typeof orders.$inferSelect;
  let authoritativeBonus = Number(user.bonusCoins || 0);

  try {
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
        paymentStatus: "paid",
        tolovgoOrderId: null,
        tolovgoPayUrl: null,
        cakeInscription: cleanInscription,
        birthdayExtrasJson: extrasSummary.ids,
        birthdayExtrasTotal: extrasSummary.totalAmount,
        deliveryAddress,
        deliveryLatitude: resolvedDeliveryLatitude,
        deliveryLongitude: resolvedDeliveryLongitude,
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

  const userLocUpdate: Record<string, unknown> = {
    phone: phone || user.phone,
    address: deliverySpeed === "pickup" ? user.address : deliveryAddress,
    updatedAt: new Date(),
  };
  if (
    deliverySpeed !== "pickup" &&
    resolvedDeliveryLatitude != null &&
    resolvedDeliveryLongitude != null
  ) {
    userLocUpdate.latitude = resolvedDeliveryLatitude;
    userLocUpdate.longitude = resolvedDeliveryLongitude;
    userLocUpdate.locationUpdatedAt = new Date();
  }
  await db.update(users).set(userLocUpdate).where(eq(users.id, userId));

  let finalBonus = authoritativeBonus;
  const rewardRes = await awardOrderCompletionRewards(createdOrder.id);
  if (rewardRes.bonusCoins !== null) {
    finalBonus = rewardRes.bonusCoins;
  }

  await db.delete(cartItems).where(eq(cartItems.userId, userId));
  await db.insert(auditLogs).values({
    actor: user.firstName || "Mijoz",
    action: "order_created",
    entityType: "orders",
    entityId: String(createdOrder.id),
    details: `${orderNumber} (${totalAmount.toLocaleString()} so'm · ${speedLabels[deliverySpeed]} · ${paymentMethod} · payment=paid)`,
  });

  if (params.notifyTelegram !== false) {
    await dispatchOrderConfirmationNotifications({
      order: createdOrder,
      user,
      publicOrigin: params.publicOrigin || null,
      speedLabels,
      extrasLabels: extrasSummary.labels,
    });
  }

  return {
    order: createdOrder,
    orderSaved: true,
    requiresPaymentRedirect: false,
    pendingSession: null,
    bonusCoins: finalBonus,
    earnedCashback,
    pickupBonusAwarded,
    rewardsPendingPayment: false,
    payUrl: null,
    tolovgoConfigured: await isTolovGoConfiguredAsync(),
    paymentError: null,
  };
}

function buildCheckoutIntegrityPayload(input: {
  orderNumber: string;
  userId: number;
  restaurantId: number | null;
  subtotalAmount: number;
  deliveryFee: number;
  serviceFee: number;
  bonusUsed: number;
  promoCode: string | null;
  promoDiscount: number;
  totalAmount: number;
  tolovgoOrderId: string;
  itemsJson: OrderItemSnapshot[];
  birthdayExtrasJson: string[];
  birthdayExtrasTotal: number;
}): string {
  return JSON.stringify({
    v: 1,
    orderNumber: input.orderNumber,
    userId: input.userId,
    restaurantId: input.restaurantId ?? null,
    subtotalAmount: Math.round(Number(input.subtotalAmount)),
    deliveryFee: Math.round(Number(input.deliveryFee)),
    serviceFee: Math.round(Number(input.serviceFee)),
    bonusUsed: Math.round(Number(input.bonusUsed)),
    promoCode: input.promoCode ?? null,
    promoDiscount: Math.round(Number(input.promoDiscount)),
    totalAmount: Math.round(Number(input.totalAmount)),
    tolovgoOrderId: String(input.tolovgoOrderId),
    itemsJson: input.itemsJson.map((i) => ({
      productId: i.productId ?? null,
      aiCakeId: i.aiCakeId ?? null,
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
    birthdayExtrasJson: input.birthdayExtrasJson,
    birthdayExtrasTotal: Math.round(Number(input.birthdayExtrasTotal)),
  });
}

async function dispatchOrderConfirmationNotifications(params: {
  order: typeof orders.$inferSelect;
  user: typeof users.$inferSelect;
  publicOrigin: string | null;
  speedLabels?: Record<string, string>;
  extrasLabels?: string[];
}) {
  const db = getDb();
  const { order: createdOrder, user } = params;
  if (!isTelegramConfigured()) return;

  const speedLabels = params.speedLabels || {
    fast: "Tez (Ekspress)",
    medium: "O'rtacha (Standart)",
    slow: "Loob (Rejali)",
    scheduled: "O'zimiz yetkazamiz",
    pickup: "O'zim olib ketaman",
  };
  const extrasSummary =
    params.extrasLabels && params.extrasLabels.length > 0
      ? { labels: params.extrasLabels, totalAmount: Number(createdOrder.birthdayExtrasTotal || 0) }
      : computeBirthdayExtrasSummary(
          Array.isArray(createdOrder.birthdayExtrasJson) ? createdOrder.birthdayExtrasJson : []
        );

  const parsedItems = Array.isArray(createdOrder.itemsJson) ? createdOrder.itemsJson : [];
  const totalReward =
    Number(createdOrder.cashbackAwarded || 0) + Number(createdOrder.pickupBonusAwarded || 0);

  const orderCoords =
    createdOrder.deliverySpeed !== "pickup"
      ? isValidLatLng(createdOrder.deliveryLatitude, createdOrder.deliveryLongitude)
        ? {
            latitude: Number(createdOrder.deliveryLatitude),
            longitude: Number(createdOrder.deliveryLongitude),
          }
        : extractCoordsFromAddress(createdOrder.deliveryAddress)
      : null;
  const mapsLinksHtml = orderCoords
    ? `\n🗺 <a href="${buildGoogleMapsUrl(orderCoords.latitude, orderCoords.longitude)}">Google Maps</a> · <a href="${buildYandexMapsUrl(orderCoords.latitude, orderCoords.longitude)}">Yandex Maps</a>`
    : "";

  if (user.telegramId) {
    const lines = parsedItems.map(
      (i) =>
        `• ${escapeTelegramHtml(i.name)} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString()} so'm`
    );
    const receiptExtra = [
      createdOrder.cakeInscription
        ? `✍️ <b>Tortga yozuv:</b> "${escapeTelegramHtml(createdOrder.cakeInscription)}"`
        : "",
      extrasSummary.labels.length > 0
        ? `🕯 <b>Bayram qo'shimchalari:</b> ${escapeTelegramHtml(extrasSummary.labels.join(", "))} (+${extrasSummary.totalAmount.toLocaleString()} so'm)`
        : "",
      createdOrder.scheduledDeliveryAt
        ? `📅 <b>Belgilangan vaqt:</b> ${escapeTelegramHtml(createdOrder.scheduledDeliveryAt)}`
        : "",
      Number(createdOrder.pickupBonusAwarded || 0) > 0
        ? `🎁 <b>Olib ketish bonusi:</b> +${Number(createdOrder.pickupBonusAwarded).toLocaleString()} so'm`
        : "",
      createdOrder.promoCode
        ? `🎟 <b>Promokod (${escapeTelegramHtml(createdOrder.promoCode)}):</b> -${Number(createdOrder.promoDiscount || 0).toLocaleString()} so'm`
        : "",
      Number(createdOrder.bonusUsed || 0) > 0
        ? `🪙 <b>Bonus ishlatildi:</b> -${Number(createdOrder.bonusUsed).toLocaleString()} so'm`
        : "",
      totalReward > 0 ? `🪙 <b>Hisobingizga tushgan bonus:</b> +${totalReward.toLocaleString()} so'm` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const sent = await sendTelegramMessage(
      user.telegramId,
      `✅ <b>To'lov tasdiqlandi va buyurtma saqlandi: ${escapeTelegramHtml(createdOrder.orderNumber)}</b>\n\n${lines.join("\n")}\n\n🚚 <b>Usul (${escapeTelegramHtml(speedLabels[createdOrder.deliverySpeed] || createdOrder.deliverySpeed)}):</b> ${createdOrder.deliveryFee === 0 ? "Bepul (0 so'm)" : createdOrder.deliveryFee.toLocaleString() + " so'm"}\n🛡 <b>Xizmat haqi:</b> ${createdOrder.serviceFee.toLocaleString()} so'm${receiptExtra ? "\n" + receiptExtra : ""}\n💳 <b>To'lov:</b> ${escapeTelegramHtml(createdOrder.paymentMethod)} (To'langan)\n💰 <b>Jami:</b> ${createdOrder.totalAmount.toLocaleString()} so'm\n📍 <b>Manzil:</b> ${escapeTelegramHtml(createdOrder.deliveryAddress)}${mapsLinksHtml}`
    ).catch(() => null);

    if (sent) {
      await db
        .update(orders)
        .set({ telegramNotified: true })
        .where(eq(orders.id, createdOrder.id))
        .catch(() => {});
    }
  }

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
  const scheduleLine = createdOrder.scheduledDeliveryAt
    ? `\n📅 Vaqt: <b>${escapeTelegramHtml(createdOrder.scheduledDeliveryAt)}</b>`
    : "";
  const inscriptionLine = createdOrder.cakeInscription
    ? `\n✍️ Yozuv: <b>"${escapeTelegramHtml(createdOrder.cakeInscription)}"</b>`
    : "";
  const extrasLine =
    extrasSummary.labels.length > 0
      ? `\n🕯 Qo'shimchalar: <b>${escapeTelegramHtml(extrasSummary.labels.join(", "))}</b>`
      : "";

  const partnerMapButtons = orderCoords
    ? [
        [
          {
            text: "🗺 Google Maps",
            url: buildGoogleMapsUrl(orderCoords.latitude, orderCoords.longitude),
          },
          {
            text: "📍 Yandex Maps",
            url: buildYandexMapsUrl(orderCoords.latitude, orderCoords.longitude),
          },
        ],
      ]
    : [];

  if (partnerChatId) {
    await sendTelegramMessage(
      partnerChatId,
      `🔔 <b>Yangi to'langan buyurtma ${escapeTelegramHtml(createdOrder.orderNumber)}!</b>\n🏪 ${escapeTelegramHtml(restRows[0].name)}\n👤 Mijoz: ${escapeTelegramHtml(user.firstName)} (${escapeTelegramHtml(createdOrder.phone || "Raqamsiz")})\n🚚 Usul: ${escapeTelegramHtml(speedLabels[createdOrder.deliverySpeed] || createdOrder.deliverySpeed)}${scheduleLine}${inscriptionLine}${extrasLine}${attachmentLine}\n💰 Jami: <b>${createdOrder.totalAmount.toLocaleString()} so'm</b> (${escapeTelegramHtml(createdOrder.paymentMethod)} · To'langan ✅)\n📍 ${escapeTelegramHtml(createdOrder.deliveryAddress)}${mapsLinksHtml}`,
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
            ...partnerMapButtons,
          ],
        },
      }
    ).catch(() => {});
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
            `📄 <b>${escapeTelegramHtml(createdOrder.orderNumber)} buyurtma fayli:</b> ${escapeTelegramHtml(att.fileName || "Hujjat")}\n🔗 ${escapeTelegramHtml(att.url)}`
          ).catch(() => {});
        } else {
          const photoUrl = resolveTelegramPhotoUrl(att.url, origin || null);
          await sendTelegramPhoto(
            targetId,
            photoUrl,
            `📎 <b>${escapeTelegramHtml(createdOrder.orderNumber)}</b> (${att.kind === "ai_cake" ? "AI Tort dizayni" : "Mijoz yuklagan rasm"}): ${escapeTelegramHtml(att.fileName || "")}`
          ).catch(() => {});
        }
      }
    }
  }
}

export interface VerifyTolovGoResult {
  ok: boolean;
  statusCode: number;
  paid: boolean;
  saved: boolean;
  alreadySaved?: boolean;
  orderNumber?: string;
  paymentStatus: string;
  payUrl?: string | null;
  tolovgoConfigured: boolean;
  bonusCoins: number | null;
  order?: typeof orders.$inferSelect | null;
  verificationMode?: string;
  error?: string;
}

/**
 * Verifies TolovGo payment status + authoritative amount server-to-server, validates HMAC integrity seal
 * on staged checkout_sessions, atomically claims promo/bonus/stock, and commits the paid order to `orders`.
 * Unpaid sessions are NEVER saved into `orders`.
 */
export async function verifyAndFinalizeTolovGoPayment(params: {
  orderNumber?: string | null;
  tolovgoOrderId?: string | null;
  userId?: number | null;
  verificationSource?: string;
  publicOrigin?: string | null;
}): Promise<VerifyTolovGoResult> {
  await ensureDatabaseReady();
  const db = getDb();
  const tolovgoReady = await isTolovGoConfiguredAsync();

  const rawTolovgoId = String(params.tolovgoOrderId || "").trim();
  const rawOrderParam = String(params.orderNumber || "").trim();
  const normalizedOrderNum = rawOrderParam
    ? rawOrderParam.startsWith("#")
      ? rawOrderParam.toUpperCase()
      : `#${rawOrderParam.toUpperCase()}`
    : "";

  const fetchUserBonus = async (uid: number): Promise<number | null> => {
    const uRows = await db
      .select({ bonusCoins: users.bonusCoins })
      .from(users)
      .where(eq(users.id, uid))
      .limit(1);
    return uRows[0]?.bonusCoins ?? null;
  };

  // 1) Check if an order already exists in `orders` (either already finalized from session or legacy pre-upgrade order)
  let existingOrder: typeof orders.$inferSelect | undefined;
  if (rawTolovgoId) {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.tolovgoOrderId, rawTolovgoId))
      .limit(1);
    existingOrder = rows[0];
  }
  if (!existingOrder && normalizedOrderNum) {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, normalizedOrderNum))
      .limit(1);
    existingOrder = rows[0];
  }

  if (existingOrder) {
    if (params.userId && existingOrder.userId !== params.userId) {
      return {
        ok: false,
        statusCode: 404,
        paid: false,
        saved: false,
        paymentStatus: "unknown",
        tolovgoConfigured: tolovgoReady,
        bonusCoins: null,
        error: "Buyurtma topilmadi.",
      };
    }
    if (existingOrder.status === "cancelled" || existingOrder.paymentStatus === "refunded") {
      return {
        ok: false,
        statusCode: 400,
        paid: false,
        saved: true,
        orderNumber: existingOrder.orderNumber,
        paymentStatus: existingOrder.paymentStatus,
        payUrl: existingOrder.tolovgoPayUrl,
        tolovgoConfigured: tolovgoReady,
        bonusCoins: await fetchUserBonus(existingOrder.userId),
        order: existingOrder,
        error: "Buyurtma bekor qilingan.",
      };
    }
    if (existingOrder.paymentStatus === "paid") {
      const rewardRes = await awardOrderCompletionRewards(existingOrder.id);
      const bonusCoins =
        rewardRes.bonusCoins !== null ? rewardRes.bonusCoins : await fetchUserBonus(existingOrder.userId);
      return {
        ok: true,
        statusCode: 200,
        paid: true,
        saved: true,
        alreadySaved: true,
        orderNumber: existingOrder.orderNumber,
        paymentStatus: "paid",
        payUrl: existingOrder.tolovgoPayUrl,
        tolovgoConfigured: tolovgoReady,
        bonusCoins,
        order: existingOrder,
        verificationMode: params.verificationSource,
      };
    }

    // Legacy pending order row verification
    if (!existingOrder.tolovgoOrderId) {
      return {
        ok: false,
        statusCode: 400,
        paid: false,
        saved: true,
        orderNumber: existingOrder.orderNumber,
        paymentStatus: existingOrder.paymentStatus,
        payUrl: existingOrder.tolovgoPayUrl,
        tolovgoConfigured: tolovgoReady,
        bonusCoins: await fetchUserBonus(existingOrder.userId),
        order: existingOrder,
        error: "TolovGo invoice ID biriktirilmagan.",
      };
    }
    if (rawTolovgoId && rawTolovgoId !== String(existingOrder.tolovgoOrderId)) {
      await db.insert(auditLogs).values({
        actor: "Security",
        action: "payment_id_mismatch",
        entityType: "orders",
        entityId: String(existingOrder.id),
        details: `${existingOrder.orderNumber}: kelgan order_id (${rawTolovgoId}) kutilgan (${existingOrder.tolovgoOrderId}) bilan mos emas`,
      });
      return {
        ok: false,
        statusCode: 403,
        paid: false,
        saved: true,
        orderNumber: existingOrder.orderNumber,
        paymentStatus: existingOrder.paymentStatus,
        tolovgoConfigured: tolovgoReady,
        bonusCoins: null,
        error: "To'lov invoice ID mos kelmadi.",
      };
    }

    if (tolovgoReady) {
      const verified = await checkTolovGoPaymentStatus(existingOrder.tolovgoOrderId);
      if (verified.ok && verified.paid) {
        const expectedAmount = Math.round(Number(existingOrder.totalAmount || 0));
        const verifiedAmount = verified.amount != null ? Math.round(Number(verified.amount)) : null;
        if (verifiedAmount === null || !Number.isFinite(verifiedAmount) || verifiedAmount < expectedAmount) {
          await db.insert(auditLogs).values({
            actor: "Security",
            action: "payment_amount_mismatch",
            entityType: "orders",
            entityId: String(existingOrder.id),
            details: `${existingOrder.orderNumber}: TolovGo summasi (${verifiedAmount ?? "null"} so'm) buyurtma summasidan (${expectedAmount} so'm) kam!`,
          });
          return {
            ok: false,
            statusCode: 400,
            paid: false,
            saved: true,
            orderNumber: existingOrder.orderNumber,
            paymentStatus: existingOrder.paymentStatus,
            tolovgoConfigured: tolovgoReady,
            bonusCoins: null,
            error: "To'lov summasi buyurtma summasiga mos kelmadi.",
          };
        }

        const transitioned = await db
          .update(orders)
          .set({ paymentStatus: "paid", updatedAt: new Date() })
          .where(and(eq(orders.id, existingOrder.id), ne(orders.paymentStatus, "paid")))
          .returning();
        const finalOrd = transitioned[0] || existingOrder;
        const rewardRes = await awardOrderCompletionRewards(finalOrd.id);
        if (transitioned[0]) {
          await db.insert(auditLogs).values({
            actor: "TolovGo",
            action: "payment_verified",
            entityType: "orders",
            entityId: String(finalOrd.id),
            details: `${finalOrd.orderNumber} to'lovi TolovGo orqali tasdiqlandi (${verifiedAmount.toLocaleString()} so'm · ${params.verificationSource || "verify"})`,
          });
        }
        return {
          ok: true,
          statusCode: 200,
          paid: true,
          saved: true,
          orderNumber: finalOrd.orderNumber,
          paymentStatus: "paid",
          payUrl: finalOrd.tolovgoPayUrl,
          tolovgoConfigured: tolovgoReady,
          bonusCoins: rewardRes.bonusCoins ?? (await fetchUserBonus(finalOrd.userId)),
          order: finalOrd,
          verificationMode: params.verificationSource,
        };
      }
    }

    return {
      ok: true,
      statusCode: 200,
      paid: false,
      saved: true,
      orderNumber: existingOrder.orderNumber,
      paymentStatus: existingOrder.paymentStatus,
      payUrl: existingOrder.tolovgoPayUrl,
      tolovgoConfigured: tolovgoReady,
      bonusCoins: await fetchUserBonus(existingOrder.userId),
      order: existingOrder,
    };
  }

  // 2) Lookup staged payment-first session in `checkout_sessions`
  let session: typeof checkoutSessions.$inferSelect | undefined;
  if (rawTolovgoId) {
    const sRows = await db
      .select()
      .from(checkoutSessions)
      .where(eq(checkoutSessions.tolovgoOrderId, rawTolovgoId))
      .limit(1);
    session = sRows[0];
  }
  if (!session && normalizedOrderNum) {
    const sRows = await db
      .select()
      .from(checkoutSessions)
      .where(eq(checkoutSessions.orderNumber, normalizedOrderNum))
      .limit(1);
    session = sRows[0];
  }

  if (!session) {
    return {
      ok: false,
      statusCode: 404,
      paid: false,
      saved: false,
      paymentStatus: "not_found",
      tolovgoConfigured: tolovgoReady,
      bonusCoins: null,
      error: "To'lov sessiyasi yoki buyurtma topilmadi.",
    };
  }

  if (params.userId && session.userId !== params.userId) {
    return {
      ok: false,
      statusCode: 404,
      paid: false,
      saved: false,
      paymentStatus: "not_found",
      tolovgoConfigured: tolovgoReady,
      bonusCoins: null,
      error: "To'lov sessiyasi topilmadi.",
    };
  }

  if (rawTolovgoId && rawTolovgoId !== String(session.tolovgoOrderId)) {
    await db.insert(auditLogs).values({
      actor: "Security",
      action: "payment_id_mismatch",
      entityType: "checkout_sessions",
      entityId: session.orderNumber,
      details: `${session.orderNumber}: kelgan order_id (${rawTolovgoId}) kutilgan (${session.tolovgoOrderId}) bilan mos emas`,
    });
    return {
      ok: false,
      statusCode: 403,
      paid: false,
      saved: false,
      orderNumber: session.orderNumber,
      paymentStatus: session.status,
      tolovgoConfigured: tolovgoReady,
      bonusCoins: null,
      error: "To'lov invoice ID mos kelmadi.",
    };
  }

  // Verify HMAC integrity seal so session pricing/items cannot be tampered with
  const expectedPayload = buildCheckoutIntegrityPayload({
    orderNumber: session.orderNumber,
    userId: session.userId,
    restaurantId: session.restaurantId ?? null,
    subtotalAmount: session.subtotalAmount,
    deliveryFee: session.deliveryFee,
    serviceFee: session.serviceFee,
    bonusUsed: session.bonusUsed,
    promoCode: session.promoCode ?? null,
    promoDiscount: session.promoDiscount,
    totalAmount: session.totalAmount,
    tolovgoOrderId: session.tolovgoOrderId,
    itemsJson: Array.isArray(session.itemsJson) ? session.itemsJson : [],
    birthdayExtrasJson: Array.isArray(session.birthdayExtrasJson) ? session.birthdayExtrasJson : [],
    birthdayExtrasTotal: session.birthdayExtrasTotal,
  });

  if (!verifyInternalHmac(expectedPayload, session.integritySig)) {
    await db.insert(auditLogs).values({
      actor: "Security",
      action: "checkout_session_tampered",
      entityType: "checkout_sessions",
      entityId: session.orderNumber,
      details: `${session.orderNumber}: checkout_sessions HMAC imzosi mos kelmadi!`,
    });
    return {
      ok: false,
      statusCode: 403,
      paid: false,
      saved: false,
      orderNumber: session.orderNumber,
      paymentStatus: "rejected",
      tolovgoConfigured: tolovgoReady,
      bonusCoins: null,
      error: "To'lov sessiyasi xavfsizlik tekshiruvidan o'tmadi.",
    };
  }

  // If already completed, fetch and return the committed order idempotently
  if (session.status === "completed" && session.committedOrderId) {
    const committedRows = await db
      .select()
      .from(orders)
      .where(eq(orders.id, session.committedOrderId))
      .limit(1);
    const committed = committedRows[0] || null;
    if (committed) {
      const rewardRes = await awardOrderCompletionRewards(committed.id);
      return {
        ok: true,
        statusCode: 200,
        paid: true,
        saved: true,
        alreadySaved: true,
        orderNumber: committed.orderNumber,
        paymentStatus: "paid",
        payUrl: committed.tolovgoPayUrl,
        tolovgoConfigured: tolovgoReady,
        bonusCoins: rewardRes.bonusCoins ?? (await fetchUserBonus(committed.userId)),
        order: committed,
        verificationMode: params.verificationSource,
      };
    }
  }

  if (session.status === "processing") {
    await new Promise((r) => setTimeout(r, 350));
    const recheck = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, session.orderNumber))
      .limit(1);
    if (recheck[0]) {
      const rewardRes = await awardOrderCompletionRewards(recheck[0].id);
      return {
        ok: true,
        statusCode: 200,
        paid: true,
        saved: true,
        alreadySaved: true,
        orderNumber: recheck[0].orderNumber,
        paymentStatus: "paid",
        payUrl: recheck[0].tolovgoPayUrl,
        tolovgoConfigured: tolovgoReady,
        bonusCoins: rewardRes.bonusCoins ?? (await fetchUserBonus(recheck[0].userId)),
        order: recheck[0],
        verificationMode: params.verificationSource,
      };
    }
  }

  if (!tolovgoReady) {
    return {
      ok: false,
      statusCode: 503,
      paid: false,
      saved: false,
      orderNumber: session.orderNumber,
      paymentStatus: session.status,
      payUrl: session.tolovgoPayUrl,
      tolovgoConfigured: false,
      bonusCoins: await fetchUserBonus(session.userId),
      error: "TolovGo API kaliti sozlanmagan.",
    };
  }

  // Server-to-server confirmation directly with TolovGo API
  const verified = await checkTolovGoPaymentStatus(session.tolovgoOrderId);
  if (!verified.ok || !verified.paid) {
    const expired = new Date(session.expiresAt) < new Date();
    if (expired && session.status === "awaiting_payment") {
      await db
        .update(checkoutSessions)
        .set({ status: "expired", updatedAt: new Date() })
        .where(and(eq(checkoutSessions.id, session.id), eq(checkoutSessions.status, "awaiting_payment")));
    }
    return {
      ok: true,
      statusCode: 200,
      paid: false,
      saved: false,
      orderNumber: session.orderNumber,
      paymentStatus: expired ? "expired" : "awaiting_payment",
      payUrl: expired ? null : session.tolovgoPayUrl,
      tolovgoConfigured: tolovgoReady,
      bonusCoins: await fetchUserBonus(session.userId),
    };
  }

  // Exact amount verification (hacker cannot pay less than authoritative DB total)
  const expectedAmount = Math.round(Number(session.totalAmount || 0));
  const verifiedAmount = verified.amount != null ? Math.round(Number(verified.amount)) : null;
  if (verifiedAmount === null || !Number.isFinite(verifiedAmount) || verifiedAmount < expectedAmount) {
    await db.insert(auditLogs).values({
      actor: "Security",
      action: "payment_amount_mismatch",
      entityType: "checkout_sessions",
      entityId: session.orderNumber,
      details: `${session.orderNumber}: TolovGo summasi (${verifiedAmount ?? "null"} so'm) buyurtma summasidan (${expectedAmount} so'm) kam! Buyurtma saqlanmadi.`,
    });
    return {
      ok: false,
      statusCode: 400,
      paid: false,
      saved: false,
      orderNumber: session.orderNumber,
      paymentStatus: "amount_mismatch",
      tolovgoConfigured: tolovgoReady,
      bonusCoins: await fetchUserBonus(session.userId),
      error: "To'lov summasi buyurtma summasiga mos kelmadi.",
    };
  }

  // Atomically acquire lock to commit paid order exactly once
  const claimedLocks = await db
    .update(checkoutSessions)
    .set({ status: "processing", updatedAt: new Date() })
    .where(and(eq(checkoutSessions.id, session.id), eq(checkoutSessions.status, "awaiting_payment")))
    .returning();

  if (!claimedLocks.length) {
    // Lost race to concurrent webhook/poll — fetch committed order
    await new Promise((r) => setTimeout(r, 300));
    const recheck = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, session.orderNumber))
      .limit(1);
    if (recheck[0]) {
      const rewardRes = await awardOrderCompletionRewards(recheck[0].id);
      return {
        ok: true,
        statusCode: 200,
        paid: true,
        saved: true,
        alreadySaved: true,
        orderNumber: recheck[0].orderNumber,
        paymentStatus: "paid",
        payUrl: recheck[0].tolovgoPayUrl,
        tolovgoConfigured: tolovgoReady,
        bonusCoins: rewardRes.bonusCoins ?? (await fetchUserBonus(recheck[0].userId)),
        order: recheck[0],
        verificationMode: params.verificationSource,
      };
    }
    return {
      ok: false,
      statusCode: 409,
      paid: false,
      saved: false,
      orderNumber: session.orderNumber,
      paymentStatus: session.status,
      tolovgoConfigured: tolovgoReady,
      bonusCoins: await fetchUserBonus(session.userId),
      error: "Buyurtma hozir yakunlanmoqda, birozdan so'ng qayta tekshiring.",
    };
  }

  const claimedProducts: Array<{ id: number; qty: number }> = [];
  const claimedAiCakeIds: number[] = [];
  let claimedPromo: { promoId: number; redemptionId: number } | null = null;
  let deductedBonus = 0;
  let securityRejected = false;

  const rollbackSessionClaims = async () => {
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
        .where(eq(users.id, session.userId))
        .catch(() => {});
    }
    if (!securityRejected) {
      await db
        .update(checkoutSessions)
        .set({ status: "awaiting_payment", updatedAt: new Date() })
        .where(eq(checkoutSessions.id, session.id))
        .catch(() => {});
    }
  };

  try {
    const uRows = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    const user = uRows[0];
    if (!user) {
      throw Object.assign(new Error("Foydalanuvchi topilmadi."), { statusCode: 404 });
    }

    // Double-spend guard for promo code
    if (session.promoCode) {
      const pRows = await db
        .select()
        .from(promoCodes)
        .where(and(eq(promoCodes.code, session.promoCode), eq(promoCodes.isActive, true)))
        .limit(1);
      if (!pRows.length) {
        securityRejected = true;
        await db
          .update(checkoutSessions)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(checkoutSessions.id, session.id));
        throw Object.assign(new Error("Promokod endi faol emas."), { statusCode: 409 });
      }
      const redemptionRows = await db
        .insert(promoRedemptions)
        .values({ promoId: pRows[0].id, userId: session.userId })
        .onConflictDoNothing()
        .returning({ id: promoRedemptions.id });
      if (!redemptionRows.length) {
        securityRejected = true;
        await db
          .update(checkoutSessions)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(checkoutSessions.id, session.id));
        await db.insert(auditLogs).values({
          actor: "Security",
          action: "promo_double_spend_blocked",
          entityType: "checkout_sessions",
          entityId: session.orderNumber,
          details: `${session.orderNumber}: bir promokodni parallel sessiyada ikki marta ishlatish urinishi bloklandi.`,
        });
        throw Object.assign(new Error("Siz bu promokoddan allaqachon foydalangansiz."), {
          statusCode: 409,
        });
      }
      const incremented = await db
        .update(promoCodes)
        .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
        .where(and(eq(promoCodes.id, pRows[0].id), sql`${promoCodes.usedCount} < ${promoCodes.maxUses}`))
        .returning({ id: promoCodes.id });
      if (!incremented.length) {
        await db.delete(promoRedemptions).where(eq(promoRedemptions.id, redemptionRows[0].id));
        securityRejected = true;
        await db
          .update(checkoutSessions)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(checkoutSessions.id, session.id));
        throw Object.assign(new Error("Promokod limiti tugagan."), { statusCode: 409 });
      }
      claimedPromo = { promoId: pRows[0].id, redemptionId: redemptionRows[0].id };
    }

    // Double-spend guard for bonusCoins
    let authoritativeBonus = Number(user.bonusCoins || 0);
    if (session.bonusUsed > 0) {
      const deductedUser = await db
        .update(users)
        .set({
          bonusCoins: sql`${users.bonusCoins} - ${session.bonusUsed}`,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, session.userId), sql`${users.bonusCoins} >= ${session.bonusUsed}`))
        .returning({ bonusCoins: users.bonusCoins });
      if (!deductedUser.length) {
        securityRejected = true;
        await db
          .update(checkoutSessions)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(checkoutSessions.id, session.id));
        await db.insert(auditLogs).values({
          actor: "Security",
          action: "bonus_double_spend_blocked",
          entityType: "checkout_sessions",
          entityId: session.orderNumber,
          details: `${session.orderNumber}: bonus tangalarni parallel sessiyada ikki marta sarflash urinishi bloklandi.`,
        });
        throw Object.assign(new Error("Bonus balansingiz yetarli emas."), { statusCode: 409 });
      }
      deductedBonus = session.bonusUsed;
      authoritativeBonus = deductedUser[0].bonusCoins;
    }

    // Claim product stock & AI cakes
    const itemsList = Array.isArray(session.itemsJson) ? session.itemsJson : [];
    const stockNotes: string[] = [];
    for (const item of itemsList) {
      if (item.productId) {
        const dec = await db
          .update(products)
          .set({
            salesCount: sql`${products.salesCount} + ${item.quantity}`,
            stock: sql`GREATEST(0, ${products.stock} - ${item.quantity})`,
          })
          .where(eq(products.id, item.productId))
          .returning({ id: products.id, stock: products.stock });
        if (dec.length) {
          claimedProducts.push({ id: item.productId, qty: item.quantity });
          if (dec[0].stock === 0) {
            stockNotes.push(`${item.name} ombori 0 ga tushdi`);
          }
        }
      }
      if (item.aiCakeId) {
        const claimedCake = await db
          .update(aiCakes)
          .set({ quoteStatus: "ordered", status: "ordered" })
          .where(and(eq(aiCakes.id, item.aiCakeId), eq(aiCakes.userId, session.userId)))
          .returning({ id: aiCakes.id });
        if (claimedCake.length) {
          claimedAiCakeIds.push(item.aiCakeId);
        }
      }
    }

    // Commit paid order into `orders` ONLY NOW after payment confirmation!
    const createdRows = await db
      .insert(orders)
      .values({
        orderNumber: session.orderNumber,
        userId: session.userId,
        restaurantId: session.restaurantId ?? null,
        itemsJson: itemsList,
        subtotalAmount: session.subtotalAmount,
        deliverySpeed: session.deliverySpeed,
        deliveryFee: session.deliveryFee,
        scheduledDeliveryAt: session.scheduledDeliveryAt ?? null,
        pickupBonusAwarded: session.pickupBonusAwarded,
        cashbackAwarded: session.cashbackAwarded,
        rewardsCredited: false,
        serviceFee: session.serviceFee,
        bonusUsed: session.bonusUsed,
        promoCode: session.promoCode ?? null,
        promoDiscount: session.promoDiscount,
        totalAmount: session.totalAmount,
        status: "pending",
        paymentMethod: "TolovGo",
        paymentStatus: "paid",
        tolovgoOrderId: session.tolovgoOrderId,
        tolovgoPayUrl: session.tolovgoPayUrl,
        cakeInscription: session.cakeInscription ?? null,
        birthdayExtrasJson: Array.isArray(session.birthdayExtrasJson)
          ? session.birthdayExtrasJson
          : [],
        birthdayExtrasTotal: session.birthdayExtrasTotal,
        deliveryAddress: session.deliveryAddress,
        deliveryLatitude: session.deliveryLatitude ?? null,
        deliveryLongitude: session.deliveryLongitude ?? null,
        phone: session.phone ?? null,
        customerNote: session.customerNote ?? null,
        adminNote: stockNotes.length ? `Eslatma: ${stockNotes.join("; ")}` : null,
        attachmentsJson: Array.isArray(session.attachmentsJson) ? session.attachmentsJson : [],
        telegramNotified: false,
      })
      .returning();

    const createdOrder = createdRows[0];

    await db
      .update(checkoutSessions)
      .set({
        status: "completed",
        committedOrderId: createdOrder.id,
        updatedAt: new Date(),
      })
      .where(eq(checkoutSessions.id, session.id));

    await db.delete(cartItems).where(eq(cartItems.userId, session.userId));
    const userSessionLocUpdate: Record<string, unknown> = {
      phone: session.phone || user.phone,
      address: session.deliverySpeed === "pickup" ? user.address : session.deliveryAddress,
      updatedAt: new Date(),
    };
    if (
      session.deliverySpeed !== "pickup" &&
      isValidLatLng(session.deliveryLatitude, session.deliveryLongitude)
    ) {
      userSessionLocUpdate.latitude = Number(session.deliveryLatitude);
      userSessionLocUpdate.longitude = Number(session.deliveryLongitude);
      userSessionLocUpdate.locationUpdatedAt = new Date();
    }
    await db
      .update(users)
      .set(userSessionLocUpdate)
      .where(eq(users.id, session.userId));

    const rewardRes = await awardOrderCompletionRewards(createdOrder.id);
    const finalBonus =
      rewardRes.bonusCoins !== null ? rewardRes.bonusCoins : authoritativeBonus;

    await db.insert(auditLogs).values({
      actor: "TolovGo",
      action: "order_paid_and_created",
      entityType: "orders",
      entityId: String(createdOrder.id),
      details: `${createdOrder.orderNumber} to'lovi tasdiqlandi (${verifiedAmount.toLocaleString()} so'm · ${params.verificationSource || "verify"}) va buyurtma saqlandi.`,
    });

    if (session.notifyTelegram) {
      await dispatchOrderConfirmationNotifications({
        order: createdOrder,
        user,
        publicOrigin: params.publicOrigin || null,
      });
    }

    return {
      ok: true,
      statusCode: 200,
      paid: true,
      saved: true,
      orderNumber: createdOrder.orderNumber,
      paymentStatus: "paid",
      payUrl: createdOrder.tolovgoPayUrl,
      tolovgoConfigured: tolovgoReady,
      bonusCoins: finalBonus,
      order: createdOrder,
      verificationMode: params.verificationSource,
    };
  } catch (err: any) {
    await rollbackSessionClaims();
    const statusCode = Number(err?.statusCode || 500);
    return {
      ok: false,
      statusCode,
      paid: false,
      saved: false,
      orderNumber: session.orderNumber,
      paymentStatus: securityRejected ? "failed" : "awaiting_payment",
      tolovgoConfigured: tolovgoReady,
      bonusCoins: await fetchUserBonus(session.userId),
      error: err?.message || "Buyurtmani saqlashda xatolik yuz berdi.",
    };
  }
}

export async function createOrRefreshTolovGoLinkForOrder(params: {
  orderIdOrNumber: string | number;
  userId: number;
  publicOrigin?: string | null;
}): Promise<{
  ok: boolean;
  statusCode: number;
  orderNumber?: string;
  tolovgoOrderId?: string | null;
  payUrl?: string | null;
  tolovgoConfigured?: boolean;
  error?: string;
}> {
  await ensureDatabaseReady();
  const db = getDb();

  const globalSettings = await getCanonicalStoreSettings(db);
  if (globalSettings?.platformPaused) {
    return {
      ok: false,
      statusCode: 503,
      tolovgoConfigured: false,
      error:
        globalSettings.platformPauseMessage ||
        "Platforma faoliyati vaqtincha to'xtatilgan. Onlayn to'lovlar yopilgan.",
    };
  }

  const rawRef = String(params.orderIdOrNumber || "").trim();
  if (!rawRef) {
    return { ok: false, statusCode: 400, error: "Buyurtma raqami yoki ID ko'rsatilmagan." };
  }

  let orderRow: typeof orders.$inferSelect | undefined;
  if (/^\d+$/.test(rawRef)) {
    const rows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, Number(rawRef)), eq(orders.userId, params.userId)))
      .limit(1);
    orderRow = rows[0];
  } else {
    const normalized = rawRef.startsWith("#") ? rawRef : `#${rawRef}`;
    const rows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.orderNumber, normalized), eq(orders.userId, params.userId)))
      .limit(1);
    orderRow = rows[0];

    if (!orderRow) {
      const sRows = await db
        .select()
        .from(checkoutSessions)
        .where(
          and(
            eq(checkoutSessions.orderNumber, normalized),
            eq(checkoutSessions.userId, params.userId)
          )
        )
        .limit(1);
      if (sRows[0] && sRows[0].status === "awaiting_payment") {
        return {
          ok: true,
          statusCode: 200,
          orderNumber: sRows[0].orderNumber,
          tolovgoOrderId: sRows[0].tolovgoOrderId,
          payUrl: sRows[0].tolovgoPayUrl,
          tolovgoConfigured: await isTolovGoConfiguredAsync(),
        };
      }
    }
  }

  if (!orderRow) {
    return { ok: false, statusCode: 404, error: "Buyurtma topilmadi." };
  }
  if (orderRow.status === "cancelled" || orderRow.paymentStatus === "refunded") {
    return { ok: false, statusCode: 400, error: "Bekor qilingan buyurtma uchun to'lov havolasi yaratilmaydi." };
  }
  if (orderRow.paymentStatus === "paid") {
    return {
      ok: true,
      statusCode: 200,
      orderNumber: orderRow.orderNumber,
      tolovgoOrderId: orderRow.tolovgoOrderId,
      payUrl: orderRow.tolovgoPayUrl,
      tolovgoConfigured: await isTolovGoConfiguredAsync(),
    };
  }
  if (orderRow.tolovgoPayUrl && orderRow.tolovgoOrderId) {
    return {
      ok: true,
      statusCode: 200,
      orderNumber: orderRow.orderNumber,
      tolovgoOrderId: orderRow.tolovgoOrderId,
      payUrl: orderRow.tolovgoPayUrl,
      tolovgoConfigured: await isTolovGoConfiguredAsync(),
    };
  }

  const origin = (params.publicOrigin || process.env.APP_URL || "").replace(/\/$/, "");
  if (!origin) {
    return { ok: false, statusCode: 400, error: "Server manzili (origin) aniqlanmadi." };
  }
  const cleanOrderCode = orderRow.orderNumber.replace(/^#/, "");
  const callbackUrl = `${origin}/api/payments/tolovgo/callback?order=${encodeURIComponent(orderRow.orderNumber)}`;
  const returnUrl = `${origin}/?paid=${encodeURIComponent(cleanOrderCode)}`;

  const tolovgoRes = await createTolovGoPayment({
    amountUzs: Number(orderRow.totalAmount || 0),
    orderNumber: orderRow.orderNumber,
    note: `SweetMarket ${orderRow.orderNumber}`,
    callbackUrl,
    returnUrl,
  });

  if (!tolovgoRes.ok || !tolovgoRes.payUrl) {
    return {
      ok: false,
      statusCode: tolovgoRes.configured ? 502 : 400,
      tolovgoConfigured: tolovgoRes.configured,
      error: tolovgoRes.error || "TolovGo havolasini yaratib bo'lmadi.",
    };
  }

  await db
    .update(orders)
    .set({
      tolovgoOrderId: tolovgoRes.tolovgoOrderId,
      tolovgoPayUrl: tolovgoRes.payUrl,
      paymentMethod: "TolovGo",
      updatedAt: new Date(),
    })
    .where(eq(orders.id, orderRow.id));

  return {
    ok: true,
    statusCode: 200,
    orderNumber: orderRow.orderNumber,
    tolovgoOrderId: tolovgoRes.tolovgoOrderId,
    payUrl: tolovgoRes.payUrl,
    tolovgoConfigured: true,
  };
}

/**
 * Atomic, owner-verified order cancellation for unpaid pending orders.
 * Enforces user ownership and non-paid status inside the SQL UPDATE WHERE clause,
 * refunds bonus coins, restores product stock & quoted AI cake state, and logs to audit_logs.
 */
export async function cancelUnpaidOrderForUser(params: {
  orderId: number;
  userId: number;
  actorLabel?: string;
}): Promise<
  | {
      ok: true;
      statusCode: 200;
      order: typeof orders.$inferSelect;
      bonusCoins: number | null;
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    }
> {
  if (!Number.isInteger(params.orderId) || params.orderId <= 0) {
    return { ok: false, statusCode: 400, error: "Yaroqsiz buyurtma ID." };
  }

  await ensureDatabaseReady();
  const db = getDb();

  const oRows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, params.orderId), eq(orders.userId, params.userId)))
    .limit(1);

  if (!oRows.length) {
    return { ok: false, statusCode: 404, error: "Buyurtma topilmadi." };
  }
  const ord = oRows[0];
  if (ord.paymentStatus === "paid") {
    return {
      ok: false,
      statusCode: 409,
      error: "Onlayn to'langan buyurtmani bekor qilish va qaytarish uchun operatorga murojaat qiling.",
    };
  }
  if (ord.status !== "pending") {
    return {
      ok: false,
      statusCode: 409,
      error: "Buyurtma allaqachon tayyorlanishga o'tgan yoki yakunlangan. Bekor qilish uchun admin bilan bog'laning.",
    };
  }

  const updatedRows = await db
    .update(orders)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(
      and(
        eq(orders.id, params.orderId),
        eq(orders.userId, params.userId),
        eq(orders.status, "pending"),
        ne(orders.paymentStatus, "paid")
      )
    )
    .returning();

  if (!updatedRows.length) {
    return { ok: false, statusCode: 409, error: "Buyurtma holati o'zgarib ulgurgan." };
  }
  const updated = updatedRows[0];

  let newBonusCoins: number | null = null;
  const refundBonus = Math.max(0, Number(ord.bonusUsed || 0));
  if (refundBonus > 0) {
    const uUpdated = await db
      .update(users)
      .set({
        bonusCoins: sql`${users.bonusCoins} + ${refundBonus}`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, params.userId))
      .returning({ bonusCoins: users.bonusCoins });
    newBonusCoins = uUpdated[0]?.bonusCoins ?? null;
  } else {
    const uRows = await db
      .select({ bonusCoins: users.bonusCoins })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);
    newBonusCoins = uRows[0]?.bonusCoins ?? null;
  }

  const items = Array.isArray(ord.itemsJson) ? ord.itemsJson : [];
  for (const it of items) {
    if (it.productId && Number(it.quantity || 0) > 0) {
      const qty = Math.max(1, Math.min(50, Math.round(Number(it.quantity || 1))));
      await db
        .update(products)
        .set({
          stock: sql`${products.stock} + ${qty}`,
          salesCount: sql`GREATEST(0, ${products.salesCount} - ${qty})`,
        })
        .where(eq(products.id, it.productId))
        .catch(() => {});
    }
    if (it.aiCakeId) {
      await db
        .update(aiCakes)
        .set({ quoteStatus: "quoted", status: "quoted" })
        .where(
          and(
            eq(aiCakes.id, it.aiCakeId),
            eq(aiCakes.userId, params.userId),
            eq(aiCakes.quoteStatus, "ordered")
          )
        )
        .catch(() => {});
    }
  }

  if (ord.promoCode) {
    const pRows = await db
      .select({ id: promoCodes.id })
      .from(promoCodes)
      .where(eq(promoCodes.code, ord.promoCode))
      .limit(1);
    if (pRows[0]) {
      const deletedRedemption = await db
        .delete(promoRedemptions)
        .where(
          and(eq(promoRedemptions.promoId, pRows[0].id), eq(promoRedemptions.userId, params.userId))
        )
        .returning({ id: promoRedemptions.id });
      if (deletedRedemption.length > 0) {
        await db
          .update(promoCodes)
          .set({ usedCount: sql`GREATEST(0, ${promoCodes.usedCount} - 1)` })
          .where(eq(promoCodes.id, pRows[0].id))
          .catch(() => {});
      }
    }
  }

  await db.insert(auditLogs).values({
    actor: params.actorLabel || `Mijoz #${params.userId}`,
    action: "customer_order_cancelled",
    entityType: "orders",
    entityId: String(params.orderId),
    details: `${ord.orderNumber} bekor qilindi${refundBonus > 0 ? ` (+${refundBonus.toLocaleString()} so'm bonus qaytarildi)` : ""}`,
  });

  if (isTelegramConfigured()) {
    const adminIds = getEnvAdminTelegramIds();
    const msg = `❌ <b>Mijoz buyurtmani bekor qildi</b>\n\n🧾 Buyurtma: <b>${escapeTelegramHtml(ord.orderNumber)}</b>\n💰 Summa: <b>${Number(ord.totalAmount || 0).toLocaleString()} so'm</b>`;
    for (const aid of adminIds) {
      await sendTelegramMessage(aid, msg).catch(() => {});
    }
    if (ord.restaurantId) {
      const rRows = await db
        .select({ ownerTelegramId: restaurants.ownerTelegramId })
        .from(restaurants)
        .where(eq(restaurants.id, ord.restaurantId))
        .limit(1);
      if (rRows[0]?.ownerTelegramId) {
        await sendTelegramMessage(rRows[0].ownerTelegramId, msg).catch(() => {});
      }
    }
  }

  return {
    ok: true,
    statusCode: 200,
    order: updated,
    bonusCoins: newBonusCoins,
  };
}


