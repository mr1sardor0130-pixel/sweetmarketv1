import crypto from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  banners,
  cartItems,
  products,
  promoCodes,
  promoRedemptions,
  users,
} from "../db/schema.ts";
import { signInternalHmac } from "./auth.ts";
import {
  computeAuthoritativeOrderCharges,
  type DeliverySpeedTier,
  normalizeDeliverySpeed,
} from "./aiCakeMatcher.ts";
import { computeBirthdayExtrasSummary } from "./cakeRules.ts";
import { MAX_BONUS_COINS_UZS, MAX_MONEY_UZS } from "./security.ts";

export interface CheckoutPreviewItemInput {
  productId?: number | null;
  aiCakeId?: number | null;
  name?: string;
  quantity?: number;
}

function getPromoCipherKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(signInternalHmac("sweetmarket-promo-token-cipher-v1"))
    .digest();
}

export function normalizePromoCodeInput(raw: unknown): string {
  return typeof raw === "string"
    ? raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "")
    : "";
}

/**
 * Strips raw promo codes from client-facing banner objects so promo logic/codes never leak to frontend.
 */
export function sanitizeBannerForClient<T extends { promoCode?: string | null }>(banner: T) {
  const { promoCode, ...rest } = banner;
  return {
    ...rest,
    hasPromo: Boolean(promoCode && String(promoCode).trim().length > 0),
  };
}

/**
 * Issues an encrypted, user-bound, short-lived opaque token for a checkout discount promo.
 * The raw promo code is never visible to browser JS or network payloads.
 */
export function createPromoToken(params: {
  code: string;
  userId: number;
  ttlSeconds?: number;
}): string {
  const key = getPromoCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const payload = JSON.stringify({
    v: 1,
    c: params.code,
    u: params.userId,
    e: Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 6 * 3600),
  });
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function verifyPromoToken(token: string, expectedUserId: number): string | null {
  try {
    const buf = Buffer.from(String(token || "").trim(), "base64url");
    if (buf.length < 12 + 16 + 2) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const key = getPromoCipherKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(decrypted) as { v?: number; c?: string; u?: number; e?: number };
    if (
      !parsed ||
      parsed.v !== 1 ||
      typeof parsed.c !== "string" ||
      typeof parsed.u !== "number" ||
      parsed.u !== expectedUserId ||
      typeof parsed.e !== "number" ||
      parsed.e < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return normalizePromoCodeInput(parsed.c) || null;
  } catch {
    return null;
  }
}

export async function validatePromoPreview(params: {
  code: string;
  userId: number;
  subtotalAmount: number;
}) {
  const cleanCode = normalizePromoCodeInput(params.code);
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
    .select({ id: promoRedemptions.id })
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
      : Math.min(safeSubtotal, Math.min(MAX_MONEY_UZS, rawValue));

  return {
    valid: true as const,
    promo: p,
    discount: Math.max(0, Math.min(safeSubtotal, discount)),
  };
}

export async function redeemPromoCodeForUser(params: {
  userId: number;
  rawCode: unknown;
  sourceLabel?: string;
}): Promise<
  | {
      ok: true;
      statusCode: 200;
      kind: "bonus_coins" | "checkout_discount";
      addedBonus: number;
      bonusCoins: number;
      promoApplied: { token: string; label: string } | null;
      message: string;
      user: typeof users.$inferSelect;
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    }
> {
  const cleanCode = normalizePromoCodeInput(params.rawCode);
  if (!cleanCode || cleanCode.length < 3 || cleanCode.length > 48) {
    return { ok: false, statusCode: 400, error: "Yaroqli promokod kiriting." };
  }

  await ensureDatabaseReady();
  const db = getDb();

  const userRows = await db
    .select()
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);
  if (!userRows.length) {
    return { ok: false, statusCode: 404, error: "Foydalanuvchi topilmadi." };
  }
  const user = userRows[0];
  if (user.isBlocked) {
    return {
      ok: false,
      statusCode: 403,
      error: "Hisobingiz bloklangan. Administratorga murojaat qiling.",
    };
  }

  const promoRows = await db
    .select()
    .from(promoCodes)
    .where(and(eq(promoCodes.code, cleanCode), eq(promoCodes.isActive, true)))
    .limit(1);

  if (!promoRows.length) {
    return { ok: false, statusCode: 404, error: "Bunday faol promokod topilmadi." };
  }

  const p = promoRows[0];
  if (p.expiresAt && new Date(p.expiresAt) <= new Date()) {
    return { ok: false, statusCode: 400, error: "Bu promokod muddati tugagan." };
  }
  if (p.usedCount >= p.maxUses) {
    return { ok: false, statusCode: 409, error: "Bu promokoddan foydalanish limiti tugagan." };
  }

  if (p.discountType === "bonus_coins") {
    // Atomic redemption insert BEFORE crediting user balance prevents race-condition double-spend
    const inserted = await db
      .insert(promoRedemptions)
      .values({ promoId: p.id, userId: user.id })
      .onConflictDoNothing()
      .returning({ id: promoRedemptions.id });

    if (!inserted.length) {
      return { ok: false, statusCode: 409, error: "Siz bu promokoddan allaqachon foydalangansiz." };
    }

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
      .returning({ id: promoCodes.id });

    if (!incremented.length) {
      await db.delete(promoRedemptions).where(eq(promoRedemptions.id, inserted[0].id)).catch(() => {});
      return { ok: false, statusCode: 409, error: "Bu promokoddan foydalanish limiti tugagan." };
    }

    const bonusGain = Math.max(0, Math.min(5_000_000, Math.round(Number(p.value || 0))));
    if (bonusGain <= 0) {
      await db.delete(promoRedemptions).where(eq(promoRedemptions.id, inserted[0].id)).catch(() => {});
      await db
        .update(promoCodes)
        .set({ usedCount: sql`GREATEST(0, ${promoCodes.usedCount} - 1)` })
        .where(eq(promoCodes.id, p.id))
        .catch(() => {});
      return { ok: false, statusCode: 400, error: "Promokod qiymati yaroqsiz." };
    }

    const updatedUsers = await db
      .update(users)
      .set({
        bonusCoins: sql`LEAST(${MAX_BONUS_COINS_UZS}, ${users.bonusCoins} + ${bonusGain})`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    const updatedUser = updatedUsers[0] || user;

    await db.insert(auditLogs).values({
      actor: user.firstName || "Mijoz",
      action: "promo_bonus_redeemed",
      entityType: "promo_codes",
      entityId: String(p.id),
      details: `User #${user.id} (${params.sourceLabel || "web"}): +${bonusGain.toLocaleString()} so'm promokod bonusi qo'shildi.`,
    });

    return {
      ok: true,
      statusCode: 200,
      kind: "bonus_coins",
      addedBonus: bonusGain,
      bonusCoins: Number(updatedUser.bonusCoins || 0),
      promoApplied: null,
      message: `${bonusGain.toLocaleString()} so'm bonus hisobingizga qo'shildi!`,
      user: updatedUser,
    };
  }

  // Order-level discount promo: verify not redeemed yet, then issue opaque user-bound token
  const existingRedemption = await db
    .select({ id: promoRedemptions.id })
    .from(promoRedemptions)
    .where(and(eq(promoRedemptions.promoId, p.id), eq(promoRedemptions.userId, user.id)))
    .limit(1);

  if (existingRedemption.length > 0) {
    return { ok: false, statusCode: 409, error: "Siz bu promokoddan allaqachon foydalangansiz." };
  }

  const token = createPromoToken({ code: p.code, userId: user.id });
  const label = p.title || "Maxsus chegirma faollashtirildi";

  return {
    ok: true,
    statusCode: 200,
    kind: "checkout_discount",
    addedBonus: 0,
    bonusCoins: Number(user.bonusCoins || 0),
    promoApplied: { token, label },
    message: `"${label}" savatingizga biriktirildi!`,
    user,
  };
}

export async function applyBannerPromoForUser(params: {
  userId: number;
  bannerId: number;
}) {
  await ensureDatabaseReady();
  const db = getDb();
  const rows = await db
    .select({
      id: banners.id,
      title: banners.title,
      promoCode: banners.promoCode,
      isActive: banners.isActive,
    })
    .from(banners)
    .where(and(eq(banners.id, params.bannerId), eq(banners.isActive, true)))
    .limit(1);

  if (!rows.length || !rows[0].promoCode || !String(rows[0].promoCode).trim()) {
    return {
      ok: false as const,
      statusCode: 404,
      error: "Ushbu aksiyada faol promokod topilmadi.",
    };
  }

  return redeemPromoCodeForUser({
    userId: params.userId,
    rawCode: rows[0].promoCode,
    sourceLabel: `banner:${rows[0].id}`,
  });
}

export async function computeCheckoutPreviewForUser(params: {
  userId: number;
  items: CheckoutPreviewItemInput[];
  deliverySpeed?: DeliverySpeedTier | string;
  useBonus?: boolean;
  promoCode?: string | null;
  promoToken?: string | null;
  birthdayExtras?: string[] | null;
}) {
  await ensureDatabaseReady();
  const db = getDb();

  const [userRows, allDbProducts, userCartRows, userAiCakeRows, settings] = await Promise.all([
    db.select().from(users).where(eq(users.id, params.userId)).limit(1),
    db.select().from(products).where(eq(products.isActive, true)),
    db.select().from(cartItems).where(eq(cartItems.userId, params.userId)),
    db.select().from(aiCakes).where(eq(aiCakes.userId, params.userId)),
    getCanonicalStoreSettings(db),
  ]);

  if (!userRows.length) {
    return { ok: false as const, statusCode: 404, error: "Foydalanuvchi topilmadi." };
  }
  const user = userRows[0];

  const productMap = new Map(allDbProducts.map((p) => [p.id, p]));
  const productByNameMap = new Map(allDbProducts.map((p) => [p.name.trim().toLowerCase(), p]));
  const aiCakeMap = new Map(userAiCakeRows.map((c) => [c.id, c]));
  const cartByTitleMap = new Map(
    userCartRows.filter((c) => c.customTitle).map((c) => [String(c.customTitle).trim(), c])
  );

  const itemsInput = Array.isArray(params.items) ? params.items : [];
  let itemsSubtotal = 0;
  let itemCount = 0;

  for (const it of itemsInput.slice(0, 30)) {
    const qty = Math.max(1, Math.min(50, Math.floor(Number(it?.quantity ?? 1) || 1)));
    const prodId =
      it?.productId != null && Number.isInteger(Number(it.productId)) && Number(it.productId) > 0
        ? Number(it.productId)
        : null;
    const aiCakeId =
      it?.aiCakeId != null && Number.isInteger(Number(it.aiCakeId)) && Number(it.aiCakeId) > 0
        ? Number(it.aiCakeId)
        : null;
    const reqName = String(it?.name || "").trim().slice(0, 120);

    let prod = prodId ? productMap.get(prodId) : undefined;
    let cake = aiCakeId ? aiCakeMap.get(aiCakeId) : undefined;
    if (!prod && !cake && reqName) {
      const cartMatch = cartByTitleMap.get(reqName);
      if (cartMatch?.productId) prod = productMap.get(cartMatch.productId);
      else if (cartMatch?.aiCakeId) cake = aiCakeMap.get(cartMatch.aiCakeId);
      else prod = productByNameMap.get(reqName.toLowerCase());
    }

    if (prod) {
      itemsSubtotal += Math.round(Number(prod.price)) * qty;
      itemCount += qty;
    } else if (cake && !cake.deletedByUser && cake.ownerQuotedPrice) {
      itemsSubtotal += Math.round(Number(cake.ownerQuotedPrice)) * Math.min(20, qty);
      itemCount += Math.min(20, qty);
    }
  }

  const extrasSummary = computeBirthdayExtrasSummary(
    Array.isArray(params.birthdayExtras) ? params.birthdayExtras : []
  );
  const subtotalAmount = Math.min(MAX_MONEY_UZS * 2, itemsSubtotal + (itemCount > 0 ? extrasSummary.totalAmount : 0));
  const deliverySpeed = normalizeDeliverySpeed(params.deliverySpeed);

  const freeThreshold = Math.max(0, Number(settings?.freeDeliveryThreshold ?? 200000));
  const cashbackPct = Math.max(0, Math.min(30, Number(settings?.cashbackPercent ?? 5)));
  const pickupBonusSetting = Math.max(0, Math.min(500_000, Number(settings?.pickupBonusAmount ?? 3400)));

  const { deliveryFee, serviceFee } =
    itemCount > 0
      ? computeAuthoritativeOrderCharges({
          subtotalAmount,
          deliverySpeed,
          freeDeliveryThreshold: freeThreshold,
          expressDeliveryFee: settings?.expressDeliveryFee ?? 35000,
          standardDeliveryFee: settings?.standardDeliveryFee ?? settings?.deliveryFee ?? 15000,
          slowDeliveryFee: settings?.slowDeliveryFee ?? 8000,
          scheduledDeliveryFee: settings?.scheduledDeliveryFee ?? 12000,
          serviceFeePercent: settings?.serviceFeePercent ?? 5,
          serviceFeeMax: settings?.serviceFeeMax ?? 35000,
        })
      : { deliveryFee: 0, serviceFee: 0 };

  let promoDiscount = 0;
  let promoLabel: string | null = null;
  let promoTokenOut: string | null = null;
  let promoError: string | null = null;

  let resolvedPromoCode = normalizePromoCodeInput(params.promoCode);
  if (!resolvedPromoCode && typeof params.promoToken === "string" && params.promoToken.trim()) {
    resolvedPromoCode = verifyPromoToken(params.promoToken.trim(), params.userId) || "";
    if (!resolvedPromoCode) {
      promoError = "Chegirma kaliti muddati tugagan yoki yaroqsiz.";
    }
  }

  if (resolvedPromoCode && subtotalAmount > 0) {
    const check = await validatePromoPreview({
      code: resolvedPromoCode,
      userId: params.userId,
      subtotalAmount,
    });
    if (check.valid) {
      promoDiscount = check.discount;
      promoLabel = check.promo.title || "Maxsus chegirma";
      promoTokenOut = createPromoToken({ code: check.promo.code, userId: params.userId });
    } else {
      promoError = check.error;
    }
  }

  const useBonus = Boolean(params.useBonus);
  let bonusUsed =
    useBonus && subtotalAmount > 0
      ? Math.min(Math.max(0, Number(user.bonusCoins || 0)), Math.floor(subtotalAmount * 0.5))
      : 0;
  const rawAfterPromo = Math.max(0, subtotalAmount - promoDiscount);
  bonusUsed = Math.min(bonusUsed, rawAfterPromo);

  let totalAmount =
    itemCount > 0 ? Math.max(0, subtotalAmount - bonusUsed - promoDiscount) + deliveryFee + serviceFee : 0;

  if (totalAmount > 0 && totalAmount < 1000 && bonusUsed > 0) {
    const adjust = Math.min(bonusUsed, 1000 - totalAmount);
    bonusUsed = Math.max(0, bonusUsed - adjust);
    totalAmount = Math.max(0, subtotalAmount - bonusUsed - promoDiscount) + deliveryFee + serviceFee;
  }

  const pickupBonusAwarded = itemCount > 0 && deliverySpeed === "pickup" ? pickupBonusSetting : 0;
  const earnedCashback =
    itemCount > 0 && bonusUsed === 0 ? Math.round((totalAmount * cashbackPct) / 100) : 0;

  return {
    ok: true as const,
    statusCode: 200,
    preview: {
      itemsSubtotal,
      birthdayExtrasTotal: itemCount > 0 ? extrasSummary.totalAmount : 0,
      subtotalAmount,
      deliveryFee,
      serviceFee,
      promoDiscount,
      promoLabel,
      promoToken: promoTokenOut,
      promoError,
      bonusUsed,
      totalAmount,
      pickupBonusAwarded,
      earnedCashback,
      freeDeliveryThreshold: freeThreshold,
      remainingForFreeDelivery: Math.max(0, freeThreshold - subtotalAmount),
      userBonusCoins: Number(user.bonusCoins || 0),
    },
  };
}
