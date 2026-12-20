import crypto from "crypto";
import { Router } from "express";
import { and, desc, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { generateSecret, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  cartItems,
  categories,
  mediaFiles,
  orders,
  partnerPayouts,
  partnerTelegramSessions,
  products,
  readyCakeEditRequests,
  restaurants,
  reviews,
  storeSettings,
  telegramAuthSessions,
  users,
} from "../db/schema.ts";
import { normalizeTargetGender, normalizeTargetRecipients } from "../lib/cakeRules.ts";
import {
  computeCustomerPrice,
  normalizeMarkupType,
  sanitizeGalleryImages,
} from "../lib/pricing.ts";
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createSessionToken,
  getEnvAdminTelegramIds,
  hashPassword,
  PARTNER_COOKIE_NAME,
  requirePartnerAuth,
  setSessionCookie,
  timingSafeStringMatch,
  verifyPassword,
  verifySessionToken,
} from "../lib/auth.ts";
import { isBlobConfigured, isValidBinarySignature, uploadImageToBlob } from "../lib/blob.ts";
import { notifyCustomerAiCakeQuoted } from "../lib/aiCakeService.ts";
import {
  createRateLimiter,
  MAX_MONEY_UZS,
  MAX_STORE_FEE_UZS,
  parseStrictInt,
  setNoStoreHeaders,
} from "../lib/security.ts";
import {
  clearAuthAttemptCounter,
  enforceAuthIpLockdown,
  recordFailedAuthAttempt,
} from "../lib/intrusionDefense.ts";
import {
  generateSpecialNumericCode,
  getTelegramBotToken,
  getTelegramBotUsername,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
  upsertTelegramUser,
  verifyTelegramWebAppInitData,
} from "../lib/telegram.ts";
import { canTelegramUserAccessRestaurant, hashPartnerMagicToken } from "../lib/partnerBotAuth.ts";
import { escapeTelegramHtml } from "../lib/telegramHelpers.ts";
import { decryptField, encryptField, isEncryptedField } from "../lib/cryptoField.ts";
import { buildOfficialReceiptData } from "../lib/receiptBuilder.ts";
import {
  buildEskizDnsRecords,
  normalizeCustomDomainTargetMode,
} from "../lib/customDomain.ts";
import {
  generateDomainVerificationToken,
  resolveServerDnsTargets,
  verifyCustomDomainDns,
} from "../lib/customDomainDns.ts";

function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .replace(/['"`’‘]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function sanitizeRestaurant(rest: any) {
  if (!rest) return null;
  const {
    loginPasswordHash: _hash,
    partnerTotpSecret: _totpSecret,
    partnerTotpPendingSecret: _totpPendingSecret,
    partnerOtpCodeHash: _otpHash,
    partnerOtpExpiresAt: _otpExp,
    partnerOtpPurpose: _otpPurpose,
    partnerOtpAttempts: _otpAttempts,
    failedLoginAttempts: _failedAttempts,
    lockedUntil: _lockedUntil,
    ...safe
  } = rest;
  return {
    ...safe,
    legalName: decryptField(rest.legalName) || null,
    stirInn: decryptField(rest.stirInn) || null,
    mfo: decryptField(rest.mfo) || null,
    bankAccount: decryptField(rest.bankAccount) || null,
    ownerPhone: decryptField(rest.ownerPhone) || null,
    fiscalTerminalId: decryptField(rest.fiscalTerminalId) || null,
    legalDataEncrypted: Boolean(
      isEncryptedField(rest.stirInn) ||
        isEncryptedField(rest.legalName) ||
        isEncryptedField(rest.bankAccount)
    ),
    vatRate: Number(rest.vatRate || 0),
    partnerOtpEnabled: Boolean(rest.partnerOtpEnabled),
    partnerOtpMethod: rest.partnerOtpMethod || "telegram",
    hasLoginCredentials: Boolean(rest.loginUsername && rest.loginPasswordHash),
    hasTelegramLinked: Boolean(rest.ownerTelegramId),
    hasTotpConfigured: Boolean(rest.partnerTotpSecret),
    customDomainDnsGuide: rest.customDomain
      ? buildEskizDnsRecords(
          rest.customDomain,
          rest.customDomainVerificationToken || null,
          resolveServerDnsTargets()
        )
      : null,
  };
}

function isSafeImageRef(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("https://")) return true;
  if (trimmed.startsWith("/src/assets/") || trimmed.startsWith("/assets/")) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return true;
  return false;
}

function validateStrongPartnerPassword(pw: string): string | null {
  if (!pw || pw.length < 8 || pw.length > 128) {
    return "Yangi parol kamida 8 ta belgidan iborat bo'lishi kerak.";
  }
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return "Parolda kamida 1 ta harf va 1 ta raqam qatnashishi shart.";
  }
  return null;
}

function hashOtpCode(code: string): string {
  return crypto.createHash("sha256").update(code.trim()).digest("hex");
}

function verifyOtpCodeHash(code: string, storedHash?: string | null): boolean {
  if (!storedHash) return false;
  return timingSafeStringMatch(hashOtpCode(code), storedHash);
}

async function generateUniqueSixDigitCode(db: ReturnType<typeof getDb>): Promise<string> {
  await db
    .delete(partnerTelegramSessions)
    .where(lt(partnerTelegramSessions.expiresAt, new Date()))
    .catch(() => {});

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = generateSpecialNumericCode();
    const [pCol, uCol] = await Promise.all([
      db
        .select({ id: partnerTelegramSessions.id })
        .from(partnerTelegramSessions)
        .where(
          and(
            eq(partnerTelegramSessions.code, candidate),
            eq(partnerTelegramSessions.status, "pending")
          )
        )
        .limit(1),
      db
        .select({ id: telegramAuthSessions.id })
        .from(telegramAuthSessions)
        .where(
          and(
            eq(telegramAuthSessions.code, candidate),
            eq(telegramAuthSessions.status, "pending")
          )
        )
        .limit(1),
    ]);
    if (!pCol.length && !uCol.length) {
      return candidate;
    }
  }
  return generateSpecialNumericCode();
}

async function verifyPartnerOtpAgainstRecord(
  rest: typeof restaurants.$inferSelect,
  otpCode: string,
  expectedPurpose: "login" | "recovery" | "security"
): Promise<boolean> {
  const clean = otpCode.replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(clean)) return false;

  // 1. Check Authenticator TOTP if configured
  if (
    rest.partnerTotpSecret &&
    (rest.partnerOtpMethod === "totp" || rest.partnerOtpMethod === "both" || expectedPurpose === "security")
  ) {
    const check = verifySync({
      secret: rest.partnerTotpSecret,
      token: clean,
      epochTolerance: 30,
    });
    if (check.valid) return true;
  }

  // 2. Check Telegram Bot OTP if present and unexpired
  if (
    rest.partnerOtpCodeHash &&
    rest.partnerOtpExpiresAt &&
    new Date(rest.partnerOtpExpiresAt) > new Date() &&
    (!rest.partnerOtpPurpose || rest.partnerOtpPurpose === expectedPurpose) &&
    verifyOtpCodeHash(clean, rest.partnerOtpCodeHash)
  ) {
    return true;
  }

  return false;
}

export function createPartnerRouter(): Router {
  const router = Router();
  const partnerLoginLimiter = createRateLimiter({
    name: "partner_login",
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    message: "Juda ko'p kirish urinishi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });
  const partnerOtpLimiter = createRateLimiter({
    name: "partner_otp",
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    message: "Juda ko'p OTP tekshiruv urinishi. Birozdan so'ng qayta urining.",
  });
  const partnerUploadLimiter = createRateLimiter({
    name: "partner_upload",
    windowMs: 10 * 60 * 1000,
    maxRequests: 30,
    message: "Rasm yuklash limiti to'ldi. Birozdan so'ng qayta urinib ko'ring.",
  });

  async function issuePartnerSession(params: {
    req: any;
    res: any;
    db: ReturnType<typeof getDb>;
    rest: typeof restaurants.$inferSelect;
    methodLabel: string;
    sendAlert?: boolean;
  }) {
    const { req, res, db, rest, methodLabel, sendAlert = true } = params;
    const now = new Date();
    const updatedRows = await db
      .update(restaurants)
      .set({
        lastLoginAt: now,
        failedLoginAttempts: 0,
        lockedUntil: null,
        partnerOtpCodeHash: null,
        partnerOtpExpiresAt: null,
        partnerOtpPurpose: null,
        partnerOtpAttempts: 0,
        updatedAt: now,
      })
      .where(eq(restaurants.id, rest.id))
      .returning();
    const freshRest = updatedRows[0] || rest;

    const token = createSessionToken(
      {
        userId: freshRest.ownerUserId || 0,
        telegramId: freshRest.ownerTelegramId || null,
        role: "partner",
        restaurantId: freshRest.id,
        restaurantSlug: freshRest.slug,
      },
      60 * 60 * 24 * 14
    );

    setSessionCookie(res, PARTNER_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);

    await db.insert(auditLogs).values({
      actor: `Hamkor: ${freshRest.name}`,
      action: "partner_login",
      entityType: "restaurants",
      entityId: String(freshRest.id),
      details: `/${freshRest.slug} kabinetiga kirdi (${methodLabel})`,
    });

    if (sendAlert && freshRest.ownerTelegramId && isTelegramConfigured()) {
      const timeText = now.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
      await sendTelegramMessage(
        freshRest.ownerTelegramId,
        `🔓 <b>Hamkor kabinetiga kirildi</b>\n\n🏪 <b>${escapeTelegramHtml(
          freshRest.name
        )}</b>\n🔑 Usul: ${escapeTelegramHtml(methodLabel)}\n🕒 Vaqt: ${escapeTelegramHtml(
          timeText
        )}\n\nAgar bu siz bo'lmasangiz, kabinetda parol va OTP himoyasini darhol yangilang.`
      ).catch(() => {});
    }

    return {
      token,
      restaurant: sanitizeRestaurant(freshRest),
    };
  }

  // Public Partner Directory (for /partner landing selector)
  router.get("/directory", async (_req, res) => {
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.isActive, true))
        .orderBy(restaurants.id);

      res.json({
        restaurants: rows.map((r) => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          partnerCategory: r.partnerCategory,
          address: r.address,
          logoUrl: r.logoUrl,
          isVerified: r.isVerified,
          isAcceptingOrders: r.isAcceptingOrders,
          acceptsCustomAiCakes: Boolean(r.acceptsCustomAiCakes),
          workingHours: r.workingHours,
          hasLoginConfigured: Boolean(r.loginUsername && r.loginPasswordHash),
          hasTelegramLinked: Boolean(r.ownerTelegramId || r.ownerUserId),
        })),
      });
    } catch (error) {
      console.error("Partner directory error:", error);
      res.status(500).json({ error: "Hamkorlar ro'yxatini yuklab bo'lmadi." });
    }
  });

  // Public info for restaurant slug landing/login page (no sensitive fields)
  router.get("/public/:slug", async (req, res) => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase().slice(0, 80);
      if (!slug || !/^[a-z0-9][a-z0-9_-]{1,78}$/.test(slug)) {
        return res.status(404).json({ error: "Restoran sahifasi topilmadi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.slug, slug))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ error: "Bunday restoran havolasi topilmadi." });
      }
      const r = rows[0];
      res.json({
        restaurant: {
          id: r.id,
          slug: r.slug,
          name: r.name,
          description: r.description,
          address: r.address,
          logoUrl: r.logoUrl,
          bannerImageUrl: r.bannerImageUrl || null,
          pickupAddressNote: r.pickupAddressNote || null,
          selfDeliveryEnabled: r.selfDeliveryEnabled ?? true,
          customDeliveryHoursMin: r.customDeliveryHoursMin ?? 3,
          acceptsCustomAiCakes: Boolean(r.acceptsCustomAiCakes),
          isVerified: r.isVerified,
          workingHours: r.workingHours,
          isAcceptingOrders: r.isAcceptingOrders,
          rating: r.rating,
          isActive: r.isActive,
          hasLoginConfigured: Boolean(r.loginUsername && r.loginPasswordHash),
          hasTelegramLinked: Boolean(r.ownerTelegramId || r.ownerUserId),
          hasTotpConfigured: Boolean(r.partnerTotpSecret),
          partnerOtpEnabled: Boolean(r.partnerOtpEnabled),
          partnerOtpMethod: r.partnerOtpMethod || "telegram",
          customDomain: r.customDomain || null,
          customDomainTargetMode: r.customDomainTargetMode || "storefront",
          customDomainStatus: r.customDomainStatus || "none",
          telegramBotUsername: getTelegramBotUsername() || null,
        },
      });
    } catch (error) {
      console.error("Partner public info error:", error);
      res.status(500).json({ error: "Restoran ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Partner Restaurant Login (independent of Admin passcode; supports OTP 2FA)
  router.post("/login", partnerLoginLimiter, enforceAuthIpLockdown("partner_login"), async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const slug = String(req.body?.slug || "").trim().toLowerCase();
      const login = String(req.body?.login || "").trim().toLowerCase();
      const password = String(req.body?.password || "");

      if (!slug || !login || !password) {
        return res.status(400).json({ error: "Login va parolni kiriting." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.slug, slug))
        .limit(1);

      if (!rows.length) {
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_login",
          targetEndpoint: "/api/partner/portal/login",
          attemptedIdentifier: `${slug}:${login}`,
          reason: "Mavjud bo'lmagan restoran havolasiga kirish urinishi",
        });
        if (strike.locked) {
          return res.status(429).json({
            error: "Xavfsizlik himoyasi: 5 marta xato kirish urinishi sababli IP bloklandi!",
            securityLockdown: true,
            incident: strike.incident,
          });
        }
        return res.status(404).json({
          error: `Restoran topilmadi. (${strike.remainingAttempts} ta urinish qoldi)`,
          remainingAttempts: strike.remainingAttempts,
        });
      }
      const rest = rows[0];
      if (!rest.isActive) {
        return res.status(403).json({ error: "Ushbu restoran kabineti vaqtincha faol emas." });
      }

      // Brute-force lockout check
      if (rest.lockedUntil && new Date(rest.lockedUntil) > new Date()) {
        const minsLeft = Math.max(
          1,
          Math.ceil((new Date(rest.lockedUntil).getTime() - Date.now()) / 60000)
        );
        return res.status(429).json({
          error: `Xavfsizlik himoyasi: juda ko'p noto'g'ri urinish. ${minsLeft} daqiqadan so'ng urinib ko'ring yoki Telegram Auth orqali kiring.`,
        });
      }

      if (!rest.loginUsername || !rest.loginPasswordHash) {
        return res.status(403).json({
          error: rest.ownerTelegramId
            ? "Login va parol hali o'rnatilmagan. Telegram Auth orqali kirib profilingizda o'rnating."
            : "Bu restoran uchun hali login va parol o'rnatilmagan.",
        });
      }

      const usernameOk = rest.loginUsername.trim().toLowerCase() === login;
      const passwordOk = verifyPassword(password, rest.loginPasswordHash);

      if (!usernameOk || !passwordOk) {
        const nextFails = Number(rest.failedLoginAttempts || 0) + 1;
        const shouldLock = nextFails >= 5;
        await db
          .update(restaurants)
          .set({
            failedLoginAttempts: nextFails,
            lockedUntil: shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : null,
            updatedAt: new Date(),
          })
          .where(eq(restaurants.id, rest.id));

        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_login",
          targetEndpoint: "/api/partner/portal/login",
          attemptedIdentifier: `${slug}:${login}`,
          reason: `Hamkor kabineti (${rest.name}) login/paroli noto'g'ri kiritildi`,
        });
        if (strike.locked) {
          return res.status(429).json({
            error: "Xavfsizlik himoyasi: 5 marta xato kirish urinishi sababli IP bloklandi!",
            securityLockdown: true,
            incident: strike.incident,
          });
        }

        return res.status(401).json({
          error: shouldLock
            ? "5 marta noto'g'ri urinish sababli login 15 daqiqaga vaqtincha bloklandi."
            : `Login yoki parol noto'g'ri. (${strike.remainingAttempts} ta urinish qoldi)`,
          remainingAttempts: strike.remainingAttempts,
        });
      }

      clearAuthAttemptCounter(req, "partner_login");

      // Check if OTP 2FA protection is active (FAIL CLOSED — never silently bypass OTP!)
      if (rest.partnerOtpEnabled) {
        const method = rest.partnerOtpMethod || "telegram";
        const canTelegramOtp =
          Boolean(rest.ownerTelegramId) &&
          (method === "telegram" || method === "both") &&
          isTelegramConfigured();
        const canTotp = Boolean(rest.partnerTotpSecret) && (method === "totp" || method === "both");

        if (!canTelegramOtp && !canTotp) {
          return res.status(503).json({
            error:
              "Kabinetda 2FA OTP himoyasi yoqilgan, lekin Telegram yoki Authenticator tasdiqlash kanali tayyor emas. Admin yoki Tiklash bo'limi orqali tekshiring.",
          });
        }

        let telegramSent = false;
        if (canTelegramOtp && rest.ownerTelegramId) {
          const otp = generateSpecialNumericCode();
          await db
            .update(restaurants)
            .set({
              failedLoginAttempts: 0,
              lockedUntil: null,
              partnerOtpCodeHash: hashOtpCode(otp),
              partnerOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
              partnerOtpPurpose: "login",
              partnerOtpAttempts: 0,
              updatedAt: new Date(),
            })
            .where(eq(restaurants.id, rest.id));

          const sent = await sendTelegramMessage(
            rest.ownerTelegramId,
            `🔐 <b>Hamkor Kabineti — Kirish OTP Kodi</b>\n\n🏪 <b>${escapeTelegramHtml(
              rest.name
            )}</b>\n🔢 Tasdiqlash kodi: <code>${otp}</code>\n⏳ Amal qilish muddati: 5 daqiqa\n\n⚠️ Bu kodni hech kimga bermang!`
          ).catch(() => null);
          telegramSent = Boolean(sent);

          if (!canTotp && !telegramSent) {
            return res.status(503).json({
              error:
                "Kirish OTP kodini Telegram botingizga yuborib bo'lmadi. Botga /start bosilganini tekshiring va qayta urinib ko'ring.",
            });
          }
        } else {
          await db
            .update(restaurants)
            .set({
              failedLoginAttempts: 0,
              lockedUntil: null,
              partnerOtpAttempts: 0,
              updatedAt: new Date(),
            })
            .where(eq(restaurants.id, rest.id));
        }

        const challengeToken = createSessionToken(
          {
            userId: rest.ownerUserId || 0,
            telegramId: rest.ownerTelegramId || null,
            role: "partner_otp_pending",
            restaurantId: rest.id,
            restaurantSlug: rest.slug,
          },
          300
        );

        return res.json({
          requiresOtp: true,
          challengeToken,
          otpMethod: canTelegramOtp && canTotp ? "both" : canTotp ? "totp" : "telegram",
          telegramSent,
        });
      }

      const issued = await issuePartnerSession({
        req,
        res,
        db,
        rest,
        methodLabel: "Login va parol",
      });
      res.json(issued);
    } catch (error) {
      console.error("Partner login error:", error);
      res.status(500).json({ error: "Kabinetga kirishda xatolik yuz berdi." });
    }
  });

  // Step 2: Verify 6-digit OTP (Telegram Bot OTP or Authenticator TOTP)
  router.post("/login/verify-otp", partnerOtpLimiter, enforceAuthIpLockdown("partner_otp"), async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const challengeToken = String(req.body?.challengeToken || "").trim();
      const otpCode = String(req.body?.otpCode || "").replace(/\s+/g, "").trim();

      if (!challengeToken || !/^\d{6}$/.test(otpCode)) {
        return res.status(400).json({ error: "6 xonali tasdiqlash kodini kiriting." });
      }
      const challenge = verifySessionToken(challengeToken);
      if (!challenge || challenge.role !== "partner_otp_pending" || !challenge.restaurantId) {
        return res.status(401).json({
          error: "OTP sessiyasi muddati tugagan. Login va parolni qaytadan kiriting.",
        });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, challenge.restaurantId))
        .limit(1);

      if (!rows.length || !rows[0].isActive) {
        return res.status(403).json({ error: "Restoran topilmadi yoki faol emas." });
      }
      const rest = rows[0];
      const attempts = Number(rest.partnerOtpAttempts || 0);
      if (attempts >= 5) {
        await db
          .update(restaurants)
          .set({
            partnerOtpCodeHash: null,
            partnerOtpExpiresAt: null,
            partnerOtpPurpose: null,
            updatedAt: new Date(),
          })
          .where(eq(restaurants.id, rest.id));
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_otp",
          targetEndpoint: "/api/partner/portal/login/verify-otp",
          attemptedIdentifier: rest.slug,
          reason: "2FA OTP kodi 5 marta xato kiritildi",
        });
        return res.status(429).json({
          error: "OTP kodi 5 marta xato kiritildi. Qaytadan login qiling.",
          securityLockdown: strike.locked,
          incident: strike.incident,
        });
      }

      const isValid = await verifyPartnerOtpAgainstRecord(rest, otpCode, "login");
      if (!isValid) {
        await db
          .update(restaurants)
          .set({ partnerOtpAttempts: attempts + 1, updatedAt: new Date() })
          .where(eq(restaurants.id, rest.id));
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_otp",
          targetEndpoint: "/api/partner/portal/login/verify-otp",
          attemptedIdentifier: rest.slug,
          reason: "Hamkor 2FA OTP kodi noto'g'ri kiritildi",
        });
        if (strike.locked) {
          return res.status(429).json({
            error: "Xavfsizlik himoyasi: 5 marta noto'g'ri OTP sababli IP bloklandi!",
            securityLockdown: true,
            incident: strike.incident,
          });
        }
        return res.status(401).json({
          error: `6 xonali OTP kodi noto'g'ri yoki muddati o'tgan. (${strike.remainingAttempts} ta urinish qoldi)`,
          remainingAttempts: strike.remainingAttempts,
        });
      }

      clearAuthAttemptCounter(req, "partner_otp");
      const issued = await issuePartnerSession({
        req,
        res,
        db,
        rest,
        methodLabel: "Login + 2FA OTP",
      });
      res.json(issued);
    } catch (error) {
      console.error("Partner OTP verify error:", error);
      res.status(500).json({ error: "OTP kodini tekshirib bo'lmadi." });
    }
  });

  // Resend Telegram Login OTP using valid challengeToken
  router.post("/login/resend-otp", partnerOtpLimiter, async (req, res) => {
    try {
      const challengeToken = String(req.body?.challengeToken || "").trim();
      const challenge = verifySessionToken(challengeToken);
      if (!challenge || challenge.role !== "partner_otp_pending" || !challenge.restaurantId) {
        return res.status(401).json({ error: "OTP sessiyasi muddati tugagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, challenge.restaurantId))
        .limit(1);
      if (!rows.length || !rows[0].ownerTelegramId) {
        return res.status(400).json({ error: "Telegram hisobi ulanmagan." });
      }
      const rest = rows[0];
      const ownerTgId = rest.ownerTelegramId;
      if (!ownerTgId) {
        return res.status(400).json({ error: "Telegram hisobi ulanmagan." });
      }
      if (!isTelegramConfigured()) {
        return res.status(503).json({ error: "Telegram bot ulanmagan." });
      }
      const otp = generateSpecialNumericCode();
      await db
        .update(restaurants)
        .set({
          partnerOtpCodeHash: hashOtpCode(otp),
          partnerOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
          partnerOtpPurpose: "login",
          partnerOtpAttempts: 0,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, rest.id));

      await sendTelegramMessage(
        ownerTgId,
        `🔐 <b>Yangi kirish OTP kodi</b>\n\n🏪 <b>${escapeTelegramHtml(
          rest.name
        )}</b>\n🔢 Kod: <code>${otp}</code>\n⏳ 5 daqiqa amal qiladi.`
      );
      res.json({ sent: true });
    } catch (error) {
      console.error("Resend partner OTP error:", error);
      res.status(500).json({ error: "Yangi OTP yuborib bo'lmadi." });
    }
  });

  // Partner Telegram Auth Login (for linked Telegram owner accounts)
  router.post("/auth/telegram/create", partnerLoginLimiter, async (req, res) => {
    try {
      const slug = String(req.body?.slug || "").trim().toLowerCase();
      if (!slug || !isDatabaseConfigured()) {
        return res.status(400).json({ error: "Restoran havolasi kerak." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.slug, slug))
        .limit(1);
      if (!rows.length || !rows[0].isActive) {
        return res.status(404).json({ error: "Restoran topilmadi yoki faol emas." });
      }
      const rest = rows[0];
      if (!rest.ownerTelegramId) {
        return res.status(400).json({
          error:
            "Bu restoranga hali Telegram hisob ulanmagan. Avval login/parol bilan kirib Profil bo'limida Telegram'ni ulang.",
        });
      }

      const code = await generateUniqueSixDigitCode(db);
      const sessionToken = crypto.randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await db.insert(partnerTelegramSessions).values({
        restaurantId: rest.id,
        purpose: "login",
        code,
        sessionToken,
        status: "pending",
        expiresAt,
      });

      const botUsername = getTelegramBotUsername();
      const deepLink = botUsername
        ? `https://t.me/${botUsername}?start=partner_auth_${code}`
        : null;

      res.json({
        code,
        sessionToken,
        deepLink,
        botUsername: botUsername || null,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      console.error("Partner Telegram auth create error:", error);
      res.status(500).json({ error: "Telegram kirish kodini yaratib bo'lmadi." });
    }
  });

  router.get("/auth/telegram/status", partnerOtpLimiter, async (req, res) => {
    try {
      const sessionToken = String(req.query.sessionToken || "").trim();
      if (!sessionToken) {
        return res.status(400).json({ error: "sessionToken talab qilinadi." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(partnerTelegramSessions)
        .where(eq(partnerTelegramSessions.sessionToken, sessionToken))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ status: "expired" });
      }
      const sess = rows[0];
      if (sess.purpose !== "login") {
        return res.status(400).json({ status: "expired" });
      }
      if (sess.status === "pending" && new Date(sess.expiresAt) < new Date()) {
        return res.json({ status: "expired" });
      }
      if (sess.status === "mismatch") {
        return res.json({
          status: "mismatch",
          error: "Bu Telegram akkaunti ushbu restoran egasiga tegishli emas.",
        });
      }
      if (sess.status === "verified" && sess.telegramId) {
        const [rRows, uRows] = await Promise.all([
          db.select().from(restaurants).where(eq(restaurants.id, sess.restaurantId)).limit(1),
          db.select().from(users).where(eq(users.telegramId, sess.telegramId)).limit(1),
        ]);
        const rest = rRows[0];
        if (!canTelegramUserAccessRestaurant(rest, sess.telegramId, uRows[0])) {
          return res.status(403).json({ status: "mismatch", error: "Ruxsat berilmadi." });
        }

        await db
          .update(partnerTelegramSessions)
          .set({ status: "consumed" })
          .where(eq(partnerTelegramSessions.id, sess.id));

        const issued = await issuePartnerSession({
          req,
          res,
          db,
          rest,
          methodLabel: "Telegram Auth",
          sendAlert: false,
        });
        return res.json({ status: "verified", ...issued });
      }

      res.json({ status: sess.status });
    } catch (error) {
      console.error("Partner Telegram auth status error:", error);
      res.status(500).json({ error: "Holatni tekshirib bo'lmadi." });
    }
  });

  // Passwordless Chrome / External Browser Login via Bot Single-Use Cryptographic Auth Key Hash
  router.post("/auth/telegram-hash", partnerLoginLimiter, enforceAuthIpLockdown("partner_hash"), async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const authHash = String(req.body?.authHash || "").trim();
      const slug = typeof req.body?.slug === "string" ? req.body.slug.trim().toLowerCase() : "";

      if (!/^[a-f0-9]{32,128}$/i.test(authHash) || !isDatabaseConfigured()) {
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_hash",
          targetEndpoint: "/api/partner/portal/auth/telegram-hash",
          attemptedIdentifier: slug || "hash",
          reason: "Noto'g'ri formatdagi Auth Hash bilan urinish",
        });
        if (strike.locked) {
          return res.status(429).json({
            error: "Xavfsizlik himoyasi: 5 marta noto'g'ri urinish sababli IP bloklandi!",
            securityLockdown: true,
            incident: strike.incident,
          });
        }
        return res.status(400).json({ error: "Kirish kaliti formati noto'g'ri." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      await db
        .delete(partnerTelegramSessions)
        .where(lt(partnerTelegramSessions.expiresAt, new Date()))
        .catch(() => {});

      const tokenHash = hashPartnerMagicToken(authHash);
      const consumed = await db
        .update(partnerTelegramSessions)
        .set({ status: "consumed" })
        .where(
          and(
            eq(partnerTelegramSessions.sessionToken, tokenHash),
            eq(partnerTelegramSessions.purpose, "magic_hash"),
            eq(partnerTelegramSessions.status, "pending"),
            gt(partnerTelegramSessions.expiresAt, new Date())
          )
        )
        .returning();

      if (!consumed.length) {
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_hash",
          targetEndpoint: "/api/partner/portal/auth/telegram-hash",
          attemptedIdentifier: slug || "hash",
          reason: "Yaroqsiz yoki eskirgan Auth Hash kaliti yuborildi",
        });
        if (strike.locked) {
          return res.status(429).json({
            error: "Xavfsizlik himoyasi: 5 marta xato Auth Hash sababli IP bloklandi!",
            securityLockdown: true,
            incident: strike.incident,
          });
        }
        return res.status(401).json({
          error:
            "Bir martalik kirish kaliti eskirgan, noto'g'ri yoki allaqachon ishlatilgan. Telegram botdan /partner orqali yangi havola oling.",
        });
      }

      const sess = consumed[0];
      const [rRows, uRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, sess.restaurantId)).limit(1),
        sess.telegramId
          ? db.select().from(users).where(eq(users.telegramId, sess.telegramId)).limit(1)
          : Promise.resolve([]),
      ]);
      const rest = rRows[0];
      if (!rest || !rest.isActive) {
        return res.status(403).json({ error: "Restoran topilmadi yoki faol emas." });
      }
      if (slug && rest.slug.toLowerCase() !== slug) {
        return res.status(403).json({ error: "Kirish kaliti boshqa restoran kabinetiga tegishli." });
      }
      if (!canTelegramUserAccessRestaurant(rest, sess.telegramId, uRows[0])) {
        return res.status(403).json({
          error: "Ushbu Telegram hisobida bu restoran kabinetiga kirish huquqi yo'q.",
        });
      }

      clearAuthAttemptCounter(req, "partner_hash");
      const issued = await issuePartnerSession({
        req,
        res,
        db,
        rest,
        methodLabel: "Bot Auth Key Hash (Chrome)",
      });
      res.json(issued);
    } catch (error) {
      console.error("Partner Telegram magic hash login error:", error);
      res.status(500).json({ error: "Auth kaliti bilan kirishda xatolik yuz berdi." });
    }
  });

  // Passwordless Telegram WebApp Login via HMAC-SHA256 verified initData
  router.post("/auth/telegram-webapp", partnerLoginLimiter, async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const slug = String(req.body?.slug || "").trim().toLowerCase();
      const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
      const botToken = getTelegramBotToken();

      if (!botToken) {
        return res.status(503).json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan." });
      }
      if (!slug || !initData || !isDatabaseConfigured()) {
        return res.status(400).json({ error: "Restoran havolasi va Telegram ma'lumoti kerak." });
      }

      const tgUser = verifyTelegramWebAppInitData(initData, botToken);
      if (!tgUser) {
        return res.status(401).json({ error: "Telegram WebApp imzosi tasdiqlanmadi." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const [rRows, dbUser] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.slug, slug)).limit(1),
        upsertTelegramUser(tgUser),
      ]);

      const rest = rRows[0];
      if (!rest || !rest.isActive) {
        return res.status(404).json({ error: "Restoran topilmadi yoki faol emas." });
      }
      if (dbUser.isBlocked) {
        return res.status(403).json({ error: "Hisobingiz bloklangan." });
      }
      if (!canTelegramUserAccessRestaurant(rest, tgUser.id, dbUser)) {
        return res.status(403).json({
          error: "Bu Telegram hisobi ushbu restoran kabinetiga bog'lanmagan.",
        });
      }

      if (
        rest.ownerTelegramId?.trim() === tgUser.id &&
        (tgUser.username ?? null) !== rest.partnerTelegramUsername
      ) {
        await db
          .update(restaurants)
          .set({
            partnerTelegramUsername: tgUser.username ?? null,
            updatedAt: new Date(),
          })
          .where(eq(restaurants.id, rest.id))
          .catch(() => {});
      }

      const issued = await issuePartnerSession({
        req,
        res,
        db,
        rest,
        methodLabel: "Telegram WebApp",
      });
      res.json(issued);
    } catch (error) {
      console.error("Partner Telegram WebApp login error:", error);
      res.status(500).json({ error: "Telegram WebApp orqali kirishda xatolik yuz berdi." });
    }
  });

  // List restaurants owned by Telegram WebApp user (for /partner selector inside Telegram)
  router.post("/auth/telegram-webapp-directory", partnerLoginLimiter, async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
      const botToken = getTelegramBotToken();
      if (!botToken || !initData || !isDatabaseConfigured()) {
        return res.json({ restaurants: [] });
      }
      const tgUser = verifyTelegramWebAppInitData(initData, botToken);
      if (!tgUser) {
        return res.status(401).json({ error: "Telegram WebApp imzosi tasdiqlanmadi." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const [allRests, dbUser] = await Promise.all([
        db.select().from(restaurants).orderBy(restaurants.id),
        upsertTelegramUser(tgUser),
      ]);
      const accessible = allRests
        .filter((r) => canTelegramUserAccessRestaurant(r, tgUser.id, dbUser))
        .map((r) => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          partnerCategory: r.partnerCategory,
          address: r.address,
          logoUrl: r.logoUrl,
          isVerified: r.isVerified,
        }));
      res.json({ restaurants: accessible });
    } catch (error) {
      console.error("Partner Telegram WebApp directory error:", error);
      res.status(500).json({ error: "Restoranlarni yuklab bo'lmadi." });
    }
  });

  // Self-service Forgot Login / Password Recovery (Telegram OTP, Telegram Bot Auth, or Authenticator TOTP)
  router.post("/recovery/start", partnerLoginLimiter, enforceAuthIpLockdown("partner_otp"), async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const slug = String(req.body?.slug || "").trim().toLowerCase();
      const mode =
        req.body?.mode === "telegram_auth"
          ? "telegram_auth"
          : req.body?.mode === "totp"
          ? "totp"
          : "telegram_code";

      if (!slug || !isDatabaseConfigured()) {
        return res.status(400).json({ error: "Restoran havolasi kerak." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.slug, slug))
        .limit(1);
      if (!rows.length || !rows[0].isActive) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rows[0];

      if (mode === "totp") {
        if (!rest.partnerTotpSecret) {
          return res.status(400).json({
            error: "Ushbu kabinetga Google Authenticator (TOTP) ulanmagan.",
          });
        }
        await db
          .update(restaurants)
          .set({ partnerOtpAttempts: 0, updatedAt: new Date() })
          .where(eq(restaurants.id, rest.id));
        return res.json({
          mode: "totp",
          sent: false,
          message: "Google Authenticator / Authy ilovangizdagi joriy 6 xonali kodni kiriting.",
        });
      }

      if (!rest.ownerTelegramId) {
        return res.status(400).json({
          error:
            rest.partnerTotpSecret
              ? "Telegram hisobi bog'lanmagan. Authenticator (2FA) kodi bilan tiklashdan foydalaning."
              : "Bu restoranga Telegram hisobi bog'lanmagan. Tiklash uchun admin orqali Telegram ID biriktirilishi kerak.",
        });
      }

      if (mode === "telegram_auth") {
        const code = await generateUniqueSixDigitCode(db);
        const sessionToken = crypto.randomBytes(24).toString("hex");
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

        await db.insert(partnerTelegramSessions).values({
          restaurantId: rest.id,
          purpose: "recover",
          code,
          sessionToken,
          status: "pending",
          expiresAt,
        });

        const botUsername = getTelegramBotUsername();
        const deepLink = botUsername
          ? `https://t.me/${botUsername}?start=partner_recover_${code}`
          : null;

        return res.json({
          mode: "telegram_auth",
          code,
          sessionToken,
          deepLink,
          botUsername: botUsername || null,
          expiresAt: expiresAt.toISOString(),
        });
      }

      if (!isTelegramConfigured()) {
        return res.status(503).json({ error: "Telegram bot hozircha sozlanmagan." });
      }

      const otp = generateSpecialNumericCode();
      await db
        .update(restaurants)
        .set({
          partnerOtpCodeHash: hashOtpCode(otp),
          partnerOtpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
          partnerOtpPurpose: "recovery",
          partnerOtpAttempts: 0,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, rest.id));

      const sent = await sendTelegramMessage(
        rest.ownerTelegramId,
        `🔑 <b>Login va Parolni Tiklash Kodi</b>\n\n🏪 <b>${escapeTelegramHtml(
          rest.name
        )}</b>\n👤 Sizning loginingiz: <code>${escapeTelegramHtml(
          rest.loginUsername || "hali o'rnatilmagan"
        )}</code>\n🔢 Tiklash OTP kodi: <code>${otp}</code>\n⏳ 10 daqiqa amal qiladi.\n\n⚠️ Agar bu so'rovni siz yubormagan bo'lsangiz, e'tibor bermang.`
      );
      if (!sent) {
        return res.status(502).json({
          error: "Telegramga tiklash kodini yuborib bo'lmadi. Botga /start bosilganini tekshiring.",
        });
      }

      res.json({
        mode: "telegram_code",
        sent: true,
        message: "6 xonali tiklash kodi va loginingiz ulangan Telegram hisobingizga yuborildi!",
      });
    } catch (error) {
      console.error("Partner recovery start error:", error);
      res.status(500).json({ error: "Tiklash jarayonini boshlab bo'lmadi." });
    }
  });

  router.get("/recovery/poll", partnerOtpLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const sessionToken = String(req.query.sessionToken || "").trim();
      if (!sessionToken) {
        return res.status(400).json({ error: "sessionToken talab qilinadi." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(partnerTelegramSessions)
        .where(eq(partnerTelegramSessions.sessionToken, sessionToken))
        .limit(1);
      if (!rows.length) {
        return res.status(404).json({ status: "expired" });
      }
      const sess = rows[0];
      if (sess.purpose !== "recover") {
        return res.status(400).json({ status: "expired" });
      }
      if (sess.status === "pending" && new Date(sess.expiresAt) < new Date()) {
        return res.json({ status: "expired" });
      }
      if (sess.status === "mismatch") {
        return res.json({
          status: "mismatch",
          error: "Bu Telegram akkaunti ushbu restoran egasi emas.",
        });
      }
      if (sess.status === "verified" && sess.telegramId) {
        const rRows = await db
          .select()
          .from(restaurants)
          .where(eq(restaurants.id, sess.restaurantId))
          .limit(1);
        const rest = rRows[0];
        if (!rest || rest.ownerTelegramId !== sess.telegramId) {
          return res.status(403).json({ status: "mismatch", error: "Ruxsat berilmadi." });
        }
        await db
          .update(partnerTelegramSessions)
          .set({ status: "consumed" })
          .where(eq(partnerTelegramSessions.id, sess.id));

        const recoveryToken = createSessionToken(
          {
            userId: rest.ownerUserId || 0,
            telegramId: rest.ownerTelegramId,
            role: "partner_recovery",
            restaurantId: rest.id,
            restaurantSlug: rest.slug,
          },
          600
        );
        return res.json({
          status: "verified",
          recoveryToken,
          revealedUsername: rest.loginUsername || null,
        });
      }

      res.json({ status: sess.status });
    } catch (error) {
      console.error("Partner recovery poll error:", error);
      res.status(500).json({ error: "Holatni tekshirib bo'lmadi." });
    }
  });

  router.post("/recovery/confirm-code", partnerOtpLimiter, enforceAuthIpLockdown("partner_otp"), async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const slug = String(req.body?.slug || "").trim().toLowerCase();
      const code = String(req.body?.code || "").replace(/\s+/g, "").trim();
      if (!slug || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "6 xonali tiklash kodini kiriting." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.slug, slug))
        .limit(1);
      if (!rows.length || !rows[0].isActive) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rows[0];
      const attempts = Number(rest.partnerOtpAttempts || 0);
      if (attempts >= 5) {
        await db
          .update(restaurants)
          .set({
            partnerOtpCodeHash: null,
            partnerOtpExpiresAt: null,
            partnerOtpPurpose: null,
            updatedAt: new Date(),
          })
          .where(eq(restaurants.id, rest.id));
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_otp",
          targetEndpoint: "/api/partner/portal/recovery/confirm-code",
          attemptedIdentifier: rest.slug,
          reason: "Tiklash OTP kodi 5 marta xato kiritildi",
        });
        return res.status(429).json({
          error: "Kod 5 marta xato kiritildi. Yangi tiklash kodini so'rang.",
          securityLockdown: strike.locked,
          incident: strike.incident,
        });
      }

      const telegramValid =
        rest.partnerOtpPurpose === "recovery" &&
        Boolean(rest.partnerOtpExpiresAt) &&
        new Date(rest.partnerOtpExpiresAt!) > new Date() &&
        verifyOtpCodeHash(code, rest.partnerOtpCodeHash);

      const totpValid = Boolean(
        rest.partnerTotpSecret &&
          verifySync({
            secret: rest.partnerTotpSecret,
            token: code,
            epochTolerance: 30,
          }).valid
      );

      if (!telegramValid && !totpValid) {
        await db
          .update(restaurants)
          .set({ partnerOtpAttempts: attempts + 1, updatedAt: new Date() })
          .where(eq(restaurants.id, rest.id));
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "partner_otp",
          targetEndpoint: "/api/partner/portal/recovery/confirm-code",
          attemptedIdentifier: rest.slug,
          reason: "Hamkor tiklash OTP kodi noto'g'ri kiritildi",
        });
        if (strike.locked) {
          return res.status(429).json({
            error: "Xavfsizlik himoyasi: 5 marta xato OTP sababli IP bloklandi!",
            securityLockdown: true,
            incident: strike.incident,
          });
        }
        return res.status(401).json({
          error: `Tiklash kodi noto'g'ri yoki muddati tugagan. (${strike.remainingAttempts} ta urinish qoldi)`,
          remainingAttempts: strike.remainingAttempts,
        });
      }

      clearAuthAttemptCounter(req, "partner_otp");
      await db
        .update(restaurants)
        .set({
          partnerOtpCodeHash: null,
          partnerOtpExpiresAt: null,
          partnerOtpPurpose: null,
          partnerOtpAttempts: 0,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, rest.id));

      const recoveryToken = createSessionToken(
        {
          userId: rest.ownerUserId || 0,
          telegramId: rest.ownerTelegramId,
          role: "partner_recovery",
          restaurantId: rest.id,
          restaurantSlug: rest.slug,
        },
        600
      );

      res.json({
        recoveryToken,
        revealedUsername: rest.loginUsername || null,
      });
    } catch (error) {
      console.error("Partner recovery confirm error:", error);
      res.status(500).json({ error: "Tiklash kodini tasdiqlab bo'lmadi." });
    }
  });

  router.post("/recovery/reset", partnerLoginLimiter, enforceAuthIpLockdown("partner_otp"), async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const recoveryToken = String(req.body?.recoveryToken || "").trim();
      const newPassword = String(req.body?.newPassword || "");
      const rawNewUsername =
        typeof req.body?.newUsername === "string"
          ? req.body.newUsername
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_.-]/g, "")
              .slice(0, 50)
          : "";

      const payload = verifySessionToken(recoveryToken);
      if (!payload || payload.role !== "partner_recovery" || !payload.restaurantId) {
        return res.status(401).json({
          error: "Tiklash sessiyasi yaroqsiz yoki muddati tugagan. Qaytadan tasdiqlang.",
        });
      }
      const pwErr = validateStrongPartnerPassword(newPassword);
      if (pwErr) {
        return res.status(400).json({ error: pwErr });
      }
      if (rawNewUsername && rawNewUsername.length < 3) {
        return res.status(400).json({
          error: "Login kamida 3 ta belgidan iborat bo'lishi kerak.",
        });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const allRests = await db.select().from(restaurants);
      const rest = allRests.find((r) => r.id === payload.restaurantId);
      if (!rest || !rest.isActive) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      const finalUsername = rawNewUsername || rest.loginUsername;
      if (!finalUsername) {
        return res.status(400).json({ error: "Hamkor loginini kiriting." });
      }
      if (
        allRests.some(
          (r) =>
            r.id !== rest.id &&
            (r.loginUsername || "").trim().toLowerCase() === finalUsername.toLowerCase()
        )
      ) {
        return res.status(409).json({ error: `"${finalUsername}" logini allaqachon band.` });
      }

      const updatedRows = await db
        .update(restaurants)
        .set({
          loginUsername: finalUsername,
          loginPasswordHash: hashPassword(newPassword),
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, rest.id))
        .returning();

      const fresh = updatedRows[0] || rest;

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${fresh.name}`,
        action: "partner_password_recovered",
        entityType: "restaurants",
        entityId: String(fresh.id),
        details: `Login: ${finalUsername} (Telegram tiklash orqali)`,
      });

      if (fresh.ownerTelegramId && isTelegramConfigured()) {
        await sendTelegramMessage(
          fresh.ownerTelegramId,
          `✅ <b>Hamkor login va paroli yangilandi!</b>\n\n🏪 <b>${escapeTelegramHtml(
            fresh.name
          )}</b>\n👤 Login: <code>${escapeTelegramHtml(finalUsername)}</code>`
        ).catch(() => {});
      }

      const issued = await issuePartnerSession({
        req,
        res,
        db,
        rest: fresh,
        methodLabel: "Login/Parol tiklash",
        sendAlert: false,
      });
      res.json({ ok: true, ...issued });
    } catch (error) {
      console.error("Partner recovery reset error:", error);
      res.status(500).json({ error: "Parolni yangilab bo'lmadi." });
    }
  });

  router.post("/logout", (req, res) => {
    clearSessionCookie(res, PARTNER_COOKIE_NAME, req);
    res.json({ ok: true });
  });

  // Load authenticated partner dashboard workspace data
  router.get("/me", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const restaurantId = req.auth!.restaurantId!;

      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);

      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];

      setNoStoreHeaders(res);
      const [restProducts, allCategories, allQuotes, allOrders, st, payoutRows, reviewRows] = await Promise.all([
        db.select().from(products).where(eq(products.restaurantId, rest.id)).orderBy(desc(products.id)),
        db.select().from(categories).where(eq(categories.isActive, true)).orderBy(categories.sortOrder, categories.id),
        db
          .select()
          .from(aiCakes)
          .where(and(eq(aiCakes.matchedRestaurantId, rest.id), ne(aiCakes.quoteStatus, "generated")))
          .orderBy(desc(aiCakes.createdAt)),
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(200),
        getCanonicalStoreSettings(db),
        db
          .select()
          .from(partnerPayouts)
          .where(eq(partnerPayouts.restaurantId, rest.id))
          .orderBy(desc(partnerPayouts.paidAt)),
        db.select().from(reviews).orderBy(desc(reviews.createdAt)).limit(200),
      ]);

      const restProductIds = new Set(restProducts.map((p) => p.id));
      const restProductMap = new Map(restProducts.map((p) => [p.id, p]));
      const restAiCakeIds = new Set(allQuotes.map((q) => q.id));

      const ownedOrdersRaw = allOrders.filter((o) => {
        if (o.restaurantId != null) {
          return o.restaurantId === rest.id;
        }
        const items = Array.isArray(o.itemsJson) ? o.itemsJson : [];
        return items.some(
          (it) =>
            (it.aiCakeId && restAiCakeIds.has(Number(it.aiCakeId))) ||
            (it.productId && restProductIds.has(Number(it.productId)))
        );
      });

      const readyCakeReqRows = await db
        .select()
        .from(readyCakeEditRequests)
        .where(eq(readyCakeEditRequests.restaurantId, rest.id))
        .orderBy(desc(readyCakeEditRequests.createdAt))
        .limit(80);

      const relevantUserIds = Array.from(
        new Set([
          ...ownedOrdersRaw.map((o) => o.userId),
          ...allQuotes.map((q) => q.userId).filter((id): id is number => typeof id === "number" && id > 0),
          ...readyCakeReqRows.map((rq) => rq.userId),
        ])
      );
      const scopedUsers =
        relevantUserIds.length > 0
          ? await db
              .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                phone: users.phone,
              })
              .from(users)
              .where(inArray(users.id, relevantUserIds))
          : [];
      const userMap = new Map(scopedUsers.map((u) => [u.id, u]));

      const restOrders = ownedOrdersRaw.map((o) => {
        const cust = userMap.get(o.userId);
        const { adminNote: _adminNote, ...safeOrder } = o;
        return {
          ...safeOrder,
          customerName: cust ? `${cust.firstName}${cust.lastName ? " " + cust.lastName : ""}` : "Mijoz",
          customerPhone: o.phone || cust?.phone || null,
        };
      });

      const restOrderIdSet = new Set(restOrders.map((o) => o.id));
      const partnerReviews = reviewRows
        .filter(
          (rv) =>
            rv.restaurantId === rest.id ||
            (rv.productId && restProductIds.has(rv.productId)) ||
            restOrderIdSet.has(rv.orderId)
        )
        .map((rv) => {
          const prod = rv.productId ? restProductMap.get(rv.productId) : null;
          return {
            id: rv.id,
            orderId: rv.orderId,
            productId: rv.productId,
            productName: prod?.name || null,
            rating: Number(rv.rating || 5),
            comment: rv.comment || null,
            reviewerName: rv.reviewerName || "Mijoz",
            createdAt: rv.createdAt,
          };
        });

      const enrichedQuotes = allQuotes.map((q) => {
        const cust = q.userId ? userMap.get(q.userId) : undefined;
        return {
          ...q,
          creatorName: cust?.firstName || "Mijoz",
        };
      });

      const validOrders = restOrders.filter((o) => o.status !== "cancelled");
      const totalRevenue = validOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
      const totalNetPayout = validOrders.reduce((sum, o) => {
        const subtotal = Number(o.subtotalAmount || 0);
        const extras = Number(o.birthdayExtrasTotal || 0);
        const delivery = o.deliverySpeed === "scheduled" ? Number(o.deliveryFee || 0) : 0;
        const gross = subtotal + extras + delivery;
        return sum + (gross > 0 ? gross : Math.max(0, Number(o.totalAmount || 0) - Number(o.serviceFee || 0)));
      }, 0);
      const totalServiceFee = validOrders.reduce((sum, o) => sum + Number(o.serviceFee || 0), 0);
      const paidOrdersTotal = validOrders
        .filter((o) => o.paymentStatus === "paid")
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
      const totalPaidOut = payoutRows.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const pendingPayoutBalance = Math.max(0, totalNetPayout - totalPaidOut);

      // 7-day daily revenue & order count trend
      const dailyTrendMap = new Map<string, { dateKey: string; label: string; orders: number; revenue: number }>();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400_000);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString("uz-UZ", { day: "2-digit", month: "2-digit" });
        dailyTrendMap.set(key, { dateKey: key, label, orders: 0, revenue: 0 });
      }
      for (const ord of validOrders) {
        const key = new Date(ord.createdAt).toISOString().slice(0, 10);
        const bucket = dailyTrendMap.get(key);
        if (bucket) {
          bucket.orders += 1;
          bucket.revenue += Number(ord.totalAmount || 0);
        }
      }

      // Payment method breakdown
      const paymentMap = new Map<string, { method: string; count: number; amount: number }>();
      for (const ord of validOrders) {
        const method = String(ord.paymentMethod || "TolovGo");
        const entry = paymentMap.get(method) || { method, count: 0, amount: 0 };
        entry.count += 1;
        entry.amount += Number(ord.totalAmount || 0);
        paymentMap.set(method, entry);
      }

      const avgReviewRating =
        partnerReviews.length > 0
          ? Number(
              (
                partnerReviews.reduce((sum, r) => sum + Number(r.rating || 5), 0) /
                partnerReviews.length
              ).toFixed(1)
            )
          : Number(rest.rating || 4.9);

      const enrichedReadyCakeRequests = readyCakeReqRows.map((rq) => {
        const cust = userMap.get(rq.userId);
        const prod = restProductMap.get(rq.productId);
        return {
          ...rq,
          productName: prod?.name || "Tayyor tort",
          productImage: prod?.imageUrl || null,
          productBasePrice: prod?.price ?? null,
          customerName: cust ? `${cust.firstName}${cust.lastName ? " " + cust.lastName : ""}` : "Mijoz",
          customerPhone: rq.deliveryPhone || cust?.phone || null,
        };
      });

      res.json({
        restaurant: sanitizeRestaurant(rest),
        products: restProducts,
        categories: allCategories,
        quotes: enrichedQuotes,
        readyCakeRequests: enrichedReadyCakeRequests,
        orders: restOrders,
        payouts: payoutRows,
        reviews: partnerReviews,
        telegramBotUsername: getTelegramBotUsername() || null,
        adminDeliveryStandard: {
          pickupBonusAmount: Number(st?.pickupBonusAmount ?? 3400),
          scheduledDeliveryFee: Number(st?.scheduledDeliveryFee ?? 12000),
          readyCakeMinMinutes: Number(st?.readyCakeMinMinutes ?? 45),
          selfDeliveryMinHours: Number(st?.selfDeliveryMinHours ?? 3),
          selfDeliveryStandardHoursMax: Number(st?.selfDeliveryStandardHoursMax ?? 24),
          selfDeliveryMaxDays: Number(st?.selfDeliveryMaxDays ?? 10),
          selfDeliveryTimeSlots: Array.isArray(st?.selfDeliveryTimeSlots)
            ? st.selfDeliveryTimeSlots
            : ["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00", "18:00 – 21:00", "21:00 – 23:00"],
        },
        finance: {
          totalRevenue,
          totalNetPayout,
          totalServiceFee,
          paidOrdersTotal,
          totalPaidOut,
          pendingPayoutBalance,
          platformCommissionPercent: Number(st?.platformCommissionPercent ?? 5),
          dailyTrend: Array.from(dailyTrendMap.values()),
          paymentBreakdown: Array.from(paymentMap.values()),
        },
        stats: {
          totalProducts: restProducts.length,
          activeProducts: restProducts.filter((p) => p.isActive && !p.isDraft).length,
          draftProducts: restProducts.filter((p) => p.isDraft).length,
          pendingQuotes: enrichedQuotes.filter((q) => q.quoteStatus === "pending_quote").length,
          pendingReadyCakeRequests: enrichedReadyCakeRequests.filter((rq) => rq.status === "pending").length,
          activeOrders: restOrders.filter((o) => !["completed", "cancelled"].includes(o.status)).length,
          totalOrders: restOrders.length,
          totalRevenue,
          totalNetPayout,
          totalPaidOut,
          pendingPayoutBalance,
          reviewsCount: partnerReviews.length,
          avgRating: avgReviewRating,
        },
      });
    } catch (error) {
      console.error("Partner /me error:", error);
      res.status(500).json({ error: "Hamkor ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Update Partner Profile & Legal / Tax Details (for official fiscal receipts)
  router.patch("/profile", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();

      const patch: Record<string, unknown> = { updatedAt: new Date() };

      if (typeof req.body?.ownerName === "string") {
        patch.ownerName = req.body.ownerName.trim().slice(0, 120) || null;
      }
      if (typeof req.body?.ownerPhone === "string") {
        const cleanPhone = req.body.ownerPhone.trim().slice(0, 40);
        patch.ownerPhone = cleanPhone ? encryptField(cleanPhone) : null;
      }
      if (typeof req.body?.legalName === "string") {
        const cleanLegal = req.body.legalName.trim().slice(0, 180);
        patch.legalName = cleanLegal ? encryptField(cleanLegal) : null;
      }
      if (typeof req.body?.stirInn === "string") {
        const cleanedStir = req.body.stirInn.replace(/\D/g, "").slice(0, 14);
        if (cleanedStir && cleanedStir.length !== 9 && cleanedStir.length !== 14) {
          return res.status(400).json({
            error: "STIR (INN) 9 ta raqamdan (yoki JSHSHIR 14 ta raqamdan) iborat bo'lishi kerak.",
          });
        }
        patch.stirInn = cleanedStir ? encryptField(cleanedStir) : null;
      }
      if (typeof req.body?.mfo === "string") {
        const cleanedMfo = req.body.mfo.replace(/\D/g, "").slice(0, 5);
        if (cleanedMfo && cleanedMfo.length !== 5) {
          return res.status(400).json({ error: "Bank MFO kodi 5 ta raqamdan iborat bo'lishi kerak." });
        }
        patch.mfo = cleanedMfo ? encryptField(cleanedMfo) : null;
      }
      if (typeof req.body?.bankAccount === "string") {
        const cleanedAcc = req.body.bankAccount.replace(/\s+/g, "").slice(0, 34);
        patch.bankAccount = cleanedAcc ? encryptField(cleanedAcc) : null;
      }
      if (req.body?.vatRate != null) {
        const vat = Number(req.body.vatRate);
        if (![0, 12, 15].includes(vat)) {
          return res.status(400).json({ error: "QQS stavkasi 0% yoki 12% bo'lishi kerak." });
        }
        patch.vatRate = vat;
      }
      if (typeof req.body?.fiscalTerminalId === "string") {
        const cleanTerm = req.body.fiscalTerminalId.trim().slice(0, 60);
        patch.fiscalTerminalId = cleanTerm ? encryptField(cleanTerm) : null;
      }
      if (typeof req.body?.phone === "string") {
        patch.phone = req.body.phone.trim().slice(0, 40) || null;
      }
      if (typeof req.body?.address === "string" && req.body.address.trim()) {
        patch.address = req.body.address.trim().slice(0, 200);
      }
      if (typeof req.body?.pickupAddressNote === "string") {
        patch.pickupAddressNote = req.body.pickupAddressNote.trim().slice(0, 200) || null;
      }
      if (req.body?.latitude !== undefined || req.body?.longitude !== undefined) {
        if (req.body?.latitude === null || req.body?.longitude === null) {
          patch.latitude = null;
          patch.longitude = null;
          patch.locationUpdatedAt = null;
        } else {
          const lat = Number(req.body?.latitude);
          const lon = Number(req.body?.longitude);
          if (
            Number.isFinite(lat) &&
            Number.isFinite(lon) &&
            lat >= -90 &&
            lat <= 90 &&
            lon >= -180 &&
            lon <= 180
          ) {
            patch.latitude = lat;
            patch.longitude = lon;
            patch.locationUpdatedAt = new Date();
          } else {
            return res.status(400).json({ error: "Xarita koordinatalari noto'g'ri." });
          }
        }
      }

      const updated = await db
        .update(restaurants)
        .set(patch)
        .where(eq(restaurants.id, restaurantId))
        .returning();

      if (!updated.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${updated[0].name}`,
        action: "partner_profile_updated",
        entityType: "restaurants",
        entityId: String(restaurantId),
        details: `Yuridik profil/STIR yangilandi`,
      });

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner profile update error:", error);
      res.status(500).json({ error: "Profil ma'lumotlarini saqlab bo'lmadi." });
    }
  });

  // Self-service Partner Credentials Update (Login & Password inside Dashboard)
  router.post("/security/credentials", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      const currentPassword = String(req.body?.currentPassword || "");
      const otpCode = String(req.body?.otpCode || "").replace(/\s+/g, "").trim();
      const rawUsername =
        typeof req.body?.loginUsername === "string"
          ? req.body.loginUsername
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_.-]/g, "")
              .slice(0, 50)
          : "";
      const newPassword = String(req.body?.newPassword || "");

      await ensureDatabaseReady();
      const db = getDb();
      const allRests = await db.select().from(restaurants);
      const rest = allRests.find((r) => r.id === restaurantId);
      if (!rest) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      // If password already exists, require currentPassword OR valid 6-digit OTP
      if (rest.loginPasswordHash) {
        const passOk = currentPassword && verifyPassword(currentPassword, rest.loginPasswordHash);
        const otpOk = otpCode ? await verifyPartnerOtpAgainstRecord(rest, otpCode, "security") : false;
        if (!passOk && !otpOk) {
          return res.status(403).json({
            error: "O'zgartirishni tasdiqlash uchun amaldagi parolni (yoki OTP kodni) kiriting.",
          });
        }
      }

      const nextUsername = rawUsername || rest.loginUsername;
      if (!nextUsername || nextUsername.length < 3) {
        return res.status(400).json({ error: "Login kamida 3 ta belgidan iborat bo'lishi kerak." });
      }
      if (
        allRests.some(
          (r) =>
            r.id !== rest.id &&
            (r.loginUsername || "").trim().toLowerCase() === nextUsername.toLowerCase()
        )
      ) {
        return res.status(409).json({ error: `"${nextUsername}" logini allaqachon band.` });
      }

      const patch: Record<string, unknown> = {
        loginUsername: nextUsername,
        updatedAt: new Date(),
      };
      if (newPassword) {
        const pwErr = validateStrongPartnerPassword(newPassword);
        if (pwErr) {
          return res.status(400).json({ error: pwErr });
        }
        patch.loginPasswordHash = hashPassword(newPassword);
      } else if (!rest.loginPasswordHash) {
        return res.status(400).json({ error: "Birinchi marta sozlashda kamida 8 belgili (harf + raqam) parol kiriting." });
      }

      const updated = await db
        .update(restaurants)
        .set(patch)
        .where(eq(restaurants.id, rest.id))
        .returning();

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: "partner_credentials_updated",
        entityType: "restaurants",
        entityId: String(rest.id),
        details: `Login: ${nextUsername}${newPassword ? " (parol yangilandi)" : ""}`,
      });

      if (rest.ownerTelegramId && isTelegramConfigured()) {
        await sendTelegramMessage(
          rest.ownerTelegramId,
          `🔐 <b>Kabinet login/paroli yangilandi</b>\n\n🏪 <b>${escapeTelegramHtml(
            rest.name
          )}</b>\n👤 Login: <code>${escapeTelegramHtml(nextUsername)}</code>`
        ).catch(() => {});
      }

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner credentials update error:", error);
      res.status(500).json({ error: "Login va parolni yangilab bo'lmadi." });
    }
  });

  // Link Telegram Account from inside Partner Profile
  router.post("/security/telegram/link/create", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();

      const code = await generateUniqueSixDigitCode(db);
      const sessionToken = crypto.randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await db.insert(partnerTelegramSessions).values({
        restaurantId,
        purpose: "link",
        code,
        sessionToken,
        status: "pending",
        expiresAt,
      });

      const botUsername = getTelegramBotUsername();
      const deepLink = botUsername
        ? `https://t.me/${botUsername}?start=partner_link_${code}`
        : null;

      res.json({
        code,
        sessionToken,
        deepLink,
        botUsername: botUsername || null,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      console.error("Partner Telegram link create error:", error);
      res.status(500).json({ error: "Telegram ulash havolasini yaratib bo'lmadi." });
    }
  });

  router.get("/security/telegram/link/status", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      const sessionToken = String(req.query.sessionToken || "").trim();
      if (!sessionToken) {
        return res.status(400).json({ error: "sessionToken talab qilinadi." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(partnerTelegramSessions)
        .where(
          and(
            eq(partnerTelegramSessions.sessionToken, sessionToken),
            eq(partnerTelegramSessions.restaurantId, restaurantId)
          )
        )
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ status: "expired" });
      }
      const sess = rows[0];
      if (sess.status === "pending" && new Date(sess.expiresAt) < new Date()) {
        return res.json({ status: "expired" });
      }
      if (sess.status === "verified") {
        const rRows = await db
          .select()
          .from(restaurants)
          .where(eq(restaurants.id, restaurantId))
          .limit(1);
        await db
          .update(partnerTelegramSessions)
          .set({ status: "consumed" })
          .where(eq(partnerTelegramSessions.id, sess.id));
        return res.json({
          status: "verified",
          restaurant: sanitizeRestaurant(rRows[0]),
        });
      }
      res.json({ status: sess.status });
    } catch (error) {
      console.error("Partner Telegram link poll error:", error);
      res.status(500).json({ error: "Holatni tekshirib bo'lmadi." });
    }
  });

  router.post("/security/telegram/unlink", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();
      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];
      if (!rest.loginUsername || !rest.loginPasswordHash) {
        return res.status(400).json({
          error: "Telegram'ni uzishdan oldin login va parol o'rnating — aks holda kabinetga kira olmaysiz.",
        });
      }

      const nextOtpMethod = rest.partnerTotpSecret ? "totp" : "telegram";
      const nextOtpEnabled = rest.partnerOtpEnabled && Boolean(rest.partnerTotpSecret);

      const updated = await db
        .update(restaurants)
        .set({
          ownerTelegramId: null,
          partnerTelegramUsername: null,
          partnerOtpMethod: nextOtpMethod,
          partnerOtpEnabled: nextOtpEnabled,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, restaurantId))
        .returning();

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner Telegram unlink error:", error);
      res.status(500).json({ error: "Telegram hisobini uzib bo'lmadi." });
    }
  });

  // Partner Authenticator TOTP 2FA Setup (saves to partnerTotpPendingSecret until verified)
  router.post("/security/otp/totp/setup", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();
      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];
      const secret = generateSecret();
      const otpauthUrl = generateURI({
        strategy: "totp",
        issuer: "SweetMarket Hamkor",
        label: rest.loginUsername || rest.slug,
        secret,
      });

      let qrDataUrl: string | null = null;
      let qrFallback = false;
      try {
        qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
          errorCorrectionLevel: "M",
          margin: 2,
          width: 240,
        });
      } catch (qrErr) {
        console.warn("Partner TOTP QR fallback activated:", qrErr);
        qrFallback = true;
      }

      await db
        .update(restaurants)
        .set({ partnerTotpPendingSecret: secret, updatedAt: new Date() })
        .where(eq(restaurants.id, restaurantId));

      let telegramSent = false;
      if (req.body?.sendToTelegram && rest.ownerTelegramId && isTelegramConfigured()) {
        const sent = await sendTelegramMessage(
          rest.ownerTelegramId,
          `🛡️ <b>Hamkor 2FA Authenticator Kaliti</b>\n\n🏪 <b>${escapeTelegramHtml(
            rest.name
          )}</b>\nGoogle Authenticator / Authy ilovasiga kiritish uchun maxfiy kalit:\n\n<code>${secret}</code>\n\nSo'ngra Profil & Xavfsizlik bo'limida 6 xonali kodni tasdiqlang.`
        ).catch(() => null);
        telegramSent = Boolean(sent);
      }

      res.json({ secret, otpauthUrl, qrDataUrl, qrFallback, telegramSent });
    } catch (error) {
      console.error("Partner TOTP setup error:", error);
      res.status(500).json({ error: "Authenticator QR kodini yaratib bo'lmadi." });
    }
  });

  router.post("/security/otp/totp/verify-enable", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const restaurantId = req.auth!.restaurantId!;
      const code = String(req.body?.code || "").replace(/\s+/g, "").trim();
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "6 xonali Authenticator kodini kiriting." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      const rest = rRows[0];
      const candidateSecret = rest?.partnerTotpPendingSecret || rest?.partnerTotpSecret;
      if (!rest || !candidateSecret) {
        return res.status(400).json({ error: "Avval Authenticator QR kodini yarating." });
      }
      const check = verifySync({
        secret: candidateSecret,
        token: code,
        epochTolerance: 30,
      });
      if (!check.valid) {
        return res.status(400).json({ error: "6 xonali Authenticator kodi noto'g'ri." });
      }

      const nextMethod =
        rest.partnerOtpEnabled && rest.ownerTelegramId && rest.partnerOtpMethod === "telegram"
          ? "both"
          : rest.partnerOtpMethod === "both" && rest.ownerTelegramId
          ? "both"
          : "totp";

      const updated = await db
        .update(restaurants)
        .set({
          partnerTotpSecret: candidateSecret,
          partnerTotpPendingSecret: null,
          partnerOtpEnabled: true,
          partnerOtpMethod: nextMethod,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, restaurantId))
        .returning();

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner TOTP verify error:", error);
      res.status(500).json({ error: "Authenticator 2FA ni yoqib bo'lmadi." });
    }
  });

  // Configure OTP protection method & enabled flag (Telegram Bot OTP / TOTP / Both / Off)
  router.post("/security/otp/config", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      const enabled = Boolean(req.body?.enabled);
      const requestedMethod = String(req.body?.method || "telegram");
      const currentPassword = String(req.body?.currentPassword || "");

      if (!["telegram", "totp", "both"].includes(requestedMethod)) {
        return res.status(400).json({ error: "Yaroqsiz OTP usuli tanlandi." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];

      // Require password verification when disabling active OTP protection
      if (!enabled && rest.partnerOtpEnabled && rest.loginPasswordHash) {
        if (!currentPassword || !verifyPassword(currentPassword, rest.loginPasswordHash)) {
          return res.status(403).json({
            error: "OTP himoyasini o'chirish uchun amaldagi parolni kiriting.",
          });
        }
      }

      if (enabled) {
        if ((requestedMethod === "telegram" || requestedMethod === "both") && !rest.ownerTelegramId) {
          return res.status(400).json({
            error: "Telegram OTP yoqish uchun avval Telegram hisobingizni ulang.",
          });
        }
        if ((requestedMethod === "totp" || requestedMethod === "both") && !rest.partnerTotpSecret) {
          return res.status(400).json({
            error: "Authenticator OTP yoqish uchun avval TOTP QR kodini tasdiqlang.",
          });
        }
      }

      const updated = await db
        .update(restaurants)
        .set({
          partnerOtpEnabled: enabled,
          partnerOtpMethod: requestedMethod,
          ...(!enabled && requestedMethod === "totp" ? {} : {}),
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, restaurantId))
        .returning();

      if (rest.ownerTelegramId && isTelegramConfigured()) {
        await sendTelegramMessage(
          rest.ownerTelegramId,
          `🛡️ <b>2FA / OTP Xavfsizlik Sozlamasi Yangilandi</b>\n\n🏪 <b>${escapeTelegramHtml(
            rest.name
          )}</b>\nHolat: <b>${enabled ? "Yoqildi ✓" : "O'chirildi"}</b>${
            enabled ? `\nUsul: <b>${escapeTelegramHtml(requestedMethod.toUpperCase())}</b>` : ""
          }`
        ).catch(() => {});
      }

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner OTP config error:", error);
      res.status(500).json({ error: "OTP sozlamasini saqlab bo'lmadi." });
    }
  });

  // Authoritative Official Legal / Fiscal Order Receipt Data (for PDF generation)
  router.get("/orders/:id/receipt", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, oRows, restProducts, restCakes] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(orders).where(eq(orders.id, orderId)).limit(1),
        db.select({ id: products.id }).from(products).where(eq(products.restaurantId, restaurantId)),
        db.select({ id: aiCakes.id }).from(aiCakes).where(eq(aiCakes.matchedRestaurantId, restaurantId)),
      ]);
      if (!rRows.length || !oRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const rest = rRows[0];
      const ord = oRows[0];
      const productIdSet = new Set(restProducts.map((p) => p.id));
      const aiCakeIdSet = new Set(restCakes.map((c) => c.id));
      const itemsMatch =
        ord.restaurantId == null &&
        (Array.isArray(ord.itemsJson) ? ord.itemsJson : []).some(
          (it) =>
            (it.productId && productIdSet.has(Number(it.productId))) ||
            (it.aiCakeId && aiCakeIdSet.has(Number(it.aiCakeId)))
        );

      if (ord.restaurantId !== rest.id && !itemsMatch) {
        return res.status(403).json({ error: "Bu buyurtma chekini ko'rishga ruxsat yo'q." });
      }

      const custRows = await db.select().from(users).where(eq(users.id, ord.userId)).limit(1);
      const cust = custRows[0] || null;
      const receipt = buildOfficialReceiptData({ order: ord, restaurant: rest, customer: cust });
      res.json({ receipt });
    } catch (error) {
      console.error("Partner order receipt error:", error);
      res.status(500).json({ error: "Chek ma'lumotlarini tayyorlab bo'lmadi." });
    }
  });

  // Upload image (logo, banner, or product) under partner session
  router.post("/upload-image", requirePartnerAuth, partnerUploadLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const { dataBase64, contentType, originalName, purpose } = req.body || {};
      if (typeof dataBase64 !== "string" || typeof contentType !== "string") {
        return res.status(400).json({ error: "Rasm fayli va formati talab qilinadi." });
      }
      const normalizedType = contentType.toLowerCase().trim();
      if (!["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(normalizedType)) {
        return res.status(400).json({ error: "Faqat JPG, PNG, WEBP yoki GIF rasm yuklash mumkin." });
      }

      const safePurpose =
        purpose === "logo" ? "logo" : purpose === "banner" ? "banner" : "product";

      if (isBlobConfigured()) {
        const uploaded = await uploadImageToBlob({
          dataBase64,
          contentType: normalizedType,
          originalName: typeof originalName === "string" ? originalName : undefined,
          purpose: safePurpose,
        });

        await ensureDatabaseReady();
        const db = getDb();
        await db.insert(mediaFiles).values({
          userId: null,
          fileName: uploaded.safeOriginalName,
          contentType: uploaded.contentType,
          sizeBytes: uploaded.sizeBytes,
          blobUrl: uploaded.url,
          blobPathname: uploaded.pathname,
          purpose: uploaded.purpose,
        });

        return res.json({ url: uploaded.url, storedInBlob: true });
      }

      // Preview fallback when BLOB_READ_WRITE_TOKEN is unset
      const rawBase64 = dataBase64.includes(",") ? dataBase64.split(",")[1] || "" : dataBase64;
      const buf = Buffer.from(rawBase64, "base64");
      if (!buf.length || buf.length > 1.5 * 1024 * 1024) {
        return res.status(400).json({
          error: "Rasm hajmi 1.5 MB dan oshmasligi kerak (yoki BLOB_READ_WRITE_TOKEN sozlang).",
        });
      }
      if (!isValidBinarySignature(buf, normalizedType)) {
        return res.status(400).json({ error: "Yuklangan fayl haqiqiy rasm formatiga mos kelmadi." });
      }
      const safeDataUrl = `data:${normalizedType};base64,${buf.toString("base64")}`;
      res.json({ url: safeDataUrl, storedInBlob: false });
    } catch (error: any) {
      console.error("Partner image upload error:", error);
      res.status(400).json({ error: "Rasmni yuklab bo'lmadi." });
    }
  });

  // Submit Brand Name & Logo verification application to Admin
  router.post("/brand", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      const brandName = String(req.body?.brandName || "").trim().slice(0, 100);
      const logoUrl = String(req.body?.logoUrl || "").trim();
      const description =
        typeof req.body?.description === "string"
          ? req.body.description.trim().slice(0, 300) || null
          : null;
      const phone =
        typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 40) || null : null;
      const address =
        typeof req.body?.address === "string" && req.body.address.trim()
          ? req.body.address.trim().slice(0, 200)
          : null;
      const bannerImageUrl =
        typeof req.body?.bannerImageUrl === "string" && isSafeImageRef(req.body.bannerImageUrl)
          ? req.body.bannerImageUrl.trim()
          : null;

      if (brandName.length < 2) {
        return res.status(400).json({ error: "Brend nomi kamida 2 ta belgidan iborat bo'lishi kerak." });
      }
      if (!isSafeImageRef(logoUrl)) {
        return res.status(400).json({ error: "Iltimos, yaroqli restoran logotipi rasmini yuklang." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const existingRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      const now = new Date();
      const patch: Record<string, unknown> = {
        pendingBrandName: brandName,
        pendingLogoUrl: logoUrl,
        pendingDescription: description,
        brandStatus: "pending",
        brandSubmittedAt: now,
        brandReviewNote: null,
        updatedAt: now,
      };
      if (phone !== null) patch.phone = phone;
      if (address !== null) patch.address = address;
      if (bannerImageUrl !== null) patch.bannerImageUrl = bannerImageUrl;

      const updated = await db
        .update(restaurants)
        .set(patch)
        .where(eq(restaurants.id, restaurantId))
        .returning();

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${existingRows[0].name}`,
        action: "partner_brand_submitted",
        entityType: "restaurants",
        entityId: String(restaurantId),
        details: `Yangi brend: ${brandName}`,
      });

      // Notify Admins on Telegram if configured
      if (isTelegramConfigured()) {
        const adminIds = getEnvAdminTelegramIds();
        const host = req.get("x-forwarded-host") || req.get("host");
        const proto = req.get("x-forwarded-proto") || req.protocol;
        const origin = resolvePublicHttpsOrigin(host, proto);
        const timeText = now.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
        const msg =
          `🏷️ <b>Yangi Brend va Logotip Arizasi!</b>\n\n` +
          `🏪 Restoran: <b>${escapeTelegramHtml(existingRows[0].name)}</b> (/${escapeTelegramHtml(existingRows[0].slug)})\n` +
          `✨ Taklif etilgan brend: <b>${escapeTelegramHtml(brandName)}</b>\n` +
          `🕒 Yuborilgan vaqt: <b>${escapeTelegramHtml(timeText)}</b>\n\n` +
          `Admin panelda <b>Hamkor Restoranlar</b> bo'limidan bir tugma bilan tasdiqlashingiz mumkin.` +
          (origin ? `\n🔗 ${origin}/admin` : "");

        for (const aid of adminIds) {
          await sendTelegramMessage(aid, msg).catch(() => {});
        }
      }

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner brand submit error:", error);
      res.status(500).json({ error: "Brend arizasini yuborib bo'lmadi." });
    }
  });

  // Partner creates or picks a category
  router.post("/categories", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const name = String(req.body?.name || "").trim().slice(0, 60);
      if (name.length < 2) {
        return res.status(400).json({ error: "Kategoriya nomini kiriting." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const existing = await db.select().from(categories);
      const duplicate = existing.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
      if (duplicate) {
        return res.json({ category: duplicate, existed: true });
      }

      const inserted = await db
        .insert(categories)
        .values({
          slug: `${slugifyText(name) || "cat"}-${Date.now().toString().slice(-4)}`,
          name,
          description:
            typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 200) : null,
          sortOrder: existing.length + 1,
          isActive: true,
        })
        .returning();

      res.json({ category: inserted[0], existed: false });
    } catch (error) {
      console.error("Partner category create error:", error);
      res.status(500).json({ error: "Kategoriya yaratib bo'lmadi." });
    }
  });

  // Partner adds product for their restaurant
  router.post("/products", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();

      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];

      const name = String(req.body?.name || "").trim().slice(0, 120);
      const category = String(req.body?.category || "Tortlar").trim().slice(0, 60);
      const parsedPartnerPrice = parseStrictInt(req.body?.partnerPrice ?? req.body?.price, {
        min: 1000,
        max: MAX_MONEY_UZS,
        fieldLabel: "Tannarx (hamkor narxi)",
      });
      if (!parsedPartnerPrice.ok) {
        return res.status(400).json({ error: parsedPartnerPrice.error });
      }
      const pricing = computeCustomerPrice({
        partnerPrice: parsedPartnerPrice.value,
        markupType: "none",
        markupValue: 0,
      });
      const weight = String(req.body?.weight || "1.0 kg").trim().slice(0, 40);
      const prepTime = String(req.body?.prepTime || "40 daqiqa").trim().slice(0, 40);
      const parsedStock =
        req.body?.stock != null
          ? parseStrictInt(req.body.stock, { min: 0, max: 100000, fieldLabel: "Qoldiq" })
          : ({ ok: true, value: 20 } as const);
      if (!parsedStock.ok) {
        return res.status(400).json({ error: parsedStock.error });
      }
      const stock = parsedStock.value;
      const description =
        typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 500) : "";
      const rawImageUrl = String(
        req.body?.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg"
      ).trim();
      const imageUrl = isSafeImageRef(rawImageUrl)
        ? rawImageUrl
        : "/src/assets/images/product_cake_birthday_1796101392891.jpg";
      const galleryImages = sanitizeGalleryImages(req.body?.galleryImages, imageUrl);
      const isSpecialOffer = Boolean(req.body?.isSpecialOffer);
      const isDraft = Boolean(req.body?.isDraft);
      const isActive = isDraft ? false : req.body?.isActive !== false;
      const targetGender = normalizeTargetGender(req.body?.targetGender);
      const targetRecipients = normalizeTargetRecipients(req.body?.targetRecipients);
      const tags = Array.isArray(req.body?.tags)
        ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
        : ["Halol", "Yangi pishirilgan"];

      if (name.length < 2) {
        return res.status(400).json({ error: "Mahsulot nomini kiriting." });
      }

      const slug = `${slugifyText(name) || "product"}-${rest.id}-${Date.now().toString().slice(-4)}`;
      const inserted = await db
        .insert(products)
        .values({
          slug,
          name,
          category,
          price: pricing.finalPrice,
          partnerPrice: pricing.partnerPrice,
          markupType: "none",
          markupValue: 0,
          pricingStatus: "pending_review",
          rating: rest.rating || "4.9",
          imageUrl,
          galleryImages,
          seller: rest.name,
          restaurantId: rest.id,
          description: description || null,
          weight,
          prepTime,
          tags,
          targetGender,
          targetRecipients,
          stock,
          isActive,
          isDraft,
          isSpecialOffer,
        })
        .returning();

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: "partner_product_created",
        entityType: "products",
        entityId: String(inserted[0].id),
        details: `${name} (tannarx: ${pricing.partnerPrice.toLocaleString()} so'm${isDraft ? ", qoralama" : ""})`,
      });

      res.json({ product: inserted[0] });
    } catch (error) {
      console.error("Partner product create error:", error);
      res.status(500).json({ error: "Mahsulot qo'shib bo'lmadi." });
    }
  });

  // Partner updates own product (partnerPrice, galleryImages, draft, stock, active status)
  router.patch("/products/:id", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, pRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(products).where(eq(products.id, id)).limit(1),
      ]);
      if (!rRows.length || !pRows.length) {
        return res.status(404).json({ error: "Mahsulot yoki restoran topilmadi." });
      }
      const rest = rRows[0];
      const existing = pRows[0];

      if (existing.restaurantId !== rest.id) {
        return res.status(403).json({ error: "Bu mahsulot sizning restoraningizga tegishli emas." });
      }

      const patch: Record<string, unknown> = { restaurantId: rest.id, seller: rest.name };
      if (typeof req.body?.name === "string" && req.body.name.trim()) {
        patch.name = req.body.name.trim().slice(0, 120);
      }
      if (typeof req.body?.category === "string" && req.body.category.trim()) {
        patch.category = req.body.category.trim().slice(0, 60);
      }
      if (req.body?.partnerPrice != null || req.body?.price != null) {
        const parsedPartnerPrice = parseStrictInt(req.body?.partnerPrice ?? req.body?.price, {
          min: 1000,
          max: MAX_MONEY_UZS,
          fieldLabel: "Tannarx (hamkor narxi)",
        });
        if (!parsedPartnerPrice.ok) {
          return res.status(400).json({ error: parsedPartnerPrice.error });
        }
        // Preserve Admin's configured markup rules automatically when partner updates their base price
        const computed = computeCustomerPrice({
          partnerPrice: parsedPartnerPrice.value,
          markupType: normalizeMarkupType(existing.markupType),
          markupValue: Number(existing.markupValue || 0),
        });
        patch.partnerPrice = computed.partnerPrice;
        patch.price = computed.finalPrice;
      }
      if (typeof req.body?.weight === "string" && req.body.weight.trim()) {
        patch.weight = req.body.weight.trim().slice(0, 40);
      }
      if (typeof req.body?.prepTime === "string" && req.body.prepTime.trim()) {
        patch.prepTime = req.body.prepTime.trim().slice(0, 40);
      }
      if (req.body?.stock != null) {
        const parsedStock = parseStrictInt(req.body.stock, {
          min: 0,
          max: 100000,
          fieldLabel: "Qoldiq",
        });
        if (!parsedStock.ok) {
          return res.status(400).json({ error: parsedStock.error });
        }
        patch.stock = parsedStock.value;
      }
      if (typeof req.body?.description === "string") {
        patch.description = req.body.description.trim().slice(0, 500) || null;
      }
      let nextImageUrl = existing.imageUrl;
      if (typeof req.body?.imageUrl === "string" && isSafeImageRef(req.body.imageUrl)) {
        nextImageUrl = req.body.imageUrl.trim();
        patch.imageUrl = nextImageUrl;
      }
      if (Array.isArray(req.body?.galleryImages)) {
        patch.galleryImages = sanitizeGalleryImages(req.body.galleryImages, nextImageUrl);
      }
      if (typeof req.body?.isDraft === "boolean") {
        patch.isDraft = req.body.isDraft;
        if (req.body.isDraft) {
          patch.isActive = false;
        } else if (typeof req.body?.isActive === "boolean") {
          patch.isActive = req.body.isActive;
        }
      } else if (typeof req.body?.isActive === "boolean") {
        patch.isActive = existing.isDraft ? false : req.body.isActive;
      }
      if (typeof req.body?.isSpecialOffer === "boolean") {
        patch.isSpecialOffer = req.body.isSpecialOffer;
      }
      if (typeof req.body?.targetGender === "string") {
        patch.targetGender = normalizeTargetGender(req.body.targetGender);
      }
      if (Array.isArray(req.body?.targetRecipients)) {
        patch.targetRecipients = normalizeTargetRecipients(req.body.targetRecipients);
      }
      if (Array.isArray(req.body?.tags)) {
        patch.tags = req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6);
      }

      const updated = await db
        .update(products)
        .set(patch)
        .where(and(eq(products.id, id), eq(products.restaurantId, rest.id)))
        .returning();
      if (!updated.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }

      if (patch.partnerPrice != null && Number(patch.partnerPrice) !== Number(existing.partnerPrice ?? existing.price)) {
        await db.insert(auditLogs).values({
          actor: `Hamkor: ${rest.name}`,
          action: "partner_product_price_updated",
          entityType: "products",
          entityId: String(id),
          details: `${updated[0].name}: tannarx ${Number(existing.partnerPrice ?? existing.price).toLocaleString()} -> ${Number(
            updated[0].partnerPrice ?? updated[0].price
          ).toLocaleString()} so'm (mijoz narxi: ${Number(updated[0].price).toLocaleString()} so'm)`,
        });
      }

      res.json({ product: updated[0] });
    } catch (error) {
      console.error("Partner update product error:", error);
      res.status(500).json({ error: "Mahsulotni yangilab bo'lmadi." });
    }
  });

  // Partner deletes own product
  router.delete("/products/:id", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, pRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(products).where(eq(products.id, id)).limit(1),
      ]);
      if (!rRows.length || !pRows.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      const rest = rRows[0];
      const existing = pRows[0];

      if (existing.restaurantId !== rest.id) {
        return res.status(403).json({ error: "Bu mahsulotni o'chirishga ruxsat yo'q." });
      }

      await db.delete(cartItems).where(eq(cartItems.productId, id));
      await db.delete(products).where(and(eq(products.id, id), eq(products.restaurantId, rest.id)));
      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: "partner_product_deleted",
        entityType: "products",
        entityId: String(id),
        details: existing.name,
      });

      res.json({ deleted: true });
    } catch (error) {
      console.error("Partner delete product error:", error);
      res.status(500).json({ error: "Mahsulotni o'chirib bo'lmadi." });
    }
  });

  // Partner quotes or rejects AI Cake application assigned to this restaurant
  router.post("/quotes/:id/quote", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cakeId = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(cakeId) || cakeId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz ariza ID." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, cakeRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1),
      ]);
      if (!rRows.length || !cakeRows.length) {
        return res.status(404).json({ error: "Ariza topilmadi." });
      }
      const rest = rRows[0];
      const cake = cakeRows[0];

      if (cake.matchedRestaurantId !== rest.id) {
        return res.status(403).json({ error: "Bu ariza sizning restoraningizga biriktirilmagan." });
      }
      if (cake.quoteStatus === "ordered") {
        return res.status(409).json({
          error: "Bu AI tort allaqachon buyurtma qilingan — narxini o'zgartirib bo'lmaydi.",
        });
      }

      const action = req.body?.action === "reject" ? "reject" : "quote";
      if (action === "reject") {
        const ownerNote =
          typeof req.body?.ownerNote === "string" && req.body.ownerNote.trim()
            ? req.body.ownerNote.trim().slice(0, 260)
            : "Hozircha bu dizaynni qabul qila olmaymiz.";
        const updated = await db
          .update(aiCakes)
          .set({ quoteStatus: "rejected", status: "rejected", ownerNote })
          .where(eq(aiCakes.id, cakeId))
          .returning();
        return res.json({ quote: updated[0] });
      }

      const parsedQuote = parseStrictInt(req.body?.quotedPrice, {
        min: 50000,
        max: MAX_MONEY_UZS,
        fieldLabel: "Yakuniy narx",
      });
      if (!parsedQuote.ok) {
        return res.status(400).json({ error: parsedQuote.error });
      }
      const quotedPrice = parsedQuote.value;
      const ownerPrepTime =
        typeof req.body?.ownerPrepTime === "string" && req.body.ownerPrepTime.trim()
          ? req.body.ownerPrepTime.trim().slice(0, 60)
          : "3–4 soat";
      const ownerNote =
        typeof req.body?.ownerNote === "string" ? req.body.ownerNote.trim().slice(0, 260) || null : null;

      const updated = await db
        .update(aiCakes)
        .set({
          ownerQuotedPrice: quotedPrice,
          price: quotedPrice,
          ownerPrepTime,
          ownerNote,
          quoteStatus: "quoted",
          status: "quoted",
          quotedAt: new Date(),
        })
        .where(eq(aiCakes.id, cakeId))
        .returning();

      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      await notifyCustomerAiCakeQuoted({
        cake,
        quotedPrice,
        ownerPrepTime,
        ownerNote,
        restaurantName: rest.name,
        publicOrigin: resolvePublicHttpsOrigin(host, proto),
      });

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: "partner_ai_cake_quoted",
        entityType: "ai_cakes",
        entityId: String(cakeId),
        details: `${quotedPrice.toLocaleString()} so'm`,
      });

      res.json({ quote: updated[0] });
    } catch (error) {
      console.error("Partner quote update error:", error);
      res.status(500).json({ error: "Narxni saqlab bo'lmadi." });
    }
  });

  // Partner updates order status
  router.patch("/orders/:id/status", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      const nextStatus = String(req.body?.status || "").trim();
      if (!["pending", "preparing", "delivering", "completed", "cancelled"].includes(nextStatus)) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma holati." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, oRows, restProducts, restCakes] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(orders).where(eq(orders.id, orderId)).limit(1),
        db.select({ id: products.id }).from(products).where(eq(products.restaurantId, restaurantId)),
        db.select({ id: aiCakes.id }).from(aiCakes).where(eq(aiCakes.matchedRestaurantId, restaurantId)),
      ]);
      if (!rRows.length || !oRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const rest = rRows[0];
      const ord = oRows[0];
      const productIdSet = new Set(restProducts.map((p) => p.id));
      const aiCakeIdSet = new Set(restCakes.map((c) => c.id));
      const itemsMatch =
        ord.restaurantId == null &&
        (Array.isArray(ord.itemsJson) ? ord.itemsJson : []).some(
          (it) =>
            (it.productId && productIdSet.has(Number(it.productId))) ||
            (it.aiCakeId && aiCakeIdSet.has(Number(it.aiCakeId)))
        );

      if (ord.restaurantId !== rest.id && !itemsMatch) {
        return res.status(403).json({ error: "Bu buyurtmani boshqarishga ruxsat yo'q." });
      }

      if (ord.status === "completed" || ord.status === "cancelled") {
        return res.status(409).json({
          error: "Yakunlangan yoki bekor qilingan buyurtma holatini o'zgartirib bo'lmaydi.",
        });
      }
      if (nextStatus === "cancelled" && ord.paymentStatus === "paid") {
        return res.status(409).json({
          error: "Onlayn to'langan buyurtmani hamkor tomonidan bekor qilib bo'lmaydi. Administratorga murojaat qiling.",
        });
      }

      const updatedRows = await db
        .update(orders)
        .set({
          status: nextStatus,
          courierName:
            typeof req.body?.courierName === "string"
              ? req.body.courierName.trim().slice(0, 100) || ord.courierName
              : ord.courierName,
          updatedAt: new Date(),
        })
        .where(and(eq(orders.id, orderId), ne(orders.status, "completed"), ne(orders.status, "cancelled")))
        .returning();

      if (!updatedRows.length) {
        return res.status(409).json({ error: "Buyurtma holati allaqachon o'zgargan." });
      }

      const updated = updatedRows[0];
      if (nextStatus !== ord.status) {
        await db.insert(auditLogs).values({
          actor: `Hamkor: ${rest.name}`,
          action: "partner_order_status_updated",
          entityType: "orders",
          entityId: String(orderId),
          details: `${updated.orderNumber}: ${ord.status} -> ${nextStatus}`,
        });
      }
      if (nextStatus !== ord.status && isTelegramConfigured()) {
        const custRows = await db.select().from(users).where(eq(users.id, ord.userId)).limit(1);
        const cust = custRows[0];
        if (cust?.telegramId && cust.notifyOrders) {
          const labels: Record<string, string> = {
            pending: "⏳ Qabul qilindi",
            preparing: "👨‍🍳 Tayyorlanmoqda",
            delivering: "🚚 Kuryer yo'lga chiqdi",
            completed: "✅ Yetkazildi",
            cancelled: "❌ Bekor qilindi",
          };
          await sendTelegramMessage(
            cust.telegramId,
            `📦 <b>Buyurtma holati yangilandi: ${escapeTelegramHtml(updated.orderNumber)}</b>\n\n🏪 ${escapeTelegramHtml(rest.name)}\nHolat: <b>${labels[nextStatus] || nextStatus}</b>`
          ).catch(() => {});
        }
      }

      const { adminNote: _adminNote, ...safeOrder } = updated;
      res.json({ order: safeOrder });
    } catch (error) {
      console.error("Partner order status error:", error);
      res.status(500).json({ error: "Buyurtma holatini yangilab bo'lmadi." });
    }
  });

  // Partner operational settings ("Tizimlar")
  router.patch("/systems", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.workingHours === "string" && req.body.workingHours.trim()) {
        patch.workingHours = req.body.workingHours.trim().slice(0, 80);
      }
      if (typeof req.body?.isAcceptingOrders === "boolean") {
        patch.isAcceptingOrders = req.body.isAcceptingOrders;
      }
      if (req.body?.minOrderAmount != null) {
        const parsedMin = parseStrictInt(req.body.minOrderAmount, {
          min: 0,
          max: MAX_STORE_FEE_UZS,
          fieldLabel: "Minimal buyurtma summasi",
        });
        if (!parsedMin.ok) return res.status(400).json({ error: parsedMin.error });
        patch.minOrderAmount = parsedMin.value;
      }
      if (req.body?.prepCapacity != null) {
        const parsedCap = parseStrictInt(req.body.prepCapacity, {
          min: 1,
          max: 200,
          fieldLabel: "Kunlik sig'im",
        });
        if (!parsedCap.ok) return res.status(400).json({ error: parsedCap.error });
        patch.prepCapacity = parsedCap.value;
      }
      if (typeof req.body?.phone === "string") {
        patch.phone = req.body.phone.trim().slice(0, 40) || null;
      }
      if (typeof req.body?.address === "string" && req.body.address.trim()) {
        patch.address = req.body.address.trim().slice(0, 200);
      }
      if (Array.isArray(req.body?.specialties)) {
        patch.specialties = req.body.specialties
          .map((s: unknown) => String(s).trim())
          .filter(Boolean)
          .slice(0, 15);
      }
      if (typeof req.body?.pickupAddressNote === "string") {
        patch.pickupAddressNote = req.body.pickupAddressNote.trim().slice(0, 200) || null;
      }
      if (typeof req.body?.selfDeliveryEnabled === "boolean") {
        patch.selfDeliveryEnabled = req.body.selfDeliveryEnabled;
      }
      if (typeof req.body?.acceptsCustomAiCakes === "boolean") {
        patch.acceptsCustomAiCakes = req.body.acceptsCustomAiCakes;
      }
      if (req.body?.latitude !== undefined || req.body?.longitude !== undefined) {
        if (req.body?.latitude === null || req.body?.longitude === null) {
          patch.latitude = null;
          patch.longitude = null;
          patch.locationUpdatedAt = null;
        } else {
          const lat = Number(req.body?.latitude);
          const lon = Number(req.body?.longitude);
          if (
            Number.isFinite(lat) &&
            Number.isFinite(lon) &&
            lat >= -90 &&
            lat <= 90 &&
            lon >= -180 &&
            lon <= 180
          ) {
            patch.latitude = lat;
            patch.longitude = lon;
            patch.locationUpdatedAt = new Date();
          } else {
            return res.status(400).json({ error: "Xarita koordinatalari noto'g'ri." });
          }
        }
      }
      if (typeof req.body?.bannerImageUrl === "string" && isSafeImageRef(req.body.bannerImageUrl)) {
        patch.bannerImageUrl = req.body.bannerImageUrl.trim();
      }
      if (req.body?.customDeliveryHoursMin != null) {
        const canonicalSettings = await getCanonicalStoreSettings(db);
        const minStd = Math.max(3, Number(canonicalSettings?.selfDeliveryMinHours ?? 3));
        const maxDays = Number(canonicalSettings?.selfDeliveryMaxDays ?? 10);
        const maxAllowedHours = Math.max(24, maxDays * 24);
        const parsedHours = parseStrictInt(req.body.customDeliveryHoursMin, {
          min: minStd,
          max: maxAllowedHours,
          fieldLabel: "Minimal tayyorlash soati",
        });
        if (!parsedHours.ok) return res.status(400).json({ error: parsedHours.error });
        patch.customDeliveryHoursMin = parsedHours.value;
      }

      if (req.body?.customDomainTargetMode !== undefined) {
        patch.customDomainTargetMode = normalizeCustomDomainTargetMode(
          req.body.customDomainTargetMode
        );
      }

      const updated = await db
        .update(restaurants)
        .set(patch)
        .where(eq(restaurants.id, restaurantId))
        .returning();
      if (!updated.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner systems update error:", error);
      res.status(500).json({ error: "Tizim sozlamalarini saqlab bo'lmadi." });
    }
  });

  // Partner checks live Eskiz DNS verification status for their admin-assigned custom domain
  router.post("/verify-domain", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rows[0];
      if (!rest.customDomain) {
        return res.status(400).json({
          error: "Sizning kabinetingizga hali maxsus domain biriktirilmagan.",
        });
      }
      const token = rest.customDomainVerificationToken || generateDomainVerificationToken();
      const verification = await verifyCustomDomainDns(rest.customDomain, token);
      const now = new Date();
      const updated = await db
        .update(restaurants)
        .set({
          customDomainVerificationToken: token,
          customDomainStatus: verification.status,
          customDomainCheckedAt: now,
          customDomainVerifiedAt: verification.verified ? now : rest.customDomainVerifiedAt,
          customDomainLastError: verification.verified ? null : verification.diagnosticUz,
          updatedAt: now,
        })
        .where(eq(restaurants.id, restaurantId))
        .returning();

      res.json({
        restaurant: sanitizeRestaurant(updated[0]),
        verification,
      });
    } catch (error) {
      console.error("Partner verify custom domain error:", error);
      res.status(500).json({ error: "DNS tekshirishda xatolik yuz berdi." });
    }
  });

  // Partner responds to a Ready-Cake Customization / Editing Request ("Tahrirlatish arizasi")
  router.post("/ready-cake-requests/:id/respond", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const reqId = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(reqId) || reqId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz ariza ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, reqRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(readyCakeEditRequests).where(eq(readyCakeEditRequests.id, reqId)).limit(1),
      ]);
      if (!rRows.length || !reqRows.length) {
        return res.status(404).json({ error: "Ariza yoki restoran topilmadi." });
      }
      const rest = rRows[0];
      const existing = reqRows[0];
      if (existing.restaurantId !== rest.id) {
        return res.status(403).json({ error: "Bu ariza sizning do'koningizga tegishli emas." });
      }

      const action = String(req.body?.action || "quote").trim();
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      const partnerNote =
        typeof req.body?.partnerNote === "string" ? req.body.partnerNote.trim().slice(0, 300) || null : existing.partnerNote;

      if (action === "reject") {
        patch.status = "rejected";
        patch.partnerNote = partnerNote || "Hozircha bu tahrirni bajara olmaymiz.";
      } else if (["preparing", "delivering", "completed"].includes(action)) {
        patch.status = action;
        if (partnerNote) patch.partnerNote = partnerNote;
      } else {
        const parsedQuote = parseStrictInt(req.body?.quotedPrice, {
          min: 1000,
          max: MAX_MONEY_UZS,
          fieldLabel: "Taklif narxi",
        });
        if (!parsedQuote.ok) {
          return res.status(400).json({ error: parsedQuote.error });
        }
        patch.quotedPrice = parsedQuote.value;
        patch.partnerPrepTime =
          typeof req.body?.partnerPrepTime === "string" && req.body.partnerPrepTime.trim()
            ? req.body.partnerPrepTime.trim().slice(0, 60)
            : "2–3 soat";
        patch.partnerNote = partnerNote;
        patch.status = "quoted";
      }

      const updated = await db
        .update(readyCakeEditRequests)
        .set(patch)
        .where(and(eq(readyCakeEditRequests.id, reqId), eq(readyCakeEditRequests.restaurantId, rest.id)))
        .returning();

      const custRows = await db.select().from(users).where(eq(users.id, existing.userId)).limit(1);
      const cust = custRows[0];
      if (cust?.telegramId && isTelegramConfigured()) {
        const statusMsgMap: Record<string, string> = {
          quoted: `💰 <b>Tayyor tort tahrirlash arizasi #${reqId} baholandi!</b>\n🏪 ${escapeTelegramHtml(rest.name)}\nKimga: <b>${escapeTelegramHtml(existing.recipientFor)}</b>\nNarx: <b>${Number(updated[0].quotedPrice || 0).toLocaleString()} so'm</b>\n⏱ Tayyorlash: <b>${escapeTelegramHtml(updated[0].partnerPrepTime || "2–3 soat")}</b>`,
          preparing: `👨‍🍳 <b>Tort tahriri tayyorlanmoqda (#${reqId})</b> — ${escapeTelegramHtml(rest.name)}`,
          delivering: `🚚 <b>Tayyorlangan maxsus tort yetkazishga chiqdi! (#${reqId})</b>\n📍 ${escapeTelegramHtml(existing.deliveryAddress || "-")}`,
          completed: `✅ <b>Buyurtmangiz yetkazib berildi! (#${reqId})</b> — Yoqimli ishtaha!`,
          rejected: `❌ <b>Ariza #${reqId} rad etildi</b>\n🏪 ${escapeTelegramHtml(rest.name)}\nSabab: ${escapeTelegramHtml(String(updated[0].partnerNote || "-"))}`,
        };
        const msg = statusMsgMap[String(updated[0].status)];
        if (msg) {
          await sendTelegramMessage(cust.telegramId, msg).catch(() => {});
        }
      }

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: `ready_cake_request_${updated[0].status}`,
        entityType: "ready_cake_edit_requests",
        entityId: String(reqId),
        details: `${existing.recipientFor} · ${updated[0].quotedPrice ? Number(updated[0].quotedPrice).toLocaleString() + " so'm" : updated[0].status}`,
      });

      res.json({ request: updated[0] });
    } catch (error) {
      console.error("Partner ready cake response error:", error);
      res.status(500).json({ error: "Arizaga javob berib bo'lmadi." });
    }
  });

  return router;
}
