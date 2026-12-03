import crypto from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { ensureDatabaseReady, getDb } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  cartItems,
  orders,
  products,
  promoCodes,
  promoRedemptions,
  restaurants,
  storeSettings,
  users,
} from "../db/schema.ts";
import {
  computeAuthoritativeOrderCharges,
  DeliverySpeedTier,
  normalizeDeliverySpeed,
} from "./aiCakeMatcher.ts";
import {
  escapeTelegramHtml,
  isTelegramConfigured,
  sendTelegramMessage,
} from "./telegramHelpers.ts";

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
  useBonus?: boolean;
  promoCode?: string | null;
  deliveryAddress?: string | null;
  phone?: string | null;
  paymentMethod?: string | null;
  customerNote?: string | null;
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
  const [allDbProducts, userCartRows, userAiCakeRows] = await Promise.all([
    db.select().from(products).where(eq(products.isActive, true)),
    db.select().from(cartItems).where(eq(cartItems.userId, userId)),
    db.select().from(aiCakes).where(eq(aiCakes.userId, userId)),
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
        restaurantId: null,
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

  const settingsRows = await db.select().from(storeSettings).limit(1);
  const settings = settingsRows[0];
  const freeThreshold = settings?.freeDeliveryThreshold ?? 200000;
  const cashbackPct = settings?.cashbackPercent ?? 5;
  const deliverySpeed = normalizeDeliverySpeed(params.deliverySpeed);

  const subtotalAmount = sanitizedItems.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );

  const { deliveryFee, serviceFee } = computeAuthoritativeOrderCharges({
    subtotalAmount,
    deliverySpeed,
    freeDeliveryThreshold: freeThreshold,
    expressDeliveryFee: settings?.expressDeliveryFee ?? 35000,
    standardDeliveryFee: settings?.standardDeliveryFee ?? settings?.deliveryFee ?? 15000,
    slowDeliveryFee: settings?.slowDeliveryFee ?? 8000,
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
    typeof params.deliveryAddress === "string" && params.deliveryAddress.trim()
      ? params.deliveryAddress.trim().slice(0, 200)
      : user.address;
  const phone =
    typeof params.phone === "string" && params.phone.trim()
      ? params.phone.trim().slice(0, 32)
      : user.phone;
  const paymentMethod = String(params.paymentMethod || user.preferredPayment || "Payme").slice(
    0,
    40
  );
  const customerNote =
    typeof params.customerNote === "string" && params.customerNote.trim()
      ? params.customerNote.trim().slice(0, 300)
      : null;
  const orderNumber = `#SW-${crypto.randomInt(10000, 99999)}`;

  const speedLabels: Record<string, string> = {
    fast: "Tez (Ekspress)",
    medium: "O'rtacha (Standart)",
    slow: "Loob (Rejali)",
  };

  let telegramNotified = false;
  if (params.notifyTelegram !== false && user.telegramId && isTelegramConfigured()) {
    const lines = sanitizedItems.map(
      (i) =>
        `• ${escapeTelegramHtml(i.name)} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString()} so'm`
    );
    const receiptExtra = [
      promoCodeApplied ? `🎟 <b>Promokod (${escapeTelegramHtml(promoCodeApplied)}):</b> -${promoDiscount.toLocaleString()} so'm` : "",
      bonusUsed > 0 ? `🪙 <b>Bonus ishlatildi:</b> -${bonusUsed.toLocaleString()} so'm` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const sent = await sendTelegramMessage(
      user.telegramId,
      `🎉 <b>Yangi buyurtma qabul qilindi: ${orderNumber}</b>\n\n${lines.join("\n")}\n\n🚚 <b>Yetkazish (${speedLabels[deliverySpeed]}):</b> ${deliveryFee === 0 ? "Bepul" : deliveryFee.toLocaleString() + " so'm"}\n🛡 <b>Xizmat haqi:</b> ${serviceFee.toLocaleString()} so'm${receiptExtra ? "\n" + receiptExtra : ""}\n💳 <b>To'lov:</b> ${escapeTelegramHtml(paymentMethod)}\n💰 <b>Jami:</b> ${totalAmount.toLocaleString()} so'm\n📍 <b>Manzil:</b> ${escapeTelegramHtml(deliveryAddress)}`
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
      serviceFee,
      bonusUsed,
      promoCode: promoCodeApplied,
      promoDiscount,
      totalAmount,
      status: "pending",
      paymentMethod,
      paymentStatus: "pending",
      deliveryAddress,
      phone,
      customerNote,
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
  const updatedUserRows = await db
    .update(users)
    .set({
      bonusCoins: sql`${users.bonusCoins} + ${earnedCashback}`,
      phone: phone || user.phone,
      address: deliveryAddress,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ bonusCoins: users.bonusCoins });
  const nextBonus = updatedUserRows[0]?.bonusCoins ?? authoritativeBonus + earnedCashback;

  await db.delete(cartItems).where(eq(cartItems.userId, userId));
  await db.insert(auditLogs).values({
    actor: user.firstName || "Mijoz",
    action: "order_created",
    entityType: "orders",
    entityId: String(created[0].id),
    details: `${orderNumber} (${totalAmount.toLocaleString()} so'm)`,
  });

  // Notify partner restaurant if order belongs to one
  if (primaryRestaurantId && isTelegramConfigured()) {
    const restRows = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, primaryRestaurantId))
      .limit(1);
    if (restRows[0]?.ownerTelegramId) {
      await sendTelegramMessage(
        restRows[0].ownerTelegramId,
        `🔔 <b>Yangi buyurtma ${orderNumber}!</b>\n🏪 ${escapeTelegramHtml(restRows[0].name)}\n👤 Mijoz: ${escapeTelegramHtml(user.firstName)} (${escapeTelegramHtml(phone || "Raqamsiz")})\n💰 Jami: <b>${totalAmount.toLocaleString()} so'm</b>\n📍 ${escapeTelegramHtml(deliveryAddress)}`,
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
  }

  return {
    order: created[0],
    bonusCoins: nextBonus,
    earnedCashback,
  };
}
