import crypto from "crypto";
import { and, eq, sql } from "drizzle-orm";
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

export async function validatePromoPreview(params: {
  code: string;
  userId: number;
  subtotalAmount: number;
}) {
  const cleanCode = params.code.trim().toUpperCase();
  if (!cleanCode) return { valid: false as const, error: "Promokod kiriting." };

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
  if (params.subtotalAmount < p.minOrderAmount) {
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

  const discount =
    p.discountType === "percent"
      ? Math.round((params.subtotalAmount * p.value) / 100)
      : Math.min(params.subtotalAmount, p.value);

  return {
    valid: true as const,
    promo: p,
    discount,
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
  const aiCakeMap = new Map(userAiCakeRows.map((c) => [c.id, c]));
  const cartByTitleMap = new Map(
    userCartRows.filter((c) => c.customTitle).map((c) => [String(c.customTitle), c])
  );

  const sanitizedItems: {
    productId: number | null;
    aiCakeId: number | null;
    restaurantId: number | null;
    name: string;
    quantity: number;
    unitPrice: number;
    image?: string;
  }[] = [];

  for (const it of itemsInput.slice(0, 30)) {
    const prodId = it?.productId ? Number(it.productId) : null;
    const aiCakeId = it?.aiCakeId ? Number(it.aiCakeId) : null;
    const qty = Math.max(1, Math.min(50, Math.floor(Number(it?.quantity || 1))));
    const reqName = String(it?.name || "").trim().slice(0, 120);

    if (prodId && productMap.has(prodId)) {
      const officialProd = productMap.get(prodId)!;
      sanitizedItems.push({
        productId: officialProd.id,
        aiCakeId: null,
        restaurantId: officialProd.restaurantId ?? null,
        name: officialProd.name,
        quantity: qty,
        unitPrice: Number(officialProd.price),
        image: officialProd.imageUrl,
      });
    } else if (aiCakeId && aiCakeMap.has(aiCakeId)) {
      const cake = aiCakeMap.get(aiCakeId)!;
      if (
        cake.quoteStatus !== "quoted" ||
        !cake.ownerQuotedPrice ||
        Number(cake.ownerQuotedPrice) <= 0
      ) {
        throw Object.assign(
          new Error(`AI tort (#${cake.id}) uchun restoran egasi narxi hali tasdiqlanmagan.`),
          { statusCode: 400 }
        );
      }
      sanitizedItems.push({
        productId: null,
        aiCakeId: cake.id,
        restaurantId: cake.matchedRestaurantId || null,
        name: `AI Tort: ${cake.flavor} (${cake.size})`,
        quantity: qty,
        unitPrice: Number(cake.ownerQuotedPrice),
        image: cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      });
    } else if (reqName && cartByTitleMap.has(reqName)) {
      const verifiedCartRow = cartByTitleMap.get(reqName)!;
      if (verifiedCartRow.aiCakeId && aiCakeMap.has(verifiedCartRow.aiCakeId)) {
        const linkedCake = aiCakeMap.get(verifiedCartRow.aiCakeId)!;
        if (
          linkedCake.quoteStatus !== "quoted" ||
          !linkedCake.ownerQuotedPrice ||
          Number(linkedCake.ownerQuotedPrice) <= 0
        ) {
          throw Object.assign(
            new Error("AI tort narxi hali restoran egasi tomonidan tasdiqlanmagan."),
            { statusCode: 400 }
          );
        }
        sanitizedItems.push({
          productId: null,
          aiCakeId: linkedCake.id,
          restaurantId: linkedCake.matchedRestaurantId || null,
          name: verifiedCartRow.customTitle || reqName,
          quantity: qty,
          unitPrice: Number(linkedCake.ownerQuotedPrice),
          image: verifiedCartRow.imageUrl || undefined,
        });
      } else {
        sanitizedItems.push({
          productId: verifiedCartRow.productId,
          aiCakeId: null,
          restaurantId: null,
          name: verifiedCartRow.customTitle || reqName,
          quantity: qty,
          unitPrice: Number(verifiedCartRow.unitPrice),
          image: verifiedCartRow.imageUrl || undefined,
        });
      }
    }
  }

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
  const freeThreshold = settings?.freeDeliveryThreshold ?? 200000;
  const cashbackPct = settings?.cashbackPercent ?? 5;
  const pickupBonusSetting = Math.max(0, Number(settings?.pickupBonusAmount ?? 3400));
  const readyMinMinutes = Math.max(15, Math.min(180, Number(settings?.readyCakeMinMinutes ?? 45)));
  const minHoursStd = Math.max(1, Number(settings?.selfDeliveryMinHours ?? 3));
  const maxDaysStd = Math.max(1, Number(settings?.selfDeliveryMaxDays ?? 10));
  const deliverySpeed = normalizeDeliverySpeed(params.deliverySpeed);

  // Determine whether order contains custom AI cakes (longer prep) vs ready-made catalog items (45 min minimum)
  const hasCustomAiCake = sanitizedItems.some((item) => Boolean(item.aiCakeId));
  const effectiveMinLeadMinutes = hasCustomAiCake ? minHoursStd * 60 : readyMinMinutes;

  // Validate scheduled delivery window against Admin's standard (45 min for ready cakes, minHours for custom AI cakes .. maxDays)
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
      const hourMatch = rawSlot.match(/(\d{1,2}):(\d{2})/);
      if (rawDate === todayStr && !isQuickReadySlot && hourMatch) {
        const endHourMatch = rawSlot.match(/[–-]\s*(\d{1,2}):(\d{2})/);
        const checkHour = endHourMatch ? Number(endHourMatch[1]) : Number(hourMatch[1]);
        const checkMin = endHourMatch ? Number(endHourMatch[2]) : Number(hourMatch[2]);
        const selectedUtcMs =
          Date.parse(`${rawDate}T00:00:00Z`) - tashkentOffsetMs + (checkHour * 60 + checkMin) * 60000;
        const requiredLeadMs = hasCustomAiCake
          ? Math.max(1, minHoursStd - 1) * 3600000
          : readyMinMinutes * 60000;
        if (selectedUtcMs < nowMs + requiredLeadMs) {
          throw Object.assign(
            new Error(
              hasCustomAiCake
                ? `Maxsus AI tort yetkazib berish kamida ${minHoursStd} soat oldindan belgilanishi kerak.`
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
        ? `Maxsus (${minHoursStd}–${settings?.selfDeliveryStandardHoursMax ?? 24} soat ichida)`
        : `Tayyor tort (${readyMinMinutes} daqiqadan boshlab)`;
    }
  } else if (deliverySpeed === "pickup") {
    const rawLabel =
      typeof params.scheduledDeliveryAt === "string"
        ? params.scheduledDeliveryAt.trim().slice(0, 100)
        : "";
    const minNote = hasCustomAiCake ? `${minHoursStd} soat` : `${readyMinMinutes} daqiqa`;
    resolvedScheduledDeliveryAt = rawLabel || `O'zim olib ketaman (${minNote}da tayyor)`;
  }

  const itemsSubtotal = sanitizedItems.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );
  const subtotalAmount = itemsSubtotal + extrasSummary.totalAmount;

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
  const bonusUsed = useBonus
    ? Math.min(Math.max(0, user.bonusCoins), Math.floor(subtotalAmount * 0.5))
    : 0;

  let promoCodeApplied: string | null = null;
  let promoDiscount = 0;
  const promoInput =
    typeof params.promoCode === "string" ? params.promoCode.trim().toUpperCase() : "";

  if (promoInput) {
    const promoRows = await db
      .select()
      .from(promoCodes)
      .where(and(eq(promoCodes.code, promoInput), eq(promoCodes.isActive, true)))
      .limit(1);
    if (promoRows.length > 0) {
      const p = promoRows[0];
      const notExpired = !p.expiresAt || new Date(p.expiresAt) > new Date();
      const alreadyRedeemed = await db
        .select()
        .from(promoRedemptions)
        .where(and(eq(promoRedemptions.promoId, p.id), eq(promoRedemptions.userId, userId)))
        .limit(1);

      if (
        notExpired &&
        alreadyRedeemed.length === 0 &&
        p.usedCount < p.maxUses &&
        subtotalAmount >= p.minOrderAmount &&
        (p.discountType === "percent" || p.discountType === "fixed")
      ) {
        const incremented = await db
          .update(promoCodes)
          .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
          .where(
            and(
              eq(promoCodes.id, p.id),
              eq(promoCodes.isActive, true),
              sql`${promoCodes.usedCount} < ${promoCodes.maxUses}`
            )
          )
          .returning();

        if (incremented.length > 0) {
          promoCodeApplied = p.code;
          promoDiscount =
            p.discountType === "percent"
              ? Math.round((subtotalAmount * p.value) / 100)
              : Math.min(subtotalAmount, p.value);
          await db.insert(promoRedemptions).values({ promoId: p.id, userId });
        }
      }
    }
  }

  const discountedSubtotal = Math.max(0, subtotalAmount - bonusUsed - promoDiscount);
  const totalAmount = discountedSubtotal + deliveryFee + serviceFee;

  let authoritativeBonus = user.bonusCoins;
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
    authoritativeBonus = deductedUser[0].bonusCoins;
  }

  const deliveryAddress =
    deliverySpeed === "pickup"
      ? typeof params.deliveryAddress === "string" && params.deliveryAddress.trim()
        ? `O'zim olib ketaman (${params.deliveryAddress.trim().slice(0, 140)})`
        : "O'zim olib ketaman (Restoran manzilidan)"
      : typeof params.deliveryAddress === "string" && params.deliveryAddress.trim()
      ? params.deliveryAddress.trim().slice(0, 200)
      : user.address;
  const phone =
    typeof params.phone === "string" && params.phone.trim()
      ? params.phone.trim().slice(0, 32)
      : user.phone;

  // Enforce 100% online payments via TolovGo (block risky cash)
  const paymentMethod = normalizeOnlinePaymentMethod(params.paymentMethod || user.preferredPayment);

  const customerNote =
    typeof params.customerNote === "string" && params.customerNote.trim()
      ? params.customerNote.trim().slice(0, 300)
      : null;
  const orderNumber = `#SW-${crypto.randomInt(10000, 99999)}`;

  const pickupBonusAwarded = deliverySpeed === "pickup" ? pickupBonusSetting : 0;

  const speedLabels: Record<string, string> = {
    fast: "Tez (Ekspress)",
    medium: "O'rtacha (Standart)",
    slow: "Loob (Rejali)",
    scheduled: `O'zimiz yetkazamiz (Min ${effectiveMinLeadMinutes >= 60 ? `${minHoursStd} soat` : `${readyMinMinutes} daq`})`,
    pickup: "O'zim olib ketaman",
  };

  // Create TolovGo invoice if key is configured
  const origin = (params.publicOrigin || process.env.APP_URL || "").replace(/\/$/, "");
  const cleanOrderCode = orderNumber.replace(/^#/, "");
  const callbackUrl = origin
    ? `${origin}/api/payments/tolovgo/callback?order=${encodeURIComponent(orderNumber)}`
    : "";
  const returnUrl = origin ? `${origin}/?paid=${encodeURIComponent(cleanOrderCode)}` : "";

  const tolovgoRes =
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

  let telegramNotified = false;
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
        ? `🎁 <b>Olib ketish bonusi:</b> +${pickupBonusAwarded.toLocaleString()} so'm hisobingizga tushdi!`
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
  }

  const snapshotItems = sanitizedItems.map((i) => ({
    name: i.name,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    image: i.image,
  }));
  const primaryRestaurantId = sanitizedItems.find((i) => i.restaurantId)?.restaurantId || null;

  // Build verified order attachments (only user-owned media files & ordered AI cake images/references)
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
      serviceFee,
      bonusUsed,
      promoCode: promoCodeApplied,
      promoDiscount,
      totalAmount,
      status: "pending",
      paymentMethod,
      paymentStatus: "pending",
      tolovgoOrderId: tolovgoRes.tolovgoOrderId,
      tolovgoPayUrl: tolovgoRes.payUrl,
      cakeInscription: cleanInscription,
      birthdayExtrasJson: extrasSummary.ids,
      birthdayExtrasTotal: extrasSummary.totalAmount,
      deliveryAddress,
      phone,
      customerNote,
      attachmentsJson: orderAttachments,
      telegramNotified,
    })
    .returning();

  for (const item of sanitizedItems) {
    if (item.productId && Number.isInteger(item.productId)) {
      await db
        .update(products)
        .set({
          salesCount: sql`${products.salesCount} + ${item.quantity}`,
          stock: sql`GREATEST(0, ${products.stock} - ${item.quantity})`,
        })
        .where(eq(products.id, item.productId));
    }
    if (item.aiCakeId && Number.isInteger(item.aiCakeId)) {
      await db
        .update(aiCakes)
        .set({ quoteStatus: "ordered", status: "ordered" })
        .where(eq(aiCakes.id, item.aiCakeId));
    }
  }

  const earnedCashback = bonusUsed > 0 ? 0 : Math.round((totalAmount * cashbackPct) / 100);
  const totalEarnedBonus = earnedCashback + pickupBonusAwarded;
  const updatedUserRows = await db
    .update(users)
    .set({
      bonusCoins: sql`${users.bonusCoins} + ${totalEarnedBonus}`,
      phone: phone || user.phone,
      address: deliverySpeed === "pickup" ? user.address : deliveryAddress,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ bonusCoins: users.bonusCoins });
  const nextBonus = updatedUserRows[0]?.bonusCoins ?? authoritativeBonus + totalEarnedBonus;

  await db.delete(cartItems).where(eq(cartItems.userId, userId));
  await db.insert(auditLogs).values({
    actor: user.firstName || "Mijoz",
    action: "order_created",
    entityType: "orders",
    entityId: String(created[0].id),
    details: `${orderNumber} (${totalAmount.toLocaleString()} so'm · ${speedLabels[deliverySpeed]} · ${paymentMethod})`,
  });

  // Notify partner restaurant (if assigned) and Admin with order details + attached files
  if (isTelegramConfigured()) {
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
                  callback_data: `partner_order_status:${created[0].id}:preparing`,
                },
                {
                  text: "🚚 Yo'lda",
                  callback_data: `partner_order_status:${created[0].id}:delivering`,
                },
              ],
            ],
          },
        }
      );
    }

    // Forward order-attached customer files & AI visuals exclusively to Admin and assigned Restaurant
    if (orderAttachments.length > 0) {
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
    order: created[0],
    bonusCoins: nextBonus,
    earnedCashback,
    pickupBonusAwarded,
    payUrl: tolovgoRes.payUrl,
    tolovgoConfigured: tolovgoRes.configured,
    paymentError: tolovgoRes.error || null,
  };
}
