import crypto from "crypto";
import { Router } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { verifyTotpToken } from "../lib/totp.ts";
import QRCode from "qrcode";
import {
  ensureDatabaseReady,
  getCanonicalAdminCredential,
  getDb,
  isDatabaseConfigured,
} from "../db/index.ts";
import {
  adminCredentials,
  aiCakes,
  auditLogs,
  banners,
  birthdayReminders,
  categories,
  favorites,
  mediaFiles,
  orders,
  products,
  promoCodes,
  promoRedemptions,
  restaurants,
  reviews,
  users,
} from "../db/schema.ts";
import {
  ADMIN_COOKIE_NAME,
  AuthenticatedRequest,
  MARKETING_COOKIE_NAME,
  USER_COOKIE_NAME,
  clearSessionCookie,
  createSessionToken,
  getAllValidAuthPayloads,
  getEnvAdminTelegramIds,
  hashPassword,
  isEnvAdminTelegramId,
  optionalAuth,
  requireMarketingAccess,
  setSessionCookie,
  timingSafeStringMatch,
  verifyPassword,
} from "../lib/auth.ts";
import { isBlobConfigured, uploadImageToBlob } from "../lib/blob.ts";
import { normalizeTargetGender, normalizeTargetRecipients } from "../lib/cakeRules.ts";
import {
  clearAuthAttemptCounter,
  enforceAuthIpLockdown,
  recordFailedAuthAttempt,
} from "../lib/intrusionDefense.ts";
import { isSafeProductImageRef } from "../lib/pricing.ts";
import {
  createRateLimiter,
  MAX_MONEY_UZS,
  parseStrictInt,
  setNoStoreHeaders,
  validateStrongPasswordPolicy,
} from "../lib/security.ts";
import {
  escapeTelegramHtml,
  getTelegramBotUsername,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
  sendTelegramPhoto,
} from "../lib/telegram.ts";

function isAdminRole(role?: string | null, isMasterAdmin?: boolean, telegramId?: string | null): boolean {
  return Boolean(
    isMasterAdmin ||
      isEnvAdminTelegramId(telegramId) ||
      role === "admin" ||
      role === "manager"
  );
}

function isCancelledOrderStatus(status: unknown): boolean {
  const norm = String(status || "").trim().toLowerCase();
  return norm === "cancelled" || norm === "canceled" || norm === "bekor qilindi";
}

async function logMarketingAudit(
  actor: string,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: string
) {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      actor,
      action,
      entityType,
      entityId: entityId != null ? String(entityId) : null,
      details: details || null,
    });
  } catch (err) {
    console.warn("Marketing audit log write skipped:", err);
  }
}

function getSafePublicOrigin(req: AuthenticatedRequest): string {
  const httpsOrigin = resolvePublicHttpsOrigin(req.get("x-forwarded-host") || req.get("host"), req.get("x-forwarded-proto") || req.protocol);
  if (httpsOrigin) return httpsOrigin;
  const host = (req.get("x-forwarded-host") || req.get("host") || "localhost:3000").split(",")[0].trim();
  const proto = (req.get("x-forwarded-proto") || req.protocol || "https").split(",")[0].trim();
  return `${proto}://${host}`;
}

function parseOrderItemsSafe(rawJson: unknown): Array<{
  productId?: number | null;
  name?: string;
  quantity?: number;
  unitPrice?: number;
}> {
  if (!rawJson) return [];
  if (Array.isArray(rawJson)) return rawJson as any;
  if (typeof rawJson === "string") {
    try {
      const parsed = JSON.parse(rawJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseBirthdayMMDD(raw: string | null | undefined): { month: number; day: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // Support YYYY-MM-DD, DD.MM.YYYY, DD.MM, MM-DD
  const ymd = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (ymd) return { month: Number(ymd[2]), day: Number(ymd[3]) };
  const dmy = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/.exec(trimmed);
  if (dmy) return { day: Number(dmy[1]), month: Number(dmy[2]) };
  return null;
}

function daysUntilNextBirthday(raw: string | null | undefined): number | null {
  const parsed = parseBirthdayMMDD(raw);
  if (!parsed || parsed.month < 1 || parsed.month > 12 || parsed.day < 1 || parsed.day > 31) {
    return null;
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), parsed.month - 1, parsed.day);
  if (next < today) {
    next = new Date(now.getFullYear() + 1, parsed.month - 1, parsed.day);
  }
  return Math.round((next.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

async function generateProductSmmTextWithGemini(params: {
  productName: string;
  category: string;
  price: number;
  weight: string;
  seller: string;
  description: string;
  tone: "telegram" | "instagram" | "promo";
  promoCode?: string | null;
  productUrl: string;
}): Promise<{ text: string; usedAi: boolean }> {
  const { productName, category, price, weight, seller, description, tone, promoCode, productUrl } = params;
  const priceText = `${Number(price || 0).toLocaleString("ru-RU")} so'm`;
  const promoLine = promoCode ? `\n🎁 Promokod: ${promoCode}` : "";

  const fallbackText =
    tone === "instagram"
      ? `✨ ${productName} — ${seller} mahoratidan!\n\n${description || `${category} toifasidagi yangi va mazali shirinlik (${weight}).`}\n\n💰 Narxi: ${priceText}${promoLine}\n🔗 Buyurtma berish: ${productUrl}\n\n#sweetmarket #tort #pishiriq #shirinlik #toshkent #${category.toLowerCase().replace(/[^a-z0-9]/g, "")}`
      : tone === "promo"
      ? `🔥 MAXSUS TAKLIF: ${productName}!\n\n🏪 Tayyorlovchi: ${seller}\n⚖️ Og'irligi: ${weight}\n💵 Narxi: ${priceText}${promoLine}\n\n${description || "Bayram va quvonchli kunlaringiz uchun eng sifatli shirinlik."}\n\n👇 Hoziroq buyurtma bering:\n${productUrl}`
      : `🍰 <b>${productName}</b>\n\n${description || `${category} toifasidagi eng mazali tanlov.`}\n\n🏪 Do'kon: <b>${seller}</b>\n⚖️ O'lcham/vazn: ${weight}\n💰 Narxi: <b>${priceText}</b>${promoCode ? `\n🎁 Promokod: <code>${promoCode}</code>` : ""}\n\n👉 Buyurtma uchun havola: ${productUrl}`;

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return { text: fallbackText, usedAi: false };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    const prompt = `Siz SweetMarket O'zbekiston shirinliklar marketpleysining professional SMM marketingchisiz.
Quyidagi mahsulot uchun O'zbek tilida (lotin yozuvida), jozibali, sotuvga undovchi ${tone === "instagram" ? "Instagram post matni (hashtaglar bilan)" : tone === "promo" ? "Tezkor aksiya/chegirma posti" : "Telegram kanal posti"} yozing.
Ma'lumotlar:
- Nomi: ${productName}
- Kategoriya: ${category}
- Do'kon: ${seller}
- Narx: ${priceText}
- Og'irlik/o'lcham: ${weight}
- Tavsif: ${description || "Yangi tayyorlangan"}
- Promokod: ${promoCode || "Yo'q"}
- Havola: ${productUrl}

Qoidalar: Faqat tayyor post matnini qaytaring, ortiqcha tushuntirish yozmang, havolani matn oxiriga qo'shing, maksimal 700 belgi.`;

    for (const model of ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]) {
      try {
        const result = await Promise.race([
          ai.models.generateContent({ model, contents: prompt }),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 12000)),
        ]);
        const out = (result.text || "").trim();
        if (out.length >= 20) {
          return { text: out, usedAi: true };
        }
      } catch {
        // Try next candidate
      }
    }
  } catch {
    // Use fallback template
  }

  return { text: fallbackText, usedAi: false };
}

export function createMarketingRouter() {
  const router = Router();

  const marketingLoginLimiter = createRateLimiter({
    name: "marketing_login",
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    message: "Juda ko'p kirish urinishi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });

  // Helper: Resolve caller's identity across marketing/admin/storefront tokens
  async function resolveMarketingCaller(req: AuthenticatedRequest) {
    const payloads = getAllValidAuthPayloads(req).map((x) => x.payload);
    if (req.auth && !payloads.some((p) => p.userId === req.auth!.userId && p.role === req.auth!.role && p.telegramId === req.auth!.telegramId)) {
      payloads.unshift(req.auth);
    }

    const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
    const db = dbReady ? getDb() : null;

    let hasMarketingCookie = false;
    let hasAdminCookie = false;
    const validEntries = getAllValidAuthPayloads(req);
    for (const entry of validEntries) {
      if (entry.cookieName === MARKETING_COOKIE_NAME) hasMarketingCookie = true;
      if (entry.cookieName === ADMIN_COOKIE_NAME) hasAdminCookie = true;
    }

    for (const p of payloads) {
      if (isEnvAdminTelegramId(p.telegramId)) {
        return {
          eligible: true,
          hasMarketingCookie,
          hasAdminCookie,
          userId: p.userId || 0,
          telegramId: p.telegramId || null,
          role: "admin",
          isAdmin: true,
          isMasterAdmin: true,
          firstName: "Master Admin",
          staffUsername: null as string | null,
        };
      }
      if (p.userId > 0 && db) {
        const rows = await db.select().from(users).where(eq(users.id, p.userId)).limit(1);
        const u = rows[0];
        if (u && !u.isBlocked) {
          const envAdmin = isEnvAdminTelegramId(u.telegramId);
          const effectiveRole = envAdmin ? "admin" : u.role;
          if (["admin", "manager", "marketer"].includes(effectiveRole)) {
            return {
              eligible: true,
              hasMarketingCookie,
              hasAdminCookie,
              userId: u.id,
              telegramId: u.telegramId,
              role: effectiveRole,
              isAdmin: isAdminRole(effectiveRole, u.isMasterAdmin, u.telegramId),
              isMasterAdmin: Boolean(u.isMasterAdmin || envAdmin),
              firstName: u.firstName,
              staffUsername: u.staffUsername || null,
            };
          }
        }
      } else if (p.userId === 0 && (p.role === "admin" || p.role === "manager")) {
        return {
          eligible: true,
          hasMarketingCookie,
          hasAdminCookie,
          userId: 0,
          telegramId: p.telegramId || null,
          role: p.role,
          isAdmin: true,
          isMasterAdmin: Boolean(p.isMasterAdmin),
          firstName: "Administrator",
          staffUsername: null as string | null,
        };
      }
    }

    return {
      eligible: false,
      hasMarketingCookie,
      hasAdminCookie,
      userId: 0,
      telegramId: null as string | null,
      role: "customer",
      isAdmin: false,
      isMasterAdmin: false,
      firstName: "",
      staffUsername: null as string | null,
    };
  }

  // 1. Marketing Auth Status (Public probe)
  router.get("/auth/status", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      setNoStoreHeaders(res);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const caller = await resolveMarketingCaller(req);
      const envAdminIdConfigured = getEnvAdminTelegramIds().length > 0;
      const envPasscodeActive = (process.env.ADMIN_PASSCODE || "").trim().length > 0;

      let totpEnabled = false;
      let loginOtpEnabled = false;
      let loginOtpMethod: "totp" | "telegram" | "both" = "totp";
      if (dbReady) {
        const cred = await getCanonicalAdminCredential(getDb());
        totpEnabled = Boolean(cred?.isTotpEnabled && cred?.totpSecret);
        loginOtpEnabled = Boolean(cred?.loginOtpEnabled || totpEnabled);
        loginOtpMethod =
          cred?.loginOtpMethod === "telegram" || cred?.loginOtpMethod === "both"
            ? cred.loginOtpMethod
            : "totp";
      }

      res.json({
        dbConnected: dbReady,
        authenticated: caller.eligible && (caller.hasMarketingCookie || caller.hasAdminCookie || req.authSource === "bearer"),
        eligibleForInstantEntry: caller.eligible,
        role: caller.role,
        isAdmin: caller.isAdmin,
        isMasterAdmin: caller.isMasterAdmin,
        user: caller.eligible
          ? {
              id: caller.userId,
              firstName: caller.firstName,
              role: caller.role,
              staffUsername: caller.staffUsername,
              telegramId: caller.telegramId,
            }
          : null,
        envAdminIdConfigured,
        envPasscodeActive,
        totpEnabled,
        loginOtpEnabled,
        loginOtpMethod,
        botUsername: getTelegramBotUsername() || null,
        blobConfigured: isBlobConfigured(),
        telegramConfigured: isTelegramConfigured(),
      });
    } catch (error) {
      console.error("Marketing auth status error:", error);
      res.status(500).json({ error: "Marketing panel holatini tekshirib bo'lmadi." });
    }
  });

  // 2. One-click session exchange when caller is already logged in as Admin/Manager/Marketer
  router.post("/auth/telegram-exchange", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      setNoStoreHeaders(res);
      const caller = await resolveMarketingCaller(req);
      if (!caller.eligible) {
        return res.status(403).json({
          error: "Hisobingizda Marketingchi yoki Administrator huquqi yo'q. Telegram orqali kiring yoki marketing loginidan foydalaning.",
        });
      }
      const token = createSessionToken(
        {
          userId: caller.userId,
          telegramId: caller.telegramId,
          role: caller.role,
          isMasterAdmin: caller.isMasterAdmin,
        },
        60 * 60 * 24 * 14
      );
      setSessionCookie(res, MARKETING_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
      res.json({
        token,
        role: caller.role,
        isAdmin: caller.isAdmin,
        isMasterAdmin: caller.isMasterAdmin,
        user: {
          id: caller.userId,
          firstName: caller.firstName,
          role: caller.role,
          staffUsername: caller.staffUsername,
          telegramId: caller.telegramId,
        },
      });
    } catch (error) {
      console.error("Marketing telegram-exchange error:", error);
      res.status(500).json({ error: "Sessiyani faollashtirib bo'lmadi." });
    }
  });

  // 3. Marketing Login (Supports Staff/Marketer username+password AND Admin passcode/password)
  router.post(
    "/auth/login",
    marketingLoginLimiter,
    enforceAuthIpLockdown("marketing_login"),
    optionalAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        setNoStoreHeaders(res);
        const mode = req.body?.mode === "admin" ? "admin" : "staff";
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        const db = dbReady ? getDb() : null;

        if (mode === "staff") {
          const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
          const password = typeof req.body?.password === "string" ? req.body.password : "";
          if (!rawUsername || !password) {
            return res.status(400).json({ error: "Login va parolni kiriting." });
          }
          if (!db) {
            return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
          }

          const rows = await db
            .select()
            .from(users)
            .where(sql`lower(${users.staffUsername}) = ${rawUsername}`)
            .limit(1);
          const u = rows[0];
          const envAdmin = isEnvAdminTelegramId(u?.telegramId);
          const effectiveRole = envAdmin ? "admin" : u?.role || "";
          const validRole = ["marketer", "manager", "admin"].includes(effectiveRole);

          if (!u || !u.staffPasswordHash || !verifyPassword(password, u.staffPasswordHash)) {
            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "marketing_login",
              targetEndpoint: "/api/marketing/auth/login",
              attemptedIdentifier: rawUsername,
              reason: "Marketing login yoki paroli noto'g'ri kiritildi",
            });
            if (strike.locked) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi.",
                securityLockdown: true,
                incident: strike.incident,
              });
            }
            return res.status(401).json({
              error: `Login yoki parol noto'g'ri. (${strike.remainingAttempts} ta urinish qoldi)`,
              remainingAttempts: strike.remainingAttempts,
            });
          }

          if (u.isBlocked) {
            return res.status(403).json({ error: "Ushbu hisob bloklangan." });
          }
          if (!validRole) {
            return res.status(403).json({ error: "Bu hisobga Marketing panel ruxsati berilmagan." });
          }

          clearAuthAttemptCounter(req, "marketing_login");
          const isMaster = Boolean(u.isMasterAdmin || envAdmin);
          const token = createSessionToken(
            {
              userId: u.id,
              telegramId: u.telegramId,
              role: effectiveRole,
              isMasterAdmin: isMaster,
            },
            60 * 60 * 24 * 14
          );
          setSessionCookie(res, MARKETING_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
          await logMarketingAudit(
            `${u.firstName} (${effectiveRole})`,
            "marketing_staff_login",
            "users",
            u.id,
            `Login: ${rawUsername}`
          );

          return res.json({
            token,
            role: effectiveRole,
            isAdmin: isAdminRole(effectiveRole, isMaster, u.telegramId),
            isMasterAdmin: isMaster,
            user: {
              id: u.id,
              firstName: u.firstName,
              role: effectiveRole,
              staffUsername: u.staffUsername,
              telegramId: u.telegramId,
            },
          });
        }

        // mode === "admin"
        const secretInput =
          typeof req.body?.passcode === "string"
            ? req.body.passcode.trim()
            : typeof req.body?.password === "string"
            ? req.body.password.trim()
            : "";
        const inputAdminId =
          typeof req.body?.adminTelegramId === "string"
            ? req.body.adminTelegramId.trim().replace(/^["'@]+|["']+$/g, "")
            : "";
        const totpCode =
          typeof req.body?.totpCode === "string" ? req.body.totpCode.replace(/\s+/g, "").trim() : "";

        if (!secretInput) {
          return res.status(400).json({ error: "Admin passcode yoki parolini kiriting." });
        }

        const envAdminIds = getEnvAdminTelegramIds();
        const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
        const caller = await resolveMarketingCaller(req);

        let effectiveRole = caller.eligible && caller.isAdmin ? caller.role : "admin";
        let effectiveUserId = caller.eligible && caller.isAdmin ? caller.userId : 0;
        let effectiveTelegramId: string | null = caller.eligible && caller.isAdmin ? caller.telegramId : null;
        let isMasterAdmin = caller.eligible && caller.isAdmin ? caller.isMasterAdmin : false;

        if (envAdminIds.length > 0) {
          const inputIsEnvMaster = isEnvAdminTelegramId(inputAdminId);
          if (!(caller.eligible && caller.isAdmin) && !inputIsEnvMaster) {
            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "marketing_login",
              targetEndpoint: "/api/marketing/auth/login",
              attemptedIdentifier: inputAdminId || "admin",
              reason: "Marketing panelda Admin Telegram ID tasdiqlanmadi",
            });
            if (strike.locked) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi.",
                securityLockdown: true,
                incident: strike.incident,
              });
            }
            return res.status(401).json({
              error: `Admin Telegram ID tasdiqlanmadi. (${strike.remainingAttempts} ta urinish qoldi)`,
              needsAdminId: true,
              remainingAttempts: strike.remainingAttempts,
            });
          }
          if (inputIsEnvMaster) {
            isMasterAdmin = true;
            effectiveRole = "admin";
            effectiveTelegramId = inputAdminId;
          }
        } else if (!caller.eligible) {
          isMasterAdmin = true;
        }

        if (db && effectiveTelegramId && (!effectiveUserId || effectiveUserId === 0)) {
          const tgRows = await db.select().from(users).where(eq(users.telegramId, effectiveTelegramId)).limit(1);
          if (tgRows[0]) effectiveUserId = tgRows[0].id;
        }

        const cred = db ? await getCanonicalAdminCredential(db) : null;
        const creds = cred ? [cred] : [];
        if (envPasscode) {
          if (!timingSafeStringMatch(secretInput, envPasscode)) {
            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "marketing_login",
              targetEndpoint: "/api/marketing/auth/login",
              attemptedIdentifier: inputAdminId || effectiveTelegramId || "admin",
              reason: "Marketing panelda Admin passcode noto'g'ri kiritildi",
            });
            if (strike.locked) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta noto'g'ri passcode sababli IP bloklandi.",
                securityLockdown: true,
                incident: strike.incident,
              });
            }
            return res.status(401).json({
              error: `Admin passcode noto'g'ri. (${strike.remainingAttempts} ta urinish qoldi)`,
              remainingAttempts: strike.remainingAttempts,
            });
          }
        } else {
          if (!db || !creds[0]?.passwordHash) {
            return res.status(409).json({ error: "Admin paroli hali /admin panelda sozlanmagan." });
          }
          if (!verifyPassword(secretInput, creds[0].passwordHash)) {
            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "marketing_login",
              targetEndpoint: "/api/marketing/auth/login",
              attemptedIdentifier: inputAdminId || effectiveTelegramId || "admin",
              reason: "Marketing panelda Admin paroli noto'g'ri kiritildi",
            });
            if (strike.locked) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta noto'g'ri parol sababli IP bloklandi.",
                securityLockdown: true,
                incident: strike.incident,
              });
            }
            return res.status(401).json({
              error: `Admin paroli noto'g'ri. (${strike.remainingAttempts} ta urinish qoldi)`,
              remainingAttempts: strike.remainingAttempts,
            });
          }
        }

        const adminCred = cred || creds[0];
        const totpReady = Boolean(adminCred?.isTotpEnabled && adminCred?.totpSecret);
        const otpMethod =
          adminCred?.loginOtpMethod === "telegram" || adminCred?.loginOtpMethod === "both"
            ? adminCred.loginOtpMethod
            : "totp";
        const otpRequired = Boolean(adminCred?.loginOtpEnabled || totpReady);

        if (adminCred && otpRequired) {
          const canUseTotp =
            totpReady && (otpMethod === "totp" || otpMethod === "both" || !adminCred.loginOtpEnabled);
          const canUseTelegram =
            Boolean(adminCred.loginOtpEnabled) &&
            (otpMethod === "telegram" || otpMethod === "both" || !totpReady);

          if (!totpCode) {
            let tgSent = false;
            if (canUseTelegram && isTelegramConfigured()) {
              const targetTgId = effectiveTelegramId || getEnvAdminTelegramIds()[0] || null;
              if (targetTgId && db) {
                const otpCode = String(crypto.randomInt(100000, 1000000));
                await db
                  .update(adminCredentials)
                  .set({
                    actionOtpHash: hashPassword(otpCode),
                    actionOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
                    actionOtpPurpose: "login_otp",
                    actionOtpAttempts: 0,
                    updatedAt: new Date(),
                  })
                  .where(eq(adminCredentials.id, adminCred.id));
                tgSent = Boolean(
                  await sendTelegramMessage(
                    targetTgId,
                    `🔐 <b>SweetMarket Marketing Hub — Kirish OTP Kodi</b>\n\nTasdiqlash kodi:\n<code>${otpCode}</code>\n\nKod 5 daqiqa amal qiladi.`
                  )
                );
              }
            }
            if (!canUseTotp && !tgSent) {
              return res.status(503).json({
                error:
                  "Admin 2FA OTP yoqilgan, lekin tasdiqlash kanalini yuborib bo'lmadi. /admin paneldan kiring.",
              });
            }
            return res.status(401).json({
              error: tgSent
                ? "6 xonali OTP kodi Telegramingizga yuborildi. Kodni kiriting."
                : "2FA (Authenticator) kodini kiriting.",
              requiresTotp: true,
            });
          }

          let otpOk = false;
          if (canUseTotp && /^\d{6}$/.test(totpCode)) {
            otpOk = verifyTotpToken({
              secret: adminCred.totpSecret,
              token: totpCode,
              windowSteps: 2,
            });
          }
          if (
            !otpOk &&
            canUseTelegram &&
            db &&
            adminCred.actionOtpHash &&
            adminCred.actionOtpPurpose === "login_otp" &&
            adminCred.actionOtpExpiresAt &&
            new Date(adminCred.actionOtpExpiresAt) > new Date() &&
            (adminCred.actionOtpAttempts || 0) < 5
          ) {
            if (verifyPassword(totpCode, adminCred.actionOtpHash)) {
              otpOk = true;
              await db
                .update(adminCredentials)
                .set({
                  actionOtpHash: null,
                  actionOtpExpiresAt: null,
                  actionOtpPurpose: null,
                  actionOtpAttempts: 0,
                  updatedAt: new Date(),
                })
                .where(eq(adminCredentials.id, adminCred.id));
            } else {
              await db
                .update(adminCredentials)
                .set({
                  actionOtpAttempts: (adminCred.actionOtpAttempts || 0) + 1,
                  updatedAt: new Date(),
                })
                .where(eq(adminCredentials.id, adminCred.id));
            }
          }
          if (!otpOk) {
            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "marketing_login",
              targetEndpoint: "/api/marketing/auth/login",
              attemptedIdentifier: inputAdminId || effectiveTelegramId || "admin",
              reason: "Marketing panelda 2FA / OTP kodi noto'g'ri kiritildi",
            });
            if (strike.locked) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta xato 2FA / OTP kiritilgani sababli IP bloklandi.",
                securityLockdown: true,
                incident: strike.incident,
              });
            }
            return res.status(401).json({
              error: `2FA / OTP kodi noto'g'ri yoki muddati o'tgan. (${strike.remainingAttempts} ta urinish qoldi)`,
              requiresTotp: true,
              remainingAttempts: strike.remainingAttempts,
            });
          }
        }

        clearAuthAttemptCounter(req, "marketing_login");
        const token = createSessionToken(
          {
            userId: effectiveUserId,
            telegramId: effectiveTelegramId,
            role: effectiveRole,
            isMasterAdmin,
          },
          60 * 60 * 24 * 14
        );
        setSessionCookie(res, MARKETING_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
        setSessionCookie(res, ADMIN_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
        await logMarketingAudit("Admin", "marketing_admin_login", "admin_credentials", 1, "Marketing panelga kirdi");

        return res.json({
          token,
          role: effectiveRole,
          isAdmin: true,
          isMasterAdmin,
          user: {
            id: effectiveUserId,
            firstName: isMasterAdmin ? "Master Admin" : "Administrator",
            role: effectiveRole,
            staffUsername: null,
            telegramId: effectiveTelegramId,
          },
        });
      } catch (error) {
        console.error("Marketing login error:", error);
        res.status(500).json({ error: "Kirishda xatolik yuz berdi." });
      }
    }
  );

  // 4. Logout
  router.post("/auth/logout", (req, res) => {
    clearSessionCookie(res, MARKETING_COOKIE_NAME, req);
    res.json({ ok: true });
  });

  // =========================================================================
  // PROTECTED MARKETING ROUTES (Marketer + Manager + Admin ONLY)
  // =========================================================================
  router.use(requireMarketingAccess);

  // Giant Marketing Dashboard Payload (Strictly Live PostgreSQL Data — Zero Demo/Estimated Values)
  router.get("/dashboard", async (req: AuthenticatedRequest, res) => {
    try {
      setNoStoreHeaders(res);
      if (!isDatabaseConfigured()) {
        return res.status(503).json({
          dbConnected: false,
          error: "Neon ma'lumotlar bazasi ulanmagan. Marketing dashboard faqat real bazadagi ma'lumotlar bilan ishlaydi.",
        });
      }
      const dbReady = await ensureDatabaseReady();
      if (!dbReady) {
        return res.status(503).json({
          dbConnected: false,
          error: "Ma'lumotlar bazasi tayyor emas.",
        });
      }
      const db = getDb();

      const rawDays = Number(req.query.days || 30);
      const periodDays = [7, 30, 90, 365].includes(rawDays) ? rawDays : 30;
      const now = Date.now();
      const periodStartMs = now - periodDays * 24 * 60 * 60 * 1000;
      const prevPeriodStartMs = now - periodDays * 2 * 24 * 60 * 60 * 1000;

      const callerIsAdmin = isAdminRole(req.auth?.role, req.auth?.isMasterAdmin, req.auth?.telegramId);

      const [
        allProducts,
        allCategories,
        allRestaurants,
        allOrders,
        allPromos,
        allRedemptions,
        allBanners,
        allFavorites,
        allReviews,
        allUsers,
        allAiCakes,
        allReminders,
        recentAudit,
      ] = await Promise.all([
        db.select().from(products).orderBy(desc(products.salesCount), desc(products.id)),
        db.select().from(categories).orderBy(categories.sortOrder, categories.id),
        db.select().from(restaurants).orderBy(desc(restaurants.id)),
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt)),
        db.select().from(promoRedemptions),
        db.select().from(banners).orderBy(banners.sortOrder, banners.id),
        db.select().from(favorites),
        db.select().from(reviews),
        db
          .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            telegramId: users.telegramId,
            telegramUsername: users.telegramUsername,
            role: users.role,
            staffUsername: users.staffUsername,
            staffPasswordHash: users.staffPasswordHash,
            isMasterAdmin: users.isMasterAdmin,
            isBlocked: users.isBlocked,
            notifyPromos: users.notifyPromos,
            favoriteFlavor: users.favoriteFlavor,
            birthDate: users.birthDate,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.createdAt)),
        db.select({ id: aiCakes.id, quoteStatus: aiCakes.quoteStatus }).from(aiCakes),
        db.select().from(birthdayReminders),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(40),
      ]);

      const nonCancelledOrders = allOrders.filter((o) => !isCancelledOrderStatus(o.status));
      const periodOrders = nonCancelledOrders.filter((o) => new Date(o.createdAt).getTime() >= periodStartMs);
      const prevPeriodOrders = nonCancelledOrders.filter((o) => {
        const ts = new Date(o.createdAt).getTime();
        return ts >= prevPeriodStartMs && ts < periodStartMs;
      });

      const totalRevenue = nonCancelledOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const periodRevenue = periodOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const prevPeriodRevenue = prevPeriodOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const revenueDeltaPct =
        prevPeriodRevenue > 0
          ? Math.round(((periodRevenue - prevPeriodRevenue) / prevPeriodRevenue) * 100)
          : periodRevenue > 0
          ? 100
          : 0;

      const totalPromoDiscountGiven = nonCancelledOrders.reduce(
        (s, o) => s + Number(o.promoDiscount || 0),
        0
      );
      const avgOrderValue =
        periodOrders.length > 0 ? Math.round(periodRevenue / periodOrders.length) : 0;

      // Aggregate per-product units & revenue strictly from real non-cancelled orders
      const productOrderUnits = new Map<number, number>();
      const productOrderRevenue = new Map<number, number>();
      const periodProductUnits = new Map<number, number>();
      const userOrderCount = new Map<number, number>();

      // Daily timeline buckets (up to 30 bars cleanly)
      const chartDays = Math.min(periodDays, 30);
      const dailyMap = new Map<
        string,
        { date: string; label: string; ordersCount: number; revenue: number; unitsSold: number; promoOrdersCount: number }
      >();
      for (let i = chartDays - 1; i >= 0; i--) {
        const d = new Date(now - i * 24 * 60 * 60 * 1000);
        const key = d.toISOString().slice(0, 10);
        const label = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
        dailyMap.set(key, { date: key, label, ordersCount: 0, revenue: 0, unitsSold: 0, promoOrdersCount: 0 });
      }

      let totalOrderUnits = 0;
      let periodUnitsSold = 0;

      for (const ord of nonCancelledOrders) {
        userOrderCount.set(ord.userId, (userOrderCount.get(ord.userId) || 0) + 1);
        const items = parseOrderItemsSafe(ord.itemsJson);
        const ordTs = new Date(ord.createdAt).getTime();
        const isInPeriod = ordTs >= periodStartMs;
        const dateKey = new Date(ord.createdAt).toISOString().slice(0, 10);
        const bucket = dailyMap.get(dateKey);

        if (bucket) {
          bucket.ordersCount += 1;
          bucket.revenue += Number(ord.totalAmount || 0);
          if (ord.promoCode) bucket.promoOrdersCount += 1;
        }

        for (const item of items) {
          const qty = Math.max(0, Number(item.quantity || 1));
          const rawUnitPrice = Number((item as { unitPrice?: unknown; price?: unknown }).unitPrice ?? (item as { price?: unknown }).price ?? 0);
          const rev = qty * (Number.isFinite(rawUnitPrice) ? Math.max(0, rawUnitPrice) : 0);
          totalOrderUnits += qty;
          if (isInPeriod) periodUnitsSold += qty;
          if (bucket) bucket.unitsSold += qty;

          if (item.productId && Number.isInteger(Number(item.productId))) {
            const pid = Number(item.productId);
            productOrderUnits.set(pid, (productOrderUnits.get(pid) || 0) + qty);
            productOrderRevenue.set(pid, (productOrderRevenue.get(pid) || 0) + rev);
            if (isInPeriod) {
              periodProductUnits.set(pid, (periodProductUnits.get(pid) || 0) + qty);
            }
          }
        }
      }

      // Favorites & reviews per product
      const favCountByProduct = new Map<number, number>();
      const occasionCounts = new Map<string, number>();
      for (const fav of allFavorites) {
        favCountByProduct.set(fav.productId, (favCountByProduct.get(fav.productId) || 0) + 1);
        const occ = (fav.occasionTag || "Tantana").trim() || "Tantana";
        occasionCounts.set(occ, (occasionCounts.get(occ) || 0) + 1);
      }

      const reviewsByProduct = new Map<number, { count: number; sum: number }>();
      for (const rev of allReviews) {
        if (!rev.productId) continue;
        const cur = reviewsByProduct.get(rev.productId) || { count: 0, sum: 0 };
        cur.count += 1;
        cur.sum += Number(rev.rating || 5);
        reviewsByProduct.set(rev.productId, cur);
      }

      const restaurantMap = new Map(allRestaurants.map((r) => [r.id, r]));

      // Enrich every product cleanly strictly from real DB records (hide raw partner cost from non-admin marketers)
      const enrichedProducts = allProducts.map((p) => {
        const unitsSold = productOrderUnits.get(p.id) || 0;
        const actualRevenue = productOrderRevenue.get(p.id) || 0;
        const favCount = favCountByProduct.get(p.id) || 0;
        const revStats = reviewsByProduct.get(p.id);
        const shop = p.restaurantId ? restaurantMap.get(p.restaurantId) : null;

        let statusFlag: "star" | "low_stock" | "out_of_stock" | "zero_sales" | "draft" | "normal" = "normal";
        if (p.isDraft || !p.isActive) statusFlag = "draft";
        else if (Number(p.stock || 0) <= 0) statusFlag = "out_of_stock";
        else if (Number(p.stock || 0) <= 5) statusFlag = "low_stock";
        else if (unitsSold === 0) statusFlag = "zero_sales";
        else if (unitsSold >= 10 || p.isSpecialOffer) statusFlag = "star";

        return {
          id: p.id,
          slug: p.slug,
          name: p.name,
          category: p.category,
          price: p.price,
          ...(callerIsAdmin
            ? {
                partnerPrice: p.partnerPrice,
                markupType: p.markupType,
                markupValue: p.markupValue,
                pricingStatus: p.pricingStatus,
              }
            : {}),
          rating: p.rating,
          imageUrl: p.imageUrl,
          galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
          seller: p.seller,
          restaurantId: p.restaurantId,
          restaurantSlug: shop?.slug || null,
          description: p.description || "",
          weight: p.weight,
          prepTime: p.prepTime,
          tags: Array.isArray(p.tags) ? p.tags : [],
          stock: p.stock,
          salesCount: p.salesCount,
          unitsSold,
          periodUnits: periodProductUnits.get(p.id) || 0,
          actualRevenue,
          favoritesCount: favCount,
          reviewsCount: revStats?.count || 0,
          avgReviewRating:
            revStats && revStats.count > 0 ? Number((revStats.sum / revStats.count).toFixed(1)) : null,
          targetGender: p.targetGender,
          targetRecipients: Array.isArray(p.targetRecipients) ? p.targetRecipients : ["all"],
          isActive: p.isActive,
          isDraft: p.isDraft,
          isSpecialOffer: p.isSpecialOffer,
          statusFlag,
          createdAt: p.createdAt,
        };
      });

      // Category breakdown
      const catStatsMap = new Map<
        string,
        { name: string; productCount: number; activeCount: number; unitsSold: number; revenue: number; favoritesCount: number }
      >();
      for (const c of allCategories) {
        catStatsMap.set(c.name, {
          name: c.name,
          productCount: 0,
          activeCount: 0,
          unitsSold: 0,
          revenue: 0,
          favoritesCount: 0,
        });
      }
      for (const p of enrichedProducts) {
        const key = p.category || "Boshqa";
        const cur = catStatsMap.get(key) || {
          name: key,
          productCount: 0,
          activeCount: 0,
          unitsSold: 0,
          revenue: 0,
          favoritesCount: 0,
        };
        cur.productCount += 1;
        if (p.isActive && !p.isDraft) cur.activeCount += 1;
        cur.unitsSold += p.unitsSold;
        cur.revenue += p.actualRevenue;
        cur.favoritesCount += p.favoritesCount;
        catStatsMap.set(key, cur);
      }

      const totalCatalogRev = Array.from(catStatsMap.values()).reduce((s, x) => s + x.revenue, 0);
      const categoryBreakdown = Array.from(catStatsMap.values())
        .map((c) => ({
          ...c,
          sharePct: totalCatalogRev > 0 ? Math.round((c.revenue / totalCatalogRev) * 100) : 0,
        }))
        .sort((a, b) => b.revenue - a.revenue || b.productCount - a.productCount);

      // Shop leaderboard
      const shopStatsMap = new Map<
        number,
        {
          id: number;
          slug: string;
          name: string;
          partnerCategory: string;
          logoUrl: string | null;
          isVerified: boolean;
          isActive: boolean;
          rating: string;
          productCount: number;
          activeProductCount: number;
          unitsSold: number;
          revenue: number;
          specialOfferCount: number;
        }
      >();
      for (const r of allRestaurants) {
        shopStatsMap.set(r.id, {
          id: r.id,
          slug: r.slug,
          name: r.name,
          partnerCategory: r.partnerCategory,
          logoUrl: r.logoUrl,
          isVerified: r.isVerified,
          isActive: r.isActive,
          rating: r.rating,
          productCount: 0,
          activeProductCount: 0,
          unitsSold: 0,
          revenue: 0,
          specialOfferCount: 0,
        });
      }
      for (const p of enrichedProducts) {
        if (p.restaurantId && shopStatsMap.has(p.restaurantId)) {
          const s = shopStatsMap.get(p.restaurantId)!;
          s.productCount += 1;
          if (p.isActive && !p.isDraft) s.activeProductCount += 1;
          if (p.isSpecialOffer) s.specialOfferCount += 1;
          s.unitsSold += p.unitsSold;
          s.revenue += p.actualRevenue;
        }
      }
      const shopLeaderboard = Array.from(shopStatsMap.values()).sort(
        (a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold || b.productCount - a.productCount
      );

      // Promo metrics strictly from promo_redemptions table
      const promoRedemptionCounts = new Map<number, number>();
      for (const red of allRedemptions) {
        promoRedemptionCounts.set(red.promoId, (promoRedemptionCounts.get(red.promoId) || 0) + 1);
      }
      const promosEnriched = allPromos.map((pr) => ({
        ...pr,
        redemptionsCount: promoRedemptionCounts.get(pr.id) || 0,
      }));

      // Audience & customer segment insights
      const flavorCounts = new Map<string, number>();
      let telegramSubscribersCount = 0;
      let promoOptInSubscribersCount = 0;
      let zeroOrderCustomersCount = 0;
      let repeatBuyersCount = 0;

      for (const u of allUsers) {
        if (u.telegramId && !u.isBlocked) {
          telegramSubscribersCount += 1;
          if (u.notifyPromos) promoOptInSubscribersCount += 1;
        }
        if (u.favoriteFlavor) {
          const fl = u.favoriteFlavor.trim();
          if (fl) flavorCounts.set(fl, (flavorCounts.get(fl) || 0) + 1);
        }
        if (u.role === "customer" && !u.isBlocked) {
          const ordCount = userOrderCount.get(u.id) || 0;
          if (ordCount === 0) zeroOrderCustomersCount += 1;
          if (ordCount >= 2) repeatBuyersCount += 1;
        }
      }

      const upcomingBirthdays = allReminders
        .map((rem) => ({
          id: rem.id,
          friendName: rem.friendName,
          relation: rem.relation,
          birthDate: rem.birthDate,
          daysLeft: daysUntilNextBirthday(rem.birthDate),
        }))
        .filter((x) => x.daysLeft !== null && x.daysLeft <= 30)
        .sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99))
        .slice(0, 15);

      const recentCampaignLogs = recentAudit
        .filter((a) =>
          [
            "telegram_broadcast",
            "marketing_campaign_broadcast",
            "promo_created",
            "banner_created",
            "marketing_product_updated",
          ].includes(a.action)
        )
        .slice(0, 15);

      // Admin-only team view
      const staffMembers = callerIsAdmin
        ? allUsers
            .filter((u) => ["admin", "manager", "marketer"].includes(u.role) || isEnvAdminTelegramId(u.telegramId))
            .map((u) => ({
              id: u.id,
              firstName: u.firstName,
              lastName: u.lastName,
              telegramId: u.telegramId,
              telegramUsername: u.telegramUsername,
              role: isEnvAdminTelegramId(u.telegramId) ? "admin" : u.role,
              isMasterAdmin: Boolean(u.isMasterAdmin || isEnvAdminTelegramId(u.telegramId)),
              isBlocked: u.isBlocked,
              staffUsername: u.staffUsername || null,
              hasPassword: Boolean(u.staffPasswordHash),
              createdAt: u.createdAt,
            }))
        : [];

      const assignableUsers = callerIsAdmin
        ? allUsers
            .filter((u) => !u.isBlocked && u.role === "customer")
            .slice(0, 100)
            .map((u) => ({
              id: u.id,
              firstName: u.firstName,
              lastName: u.lastName,
              telegramUsername: u.telegramUsername,
              telegramId: u.telegramId,
            }))
        : [];

      res.json({
        dbConnected: true,
        dataSource: "neon_postgres_live",
        generatedAt: new Date().toISOString(),
        viewer: {
          userId: req.auth?.userId || 0,
          role: req.auth?.role || "marketer",
          isAdmin: callerIsAdmin,
          isMasterAdmin: Boolean(req.auth?.isMasterAdmin),
          telegramId: req.auth?.telegramId || null,
        },
        periodDays,
        origin: getSafePublicOrigin(req),
        botUsername: getTelegramBotUsername() || null,
        kpis: {
          totalRevenue,
          periodRevenue,
          prevPeriodRevenue,
          revenueDeltaPct,
          totalOrders: nonCancelledOrders.length,
          periodOrdersCount: periodOrders.length,
          avgOrderValue,
          totalUnitsSold: totalOrderUnits,
          periodUnitsSold,
          totalProducts: enrichedProducts.length,
          activeProducts: enrichedProducts.filter((p) => p.isActive && !p.isDraft).length,
          draftOrHiddenProducts: enrichedProducts.filter((p) => p.isDraft || !p.isActive).length,
          specialOfferProducts: enrichedProducts.filter((p) => p.isSpecialOffer && p.isActive).length,
          outOfStockProducts: enrichedProducts.filter((p) => p.stock <= 0 && p.isActive).length,
          lowStockProducts: enrichedProducts.filter((p) => p.stock > 0 && p.stock <= 5 && p.isActive).length,
          zeroSalesProducts: enrichedProducts.filter((p) => p.unitsSold === 0 && p.isActive).length,
          activePromosCount: promosEnriched.filter((p) => p.isActive).length,
          promoRedemptionsCount: allRedemptions.length,
          totalPromoDiscountGiven,
          activeBannersCount: allBanners.filter((b) => b.isActive).length,
          totalFavoritesCount: allFavorites.length,
          totalReviewsCount: allReviews.length,
          telegramSubscribersCount,
          promoOptInSubscribersCount,
          totalCustomersCount: allUsers.filter((u) => u.role === "customer").length,
          pendingAiCakesCount: allAiCakes.filter((c) => c.quoteStatus === "pending_quote").length,
          upcomingBirthdaysCount: upcomingBirthdays.length,
        },
        dailySeries: Array.from(dailyMap.values()),
        categoryBreakdown,
        shopLeaderboard,
        products: enrichedProducts,
        categories: allCategories,
        promos: promosEnriched,
        banners: allBanners,
        audience: {
          topFlavors: Array.from(flavorCounts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8),
          topOccasions: Array.from(occasionCounts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8),
          upcomingBirthdays,
          telegramSubscribersCount,
          promoOptInSubscribersCount,
          zeroOrderCustomersCount,
          repeatBuyersCount,
          recentCampaignLogs,
        },
        team: staffMembers,
        assignableUsers,
      });
    } catch (error) {
      console.error("Marketing dashboard error:", error);
      res.status(500).json({ error: "Marketing dashboard ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Merchandising & Product Promotion Update
  router.patch("/products/:id", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const existingRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      const existing = existingRows[0];

      const patch: Record<string, unknown> = {};

      if (typeof req.body?.name === "string") {
        const cleanName = req.body.name.trim().slice(0, 140);
        if (cleanName.length < 2) {
          return res.status(400).json({ error: "Mahsulot nomi kamida 2 ta belgidan iborat bo'lishi kerak." });
        }
        patch.name = cleanName;
      }
      if (typeof req.body?.category === "string" && req.body.category.trim()) {
        patch.category = req.body.category.trim().slice(0, 80);
      }
      if (typeof req.body?.description === "string") {
        patch.description = req.body.description.trim().slice(0, 1200) || null;
      }
      if (typeof req.body?.weight === "string" && req.body.weight.trim()) {
        patch.weight = req.body.weight.trim().slice(0, 40);
      }
      if (typeof req.body?.prepTime === "string" && req.body.prepTime.trim()) {
        patch.prepTime = req.body.prepTime.trim().slice(0, 40);
      }
      if (req.body?.price !== undefined) {
        const priceCheck = parseStrictInt(req.body.price, {
          min: 1000,
          max: MAX_MONEY_UZS,
          fieldLabel: "Narx",
        });
        if (!priceCheck.ok) {
          return res.status(400).json({ error: priceCheck.error });
        }
        patch.price = priceCheck.value;
      }
      if (req.body?.stock !== undefined) {
        const stockCheck = parseStrictInt(req.body.stock, {
          min: 0,
          max: 100000,
          fieldLabel: "Qoldiq (stock)",
        });
        if (!stockCheck.ok) {
          return res.status(400).json({ error: stockCheck.error });
        }
        patch.stock = stockCheck.value;
      }
      if (Array.isArray(req.body?.tags)) {
        patch.tags = req.body.tags
          .map((t: unknown) => String(t || "").trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 12);
      }
      if (req.body?.targetGender !== undefined) {
        patch.targetGender = normalizeTargetGender(req.body.targetGender);
      }
      if (req.body?.targetRecipients !== undefined) {
        patch.targetRecipients = normalizeTargetRecipients(req.body.targetRecipients);
      }
      if (typeof req.body?.isActive === "boolean") {
        patch.isActive = req.body.isActive;
        if (req.body.isActive && existing.isDraft) {
          patch.isDraft = false;
        }
      }
      if (typeof req.body?.isSpecialOffer === "boolean") {
        patch.isSpecialOffer = req.body.isSpecialOffer;
      }

      if (Object.keys(patch).length === 0) {
        return res.json({ product: existing });
      }

      const updated = await db
        .update(products)
        .set(patch)
        .where(eq(products.id, id))
        .returning();

      const actorLabel = isAdminRole(req.auth?.role, req.auth?.isMasterAdmin, req.auth?.telegramId)
        ? "Admin (Marketing)"
        : "Marketingchi";
      await logMarketingAudit(
        actorLabel,
        "marketing_product_updated",
        "products",
        id,
        `${updated[0].name} (faol=${updated[0].isActive}, aksiya=${updated[0].isSpecialOffer})`
      );

      res.json({ product: updated[0] });
    } catch (error) {
      console.error("Marketing product update error:", error);
      res.status(500).json({ error: "Mahsulotni yangilab bo'lmadi." });
    }
  });

  // Generate Shareable Link + QR Code + SMM Copy (Telegram / Instagram / Promo)
  router.post("/products/:id/smm-copy", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      const p = rows[0];
      const tone = ["telegram", "instagram", "promo"].includes(req.body?.tone)
        ? (req.body.tone as "telegram" | "instagram" | "promo")
        : "telegram";
      const promoCode =
        typeof req.body?.promoCode === "string" && req.body.promoCode.trim()
          ? req.body.promoCode.trim().toUpperCase().slice(0, 32)
          : null;
      const utmSource =
        typeof req.body?.utmSource === "string" && req.body.utmSource.trim()
          ? req.body.utmSource.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)
          : tone;

      const origin = getSafePublicOrigin(req);
      const productUrl = `${origin}/product/${p.id}?utm_source=${encodeURIComponent(utmSource)}`;
      const qrDataUrl = await QRCode.toDataURL(productUrl, {
        width: 320,
        margin: 2,
        color: { dark: "#0F172A", light: "#FFFFFF" },
      });

      const generated = await generateProductSmmTextWithGemini({
        productName: p.name,
        category: p.category,
        price: p.price,
        weight: p.weight,
        seller: p.seller,
        description: p.description || "",
        tone,
        promoCode,
        productUrl,
      });

      res.json({
        productId: p.id,
        productUrl,
        qrDataUrl,
        copyText: generated.text,
        usedAi: generated.usedAi,
      });
    } catch (error) {
      console.error("SMM copy generate error:", error);
      res.status(500).json({ error: "SMM post va QR kod yaratib bo'lmadi." });
    }
  });

  // Promo Codes CRUD
  router.post("/promos", async (req: AuthenticatedRequest, res) => {
    try {
      const code = String(req.body?.code || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, "")
        .slice(0, 32);
      const title = String(req.body?.title || "").trim().slice(0, 120);
      const discountType = ["bonus_coins", "percent", "fixed"].includes(req.body?.discountType)
        ? (req.body.discountType as "bonus_coins" | "percent" | "fixed")
        : "percent";

      const valueBounds =
        discountType === "percent"
          ? { min: 1, max: 95, fieldLabel: "Foiz chegirmasi (%)" }
          : discountType === "bonus_coins"
          ? { min: 100, max: 1_000_000, fieldLabel: "Bonus tangalar miqdori" }
          : { min: 1000, max: MAX_MONEY_UZS, fieldLabel: "Chegirma summasi" };
      const valueCheck = parseStrictInt(req.body?.value, valueBounds);
      if (!valueCheck.ok) return res.status(400).json({ error: valueCheck.error });

      const minOrderCheck = parseStrictInt(req.body?.minOrderAmount ?? 0, {
        min: 0,
        max: MAX_MONEY_UZS,
        fieldLabel: "Minimal buyurtma summasi",
      });
      if (!minOrderCheck.ok) return res.status(400).json({ error: minOrderCheck.error });

      const maxUsesCheck = parseStrictInt(req.body?.maxUses ?? 100, {
        min: 1,
        max: 100_000,
        fieldLabel: "Maksimal foydalanish soni",
      });
      if (!maxUsesCheck.ok) return res.status(400).json({ error: maxUsesCheck.error });

      if (code.length < 3 || !title) {
        return res.status(400).json({ error: "Promokod (kamida 3 belgi) va tavsifni kiriting." });
      }

      let expiresAt: Date | null = null;
      if (typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim()) {
        const d = new Date(req.body.expiresAt);
        if (!Number.isNaN(d.getTime())) expiresAt = d;
      }

      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(promoCodes)
        .values({
          code,
          title,
          discountType,
          value: valueCheck.value,
          minOrderAmount: minOrderCheck.value,
          maxUses: maxUsesCheck.value,
          isActive: req.body?.isActive !== false,
          expiresAt,
        })
        .returning();

      await logMarketingAudit("Marketing", "promo_created", "promo_codes", inserted[0].id, `${code} (${discountType}: ${valueCheck.value})`);
      res.json({ promo: inserted[0] });
    } catch (error: any) {
      console.error("Marketing create promo error:", error);
      if (String(error?.message || "").includes("unique")) {
        return res.status(409).json({ error: "Bunday promokod allaqachon mavjud." });
      }
      res.status(500).json({ error: "Promokod yaratib bo'lmadi." });
    }
  });

  router.patch("/promos/:id", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();

      const existingRows = await db.select().from(promoCodes).where(eq(promoCodes.id, id)).limit(1);
      if (!existingRows.length) return res.status(404).json({ error: "Promokod topilmadi." });
      const existingPromo = existingRows[0];

      const patch: Record<string, unknown> = {};
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (typeof req.body?.title === "string" && req.body.title.trim()) {
        patch.title = req.body.title.trim().slice(0, 120);
      }
      if (req.body?.value !== undefined) {
        const valueBounds =
          existingPromo.discountType === "percent"
            ? { min: 1, max: 95, fieldLabel: "Foiz chegirmasi (%)" }
            : existingPromo.discountType === "bonus_coins"
            ? { min: 100, max: 1_000_000, fieldLabel: "Bonus tangalar miqdori" }
            : { min: 1000, max: MAX_MONEY_UZS, fieldLabel: "Chegirma summasi" };
        const valueCheck = parseStrictInt(req.body.value, valueBounds);
        if (!valueCheck.ok) return res.status(400).json({ error: valueCheck.error });
        patch.value = valueCheck.value;
      }
      if (req.body?.minOrderAmount !== undefined) {
        const minOrderCheck = parseStrictInt(req.body.minOrderAmount, {
          min: 0,
          max: MAX_MONEY_UZS,
          fieldLabel: "Minimal buyurtma summasi",
        });
        if (!minOrderCheck.ok) return res.status(400).json({ error: minOrderCheck.error });
        patch.minOrderAmount = minOrderCheck.value;
      }
      if (req.body?.maxUses !== undefined) {
        const maxUsesCheck = parseStrictInt(req.body.maxUses, {
          min: 1,
          max: 100_000,
          fieldLabel: "Maksimal foydalanish soni",
        });
        if (!maxUsesCheck.ok) return res.status(400).json({ error: maxUsesCheck.error });
        patch.maxUses = maxUsesCheck.value;
      }

      if (Object.keys(patch).length === 0) return res.json({ promo: existingPromo });
      const updated = await db.update(promoCodes).set(patch).where(eq(promoCodes.id, id)).returning();
      await logMarketingAudit("Marketing", "promo_updated", "promo_codes", id, existingPromo.code);
      res.json({ promo: updated[0] });
    } catch (error) {
      console.error("Marketing update promo error:", error);
      res.status(500).json({ error: "Promokodni yangilab bo'lmadi." });
    }
  });

  router.delete("/promos/:id", async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(promoRedemptions).where(eq(promoRedemptions.promoId, id));
      const deleted = await db.delete(promoCodes).where(eq(promoCodes.id, id)).returning();
      await logMarketingAudit(
        "Marketing",
        "promo_deleted",
        "promo_codes",
        id,
        deleted[0]?.code || undefined
      );
      res.json({ deleted: true, id });
    } catch (error) {
      console.error("Marketing delete promo error:", error);
      res.status(500).json({ error: "Promokodni o'chirib bo'lmadi." });
    }
  });

  // Hero Banners CRUD & Upload
  router.post("/upload-banner", async (req: AuthenticatedRequest, res) => {
    try {
      const { dataBase64, contentType, originalName } = req.body || {};
      if (typeof dataBase64 !== "string" || typeof contentType !== "string") {
        return res.status(400).json({ error: "Banner rasmi yuborilishi shart." });
      }
      const uploaded = await uploadImageToBlob({
        dataBase64,
        contentType,
        originalName: typeof originalName === "string" ? originalName : undefined,
        purpose: "banner",
      });
      await ensureDatabaseReady();
      await getDb().insert(mediaFiles).values({
        userId: req.auth?.userId && req.auth.userId > 0 ? req.auth.userId : null,
        fileName: uploaded.safeOriginalName,
        contentType: uploaded.contentType,
        sizeBytes: uploaded.sizeBytes,
        blobUrl: uploaded.url,
        blobPathname: uploaded.pathname,
        purpose: "banner",
      });
      res.json({ url: uploaded.url });
    } catch (error: any) {
      console.error("Marketing banner upload error:", error);
      res.status(400).json({ error: error?.message || "Banner rasmini yuklab bo'lmadi." });
    }
  });

  router.post("/banners", async (req, res) => {
    try {
      const title = String(req.body?.title || "").trim().slice(0, 120);
      const subtitle = String(req.body?.subtitle || "").trim().slice(0, 200);
      const discountLabel = String(req.body?.discountLabel || "Maxsus Taklif").trim().slice(0, 40);
      const ctaText = String(req.body?.ctaText || "Katalogga o'tish").trim().slice(0, 40);
      const promoCode = typeof req.body?.promoCode === "string" ? req.body.promoCode.trim().toUpperCase().slice(0, 32) || null : null;
      const rawImg = String(req.body?.imageUrl || "").trim();
      const imageUrl = isSafeProductImageRef(rawImg)
        ? rawImg
        : "/src/assets/images/product_chocolates_1796101392911.jpg";
      const sortOrderCheck = parseStrictInt(req.body?.sortOrder ?? 0, {
        min: 0,
        max: 9999,
        fieldLabel: "Tartib raqami",
      });

      if (!title || !subtitle) {
        return res.status(400).json({ error: "Sarlavha va tavsif kiriting." });
      }
      await ensureDatabaseReady();
      const inserted = await getDb()
        .insert(banners)
        .values({
          title,
          subtitle,
          discountLabel,
          ctaText,
          promoCode,
          imageUrl,
          sortOrder: sortOrderCheck.ok ? sortOrderCheck.value : 0,
          isActive: req.body?.isActive !== false,
        })
        .returning();
      await logMarketingAudit("Marketing", "banner_created", "banners", inserted[0].id, title);
      res.json({ banner: inserted[0] });
    } catch (error) {
      console.error("Marketing create banner error:", error);
      res.status(500).json({ error: "Banner yaratib bo'lmadi." });
    }
  });

  router.patch("/banners/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const patch: Record<string, unknown> = {};
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (typeof req.body?.title === "string" && req.body.title.trim()) patch.title = req.body.title.trim().slice(0, 120);
      if (typeof req.body?.subtitle === "string" && req.body.subtitle.trim()) patch.subtitle = req.body.subtitle.trim().slice(0, 200);
      if (typeof req.body?.discountLabel === "string") patch.discountLabel = req.body.discountLabel.trim().slice(0, 40);
      if (typeof req.body?.ctaText === "string" && req.body.ctaText.trim()) patch.ctaText = req.body.ctaText.trim().slice(0, 40);
      if (req.body?.promoCode !== undefined) {
        patch.promoCode = typeof req.body.promoCode === "string" ? req.body.promoCode.trim().toUpperCase().slice(0, 32) || null : null;
      }
      if (typeof req.body?.imageUrl === "string" && isSafeProductImageRef(req.body.imageUrl)) {
        patch.imageUrl = req.body.imageUrl.trim();
      }
      if (req.body?.sortOrder !== undefined) {
        const sCheck = parseStrictInt(req.body.sortOrder, { min: 0, max: 9999, fieldLabel: "Tartib" });
        if (sCheck.ok) patch.sortOrder = sCheck.value;
      }
      const updated = await getDb().update(banners).set(patch).where(eq(banners.id, id)).returning();
      if (!updated.length) return res.status(404).json({ error: "Banner topilmadi." });
      await logMarketingAudit("Marketing", "banner_updated", "banners", id, updated[0].title);
      res.json({ banner: updated[0] });
    } catch (error) {
      console.error("Marketing update banner error:", error);
      res.status(500).json({ error: "Bannerni yangilab bo'lmadi." });
    }
  });

  router.delete("/banners/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      await getDb().delete(banners).where(eq(banners.id, id));
      await logMarketingAudit("Marketing", "banner_deleted", "banners", id);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Marketing delete banner error:", error);
      res.status(500).json({ error: "Bannerni o'chirib bo'lmadi." });
    }
  });

  // Segmented Telegram Marketing Campaign Broadcast
  router.post("/campaigns/telegram-broadcast", async (req: AuthenticatedRequest, res) => {
    try {
      const segment = ["promo_subscribers", "zero_orders", "repeat_buyers", "test_self"].includes(req.body?.segment)
        ? (req.body.segment as "promo_subscribers" | "zero_orders" | "repeat_buyers" | "test_self")
        : "promo_subscribers";
      const dryRun = Boolean(req.body?.dryRun);
      const title = String(req.body?.title || "").trim().slice(0, 140);
      const messageBody = String(req.body?.message || "").trim().slice(0, 1500);
      const promoCode =
        typeof req.body?.promoCode === "string" && req.body.promoCode.trim()
          ? req.body.promoCode.trim().toUpperCase().slice(0, 32)
          : null;
      const productId = req.body?.productId ? Number(req.body.productId) : null;
      const customPhotoUrl =
        typeof req.body?.photoUrl === "string" && isSafeProductImageRef(req.body.photoUrl)
          ? req.body.photoUrl.trim()
          : null;

      await ensureDatabaseReady();
      const db = getDb();

      const [allUsers, allOrders, productRows] = await Promise.all([
        db.select().from(users).where(and(eq(users.isBlocked, false), sql`telegram_id IS NOT NULL`)),
        db.select({ userId: orders.userId, status: orders.status }).from(orders),
        productId && Number.isInteger(productId)
          ? db.select().from(products).where(eq(products.id, productId)).limit(1)
          : Promise.resolve([]),
      ]);

      const orderCounts = new Map<number, number>();
      for (const o of allOrders) {
        if (!isCancelledOrderStatus(o.status)) {
          orderCounts.set(o.userId, (orderCounts.get(o.userId) || 0) + 1);
        }
      }

      let recipients = allUsers.filter((u) => Boolean(u.telegramId));
      if (segment === "test_self") {
        recipients = req.auth?.telegramId
          ? recipients.filter((u) => u.telegramId === req.auth!.telegramId)
          : [];
      } else if (segment === "promo_subscribers") {
        recipients = recipients.filter((u) => u.notifyPromos);
      } else if (segment === "zero_orders") {
        recipients = recipients.filter((u) => u.notifyPromos && (orderCounts.get(u.id) || 0) === 0);
      } else if (segment === "repeat_buyers") {
        recipients = recipients.filter((u) => u.notifyPromos && (orderCounts.get(u.id) || 0) >= 2);
      }

      if (dryRun) {
        return res.json({
          dryRun: true,
          segment,
          totalTargeted: recipients.length,
        });
      }

      if (!isTelegramConfigured()) {
        return res.status(400).json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan." });
      }
      if (!messageBody) {
        return res.status(400).json({ error: "Kampaniya matnini kiriting." });
      }
      if (recipients.length === 0) {
        return res.status(400).json({ error: "Tanlangan segmentda yuborish uchun Telegram foydalanuvchisi topilmadi." });
      }

      const linkedProduct = productRows[0] || null;
      const origin = getSafePublicOrigin(req);
      const targetUrl = linkedProduct ? `${origin}/product/${linkedProduct.id}?utm_source=tg_campaign` : `${origin}/katalog?utm_source=tg_campaign`;
      const photoToUse = customPhotoUrl || linkedProduct?.imageUrl || null;
      const resolvedPhoto =
        photoToUse && photoToUse.startsWith("/")
          ? `${origin}${photoToUse}`
          : photoToUse;

      const htmlParts = [];
      if (title) htmlParts.push(`📣 <b>${escapeTelegramHtml(title)}</b>`);
      htmlParts.push(escapeTelegramHtml(messageBody));
      if (linkedProduct) {
        htmlParts.push(
          `\n🍰 <b>${escapeTelegramHtml(linkedProduct.name)}</b> — ${Number(linkedProduct.price).toLocaleString("ru-RU")} so'm`
        );
      }
      if (promoCode) {
        htmlParts.push(`🎁 Promokod: <code>${escapeTelegramHtml(promoCode)}</code>`);
      }
      const finalHtml = htmlParts.join("\n\n");

      const replyMarkup = {
        inline_keyboard: [
          [
            {
              text: linkedProduct ? "🍰 Mahsulotni Ko'rish" : "🛍 Katalogga O'tish",
              web_app: { url: targetUrl },
            },
          ],
        ],
      };

      let sentCount = 0;
      for (const r of recipients) {
        if (!r.telegramId) continue;
        const ok = resolvedPhoto && /^https:\/\//i.test(resolvedPhoto)
          ? await sendTelegramPhoto(r.telegramId, resolvedPhoto, finalHtml, { reply_markup: replyMarkup })
          : await sendTelegramMessage(r.telegramId, finalHtml, { reply_markup: replyMarkup });
        if (ok) sentCount += 1;
      }

      const actorLabel = isAdminRole(req.auth?.role, req.auth?.isMasterAdmin, req.auth?.telegramId)
        ? "Admin (Marketing)"
        : "Marketingchi";
      await logMarketingAudit(
        actorLabel,
        "marketing_campaign_broadcast",
        "telegram",
        linkedProduct?.id || null,
        `Segment=${segment}; ${sentCount}/${recipients.length} ta obunachiga yuborildi${promoCode ? `; Promo=${promoCode}` : ""}`
      );

      res.json({
        sentCount,
        totalTargeted: recipients.length,
        segment,
      });
    } catch (error) {
      console.error("Marketing campaign broadcast error:", error);
      res.status(500).json({ error: "Telegram kampaniya xabarini yuborib bo'lmadi." });
    }
  });

  // =========================================================================
  // ADMIN-ONLY MARKETING TEAM MANAGEMENT (Marketers CANNOT access)
  // =========================================================================
  router.post("/team", async (req: AuthenticatedRequest, res) => {
    try {
      if (!isAdminRole(req.auth?.role, req.auth?.isMasterAdmin, req.auth?.telegramId)) {
        return res.status(403).json({ error: "Jamoani boshqarish huquqi faqat Administratorga tegishli." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const existingUserId = req.body?.userId ? Number(req.body.userId) : null;
      const rawUsername = typeof req.body?.staffUsername === "string"
        ? req.body.staffUsername.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 40)
        : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const role = req.body?.role === "manager" ? "manager" : "marketer";

      if (rawUsername && rawUsername.length < 3) {
        return res.status(400).json({ error: "Login kamida 3 ta belgidan iborat bo'lishi kerak." });
      }
      if (password) {
        const pwdErr = validateStrongPasswordPolicy(password);
        if (pwdErr) return res.status(400).json({ error: pwdErr });
      }

      if (existingUserId && Number.isInteger(existingUserId)) {
        const rows = await db.select().from(users).where(eq(users.id, existingUserId)).limit(1);
        if (!rows.length) return res.status(404).json({ error: "Foydalanuvchi topilmadi." });
        const target = rows[0];
        if (target.role === "admin" || target.isMasterAdmin) {
          return res.status(403).json({ error: "Admin hisobini bu yerdan o'zgartirib bo'lmaydi." });
        }

        const patch: Record<string, unknown> = {
          role,
          isBlocked: false,
          updatedAt: new Date(),
        };
        if (rawUsername) patch.staffUsername = rawUsername;
        if (password) patch.staffPasswordHash = hashPassword(password);

        const updated = await db.update(users).set(patch).where(eq(users.id, existingUserId)).returning();
        await logMarketingAudit("Admin", "marketing_team_assigned", "users", updated[0].id, `${updated[0].firstName} -> ${role}`);
        return res.json({
          member: {
            id: updated[0].id,
            firstName: updated[0].firstName,
            role: updated[0].role,
            staffUsername: updated[0].staffUsername,
            hasPassword: Boolean(updated[0].staffPasswordHash),
            telegramId: updated[0].telegramId,
            telegramUsername: updated[0].telegramUsername,
          },
        });
      }

      // Create brand new marketer staff account with username + password
      const firstName = String(req.body?.firstName || "").trim().slice(0, 60);
      const lastName = typeof req.body?.lastName === "string" ? req.body.lastName.trim().slice(0, 60) || null : null;
      if (!firstName || !rawUsername || !password) {
        return res.status(400).json({ error: "Ism, login va kuchli parolni (kamida 8 belgi, harf va raqam) kiriting." });
      }

      const inserted = await db
        .insert(users)
        .values({
          firstName,
          lastName,
          role,
          staffUsername: rawUsername,
          staffPasswordHash: hashPassword(password),
          onboardingCompleted: true,
        })
        .returning();

      await logMarketingAudit("Admin", "marketing_team_created", "users", inserted[0].id, `${firstName} (@${rawUsername})`);
      res.json({
        member: {
          id: inserted[0].id,
          firstName: inserted[0].firstName,
          lastName: inserted[0].lastName,
          role: inserted[0].role,
          staffUsername: inserted[0].staffUsername,
          hasPassword: true,
          telegramId: inserted[0].telegramId,
          telegramUsername: inserted[0].telegramUsername,
        },
      });
    } catch (error: any) {
      console.error("Marketing team create error:", error);
      if (String(error?.message || "").includes("unique")) {
        return res.status(409).json({ error: "Bunday login allaqachon band qilingan." });
      }
      res.status(500).json({ error: "Marketingchi hisobini saqlab bo'lmadi." });
    }
  });

  router.patch("/team/:id", async (req: AuthenticatedRequest, res) => {
    try {
      if (!isAdminRole(req.auth?.role, req.auth?.isMasterAdmin, req.auth?.telegramId)) {
        return res.status(403).json({ error: "Jamoani boshqarish huquqi faqat Administratorga tegishli." });
      }
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });

      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!rows.length) return res.status(404).json({ error: "Xodim topilmadi." });
      const target = rows[0];
      if (target.role === "admin" || target.isMasterAdmin || isEnvAdminTelegramId(target.telegramId)) {
        return res.status(403).json({ error: "Admin hisobini o'zgartirib bo'lmaydi." });
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.role === "string" && ["marketer", "manager", "customer"].includes(req.body.role)) {
        patch.role = req.body.role;
      }
      if (typeof req.body?.staffUsername === "string" && req.body.staffUsername.trim()) {
        const cleanU = req.body.staffUsername.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 40);
        if (cleanU.length < 3) return res.status(400).json({ error: "Login kamida 3 ta belgi bo'lishi kerak." });
        patch.staffUsername = cleanU;
      }
      if (typeof req.body?.password === "string" && req.body.password.length > 0) {
        const pwdErr = validateStrongPasswordPolicy(req.body.password);
        if (pwdErr) return res.status(400).json({ error: pwdErr });
        patch.staffPasswordHash = hashPassword(req.body.password);
      }

      const updated = await db.update(users).set(patch).where(eq(users.id, id)).returning();
      await logMarketingAudit("Admin", "marketing_team_updated", "users", id, `${updated[0].firstName} (${updated[0].role})`);
      res.json({
        member: {
          id: updated[0].id,
          firstName: updated[0].firstName,
          role: updated[0].role,
          staffUsername: updated[0].staffUsername,
          hasPassword: Boolean(updated[0].staffPasswordHash),
        },
      });
    } catch (error: any) {
      console.error("Marketing team update error:", error);
      if (String(error?.message || "").includes("unique")) {
        return res.status(409).json({ error: "Bunday login band." });
      }
      res.status(500).json({ error: "Xodim ma'lumotini yangilab bo'lmadi." });
    }
  });

  return router;
}
