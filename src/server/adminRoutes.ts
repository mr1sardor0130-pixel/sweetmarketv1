import crypto from "crypto";
import { Router } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { normalizeTargetGender, normalizeTargetRecipients } from "../lib/cakeRules.ts";
import { buildTotpUri, generateTotpSecret, verifyTotpToken } from "../lib/totp.ts";
import { registerPitchDeckAdminRoutes } from "./pitchDeckRoutes.ts";
import { registerMailAdminRoutes } from "./mailRoutes.ts";
import { registerMailOAuthAdminRoutes } from "./sweetmailOAuth.ts";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import QRCode from "qrcode";
import {
  ensureAdminCredentialSchema,
  ensureDatabaseReady,
  ensureStoreSettingsPauseSchema,
  getCanonicalAdminCredential,
  getCanonicalStoreSettings,
  getDb,
  getSqlClient,
  isDatabaseConfigured,
} from "../db/index.ts";
import {
  adminCredentials,
  adminPasskeys,
  aiCakes,
  apiKeys,
  auditLogs,
  banners,
  birthdayReminders,
  cartItems,
  categories,
  mediaFiles,
  orders,
  partnerApplications,
  partnerPayouts,
  products,
  promoCodes,
  promoRedemptions,
  readyCakeEditRequests,
  restaurants,
  storeSettings,
  supportMessages,
  supportThreads,
  users,
} from "../db/schema.ts";
import {
  computeCustomerPrice,
  isSafeProductImageRef,
  normalizeMarkupType,
  normalizePricingStatus,
  sanitizeGalleryImages,
} from "../lib/pricing.ts";
import {
  ADMIN_COOKIE_NAME,
  AuthenticatedRequest,
  DECOY_COOKIE_NAME,
  DECOY_GATE_COOKIE_NAME,
  USER_COOKIE_NAME,
  clearSessionCookie,
  createSessionToken,
  getAllValidAuthPayloads,
  getEnvAdminTelegramIds,
  hashPassword,
  isEnvAdminTelegramId,
  optionalAuth,
  parseCookies,
  requireAdmin,
  setSessionCookie,
  timingSafeStringMatch,
  verifyPassword,
  verifySessionToken,
} from "../lib/auth.ts";
import { deleteBlobByUrl, isBlobConfigured } from "../lib/blob.ts";
import { detectImageProvider, notifyCustomerAiCakeQuoted } from "../lib/aiCakeService.ts";
import {
  analyzeProductPhotoOrCaptionWithAi,
  parseBulkTelegramOrCsvText,
  parseUzbekExplicitPrice,
  polishProductPhotoStudio,
} from "../lib/productAiBatchService.ts";
import { decryptField, encryptField, isEncryptedField } from "../lib/cryptoField.ts";
import { awardOrderCompletionRewards } from "../lib/orderService.ts";
import { buildOfficialReceiptData } from "../lib/receiptBuilder.ts";
import { buildAndroidApiDocx } from "../lib/apiDocsDocx.ts";
import { resolveLegalDocuments, sanitizeLegalDocumentInput } from "../lib/legalDocuments.ts";
import { runBirthdayRemindersCheck } from "../lib/reminderScheduler.ts";
import {
  createRateLimiter,
  MAX_BONUS_COINS_UZS,
  MAX_MONEY_UZS,
  MAX_STORE_FEE_UZS,
  parseStrictInt,
  setNoStoreHeaders,
} from "../lib/security.ts";
import {
  clearAuthAttemptCounter,
  deleteSecurityIncident,
  enforceAuthIpLockdown,
  listSecurityIncidents,
  markAllSecurityIncidentsRead,
  markSecurityIncidentRead,
  reblockSecurityIncident,
  recordFailedAuthAttempt,
  reportDecoyTrapActivity,
  unblockSecurityIncidentByIdOrIp,
} from "../lib/intrusionDefense.ts";
import {
  deliverAdminChatReplyToCustomer,
  promptCustomerLocationFromBot,
} from "../lib/telegramFlows.ts";
import {
  buildAdminTolovGoSummary,
  isTolovGoConfiguredAsync,
  sanitizeStoreSettingsForClient,
  sanitizeTolovGoWebhookDomain,
} from "../lib/tolovgo.ts";
import { sanitizeRestaurant } from "./partnerRoutes.ts";
import {
  buildEskizDnsRecords,
  DEFAULT_CABINET_DOMAIN,
  DEFAULT_SELLER_DOMAIN,
  normalizeCustomDomain,
  normalizeCustomDomainTargetMode,
  normalizeSellerPortalTargetMode,
  validateCustomDomainInput,
  validateSellerPortalDomainInput,
} from "../lib/customDomain.ts";
import {
  generateDomainVerificationToken,
  resolveServerDnsTargets,
  verifyCustomDomainDns,
} from "../lib/customDomainDns.ts";
import {
  resolveActiveCabinetOrigin,
  sendPartnerAccessCardToTelegram,
} from "../lib/partnerBotAuth.ts";
import {
  callTelegramBotApi,
  escapeTelegramHtml,
  getTelegramBotToken,
  getTelegramBotUsername,
  getTelegramWebhookInfo,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
} from "../lib/telegram.ts";
import {
  base64UrlToUint8Array,
  buildDecoySandboxDataset,
  consumeWebAuthnChallenge,
  createDecoyGateToken,
  createDecoySessionToken,
  createStepUpToken,
  enforceAdminStepUpFromReq,
  ensureCanonicalAdminCredential,
  getAdminPasskeyCount,
  getAdminPasskeySummaryList,
  getAdminSecurityStatusSnapshot,
  getClientSecurityFingerprint,
  hashDecoyPuzzleSecret,
  isIpAllowedByList,
  issueWebAuthnChallenge,
  mirrorAuditToImmutableChannel,
  normalizePuzzlePattern,
  notifyMasterAdminLogin,
  removeTrustedAdminDevice,
  resolveWebAuthnConfig,
  triggerAdminPanicLockdown,
  uint8ArrayToBase64Url,
  unlockAdminPanic,
  verifyAdminSecondFactorCode,
  verifyDecoyGateToken,
  verifyDecoyPuzzleAnswer,
  verifyDecoySessionToken,
  writeAdminAuditLog,
  type DecoyEntryMode,
  type IpBindingMode,
} from "../lib/adminSecurity.ts";

function extractSafePgErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  const candidate =
    typeof e.code === "string"
      ? e.code
      : e.cause && typeof e.cause.code === "string"
      ? e.cause.code
      : "";
  return /^[A-Z0-9]{5}$/.test(candidate) ? candidate : null;
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/['’`]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || `item-${Date.now()}`
  );
}

async function logAudit(
  actor: string,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: string,
  ipAddress?: string,
  critical?: boolean
) {
  try {
    await writeAdminAuditLog({
      actor,
      action,
      entityType,
      entityId,
      details,
      ipAddress,
      critical,
    });
  } catch (err) {
    console.warn("Audit log write skipped:", err);
  }
}

export function createAdminRouter() {
  const router = Router();
  router.use((_req, res, next) => {
    setNoStoreHeaders(res);
    next();
  });
  const adminLoginLimiter = createRateLimiter({
    name: "admin_login",
    windowMs: 10 * 60 * 1000,
    maxRequests: 15,
    message: "Juda ko'p kirish urinishi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });

  const actionOtpSendLimiter = createRateLimiter({
    name: "admin_action_otp_send",
    windowMs: 10 * 60 * 1000,
    maxRequests: 5,
    message: "Juda ko'p OTP so'rovi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });

  const platformStatusLimiter = createRateLimiter({
    name: "admin_platform_status",
    windowMs: 10 * 60 * 1000,
    maxRequests: 12,
    message: "Juda ko'p tasdiqlash urinishi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });

  const DEFAULT_PLATFORM_PAUSE_MESSAGE =
    "Platformada texnik tanaffus (YaTT ga o'tish ishlari olib borilmoqda). Tez orada qaytamiz!";

  function safeVerifyTotp(secret: string | null | undefined, token: string): boolean {
    if (!secret || !/^\d{6}$/.test(token)) return false;
    try {
      return verifyTotpToken({ secret, token, windowSteps: 2 });
    } catch {
      return false;
    }
  }

  function maskTelegramId(tgId: string): string {
    const clean = String(tgId || "").trim();
    if (clean.length <= 4) return "****";
    return `${clean.slice(0, 2)}****${clean.slice(-2)}`;
  }

  function validateStrongPassword(pw: string): string | null {
    if (!pw || pw.length < 8 || pw.length > 128) {
      return "Parol kamida 8 ta belgidan iborat bo'lishi kerak.";
    }
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
      return "Parolda kamida 1 ta harf va 1 ta raqam qatnashishi shart.";
    }
    return null;
  }

  function computeAdminEffectiveOtp(
    cred: typeof adminCredentials.$inferSelect | null | undefined
  ): { otpRequired: boolean; totpReady: boolean; method: "totp" | "telegram" | "both" } {
    if (!cred) {
      return { otpRequired: false, totpReady: false, method: "totp" };
    }
    const totpReady = Boolean(cred.isTotpEnabled && cred.totpSecret);
    const storedMethod =
      cred.loginOtpMethod === "telegram" || cred.loginOtpMethod === "both"
        ? cred.loginOtpMethod
        : "totp";
    const otpRequired = Boolean(cred.loginOtpEnabled || totpReady);
    if (!otpRequired) {
      return { otpRequired: false, totpReady, method: "totp" };
    }
    let method: "totp" | "telegram" | "both" = storedMethod;
    if (!totpReady && (method === "totp" || method === "both")) {
      method = "telegram";
    } else if (totpReady && !cred.loginOtpEnabled) {
      method = "totp";
    }
    return { otpRequired: true, totpReady, method };
  }

  async function resolveAdminTelegramRecipient(
    req: AuthenticatedRequest,
    db: ReturnType<typeof getDb> | null
  ): Promise<string | null> {
    if (req.auth?.telegramId && String(req.auth.telegramId).trim()) {
      return String(req.auth.telegramId).trim();
    }
    const envFirst = getEnvAdminTelegramIds()[0];
    if (envFirst && String(envFirst).trim()) {
      return String(envFirst).trim();
    }
    if (db) {
      const masterRows = await db
        .select({ telegramId: users.telegramId })
        .from(users)
        .where(and(eq(users.role, "admin"), eq(users.isBlocked, false)))
        .orderBy(desc(users.isMasterAdmin), users.id)
        .limit(10);
      const found = masterRows.find((r) => r.telegramId && String(r.telegramId).trim());
      if (found?.telegramId) return String(found.telegramId).trim();
    }
    return null;
  }

  async function issueAdminLoginTelegramOtp(
    db: ReturnType<typeof getDb>,
    credId: number,
    targetTgId: string,
    purpose: "login_otp" | "password_recovery"
  ): Promise<{ sent: boolean; expiresInSeconds: number; maskedRecipient: string }> {
    const ttlSeconds = purpose === "password_recovery" ? 600 : 300;
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashPassword(otpCode);
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    await db
      .update(adminCredentials)
      .set({
        actionOtpHash: otpHash,
        actionOtpExpiresAt: expiresAt,
        actionOtpPurpose: purpose,
        actionOtpAttempts: 0,
        updatedAt: new Date(),
      })
      .where(eq(adminCredentials.id, credId));

    const msg =
      purpose === "password_recovery"
        ? `🔑 <b>SweetMarket Admin CRM — Parolni Tiklash Kodi</b>\n\nAdmin parolini tiklash uchun tasdiqlash kodi:\n<code>${otpCode}</code>\n\nKod 10 daqiqa amal qiladi. Agar bu so'rovni siz yubormagan bo'lsangiz, zudlik bilan Admin paneldan xavfsizlikni tekshiring!`
        : `🔐 <b>SweetMarket Admin CRM — Kirish OTP Kodi</b>\n\nTizimga kirishni tasdiqlash kodi:\n<code>${otpCode}</code>\n\nKod 5 daqiqa amal qiladi. Agar bu kirish urinishi sizga tegishli bo'lmasa, Admin parolini darhol o'zgartiring!`;

    const sent = await sendTelegramMessage(targetTgId, msg);
    return {
      sent: Boolean(sent),
      expiresInSeconds: ttlSeconds,
      maskedRecipient: maskTelegramId(targetTgId),
    };
  }

  function finalizeAdminLoginResponse(
    res: any,
    req: AuthenticatedRequest,
    params: {
      effectiveUserId: number;
      effectiveTelegramId: string | null;
      effectiveRole: string;
      isMasterAdmin: boolean;
      sessionVersion?: number;
    }
  ) {
    const fp = getClientSecurityFingerprint(req);
    const sv = Number(params.sessionVersion || 1);
    const token = createSessionToken(
      {
        userId: params.effectiveUserId,
        telegramId: params.effectiveTelegramId,
        role: params.effectiveRole,
        isMasterAdmin: params.isMasterAdmin,
        sv,
        ip: fp.ipHash,
        ipp: fp.ipPrefixHash,
        ua: fp.uaHash,
      },
      60 * 60 * 24 * 14
    );
    setSessionCookie(res, ADMIN_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);

    if (params.effectiveUserId > 0) {
      const userCookieToken = createSessionToken(
        {
          userId: params.effectiveUserId,
          telegramId: params.effectiveTelegramId,
          role: params.effectiveRole,
          isMasterAdmin: params.isMasterAdmin,
          sv,
          ip: fp.ipHash,
          ipp: fp.ipPrefixHash,
          ua: fp.uaHash,
        },
        60 * 60 * 24 * 14
      );
      setSessionCookie(res, USER_COOKIE_NAME, userCookieToken, 60 * 60 * 24 * 14, req);
    }

    clearSessionCookie(res, DECOY_COOKIE_NAME, req);
    clearSessionCookie(res, DECOY_GATE_COOKIE_NAME, req);

    return token;
  }

  async function resolveCallerAdminIdentity(
    req: AuthenticatedRequest,
    db: ReturnType<typeof getDb> | null
  ): Promise<{
    verified: boolean;
    userId: number;
    telegramId: string | null;
    role: string;
    isMasterAdmin: boolean;
  }> {
    const envAdminIds = getEnvAdminTelegramIds();
    const payloads = getAllValidAuthPayloads(req).map((x) => x.payload);
    if (req.auth && !payloads.some((p) => p.userId === req.auth!.userId && p.telegramId === req.auth!.telegramId && p.role === req.auth!.role)) {
      payloads.unshift(req.auth);
    }

    // 1. Check direct env ADMIN_TELEGRAM_ID match across all valid tokens/cookies
    for (const p of payloads) {
      if (isEnvAdminTelegramId(p.telegramId)) {
        return {
          verified: true,
          userId: p.userId || 0,
          telegramId: p.telegramId || null,
          role: "admin",
          isMasterAdmin: true,
        };
      }
    }

    // 2. Check database user record for any authenticated userId
    if (db) {
      for (const p of payloads) {
        if (p.userId && p.userId > 0) {
          const uRows = await db.select().from(users).where(eq(users.id, p.userId)).limit(1);
          if (uRows.length > 0 && !uRows[0].isBlocked) {
            const u = uRows[0];
            if (isEnvAdminTelegramId(u.telegramId)) {
              if (u.role !== "admin" || !u.isMasterAdmin) {
                await db
                  .update(users)
                  .set({ role: "admin", isMasterAdmin: true, updatedAt: new Date() })
                  .where(eq(users.id, u.id));
              }
              return {
                verified: true,
                userId: u.id,
                telegramId: u.telegramId,
                role: "admin",
                isMasterAdmin: true,
              };
            }
            if (u.role === "admin" || u.role === "manager") {
              return {
                verified: true,
                userId: u.id,
                telegramId: u.telegramId,
                role: u.role,
                isMasterAdmin: Boolean(u.isMasterAdmin),
              };
            }
          }
        }
      }
    }

    // 3. When ADMIN_TELEGRAM_ID is not configured, an existing admin/manager token is accepted
    if (envAdminIds.length === 0) {
      for (const p of payloads) {
        if (p.role === "admin" || p.role === "manager") {
          return {
            verified: true,
            userId: p.userId || 0,
            telegramId: p.telegramId || null,
            role: p.role,
            isMasterAdmin: Boolean(p.isMasterAdmin),
          };
        }
      }
    }

    return { verified: false, userId: 0, telegramId: null, role: "customer", isMasterAdmin: false };
  }

  // Check admin auth configuration, TOTP / Login OTP state & caller eligibility
  router.get("/auth/status", optionalAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      const envAdminIds = getEnvAdminTelegramIds();
      const envAdminIdConfigured = envAdminIds.length > 0;
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const db = dbReady ? getDb() : null;
      let hasClaimedCredential = false;
      let hasPasswordHash = false;
      let totpEnabled = false;
      let loginOtpEnabled = false;
      let loginOtpMethod: "totp" | "telegram" | "both" = "totp";
      let panicLocked = false;
      let sessionVersion = 1;
      let passkeyCount = 0;
      let stepUpRequired = true;
      let loginAlertEnabled = true;
      let bindSessionToDevice = true;
      let bindSessionToIp: IpBindingMode = "subnet";
      let decoyMode: DecoyEntryMode = "off";
      let decoyPuzzleConfigured = false;
      let decoyPuzzleLength = 4;
      let decoyHasPin = false;

      if (db) {
        const cred = await getCanonicalAdminCredential(db);
        passkeyCount = await getAdminPasskeyCount().catch(() => 0);
        if (cred) {
          hasClaimedCredential = true;
          hasPasswordHash = Boolean(cred.passwordHash);
          const otpCfg = computeAdminEffectiveOtp(cred);
          totpEnabled = otpCfg.totpReady;
          loginOtpEnabled = otpCfg.otpRequired;
          loginOtpMethod = otpCfg.method;
          panicLocked = Boolean(cred.panicLocked);
          sessionVersion = Number(cred.sessionVersion || 1);
          stepUpRequired = cred.stepUpRequired !== false;
          loginAlertEnabled = cred.loginAlertEnabled !== false;
          bindSessionToDevice = cred.bindSessionToDevice !== false;
          bindSessionToIp = (cred.bindSessionToIp || "subnet") as IpBindingMode;
          decoyMode = (cred.decoyMode || "off") as DecoyEntryMode;
          decoyPuzzleConfigured = Boolean(cred.decoyPuzzleHash);
          decoyPuzzleLength = Number(cred.decoyPuzzleLength || 4);
          decoyHasPin = Boolean(cred.decoyHasPin);
        }
      }

      const validPayloads = getAllValidAuthPayloads(req);
      const adminCookieEntry = validPayloads.find((v) => v.cookieName === ADMIN_COOKIE_NAME);
      const hasAdminSession = Boolean(
        !panicLocked &&
          adminCookieEntry &&
          adminCookieEntry.payload.sv === sessionVersion &&
          (adminCookieEntry.payload.role === "admin" || adminCookieEntry.payload.role === "manager")
      );

      const cookies = parseCookies(req);
      const hasDecoySessionCookie = verifyDecoySessionToken(req, cookies[DECOY_COOKIE_NAME]);
      const hasDecoyGateCookie = verifyDecoyGateToken(req, cookies[DECOY_GATE_COOKIE_NAME], sessionVersion);
      const decoyActive =
        !hasAdminSession &&
        !panicLocked &&
        (hasDecoySessionCookie || (decoyMode === "always_decoy" && decoyPuzzleConfigured && !hasDecoyGateCookie));

      if (decoyActive) {
        return res.json({
          dbConnected: dbReady,
          decoyActive: true,
          decoyMode,
          decoyPuzzleConfigured,
          decoyPuzzleLength,
          decoyHasPin,
          envAdminIdConfigured: false,
          envPasscodeActive: false,
          hasClaimedCredential: true,
          hasPasswordHash: true,
          totpEnabled: false,
          loginOtpEnabled: false,
          loginOtpMethod: "totp",
          telegramOtpAvailable: false,
          hasAdminSession: false,
          callerVerifiedAsAdmin: false,
          callerIsMasterAdmin: false,
          needsSetup: false,
          panicLocked: false,
          sessionVersion,
          passkeyCount: 0,
          stepUpRequired: true,
          loginAlertEnabled: true,
          bindSessionToDevice: true,
          bindSessionToIp: "subnet",
        });
      }

      const caller = await resolveCallerAdminIdentity(req, db);
      const telegramRecipient = await resolveAdminTelegramRecipient(req, db);

      res.json({
        dbConnected: dbReady,
        decoyActive: false,
        decoyMode,
        decoyPuzzleConfigured,
        decoyPuzzleLength,
        decoyHasPin,
        envAdminIdConfigured,
        envPasscodeActive: envPasscode.length > 0,
        hasClaimedCredential,
        hasPasswordHash,
        totpEnabled,
        loginOtpEnabled,
        loginOtpMethod,
        telegramOtpAvailable: Boolean(isTelegramConfigured() && telegramRecipient),
        hasAdminSession,
        callerVerifiedAsAdmin: caller.verified,
        callerIsMasterAdmin: caller.isMasterAdmin,
        needsSetup: !envPasscode && !hasPasswordHash,
        panicLocked,
        sessionVersion,
        passkeyCount,
        stepUpRequired,
        loginAlertEnabled,
        bindSessionToDevice,
        bindSessionToIp,
      });
    } catch (error) {
      console.error("Admin auth status error:", error);
      res.status(500).json({ error: "Admin holatini tekshirib bo'lmadi." });
    }
  });

  // Restore / inspect & slide-refresh current Admin session cookie
  router.get("/auth/session", requireAdmin, async (req: AuthenticatedRequest, res) => {
    const isMasterAdmin = Boolean(
      req.auth!.isMasterAdmin || isEnvAdminTelegramId(req.auth!.telegramId)
    );
    const db = isDatabaseConfigured() ? getDb() : null;
    const cred = db ? await getCanonicalAdminCredential(db).catch(() => null) : null;
    const fp = getClientSecurityFingerprint(req);
    const refreshedAdminToken = createSessionToken(
      {
        userId: req.auth!.userId || 0,
        telegramId: req.auth!.telegramId || null,
        role: req.auth!.role,
        isMasterAdmin,
        sv: Number(cred?.sessionVersion || req.auth!.sv || 1),
        ip: fp.ipHash,
        ipp: fp.ipPrefixHash,
        ua: fp.uaHash,
      },
      60 * 60 * 24 * 14
    );
    setSessionCookie(res, ADMIN_COOKIE_NAME, refreshedAdminToken, 60 * 60 * 24 * 14, req);
    res.json({
      authenticated: true,
      role: req.auth!.role,
      isMasterAdmin,
      telegramId: req.auth!.telegramId || null,
    });
  });

  // Logout & clear HttpOnly admin + decoy cookies
  router.post("/auth/logout", (req, res) => {
    clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
    clearSessionCookie(res, DECOY_COOKIE_NAME, req);
    clearSessionCookie(res, DECOY_GATE_COOKIE_NAME, req);
    res.json({ ok: true });
  });

  // One-time atomic first-run admin password setup (locked once claimed or if ADMIN_PASSCODE is set)
  router.post("/auth/setup", adminLoginLimiter, enforceAuthIpLockdown("admin_login"), optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      if (envPasscode) {
        return res.status(409).json({
          error: "ADMIN_PASSCODE muhit o'zgaruvchisi orqali allaqachon sozlangan.",
        });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon bazasi ulanmagan." });
      }
      const db = getDb();

      const envAdminIds = getEnvAdminTelegramIds();
      const bodyAdminId =
        typeof req.body?.adminTelegramId === "string"
          ? req.body.adminTelegramId.trim().replace(/^["'@]+|["']+$/g, "")
          : "";
      const caller = await resolveCallerAdminIdentity(req, db);
      if (envAdminIds.length > 0) {
        const verifiedCaller = caller.verified || isEnvAdminTelegramId(bodyAdminId);
        if (!verifiedCaller) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/auth/setup",
            attemptedIdentifier: bodyAdminId || "setup",
            reason: "Noto'g'ri Admin Telegram ID bilan sozlash urinishi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta noto'g'ri urinish sababli IP bloklandi.",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(403).json({
            error: `Admin Telegram ID .env dagi ADMIN_TELEGRAM_ID ga mos kelishi shart. (${strike.remainingAttempts} ta urinish qoldi)`,
            needsAdminId: true,
            remainingAttempts: strike.remainingAttempts,
          });
        }
      }

      const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
      const pwError = validateStrongPassword(password);
      if (pwError) {
        return res.status(400).json({ error: pwError });
      }

      const canonicalCred = await getCanonicalAdminCredential(db);
      if (canonicalCred?.panicLocked) {
        return res.status(423).json({
          error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
          panicLocked: true,
        });
      }
      const fp = getClientSecurityFingerprint(req);
      if (!isIpAllowedByList(fp.ip, canonicalCred?.allowedAdminIps)) {
        return res.status(403).json({
          error: "Sizning IP manzilingiz admin xavfsizlik ro'yxatida ruxsat etilmagan.",
        });
      }

      const existing = canonicalCred ? [canonicalCred] : [];
      if (existing.length > 0 && existing[0].passwordHash) {
        return res.status(409).json({ error: "Admin paroli allaqachon o'rnatilgan. Kirish oynasidan foydalaning." });
      }

      const passwordHash = hashPassword(password);
      if (existing.length > 0) {
        await db
          .update(adminCredentials)
          .set({ passwordHash, isMasterAdmin: true, updatedAt: new Date() })
          .where(eq(adminCredentials.id, existing[0].id));
      } else {
        await db.insert(adminCredentials).values({
          label: "SweetMarket Master Admin",
          passwordHash,
          isMasterAdmin: true,
        });
      }

      const effectiveTgId = caller.telegramId || bodyAdminId || null;
      const sv = Number(canonicalCred?.sessionVersion || 1);
      const token = finalizeAdminLoginResponse(res, req, {
        effectiveUserId: caller.userId || req.auth?.userId || 0,
        effectiveTelegramId: effectiveTgId,
        effectiveRole: "admin",
        isMasterAdmin: true,
        sessionVersion: sv,
      });
      await logAudit("Master Admin", "admin_setup", "admin_credentials", 1, "Birinchi admin paroli yaratildi", fp.ip, true);
      notifyMasterAdminLogin({
        req,
        method: "Birinchi sozlash (Setup)",
        role: "admin",
        isMasterAdmin: true,
        actorLabel: "Master Admin",
      }).catch(() => {});

      res.json({ token, role: "admin", isMasterAdmin: true });
    } catch (error) {
      console.error("Admin setup error:", error);
      res.status(500).json({ error: "Admin parolini saqlab bo'lmadi." });
    }
  });

  // Admin Login (verifies ADMIN_TELEGRAM_ID if set, ADMIN_PASSCODE / DB password, and TOTP 2FA if enabled)
  router.post("/auth/login", adminLoginLimiter, enforceAuthIpLockdown("admin_login"), optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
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
        return res.status(400).json({ error: "Passcode yoki parolni kiriting." });
      }

      const envAdminIds = getEnvAdminTelegramIds();
      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const db = dbReady ? getDb() : null;

      const caller = await resolveCallerAdminIdentity(req, db);
      let effectiveRole = caller.verified ? caller.role : "admin";
      let effectiveUserId = caller.verified ? caller.userId : req.auth?.userId || 0;
      let effectiveTelegramId: string | null = caller.verified ? caller.telegramId : req.auth?.telegramId || null;
      let isMasterAdmin = caller.verified ? caller.isMasterAdmin : false;

      // Load canonical credential early so Panic Lock, IP Allowlist, and Duress/Trap password apply even without Telegram ID
      const canonicalCred = db ? await getCanonicalAdminCredential(db) : null;
      if (canonicalCred?.panicLocked) {
        return res.status(423).json({
          error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
          panicLocked: true,
        });
      }
      const clientFp = getClientSecurityFingerprint(req);
      if (!isIpAllowedByList(clientFp.ip, canonicalCred?.allowedAdminIps)) {
        return res.status(403).json({
          error: `Sizning IP manzilingiz (${clientFp.ip}) admin ruxsatlar ro'yxatida (Allowlist) emas.`,
        });
      }

      // Check Duress / Trap password before ADMIN_TELEGRAM_ID / real password verification
      if (
        canonicalCred &&
        canonicalCred.decoyMode !== "off" &&
        canonicalCred.decoyPasswordHash &&
        verifyPassword(secretInput, canonicalCred.decoyPasswordHash)
      ) {
        clearSessionCookie(res, DECOY_GATE_COOKIE_NAME, req);
        const decoyToken = createDecoySessionToken(req, "duress_login");
        setSessionCookie(res, DECOY_COOKIE_NAME, decoyToken, 60 * 60 * 8, req);
        reportDecoyTrapActivity(req, {
          trigger: "duress_login",
          detail: "Qopqon (Duress) parol orqali admin panelga kirish aniqlandi — soxta panel ochildi",
          targetAction: inputAdminId || "duress_login",
          alertTelegram: canonicalCred.decoyAlertEnabled !== false,
        }).catch(() => {});
        return res.json({
          decoyMode: true,
          role: "decoy_admin",
        });
      }

      // 1. Verify Admin Telegram ID / DB Admin identity when ADMIN_TELEGRAM_ID is configured
      if (envAdminIds.length > 0) {
        const inputIsEnvMaster = isEnvAdminTelegramId(inputAdminId);
        if (!caller.verified && !inputIsEnvMaster) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/auth/login",
            attemptedIdentifier: inputAdminId || "admin",
            reason: "Noto'g'ri Admin Telegram ID kiritildi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta xato kirish urinishi sababli tizim bloklandi!",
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
      } else {
        isMasterAdmin = caller.verified ? caller.isMasterAdmin : true;
      }

      // Link to DB user row by Telegram ID if userId is still 0
      if (db && effectiveTelegramId && (!effectiveUserId || effectiveUserId === 0)) {
        const tgRows = await db
          .select()
          .from(users)
          .where(eq(users.telegramId, effectiveTelegramId))
          .limit(1);
        if (tgRows.length > 0) {
          effectiveUserId = tgRows[0].id;
        }
      }

      // 2. Verify Passcode (env) or Password (DB)
      const creds = canonicalCred ? [canonicalCred] : [];

      if (envPasscode) {
        if (!timingSafeStringMatch(secretInput, envPasscode)) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/auth/login",
            attemptedIdentifier: inputAdminId || effectiveTelegramId || "master_admin",
            reason: "Admin passcode noto'g'ri kiritildi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta noto'g'ri passcode kiritilgani uchun IP bloklandi!",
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
        if (!dbReady || !db) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        if (!creds.length || !creds[0].passwordHash) {
          return res.status(409).json({
            error: "Admin paroli hali yaratilmagan.",
            needsSetup: true,
          });
        }
        if (!verifyPassword(secretInput, creds[0].passwordHash)) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/auth/login",
            attemptedIdentifier: inputAdminId || effectiveTelegramId || "master_admin",
            reason: "Admin paroli noto'g'ri kiritildi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta noto'g'ri parol sababli IP bloklandi!",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(401).json({
            error: `Parol noto'g'ri. (${strike.remainingAttempts} ta urinish qoldi)`,
            remainingAttempts: strike.remainingAttempts,
          });
        }
      }

      // 3. Enforce 2FA / Login OTP if enabled (Authenticator TOTP, Telegram Bot OTP, or Both)
      const otpCfg = computeAdminEffectiveOtp(creds[0]);
      if (otpCfg.otpRequired) {
        const credRow = creds[0];
        let inlineTotpVerified = false;
        if (totpCode && otpCfg.totpReady && (otpCfg.method === "totp" || otpCfg.method === "both")) {
          if (/^\d{6}$/.test(totpCode) && safeVerifyTotp(credRow.totpSecret, totpCode)) {
            inlineTotpVerified = true;
          } else {
            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "admin_login",
              targetEndpoint: "/api/admin/auth/login",
              attemptedIdentifier: inputAdminId || effectiveTelegramId || "admin_2fa",
              reason: "Authenticator 2FA kodi xato kiritildi",
            });
            if (strike.locked) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta noto'g'ri 2FA kod sababli IP bloklandi!",
                securityLockdown: true,
                incident: strike.incident,
              });
            }
            return res.status(401).json({
              error: `Authenticator 2FA kodi noto'g'ri yoki muddati o'tgan. (${strike.remainingAttempts} ta urinish qoldi)`,
              totpRequired: true,
              remainingAttempts: strike.remainingAttempts,
            });
          }
        }

        if (!inlineTotpVerified) {
          let telegramSent = false;
          let maskedRecipient: string | null = null;
          let telegramError: string | null = null;

          if (otpCfg.method === "telegram" || otpCfg.method === "both") {
            const targetTgId = effectiveTelegramId || (await resolveAdminTelegramRecipient(req, db));
            if (isTelegramConfigured() && targetTgId && db) {
              const sendRes = await issueAdminLoginTelegramOtp(db, credRow.id, targetTgId, "login_otp");
              telegramSent = sendRes.sent;
              maskedRecipient = sendRes.maskedRecipient;
              if (!telegramSent) {
                telegramError = "Telegram botga OTP kod yuborib bo'lmadi.";
              }
            } else {
              telegramError = "Telegram Bot yoki Admin Telegram ID sozlanmagan.";
            }
          }

          // Fail closed: if neither TOTP nor Telegram OTP is deliverable, do NOT bypass OTP!
          if (!otpCfg.totpReady && !telegramSent) {
            return res.status(503).json({
              error:
                telegramError ||
                "2FA OTP faollashtirilgan, lekin tasdiqlash kanalini yuborib bo'lmadi. Server sozlamalarini tekshiring.",
            });
          }

          const challengeToken = createSessionToken(
            {
              userId: effectiveUserId,
              telegramId: effectiveTelegramId,
              role: "admin_otp_pending",
              isMasterAdmin,
              restaurantId: credRow.id,
              restaurantSlug: effectiveRole,
            },
            300
          );

          setNoStoreHeaders(res);
          return res.json({
            requiresOtp: true,
            challengeToken,
            otpMethod: otpCfg.method,
            totpAvailable: otpCfg.totpReady,
            telegramSent,
            telegramError,
            maskedRecipient,
          });
        }
      }

      clearAuthAttemptCounter(req, "admin_login");

      const token = finalizeAdminLoginResponse(res, req, {
        effectiveUserId,
        effectiveTelegramId,
        effectiveRole,
        isMasterAdmin,
        sessionVersion: Number(canonicalCred?.sessionVersion || 1),
      });

      if (dbReady && db) {
        await logAudit(
          isMasterAdmin ? "Master Admin" : "Admin",
          "admin_login",
          "session",
          effectiveUserId || null,
          envPasscode ? "ADMIN_PASSCODE + ID orqali kirdi" : "Parol orqali kirdi",
          clientFp.ip,
          true
        );
      }

      notifyMasterAdminLogin({
        req,
        method: envPasscode ? "ADMIN_PASSCODE + Telegram ID" : "Parol / 2FA",
        role: effectiveRole,
        isMasterAdmin,
        actorLabel: isMasterAdmin ? "Master Admin" : "Admin",
      }).catch(() => {});

      setNoStoreHeaders(res);
      res.json({ token, role: effectiveRole, isMasterAdmin });
    } catch (error) {
      console.error("Admin login error:", error);
      res.status(500).json({ error: "Kirishda xatolik yuz berdi." });
    }
  });

  // Step 2: Verify Admin Login OTP (Authenticator TOTP or Telegram Bot OTP)
  router.post(
    "/auth/login/verify-otp",
    adminLoginLimiter,
    enforceAuthIpLockdown("admin_login"),
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const challengeToken =
          typeof req.body?.challengeToken === "string" ? req.body.challengeToken.trim() : "";
        const code =
          typeof req.body?.code === "string" ? req.body.code.replace(/\s+/g, "").trim() : "";

        const pending = challengeToken ? verifySessionToken(challengeToken) : null;
        if (!pending || pending.role !== "admin_otp_pending") {
          return res.status(401).json({
            error: "Kirish sessiyasi muddati tugagan. Iltimos, parol bilan qayta kiring.",
          });
        }
        if (!/^\d{6}$/.test(code)) {
          return res.status(400).json({ error: "6 xonali tasdiqlash kodini kiriting." });
        }

        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureAdminCredentialSchema();
        const db = getDb();
        const cred = await getCanonicalAdminCredential(db);
        if (!cred) {
          return res.status(404).json({ error: "Admin ma'lumotlari topilmadi." });
        }
        if (cred.panicLocked) {
          return res.status(423).json({
            error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
            panicLocked: true,
          });
        }
        const clientFp = getClientSecurityFingerprint(req);
        if (!isIpAllowedByList(clientFp.ip, cred.allowedAdminIps)) {
          return res.status(403).json({
            error: `Sizning IP manzilingiz (${clientFp.ip}) admin ruxsatlar ro'yxatida emas.`,
          });
        }

        const otpCfg = computeAdminEffectiveOtp(cred);
        if (!otpCfg.otpRequired) {
          return res.status(409).json({ error: "Admin 2FA faol emas." });
        }

        let verifiedVia: "totp" | "telegram_otp" | null = null;
        if (otpCfg.totpReady && (otpCfg.method === "totp" || otpCfg.method === "both")) {
          if (safeVerifyTotp(cred.totpSecret, code)) {
            verifiedVia = "totp";
          }
        }

        if (
          !verifiedVia &&
          (otpCfg.method === "telegram" || otpCfg.method === "both") &&
          cred.actionOtpHash &&
          cred.actionOtpPurpose === "login_otp" &&
          cred.actionOtpExpiresAt &&
          new Date(cred.actionOtpExpiresAt) > new Date() &&
          (cred.actionOtpAttempts || 0) < 5
        ) {
          if (verifyPassword(code, cred.actionOtpHash)) {
            verifiedVia = "telegram_otp";
          } else {
            const nextAttempts = (cred.actionOtpAttempts || 0) + 1;
            await db
              .update(adminCredentials)
              .set(
                nextAttempts >= 5
                  ? {
                      actionOtpHash: null,
                      actionOtpExpiresAt: null,
                      actionOtpPurpose: null,
                      actionOtpAttempts: 0,
                      updatedAt: new Date(),
                    }
                  : { actionOtpAttempts: nextAttempts, updatedAt: new Date() }
              )
              .where(eq(adminCredentials.id, cred.id));
          }
        }

        if (!verifiedVia) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/auth/login/verify-otp",
            attemptedIdentifier: pending.telegramId || "admin_otp",
            reason: "Admin kirish OTP kodi noto'g'ri kiritildi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta xato OTP kiritilgani uchun IP bloklandi!",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(401).json({
            error: `OTP kodi noto'g'ri yoki muddati o'tgan. (${strike.remainingAttempts} ta urinish qoldi)`,
            remainingAttempts: strike.remainingAttempts,
          });
        }

        if (cred.actionOtpPurpose === "login_otp" && cred.actionOtpHash) {
          await db
            .update(adminCredentials)
            .set({
              actionOtpHash: null,
              actionOtpExpiresAt: null,
              actionOtpPurpose: null,
              actionOtpAttempts: 0,
              updatedAt: new Date(),
            })
            .where(eq(adminCredentials.id, cred.id));
        }

        clearAuthAttemptCounter(req, "admin_login");

        const effectiveRole = pending.restaurantSlug === "manager" ? "manager" : "admin";
        const effectiveUserId = pending.userId || 0;
        const effectiveTelegramId = pending.telegramId || null;
        const isMasterAdmin = Boolean(pending.isMasterAdmin);

        const token = finalizeAdminLoginResponse(res, req, {
          effectiveUserId,
          effectiveTelegramId,
          effectiveRole,
          isMasterAdmin,
          sessionVersion: Number(cred.sessionVersion || 1),
        });

        await logAudit(
          isMasterAdmin ? "Master Admin" : "Admin",
          "admin_login_otp",
          "session",
          effectiveUserId || null,
          `2-bosqichli OTP orqali kirdi (${verifiedVia})`,
          clientFp.ip,
          true
        );

        notifyMasterAdminLogin({
          req,
          method: verifiedVia === "totp" ? "Parol + Google Authenticator" : "Parol + Telegram OTP",
          role: effectiveRole,
          isMasterAdmin,
          actorLabel: isMasterAdmin ? "Master Admin" : "Admin",
        }).catch(() => {});

        res.json({ token, role: effectiveRole, isMasterAdmin });
      } catch (error) {
        console.error("Admin OTP verify error:", error);
        res.status(500).json({ error: "OTP tasdiqlashda xatolik yuz berdi." });
      }
    }
  );

  // Resend Telegram Login OTP for active 2-step Admin login challenge
  router.post(
    "/auth/login/resend-otp",
    actionOtpSendLimiter,
    enforceAuthIpLockdown("admin_login"),
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const challengeToken =
          typeof req.body?.challengeToken === "string" ? req.body.challengeToken.trim() : "";
        const pending = challengeToken ? verifySessionToken(challengeToken) : null;
        if (!pending || pending.role !== "admin_otp_pending") {
          return res.status(401).json({
            error: "Kirish sessiyasi muddati tugagan. Qayta urinib ko'ring.",
          });
        }

        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureAdminCredentialSchema();
        const db = getDb();
        const cred = await getCanonicalAdminCredential(db);
        if (!cred) {
          return res.status(404).json({ error: "Admin ma'lumotlari topilmadi." });
        }
        if (!isTelegramConfigured()) {
          return res.status(400).json({ error: "Telegram Bot tokeni sozlanmagan." });
        }
        const targetTgId = pending.telegramId || (await resolveAdminTelegramRecipient(req, db));
        if (!targetTgId) {
          return res.status(400).json({ error: "Admin Telegram ID topilmadi." });
        }

        const sendRes = await issueAdminLoginTelegramOtp(db, cred.id, targetTgId, "login_otp");
        if (!sendRes.sent) {
          return res.status(502).json({
            error: "Telegramga OTP kod yuborib bo'lmadi. Botga /start bosilganini tekshiring.",
          });
        }
        res.json(sendRes);
      } catch (error) {
        console.error("Admin OTP resend error:", error);
        res.status(500).json({ error: "OTP qayta yuborishda xatolik." });
      }
    }
  );

  // Admin Password Recovery Start (sends OTP to Master Admin Telegram and/or authorizes Authenticator reset)
  router.post(
    "/auth/recovery/start",
    actionOtpSendLimiter,
    enforceAuthIpLockdown("admin_login"),
    optionalAuth,
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
        if (envPasscode) {
          return res.status(409).json({
            error:
              "Admin kirishi server muhit o'zgaruvchisi (ADMIN_PASSCODE) orqali himoyalangan. Parolni tiklash server sozlamalaridan amalga oshiriladi.",
          });
        }
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureAdminCredentialSchema();
        const db = getDb();
        const cred = await getCanonicalAdminCredential(db);
        if (!cred || !cred.passwordHash) {
          return res.status(409).json({
            error: "Admin paroli hali o'rnatilmagan. Birinchi kirish oynasidan parol o'rnating.",
            needsSetup: true,
          });
        }
        if (cred.panicLocked) {
          return res.status(423).json({
            error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
            panicLocked: true,
          });
        }

        const envAdminIds = getEnvAdminTelegramIds();
        const inputAdminId =
          typeof req.body?.adminTelegramId === "string"
            ? req.body.adminTelegramId.trim().replace(/^["'@]+|["']+$/g, "")
            : "";
        const caller = await resolveCallerAdminIdentity(req, db);
        if (envAdminIds.length > 0) {
          const inputIsEnvMaster = isEnvAdminTelegramId(inputAdminId);
          if (!caller.verified && !inputIsEnvMaster) {
            const strike = await recordFailedAuthAttempt(req, {
              targetSurface: "admin_login",
              targetEndpoint: "/api/admin/auth/recovery/start",
              attemptedIdentifier: inputAdminId || "admin_recovery",
              reason: "Noto'g'ri Admin Telegram ID bilan parol tiklash urinishi",
            });
            if (strike.locked) {
              return res.status(429).json({
                error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi!",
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
        }

        const targetTgId =
          (isEnvAdminTelegramId(inputAdminId) ? inputAdminId : null) ||
          caller.telegramId ||
          (await resolveAdminTelegramRecipient(req, db));
        const hasTotp = Boolean(cred.isTotpEnabled && cred.totpSecret);
        const telegramReady = Boolean(isTelegramConfigured() && targetTgId);

        if (!telegramReady && !hasTotp) {
          return res.status(400).json({
            error:
              "Tiklash uchun Master Admin Telegram boti yoki 2FA Authenticator ulanmagan. Server muhit sozlamalarini tekshiring.",
          });
        }

        let telegramSent = false;
        let maskedRecipient: string | null = targetTgId ? maskTelegramId(targetTgId) : null;
        if (telegramReady && targetTgId) {
          const sendRes = await issueAdminLoginTelegramOtp(
            db,
            cred.id,
            targetTgId,
            "password_recovery"
          );
          telegramSent = sendRes.sent;
          maskedRecipient = sendRes.maskedRecipient;
        }

        if (!telegramSent && !hasTotp) {
          return res.status(502).json({
            error: "Telegramga parol tiklash kodini yuborib bo'lmadi. Botga /start bosilganini tekshiring.",
          });
        }

        const recoveryToken = createSessionToken(
          {
            userId: caller.userId || 0,
            telegramId: targetTgId || null,
            role: "admin_recovery_pending",
            isMasterAdmin: true,
            restaurantId: cred.id,
          },
          600
        );

        await logAudit(
          "Master Admin",
          "admin_recovery_started",
          "admin_credentials",
          cred.id,
          telegramSent ? `Telegram OTP (${maskedRecipient})` : "Authenticator orqali tiklash boshlandi"
        );

        res.json({
          ok: true,
          recoveryToken,
          telegramSent,
          maskedRecipient,
          hasTotp,
          expiresInSeconds: 600,
        });
      } catch (error) {
        console.error("Admin recovery start error:", error);
        res.status(500).json({ error: "Parolni tiklash so'rovida xatolik yuz berdi." });
      }
    }
  );

  // Admin Password Recovery Reset (verifies OTP/TOTP & enforces strong password)
  router.post(
    "/auth/recovery/reset",
    adminLoginLimiter,
    enforceAuthIpLockdown("admin_login"),
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
        if (envPasscode) {
          return res.status(409).json({
            error: "ADMIN_PASSCODE faol bo'lganda parol server sozlamalaridan yangilanadi.",
          });
        }

        const recoveryToken =
          typeof req.body?.recoveryToken === "string" ? req.body.recoveryToken.trim() : "";
        const code =
          typeof req.body?.code === "string" ? req.body.code.replace(/\s+/g, "").trim() : "";
        const newPassword =
          typeof req.body?.newPassword === "string" ? req.body.newPassword.trim() : "";

        const pending = recoveryToken ? verifySessionToken(recoveryToken) : null;
        if (!pending || pending.role !== "admin_recovery_pending") {
          return res.status(401).json({
            error: "Parol tiklash sessiyasi muddati tugagan. Qayta OTP so'rang.",
          });
        }
        if (!/^\d{6}$/.test(code)) {
          return res.status(400).json({ error: "6 xonali tasdiqlash kodini kiriting." });
        }
        const pwErr = validateStrongPassword(newPassword);
        if (pwErr) {
          return res.status(400).json({ error: pwErr });
        }

        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureAdminCredentialSchema();
        const db = getDb();
        const cred = await getCanonicalAdminCredential(db);
        if (!cred) {
          return res.status(404).json({ error: "Admin hisobi topilmadi." });
        }
        if (cred.panicLocked) {
          return res.status(423).json({
            error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
            panicLocked: true,
          });
        }

        let verified = false;
        let usedTelegramOtp = false;
        if (
          cred.actionOtpHash &&
          cred.actionOtpPurpose === "password_recovery" &&
          cred.actionOtpExpiresAt &&
          new Date(cred.actionOtpExpiresAt) > new Date() &&
          (cred.actionOtpAttempts || 0) < 5
        ) {
          if (verifyPassword(code, cred.actionOtpHash)) {
            verified = true;
            usedTelegramOtp = true;
          } else {
            const nextAttempts = (cred.actionOtpAttempts || 0) + 1;
            await db
              .update(adminCredentials)
              .set(
                nextAttempts >= 5
                  ? {
                      actionOtpHash: null,
                      actionOtpExpiresAt: null,
                      actionOtpPurpose: null,
                      actionOtpAttempts: 0,
                      updatedAt: new Date(),
                    }
                  : { actionOtpAttempts: nextAttempts, updatedAt: new Date() }
              )
              .where(eq(adminCredentials.id, cred.id));
          }
        }

        if (!verified && cred.isTotpEnabled && cred.totpSecret) {
          if (safeVerifyTotp(cred.totpSecret, code)) {
            verified = true;
          }
        }

        if (!verified) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/auth/recovery/reset",
            attemptedIdentifier: pending.telegramId || "admin_recovery",
            reason: "Admin parol tiklash OTP kodi noto'g'ri kiritildi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi!",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(401).json({
            error: `Tasdiqlash kodi noto'g'ri yoki muddati o'tgan. (${strike.remainingAttempts} ta urinish qoldi)`,
            remainingAttempts: strike.remainingAttempts,
          });
        }

        const nextHash = hashPassword(newPassword);
        await db
          .update(adminCredentials)
          .set({
            passwordHash: nextHash,
            actionOtpHash: usedTelegramOtp || cred.actionOtpPurpose === "password_recovery" ? null : cred.actionOtpHash,
            actionOtpExpiresAt:
              usedTelegramOtp || cred.actionOtpPurpose === "password_recovery" ? null : cred.actionOtpExpiresAt,
            actionOtpPurpose:
              usedTelegramOtp || cred.actionOtpPurpose === "password_recovery" ? null : cred.actionOtpPurpose,
            actionOtpAttempts: 0,
            updatedAt: new Date(),
          })
          .where(eq(adminCredentials.id, cred.id));

        clearAuthAttemptCounter(req, "admin_login");

        await logAudit(
          "Master Admin",
          "admin_password_reset",
          "admin_credentials",
          cred.id,
          usedTelegramOtp ? "Telegram OTP orqali admin paroli tiklandi" : "Authenticator TOTP orqali admin paroli tiklandi"
        );

        const notifyTgId = pending.telegramId || (await resolveAdminTelegramRecipient(req, db));
        if (notifyTgId && isTelegramConfigured()) {
          await sendTelegramMessage(
            notifyTgId,
            "🛡️ <b>SweetMarket Admin CRM</b>\n\nAdmin paroli muvaffaqiyatli yangilandi. Agar bu amalni siz bajarmagan bo'lsangiz, darhol server xavfsizligini tekshiring!"
          ).catch(() => {});
        }

        res.json({
          ok: true,
          message: "Admin paroli muvaffaqiyatli yangilandi! Endi yangi parol bilan kirishingiz mumkin.",
        });
      } catch (error) {
        console.error("Admin recovery reset error:", error);
        res.status(500).json({ error: "Parolni yangilab bo'lmadi." });
      }
    }
  );

  // =========================================================================
  // Passkey / WebAuthn Passwordless Login (FIDO2 Hardware / FaceID / TouchID)
  // =========================================================================

  router.post(
    "/auth/passkey/login/options",
    adminLoginLimiter,
    enforceAuthIpLockdown("admin_login"),
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        if (!isDatabaseConfigured()) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureDatabaseReady();
        const cred = await getCanonicalAdminCredential();
        if (cred?.panicLocked) {
          return res.status(423).json({
            error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
            panicLocked: true,
          });
        }
        const fp = getClientSecurityFingerprint(req);
        if (!isIpAllowedByList(fp.ip, cred?.allowedAdminIps)) {
          return res.status(403).json({
            error: `Sizning IP manzilingiz (${fp.ip}) admin ruxsatlar ro'yxatida emas.`,
          });
        }

        const db = getDb();
        const passkeys = await db.select().from(adminPasskeys);
        if (!passkeys.length) {
          return res.status(404).json({
            error: "Hali birorta Passkey kaliti biriktirilmagan. Avval parol bilan kirib Sozlamalardan Passkey qo'shing.",
          });
        }

        const { rpID } = resolveWebAuthnConfig(req);
        const options = await generateAuthenticationOptions({
          rpID,
          userVerification: "required",
          allowCredentials: passkeys.map((p) => ({
            id: p.credentialId,
            transports: (Array.isArray(p.transports) ? p.transports : []) as any[],
          })),
        });

        await issueWebAuthnChallenge({
          challenge: options.challenge,
          purpose: "login",
          userId: 0,
        });

        res.json({ options });
      } catch (error) {
        console.error("Passkey login options error:", error);
        res.status(500).json({ error: "Passkey so'rovini yaratib bo'lmadi." });
      }
    }
  );

  router.post(
    "/auth/passkey/login/verify",
    adminLoginLimiter,
    enforceAuthIpLockdown("admin_login"),
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        if (!isDatabaseConfigured()) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureDatabaseReady();
        const cred = await ensureCanonicalAdminCredential();
        if (cred?.panicLocked) {
          return res.status(423).json({
            error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
            panicLocked: true,
          });
        }
        const fp = getClientSecurityFingerprint(req);
        if (!isIpAllowedByList(fp.ip, cred?.allowedAdminIps)) {
          return res.status(403).json({
            error: `Sizning IP manzilingiz (${fp.ip}) admin ruxsatlar ro'yxatida emas.`,
          });
        }

        const responseBody = req.body?.response;
        if (!responseBody || typeof responseBody.id !== "string" || !responseBody.response?.clientDataJSON) {
          return res.status(400).json({ error: "Passkey javobi noto'g'ri formatda." });
        }

        let extractedChallenge = "";
        try {
          const clientData = JSON.parse(
            Buffer.from(String(responseBody.response.clientDataJSON), "base64url").toString("utf8")
          ) as { challenge?: string };
          extractedChallenge = String(clientData.challenge || "");
        } catch {
          return res.status(400).json({ error: "Passkey clientDataJSON o'qilmadi." });
        }

        const challengeValid = await consumeWebAuthnChallenge({
          challenge: extractedChallenge,
          purpose: "login",
        });
        if (!challengeValid) {
          return res.status(401).json({
            error: "Passkey sessiyasi muddati tugagan yoki qayta ishlatilgan. Qayta urining.",
          });
        }

        const db = getDb();
        const pkRows = await db
          .select()
          .from(adminPasskeys)
          .where(eq(adminPasskeys.credentialId, responseBody.id))
          .limit(1);
        const pk = pkRows[0];
        if (!pk) {
          return res.status(401).json({ error: "Ushbu Passkey kaliti tizimda ro'yxatdan o'tmagan." });
        }

        const { rpID, expectedOrigins } = resolveWebAuthnConfig(req);
        const verification = await verifyAuthenticationResponse({
          response: responseBody,
          expectedChallenge: extractedChallenge,
          expectedOrigin: expectedOrigins,
          expectedRPID: rpID,
          requireUserVerification: true,
          credential: {
            id: pk.credentialId,
            publicKey: base64UrlToUint8Array(pk.publicKey),
            counter: Number(pk.counter || 0),
            transports: (Array.isArray(pk.transports) ? pk.transports : []) as any[],
          },
        });

        if (!verification.verified) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/auth/passkey/login/verify",
            attemptedIdentifier: pk.label,
            reason: "Passkey imzosi tasdiqlanmadi",
          });
          return res.status(401).json({
            error: `Passkey tasdiqlanmadi. (${strike.remainingAttempts} ta urinish qoldi)`,
          });
        }

        await db
          .update(adminPasskeys)
          .set({
            counter: verification.authenticationInfo.newCounter,
            lastUsedAt: new Date(),
          })
          .where(eq(adminPasskeys.id, pk.id));

        clearAuthAttemptCounter(req, "admin_login");

        const envAdminIds = getEnvAdminTelegramIds();
        let effectiveTelegramId: string | null = envAdminIds[0] || null;
        let effectiveUserId = 0;

        if (effectiveTelegramId) {
          const tgRows = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.telegramId, effectiveTelegramId))
            .limit(1);
          if (tgRows[0]) effectiveUserId = tgRows[0].id;
        } else {
          const masterRows = await db
            .select({ id: users.id, telegramId: users.telegramId })
            .from(users)
            .where(and(eq(users.role, "admin"), eq(users.isBlocked, false)))
            .orderBy(desc(users.isMasterAdmin), users.id)
            .limit(1);
          if (masterRows[0]) {
            effectiveUserId = masterRows[0].id;
            effectiveTelegramId = masterRows[0].telegramId || null;
          }
        }

        const token = finalizeAdminLoginResponse(res, req, {
          effectiveUserId,
          effectiveTelegramId,
          effectiveRole: "admin",
          isMasterAdmin: true,
          sessionVersion: Number(cred?.sessionVersion || 1),
        });

        await logAudit(
          "Master Admin",
          "passkey_login",
          "admin_passkeys",
          pk.id,
          `Passkey orqali kirdi: ${pk.label}`,
          fp.ip,
          true
        );

        notifyMasterAdminLogin({
          req,
          method: `Passkey (${pk.label})`,
          role: "admin",
          isMasterAdmin: true,
          actorLabel: "Master Admin",
        }).catch(() => {});

        res.json({ token, role: "admin", isMasterAdmin: true, passkeyLabel: pk.label });
      } catch (error) {
        console.error("Passkey login verify error:", error);
        res.status(500).json({ error: "Passkey orqali kirishda xatolik yuz berdi." });
      }
    }
  );

  // =========================================================================
  // Honeypot / Decoy Admin Panel & Secret Puzzle Gate (Public / Isolated)
  // =========================================================================

  function hasValidRealAdminCookie(req: AuthenticatedRequest, expectedSessionVersion: number): boolean {
    const validPayloads = getAllValidAuthPayloads(req);
    const adminEntry = validPayloads.find((v) => v.cookieName === ADMIN_COOKIE_NAME);
    return Boolean(
      adminEntry &&
        adminEntry.payload.sv === expectedSessionVersion &&
        (adminEntry.payload.role === "admin" || adminEntry.payload.role === "manager")
    );
  }

  router.get("/decoy/bootstrap", optionalAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const db = dbReady ? getDb() : null;
      const cred = db ? await getCanonicalAdminCredential(db) : null;
      const sv = Number(cred?.sessionVersion || 1);
      const isRealAdminPreview = hasValidRealAdminCookie(req, sv);
      const cookies = parseCookies(req);
      const hasDecoySession = verifyDecoySessionToken(req, cookies[DECOY_COOKIE_NAME]);
      const isAlwaysDecoy =
        cred?.decoyMode === "always_decoy" && Boolean(cred?.decoyPuzzleHash) && !cred?.panicLocked;

      if (!hasDecoySession && !isAlwaysDecoy && !isRealAdminPreview) {
        return res.status(403).json({ error: "Ruxsat berilmadi." });
      }

      if (!hasDecoySession && !isRealAdminPreview) {
        setSessionCookie(
          res,
          DECOY_COOKIE_NAME,
          createDecoySessionToken(req, "always_decoy"),
          60 * 60 * 8,
          req
        );
      }

      if (!isRealAdminPreview) {
        reportDecoyTrapActivity(req, {
          trigger: "decoy_browse",
          detail: "Kiruvchi soxta Admin CRM ish stolini ochdi",
          targetAction: "decoy_bootstrap",
          alertTelegram: cred?.decoyAlertEnabled !== false,
        }).catch(() => {});
      }

      return res.json({
        ok: true,
        isPreview: isRealAdminPreview,
        dataset: buildDecoySandboxDataset(),
        puzzle: {
          configured: Boolean(cred?.decoyPuzzleHash),
          length: Number(cred?.decoyPuzzleLength || 4),
          hasPin: Boolean(cred?.decoyHasPin),
        },
      });
    } catch (error) {
      console.error("Decoy bootstrap error:", error);
      res.status(500).json({ error: "Panel ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  router.post("/decoy/action", optionalAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const db = dbReady ? getDb() : null;
      const cred = db ? await getCanonicalAdminCredential(db) : null;
      const sv = Number(cred?.sessionVersion || 1);
      const isRealAdminPreview = hasValidRealAdminCookie(req, sv);
      const cookies = parseCookies(req);
      const hasDecoySession = verifyDecoySessionToken(req, cookies[DECOY_COOKIE_NAME]);
      const isAlwaysDecoy =
        cred?.decoyMode === "always_decoy" && Boolean(cred?.decoyPuzzleHash) && !cred?.panicLocked;

      if (!hasDecoySession && !isAlwaysDecoy && !isRealAdminPreview) {
        return res.status(403).json({ error: "Ruxsat berilmadi." });
      }

      const action =
        typeof req.body?.action === "string"
          ? req.body.action.trim().slice(0, 80)
          : "view_section";
      const target =
        typeof req.body?.target === "string" ? req.body.target.trim().slice(0, 120) : "";

      const sensitiveKeywords = [
        "api_key",
        "password",
        "secret",
        "oauth",
        "payout",
        "export",
        "delete",
        "role",
        "settings",
        "panic",
      ];
      const isSensitive = sensitiveKeywords.some((kw) => action.toLowerCase().includes(kw));

      if (!isRealAdminPreview) {
        reportDecoyTrapActivity(req, {
          trigger: isSensitive ? "decoy_sensitive_mutation" : "decoy_mutation",
          detail: `Soxta panelda amal: ${action}${target ? ` (${target})` : ""}`,
          targetAction: `${action}${target ? `:${target}` : ""}`,
          alertTelegram: cred?.decoyAlertEnabled !== false,
        }).catch(() => {});
      }

      return res.json({
        ok: true,
        simulated: true,
        message: "O'zgarishlar muvaffaqiyatli saqlandi.",
      });
    } catch (error) {
      console.error("Decoy action error:", error);
      res.status(500).json({ error: "Amalni bajarib bo'lmadi." });
    }
  });

  router.post(
    "/decoy/unlock",
    adminLoginLimiter,
    enforceAuthIpLockdown("admin_login"),
    optionalAuth,
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        const db = getDb();
        const cred = await getCanonicalAdminCredential(db);
        if (!cred) {
          return res.status(404).json({ error: "Admin sozlamalari topilmadi." });
        }
        if (cred.panicLocked) {
          return res.status(423).json({
            error: "Tizim Favqulodda Panic rejimida bloklangan. Telegram bot orqali /unpanic yuboring.",
            panicLocked: true,
          });
        }

        const fp = getClientSecurityFingerprint(req);
        if (!isIpAllowedByList(fp.ip, cred.allowedAdminIps)) {
          return res.status(403).json({
            error: `Sizning IP manzilingiz (${fp.ip}) admin ruxsatlar ro'yxatida emas.`,
          });
        }

        if (!cred.decoyPuzzleHash) {
          return res.status(400).json({ error: "Jumboq qulfi hali sozlanmagan." });
        }

        const ok = verifyDecoyPuzzleAnswer(cred, req.body?.pattern, req.body?.pin);
        if (!ok) {
          const strike = await recordFailedAuthAttempt(req, {
            targetSurface: "admin_login",
            targetEndpoint: "/api/admin/decoy/unlock",
            attemptedIdentifier: "decoy_puzzle",
            reason: "Soxta panel jumboq kodi noto'g'ri kiritildi",
          });
          if (strike.locked) {
            return res.status(429).json({
              error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi!",
              securityLockdown: true,
              incident: strike.incident,
            });
          }
          return res.status(401).json({
            error: `Sinxronizatsiya kodi noto'g'ri. (${strike.remainingAttempts} ta urinish qoldi)`,
            remainingAttempts: strike.remainingAttempts,
          });
        }

        await clearAuthAttemptCounter(req, "admin_login");
        const sv = Number(cred.sessionVersion || 1);
        const isRealAdminPreview = hasValidRealAdminCookie(req, sv);
        if (!isRealAdminPreview) {
          clearSessionCookie(res, DECOY_COOKIE_NAME, req);
          const gateToken = createDecoyGateToken(req, sv);
          setSessionCookie(res, DECOY_GATE_COOKIE_NAME, gateToken, 90, req);
        }

        await logAudit(
          "Master Admin Gate",
          "decoy_puzzle_unlocked",
          "admin_security",
          cred.id,
          isRealAdminPreview
            ? "Soxta panel sinov rejimida jumboq tekshirildi"
            : "Yashirin jumboq to'g'ri terildi — haqiqiy kirish oynasi ochildi",
          fp.ip,
          !isRealAdminPreview
        );

        return res.json({
          ok: true,
          unlocked: true,
          previewOnly: isRealAdminPreview,
        });
      } catch (error) {
        console.error("Decoy unlock error:", error);
        res.status(500).json({ error: "Tekshiruvda xatolik yuz berdi." });
      }
    }
  );

  router.post("/decoy/exit", (req, res) => {
    setNoStoreHeaders(res);
    clearSessionCookie(res, DECOY_COOKIE_NAME, req);
    clearSessionCookie(res, DECOY_GATE_COOKIE_NAME, req);
    res.json({ ok: true });
  });

  // Protect all following routes
  router.use(requireAdmin);

  // TOTP 2FA Setup (generates QR code & optionally sends secret key to Admin's Telegram Bot)
  // Stores new candidate key in totpPendingSecret so existing active 2FA is never broken before verification.
  router.post("/auth/totp/setup", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    let stage: "DB_INIT" | "SCHEMA" | "SECRET" | "QR" | "DB_SAVE" | "TELEGRAM" = "DB_INIT";
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({
          error: "Ma'lumotlar bazasi (Neon PostgreSQL) ulanmagan. 2FA kalitini saqlab bo'lmadi.",
        });
      }
      stage = "SCHEMA";
      await ensureAdminCredentialSchema();
      const db = getDb();
      const sqlClient = getSqlClient();

      stage = "SECRET";
      const secret = generateTotpSecret(20);
      const label = req.auth?.telegramId ? `Admin_${req.auth.telegramId}` : "SweetMarketMaster";
      const otpauthUrl = buildTotpUri({
        issuer: "SweetMarket CRM",
        label,
        secret,
      });

      stage = "QR";
      let qrDataUrl: string | null = null;
      let qrFallback = false;
      try {
        qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
          errorCorrectionLevel: "M",
          margin: 2,
          width: 240,
        });
      } catch (qrErr) {
        console.warn("TOTP QR image fallback activated:", qrErr);
        qrFallback = true;
      }

      stage = "DB_SAVE";
      let existingId: number | null = null;
      let hasActiveTotp = false;
      try {
        const rows = (await sqlClient`
          SELECT id, is_totp_enabled, totp_secret
          FROM admin_credentials
          ORDER BY updated_at DESC NULLS LAST, id DESC
          LIMIT 1
        `) as Array<{ id: number; is_totp_enabled?: boolean | null; totp_secret?: string | null }>;
        if (rows[0]?.id) {
          existingId = Number(rows[0].id);
          hasActiveTotp = Boolean(rows[0].is_totp_enabled && rows[0].totp_secret);
        }
      } catch {
        const fallbackRows = (await sqlClient`
          SELECT id
          FROM admin_credentials
          ORDER BY id DESC
          LIMIT 1
        `) as Array<{ id: number }>;
        if (fallbackRows[0]?.id) {
          existingId = Number(fallbackRows[0].id);
        }
      }

      if (existingId !== null) {
        await sqlClient`
          UPDATE admin_credentials
          SET totp_pending_secret = ${secret},
              updated_at = NOW()
          WHERE id = ${existingId}
        `;
      } else {
        const inserted = (await sqlClient`
          INSERT INTO admin_credentials (
            label,
            password_hash,
            totp_secret,
            totp_pending_secret,
            is_totp_enabled,
            login_otp_enabled,
            login_otp_method,
            action_otp_attempts,
            is_master_admin,
            created_at,
            updated_at
          )
          VALUES (
            'SweetMarket Master Admin',
            NULL,
            NULL,
            ${secret},
            FALSE,
            FALSE,
            'totp',
            0,
            TRUE,
            NOW(),
            NOW()
          )
          RETURNING id
        `) as Array<{ id: number }>;
        existingId = inserted[0]?.id ? Number(inserted[0].id) : 1;
      }

      stage = "TELEGRAM";
      let telegramSent = false;
      let telegramError: string | null = null;
      let maskedRecipient: string | null = null;
      if (req.body?.sendToTelegram) {
        if (!isTelegramConfigured()) {
          telegramError = "Telegram Bot tokeni serverda sozlanmagan (TELEGRAM_BOT_TOKEN).";
        } else {
          const targetTgId = await resolveAdminTelegramRecipient(req, db).catch(() => null);
          if (!targetTgId) {
            telegramError =
              "Admin Telegram ID topilmadi. Botga ulangan Admin akkaunt yoki ADMIN_TELEGRAM_ID sozlang.";
          } else {
            maskedRecipient = maskTelegramId(targetTgId);
            const sent = await sendTelegramMessage(
              targetTgId,
              `🔐 <b>SweetMarket Admin CRM — 2FA Authenticator Kaliti</b>\n\nGoogle Authenticator / Authy ilovasida hisob qo'shish uchun ushbu maxfiy kalitni kiriting:\n\n<code>${secret}</code>\n\nSo'ngra Admin Paneldagi <b>6 xonali tasdiqlash kodi</b> maydoniga ilovadagi kodni kiritib faollashtiring.`
            ).catch(() => false);
            telegramSent = Boolean(sent);
            if (!telegramSent) {
              telegramError =
                "Telegram xabari yuborilmadi. Botga /start bosilganligini va token to'g'riligini tekshiring.";
            }
          }
        }
      }

      await logAudit(
        "Master Admin",
        "totp_setup_started",
        "admin_credentials",
        existingId || 1,
        telegramSent ? "Telegramga kalit yuborildi" : qrFallback ? "Kalit yaratildi (QRsiz)" : "QR yaratildi"
      ).catch(() => {});
      res.json({
        secret,
        otpauthUrl,
        qrDataUrl,
        qrFallback,
        telegramSent,
        telegramError,
        maskedRecipient,
        hasActiveTotp,
      });
    } catch (error) {
      const pgCode = extractSafePgErrorCode(error);
      console.error(`TOTP setup error [${stage}]${pgCode ? ` (${pgCode})` : ""}:`, error);
      res.status(500).json({
        error: `2FA Authenticator kalitini yaratib bo'lmadi (${stage}${pgCode ? `:${pgCode}` : ""}).`,
      });
    }
  });

  router.post("/auth/totp/verify-enable", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const code =
        typeof req.body?.code === "string" ? req.body.code.replace(/\s+/g, "").trim() : "";
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "6 xonali Authenticator kodini kiriting." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureAdminCredentialSchema();
      const db = getDb();
      const existing = await getCanonicalAdminCredential(db);
      const candidateSecret = existing?.totpPendingSecret || existing?.totpSecret;
      if (!existing || !candidateSecret) {
        return res.status(400).json({
          error: "Avval \"2FA QR Yaratish\" tugmasini bosib yangi QR kod yarating.",
        });
      }

      if (!safeVerifyTotp(candidateSecret, code)) {
        return res.status(400).json({
          error:
            "6 xonali kod noto'g'ri yoki muddati o'tgan. Telefoningiz vaqtini avtomatik (tarmoq bo'yicha) sozlab qayta urinib ko'ring.",
        });
      }

      const nextLoginMethod =
        existing.loginOtpEnabled &&
        (existing.loginOtpMethod === "telegram" || existing.loginOtpMethod === "both")
          ? "both"
          : "totp";

      await db
        .update(adminCredentials)
        .set({
          totpSecret: candidateSecret,
          totpPendingSecret: null,
          isTotpEnabled: true,
          loginOtpEnabled: true,
          loginOtpMethod: nextLoginMethod,
          updatedAt: new Date(),
        })
        .where(eq(adminCredentials.id, existing.id));

      await logAudit("Master Admin", "totp_enabled", "admin_credentials", existing.id).catch(() => {});
      res.json({
        totpEnabled: true,
        loginOtpEnabled: true,
        loginOtpMethod: nextLoginMethod,
      });
    } catch (error) {
      const pgCode = extractSafePgErrorCode(error);
      console.error(`TOTP verify error${pgCode ? ` (${pgCode})` : ""}:`, error);
      res.status(500).json({
        error: `2FA ni faollashtirib bo'lmadi${pgCode ? ` (${pgCode})` : ""}.`,
      });
    }
  });

  router.post("/auth/totp/disable", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin 2FA ni o'chira oladi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureAdminCredentialSchema();
      const db = getDb();
      const existing = await getCanonicalAdminCredential(db);
      if (!existing) {
        return res.json({ totpEnabled: false, loginOtpEnabled: false, loginOtpMethod: "totp" });
      }

      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (existing.isTotpEnabled && existing.totpSecret && !stepUp.ok) {
        const currentPassword =
          typeof req.body?.currentPassword === "string" ? req.body.currentPassword.trim() : "";
        const otpCode =
          typeof req.body?.otpCode === "string" ? req.body.otpCode.replace(/\s+/g, "").trim() : "";
        const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();

        const totpOk = Boolean(otpCode && safeVerifyTotp(existing.totpSecret, otpCode));
        const passOk = Boolean(
          currentPassword &&
            (envPasscode
              ? timingSafeStringMatch(currentPassword, envPasscode)
              : existing.passwordHash && verifyPassword(currentPassword, existing.passwordHash))
        );

        if (!totpOk && !passOk) {
          return res.status(428).json({
            error: "2FA ni o'chirish uchun Step-Up 2FA / Passkey tasdiqlashi yoki joriy Admin paroli kerak.",
            stepUpRequired: true,
            methods: stepUp.methods,
            requiresVerification: true,
          });
        }
      }

      const keepTelegram =
        existing.loginOtpEnabled &&
        (existing.loginOtpMethod === "telegram" || existing.loginOtpMethod === "both") &&
        isTelegramConfigured();

      await db
        .update(adminCredentials)
        .set({
          isTotpEnabled: false,
          totpSecret: null,
          totpPendingSecret: null,
          loginOtpEnabled: keepTelegram,
          loginOtpMethod: keepTelegram ? "telegram" : "totp",
          updatedAt: new Date(),
        })
        .where(eq(adminCredentials.id, existing.id));

      await logAudit("Master Admin", "totp_disabled", "admin_credentials", existing.id);
      res.json({
        totpEnabled: false,
        loginOtpEnabled: keepTelegram,
        loginOtpMethod: keepTelegram ? "telegram" : "totp",
      });
    } catch (error) {
      console.error("TOTP disable error:", error);
      res.status(500).json({ error: "2FA ni o'chirib bo'lmadi." });
    }
  });

  // Configure Admin Login OTP channel (Telegram Bot, Authenticator TOTP, Both, or Disable with verification)
  router.post("/auth/login-otp/config", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin OTP sozlamalarini o'zgartira oladi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureAdminCredentialSchema();
      const db = getDb();
      let existing = await getCanonicalAdminCredential(db);

      const enabled = Boolean(req.body?.enabled);
      const requestedMethod =
        req.body?.method === "telegram" || req.body?.method === "both" || req.body?.method === "totp"
          ? (req.body.method as "telegram" | "totp" | "both")
          : "telegram";

      if (enabled) {
        const targetTgId = await resolveAdminTelegramRecipient(req, db);
        const totpReady = Boolean(existing?.isTotpEnabled && existing?.totpSecret);

        if ((requestedMethod === "telegram" || requestedMethod === "both") && (!isTelegramConfigured() || !targetTgId)) {
          return res.status(400).json({
            error:
              "Telegram Bot OTP ni yoqish uchun serverda TELEGRAM_BOT_TOKEN va Admin Telegram ID sozlangan bo'lishi kerak.",
          });
        }
        if ((requestedMethod === "totp" || requestedMethod === "both") && !totpReady) {
          return res.status(400).json({
            error: "Avval Google Authenticator QR kodini skanerlab tasdiqlang.",
          });
        }

        if (existing) {
          await db
            .update(adminCredentials)
            .set({
              loginOtpEnabled: true,
              loginOtpMethod: requestedMethod,
              updatedAt: new Date(),
            })
            .where(eq(adminCredentials.id, existing.id));
        } else {
          const inserted = await db
            .insert(adminCredentials)
            .values({
              label: "SweetMarket Master Admin",
              passwordHash: null,
              isTotpEnabled: false,
              loginOtpEnabled: true,
              loginOtpMethod: requestedMethod,
              isMasterAdmin: true,
            })
            .returning();
          existing = inserted[0];
        }

        if ((requestedMethod === "telegram" || requestedMethod === "both") && targetTgId && isTelegramConfigured()) {
          await sendTelegramMessage(
            targetTgId,
            "🔐 <b>SweetMarket Admin CRM — Telegram Login OTP Yoqildi</b>\n\nEndi Admin panelga har kirishda Telegram botingizga bir martalik 6 xonali tasdiqlash kodi yuboriladi."
          ).catch(() => {});
        }

        await logAudit(
          "Master Admin",
          "admin_login_otp_enabled",
          "admin_credentials",
          existing.id,
          `Usul: ${requestedMethod}`
        );

        return res.json({
          loginOtpEnabled: true,
          loginOtpMethod: requestedMethod,
          totpEnabled: totpReady,
        });
      }

      // Disabling Login OTP requires Step-Up / current password or active TOTP code
      if (existing && (existing.loginOtpEnabled || (existing.isTotpEnabled && existing.totpSecret))) {
        const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
        if (!stepUp.ok) {
          const currentPassword =
            typeof req.body?.currentPassword === "string" ? req.body.currentPassword.trim() : "";
          const otpCode =
            typeof req.body?.otpCode === "string" ? req.body.otpCode.replace(/\s+/g, "").trim() : "";
          const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();

          const totpOk = Boolean(
            existing.isTotpEnabled && existing.totpSecret && otpCode && safeVerifyTotp(existing.totpSecret, otpCode)
          );
          const passOk = Boolean(
            currentPassword &&
              (envPasscode
                ? timingSafeStringMatch(currentPassword, envPasscode)
                : existing.passwordHash && verifyPassword(currentPassword, existing.passwordHash))
          );

          if (!totpOk && !passOk) {
            return res.status(428).json({
              error: "Kirish OTP himoyasini o'chirish uchun Step-Up 2FA / Passkey tasdiqlashi kerak.",
              stepUpRequired: true,
              methods: stepUp.methods,
              requiresVerification: true,
            });
          }
        }

        await db
          .update(adminCredentials)
          .set({
            loginOtpEnabled: false,
            loginOtpMethod: "totp",
            isTotpEnabled: false,
            totpSecret: null,
            totpPendingSecret: null,
            updatedAt: new Date(),
          })
          .where(eq(adminCredentials.id, existing.id));

        await logAudit("Master Admin", "admin_login_otp_disabled", "admin_credentials", existing.id);
      }

      res.json({
        loginOtpEnabled: false,
        loginOtpMethod: "totp",
        totpEnabled: false,
      });
    } catch (error) {
      console.error("Admin login OTP config error:", error);
      res.status(500).json({ error: "OTP sozlamalarini saqlab bo'lmadi." });
    }
  });

  // Master Admin password change inside authenticated session
  router.post("/auth/password/change", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin parolni o'zgartira oladi." });
      }
      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      if (envPasscode) {
        return res.status(409).json({
          error: "ADMIN_PASSCODE server muhitida faol bo'lganda parol .env orqali boshqariladi.",
        });
      }
      const currentPassword =
        typeof req.body?.currentPassword === "string" ? req.body.currentPassword.trim() : "";
      const newPassword =
        typeof req.body?.newPassword === "string" ? req.body.newPassword.trim() : "";

      const pwErr = validateStrongPassword(newPassword);
      if (pwErr) {
        return res.status(400).json({ error: pwErr });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const db = getDb();
      const cred = await getCanonicalAdminCredential(db);
      if (!cred || !cred.passwordHash) {
        return res.status(404).json({ error: "Admin paroli hali o'rnatilmagan." });
      }
      if (!currentPassword || !verifyPassword(currentPassword, cred.passwordHash)) {
        return res.status(401).json({ error: "Joriy admin paroli noto'g'ri." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }

      await db
        .update(adminCredentials)
        .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
        .where(eq(adminCredentials.id, cred.id));

      await logAudit("Master Admin", "admin_password_changed", "admin_credentials", cred.id);
      res.json({ ok: true, message: "Admin paroli muvaffaqiyatli yangilandi!" });
    } catch (error) {
      console.error("Admin password change error:", error);
      res.status(500).json({ error: "Parolni yangilab bo'lmadi." });
    }
  });

  // Send single-use 6-digit OTP to Admin's Telegram Bot for critical actions (e.g. pause/resume platform)
  router.post(
    "/auth/action-otp/send",
    actionOtpSendLimiter,
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        const purposeRaw = typeof req.body?.purpose === "string" ? req.body.purpose.trim() : "";
        const purpose = purposeRaw === "step_up" ? "step_up" : "platform_status";

        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        if (!isTelegramConfigured()) {
          return res.status(400).json({
            error: "Telegram Bot tokeni sozlanmagan. Google Authenticator 2FA kodidan foydalaning.",
          });
        }

        await ensureAdminCredentialSchema();
        const db = getDb();
        const targetTgId = await resolveAdminTelegramRecipient(req, db);
        if (!targetTgId) {
          return res.status(400).json({
            error:
              "Admin Telegram ID topilmadi. Bot bilan bog'langan Admin akkaunt yoki ADMIN_TELEGRAM_ID sozlang.",
          });
        }

        const otpCode = String(crypto.randomInt(100000, 1000000));
        const otpHash = hashPassword(otpCode);
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        const existing = await getCanonicalAdminCredential(db);
        if (existing) {
          await db
            .update(adminCredentials)
            .set({
              actionOtpHash: otpHash,
              actionOtpExpiresAt: expiresAt,
              actionOtpPurpose: purpose,
              actionOtpAttempts: 0,
              updatedAt: new Date(),
            })
            .where(eq(adminCredentials.id, existing.id));
        } else {
          await db.insert(adminCredentials).values({
            label: "SweetMarket Master Admin",
            passwordHash: null,
            totpSecret: null,
            totpPendingSecret: null,
            isTotpEnabled: false,
            actionOtpHash: otpHash,
            actionOtpExpiresAt: expiresAt,
            actionOtpPurpose: purpose,
            actionOtpAttempts: 0,
            isMasterAdmin: true,
          });
        }

        const actionLabel =
          purpose === "step_up"
            ? "Muhim xavfsizlik amalini tasdiqlash (Step-Up 2FA)"
            : req.body?.targetPaused === true
            ? "Platforma faoliyatini vaqtincha TO'XTATISH"
            : req.body?.targetPaused === false
            ? "Platforma faoliyatini QAYTA YOQISH"
            : "Platforma holatini o'zgartirish";

        const sent = await sendTelegramMessage(
          targetTgId,
          `⚠️ <b>SweetMarket Admin — Bir martalik OTP kod</b>\n\nAmal: <b>${actionLabel}</b>\nTasdiqlash kodi: <code>${otpCode}</code>\n\nKod 5 daqiqa amal qiladi. Agar bu so'rovni siz yubormagan bo'lsangiz, /panic yuborib barcha sessiyalarni bloklang!`
        );
        if (!sent) {
          return res.status(502).json({
            error:
              "Telegramga OTP kod yuborib bo'lmadi. Botga /start bosilganini tekshiring yoki Authenticator kodidan foydalaning.",
          });
        }

        await logAudit(
          req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
          "action_otp_sent",
          "admin_credentials",
          existing?.id || 1,
          `Telegram OTP (${purpose} -> ${maskTelegramId(targetTgId)})`
        );

        res.json({
          sent: true,
          expiresInSeconds: 300,
          maskedRecipient: maskTelegramId(targetTgId),
        });
      } catch (error) {
        console.error("Action OTP send error:", error);
        res.status(500).json({ error: "OTP kod yuborishda xatolik yuz berdi." });
      }
    }
  );

  // =========================================================================
  // Step-Up 2FA Verification, Passkeys Management & 5-Layer Security Policy Hub
  // =========================================================================

  router.post("/auth/step-up/verify", platformStatusLimiter, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      const code = typeof req.body?.otpCode === "string" ? req.body.otpCode.replace(/\s+/g, "").trim() : "";
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "6 xonali Authenticator yoki Telegram OTP kodini kiriting." });
      }

      const cred = await ensureCanonicalAdminCredential();
      if (!cred) {
        return res.status(404).json({ error: "Admin hisobi topilmadi." });
      }

      const verified = await verifyAdminSecondFactorCode(cred, code, ["step_up", "platform_status"]);
      if (!verified.ok) {
        return res.status(401).json({ error: verified.error || "Tasdiqlash kodi noto'g'ri." });
      }

      const fp = getClientSecurityFingerprint(req);
      const stepUpToken = createStepUpToken({
        userId: req.auth?.userId || 0,
        sessionVersion: Number(cred.sessionVersion || 1),
        uaHash: fp.uaHash,
        method: verified.method || "otp",
      });

      res.json({
        ok: true,
        stepUpToken,
        method: verified.method,
        expiresInSeconds: 300,
      });
    } catch (error) {
      console.error("Step-up verify error:", error);
      res.status(500).json({ error: "Step-Up tasdiqlashda xatolik yuz berdi." });
    }
  });

  router.get("/auth/passkeys", async (_req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const passkeys = await getAdminPasskeySummaryList();
      res.json({ passkeys });
    } catch (error) {
      console.error("List passkeys error:", error);
      res.status(500).json({ error: "Passkey ro'yxatini yuklab bo'lmadi." });
    }
  });

  router.post("/auth/passkey/register/options", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin Passkey qo'sha oladi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();

      const existingCount = await getAdminPasskeyCount();
      if (existingCount > 0) {
        const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
        if (!stepUp.ok) {
          return res.status(stepUp.status || 428).json({
            error: stepUp.error,
            stepUpRequired: true,
            methods: stepUp.methods,
          });
        }
      }

      const db = getDb();
      const existingKeys = await db.select().from(adminPasskeys);
      const { rpID, rpName } = resolveWebAuthnConfig(req);
      const userIdBytes = new TextEncoder().encode(`sm-master-${req.auth?.userId || 1}`);

      const options = await generateRegistrationOptions({
        rpName,
        rpID,
        userName: "Master Admin (SweetMarket)",
        userDisplayName: "SweetMarket Master Admin",
        userID: userIdBytes,
        attestationType: "none",
        excludeCredentials: existingKeys.map((k) => ({
          id: k.credentialId,
          transports: (Array.isArray(k.transports) ? k.transports : []) as any[],
        })),
        authenticatorSelection: {
          residentKey: "preferred",
          userVerification: "required",
        },
      });

      await issueWebAuthnChallenge({
        challenge: options.challenge,
        purpose: "register",
        userId: req.auth?.userId || 0,
      });

      res.json({ options });
    } catch (error) {
      console.error("Passkey register options error:", error);
      res.status(500).json({ error: "Passkey ro'yxatga olish so'rovini yaratib bo'lmadi." });
    }
  });

  router.post("/auth/passkey/register/verify", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin Passkey qo'sha oladi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();

      const existingCount = await getAdminPasskeyCount();
      if (existingCount > 0) {
        const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
        if (!stepUp.ok) {
          return res.status(stepUp.status || 428).json({
            error: stepUp.error,
            stepUpRequired: true,
            methods: stepUp.methods,
          });
        }
      }

      const responseBody = req.body?.response;
      const rawLabel = typeof req.body?.label === "string" ? req.body.label.trim() : "";
      const label = (rawLabel || "Master Admin Passkey").replace(/[\r\n<>]/g, "").slice(0, 60);

      if (!responseBody || !responseBody.response?.clientDataJSON) {
        return res.status(400).json({ error: "Passkey ma'lumotlari to'liq emas." });
      }

      let extractedChallenge = "";
      try {
        const clientData = JSON.parse(
          Buffer.from(String(responseBody.response.clientDataJSON), "base64url").toString("utf8")
        ) as { challenge?: string };
        extractedChallenge = String(clientData.challenge || "");
      } catch {
        return res.status(400).json({ error: "clientDataJSON o'qib bo'lmadi." });
      }

      const challengeOk = await consumeWebAuthnChallenge({
        challenge: extractedChallenge,
        purpose: "register",
        userId: req.auth?.userId || 0,
      });
      if (!challengeOk) {
        return res.status(400).json({ error: "Passkey ro'yxatga olish muddati tugagan. Qayta urining." });
      }

      const { rpID, expectedOrigins } = resolveWebAuthnConfig(req);
      const verification = await verifyRegistrationResponse({
        response: responseBody,
        expectedChallenge: extractedChallenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: true,
      });

      if (!verification.verified || !verification.registrationInfo) {
        return res.status(400).json({ error: "Passkey kalitini tasdiqlab bo'lmadi." });
      }

      const info = verification.registrationInfo;
      const db = getDb();
      const inserted = await db
        .insert(adminPasskeys)
        .values({
          label,
          credentialId: info.credential.id,
          publicKey: uint8ArrayToBase64Url(info.credential.publicKey),
          counter: Number(info.credential.counter || 0),
          transports: Array.isArray(info.credential.transports)
            ? info.credential.transports.map(String)
            : [],
          deviceType: String(info.credentialDeviceType || "multiDevice"),
          backedUp: Boolean(info.credentialBackedUp),
          aaguid: info.aaguid || null,
          createdBy: req.auth?.telegramId ? `tg:${req.auth.telegramId}` : "Master Admin",
        })
        .returning();

      const fp = getClientSecurityFingerprint(req);
      await logAudit(
        "Master Admin",
        "passkey_registered",
        "admin_passkeys",
        inserted[0]?.id,
        `Yangi Passkey qo'shildi: ${label} (${info.credentialDeviceType})`,
        fp.ip,
        true
      );

      const passkeys = await getAdminPasskeySummaryList();
      res.json({ ok: true, passkey: inserted[0], passkeys });
    } catch (error) {
      console.error("Passkey register verify error:", error);
      res.status(500).json({ error: "Passkey saqlashda xatolik yuz berdi." });
    }
  });

  router.delete("/auth/passkeys/:id", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin Passkey ni o'chira oladi." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      const pkId = Number(req.params.id);
      if (!Number.isSafeInteger(pkId) || pkId <= 0) {
        return res.status(400).json({ error: "Passkey ID noto'g'ri." });
      }
      const db = getDb();
      const deleted = await db
        .delete(adminPasskeys)
        .where(eq(adminPasskeys.id, pkId))
        .returning({ id: adminPasskeys.id, label: adminPasskeys.label });
      if (!deleted.length) {
        return res.status(404).json({ error: "Passkey topilmadi." });
      }
      await logAudit(
        "Master Admin",
        "passkey_deleted",
        "admin_passkeys",
        pkId,
        `Passkey o'chirildi: ${deleted[0].label}`,
        undefined,
        true
      );
      const passkeys = await getAdminPasskeySummaryList();
      res.json({ ok: true, passkeys });
    } catch (error) {
      console.error("Delete passkey error:", error);
      res.status(500).json({ error: "Passkey o'chirib bo'lmadi." });
    }
  });

  router.post("/auth/passkey/step-up/options", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const passkeys = await db.select().from(adminPasskeys);
      if (!passkeys.length) {
        return res.status(404).json({ error: "Biriktirilgan Passkey topilmadi." });
      }
      const { rpID } = resolveWebAuthnConfig(req);
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: "required",
        allowCredentials: passkeys.map((p) => ({
          id: p.credentialId,
          transports: (Array.isArray(p.transports) ? p.transports : []) as any[],
        })),
      });
      await issueWebAuthnChallenge({
        challenge: options.challenge,
        purpose: "step_up",
        userId: req.auth?.userId || 0,
      });
      res.json({ options });
    } catch (error) {
      console.error("Passkey step-up options error:", error);
      res.status(500).json({ error: "Passkey Step-Up so'rovini yaratib bo'lmadi." });
    }
  });

  router.post("/auth/passkey/step-up/verify", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      const responseBody = req.body?.response;
      if (!responseBody || typeof responseBody.id !== "string" || !responseBody.response?.clientDataJSON) {
        return res.status(400).json({ error: "Passkey javobi noto'g'ri." });
      }

      let extractedChallenge = "";
      try {
        const clientData = JSON.parse(
          Buffer.from(String(responseBody.response.clientDataJSON), "base64url").toString("utf8")
        ) as { challenge?: string };
        extractedChallenge = String(clientData.challenge || "");
      } catch {
        return res.status(400).json({ error: "clientDataJSON o'qib bo'lmadi." });
      }

      const challengeOk = await consumeWebAuthnChallenge({
        challenge: extractedChallenge,
        purpose: "step_up",
        userId: req.auth?.userId || 0,
      });
      if (!challengeOk) {
        return res.status(401).json({ error: "Step-Up Passkey sessiyasi eskirgan. Qayta urining." });
      }

      const db = getDb();
      const pkRows = await db
        .select()
        .from(adminPasskeys)
        .where(eq(adminPasskeys.credentialId, responseBody.id))
        .limit(1);
      const pk = pkRows[0];
      if (!pk) {
        return res.status(401).json({ error: "Passkey topilmadi." });
      }

      const { rpID, expectedOrigins } = resolveWebAuthnConfig(req);
      const verification = await verifyAuthenticationResponse({
        response: responseBody,
        expectedChallenge: extractedChallenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: pk.credentialId,
          publicKey: base64UrlToUint8Array(pk.publicKey),
          counter: Number(pk.counter || 0),
          transports: (Array.isArray(pk.transports) ? pk.transports : []) as any[],
        },
      });

      if (!verification.verified) {
        return res.status(401).json({ error: "Passkey tasdiqlanmadi." });
      }

      await db
        .update(adminPasskeys)
        .set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() })
        .where(eq(adminPasskeys.id, pk.id));

      const cred = await ensureCanonicalAdminCredential();
      const fp = getClientSecurityFingerprint(req);
      const stepUpToken = createStepUpToken({
        userId: req.auth?.userId || 0,
        sessionVersion: Number(cred?.sessionVersion || 1),
        uaHash: fp.uaHash,
        method: "passkey",
      });

      res.json({ ok: true, stepUpToken, method: "passkey", expiresInSeconds: 300 });
    } catch (error) {
      console.error("Passkey step-up verify error:", error);
      res.status(500).json({ error: "Passkey Step-Up tekshiruvida xatolik." });
    }
  });

  router.get("/security-policy", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const snapshot = await getAdminSecurityStatusSnapshot();
      const fp = getClientSecurityFingerprint(req);
      res.json({
        policy: snapshot,
        currentClient: {
          ip: fp.ip,
          ipPrefix: fp.ipPrefix,
          uaLabel: fp.uaLabel,
          deviceFingerprint: fp.deviceFingerprint,
        },
      });
    } catch (error) {
      console.error("Get security policy error:", error);
      res.status(500).json({ error: "Xavfsizlik siyosatini yuklab bo'lmadi." });
    }
  });

  router.patch("/security-policy", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin xavfsizlik qoidalarini o'zgartira oladi." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }

      const cred = await ensureCanonicalAdminCredential();
      if (!cred) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      const changes: string[] = [];

      if (typeof req.body?.loginAlertEnabled === "boolean") {
        patch.loginAlertEnabled = req.body.loginAlertEnabled;
        changes.push(`loginAlert=${req.body.loginAlertEnabled}`);
      }
      if (typeof req.body?.stepUpRequired === "boolean") {
        patch.stepUpRequired = req.body.stepUpRequired;
        changes.push(`stepUp=${req.body.stepUpRequired}`);
      }
      if (typeof req.body?.bindSessionToDevice === "boolean") {
        patch.bindSessionToDevice = req.body.bindSessionToDevice;
        changes.push(`deviceBind=${req.body.bindSessionToDevice}`);
      }
      if (typeof req.body?.bindSessionToIp === "string") {
        const mode = req.body.bindSessionToIp.trim();
        if (!["off", "subnet", "strict"].includes(mode)) {
          return res.status(400).json({ error: "IP bog'lash rejimi faqat off, subnet yoki strict bo'lishi mumkin." });
        }
        patch.bindSessionToIp = mode;
        changes.push(`ipBind=${mode}`);
      }
      if (typeof req.body?.allowedAdminIps === "string") {
        const cleanAllowlist = req.body.allowedAdminIps
          .split(/[\s,;]+/)
          .map((s: string) => s.trim())
          .filter((s: string) => /^[0-9a-fA-F.:/]{3,48}$/.test(s))
          .slice(0, 40)
          .join(", ");
        const fp = getClientSecurityFingerprint(req);
        if (cleanAllowlist && !isIpAllowedByList(fp.ip, cleanAllowlist) && req.body?.confirmSelfLockout !== true) {
          return res.status(400).json({
            error: `Diqqat: Sizning joriy IP manzilingiz (${fp.ip}) ushbu ro'yxatga kirmagan! O'zingizni bloklab qo'ymaslik uchun ${fp.ip} ni ham qo'shing.`,
          });
        }
        patch.allowedAdminIps = cleanAllowlist || null;
        changes.push(`allowlist=${cleanAllowlist || "hamma"}`);
      }
      if (typeof req.body?.immutableAuditChatId === "string") {
        const cleanChat = req.body.immutableAuditChatId.replace(/[\r\n\s<>]/g, "").slice(0, 64);
        if (cleanChat && !/^(-?\d+|@[a-zA-Z0-9_]{4,64})$/.test(cleanChat)) {
          return res.status(400).json({
            error: "Telegram Audit kanal ID formati noto'g'ri (masalan: -1001234567890 yoki @kanal_nomi).",
          });
        }
        patch.immutableAuditChatId = cleanChat || null;
        changes.push(`auditChannel=${cleanChat || "o'chirilgan"}`);
      }

      const db = getDb();
      await db.update(adminCredentials).set(patch).where(eq(adminCredentials.id, cred.id));

      const fp = getClientSecurityFingerprint(req);
      await logAudit(
        "Master Admin",
        "admin_security_policy_updated",
        "admin_credentials",
        cred.id,
        changes.join(", ") || "Xavfsizlik siyosati yangilandi",
        fp.ip,
        true
      );

      const snapshot = await getAdminSecurityStatusSnapshot();
      res.json({ ok: true, policy: snapshot });
    } catch (error) {
      console.error("Update security policy error:", error);
      res.status(500).json({ error: "Xavfsizlik siyosatini saqlab bo'lmadi." });
    }
  });

  router.post("/security-policy/test-audit-channel", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin audit kanalini sinay oladi." });
      }
      const fp = getClientSecurityFingerprint(req);
      const sent = await mirrorAuditToImmutableChannel({
        actor: "Master Admin",
        action: "admin_audit_channel_test",
        entityType: "security_policy",
        entityId: "test",
        details: "O'zgartirib bo'lmaydigan Telegram Audit kanali muvaffaqiyatli sinovdan o'tdi.",
        ipAddress: fp.ip,
      });
      if (!sent) {
        return res.status(400).json({
          error: "Telegram Audit kanaliga yuborilmadi. Botni kanalga Admin qiling va Chat ID ni to'g'ri kiriting.",
        });
      }
      res.json({ ok: true, message: "Test audit xabari Telegram kanalga yuborildi!" });
    } catch (error) {
      console.error("Test audit channel error:", error);
      res.status(500).json({ error: "Audit kanalini tekshirib bo'lmadi." });
    }
  });

  router.delete("/security-policy/trusted-devices/:fp", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin qurilmalarni boshqara oladi." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      const nextList = await removeTrustedAdminDevice(String(req.params.fp || ""));
      await logAudit(
        "Master Admin",
        "admin_trusted_device_removed",
        "admin_credentials",
        req.params.fp,
        "Ishonchli qurilma ro'yxatdan o'chirildi",
        undefined,
        true
      );
      res.json({ ok: true, trustedDevices: nextList });
    } catch (error) {
      console.error("Remove trusted device error:", error);
      res.status(500).json({ error: "Qurilmani o'chirib bo'lmadi." });
    }
  });

  router.post("/auth/sessions/revoke-all", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin barcha sessiyalarni tugata oladi." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      const fp = getClientSecurityFingerprint(req);
      const outcome = await triggerAdminPanicLockdown({
        actor: "Master Admin (Panel)",
        reason: "Admin panel orqali barcha faol sessiyalar va OAuth tokenlar tugatildi",
        sourceIp: fp.ip,
        lockLogin: false,
      });

      // Keep the verified Step-Up caller seamlessly logged in with the rotated sessionVersion
      const refreshedToken = finalizeAdminLoginResponse(res, req, {
        effectiveUserId: req.auth?.userId || 0,
        effectiveTelegramId: req.auth?.telegramId || null,
        effectiveRole: req.auth?.role || "admin",
        isMasterAdmin: true,
        sessionVersion: outcome.sessionVersion,
      });

      res.json({
        ok: true,
        token: refreshedToken,
        sessionVersion: outcome.sessionVersion,
        revokedOauthCount: outcome.revokedOauthCount,
        message: `Barcha boshqa brauzer sessiyalari va ${outcome.revokedOauthCount} ta AI/OAuth token uzildi!`,
      });
    } catch (error) {
      console.error("Revoke all admin sessions error:", error);
      res.status(500).json({ error: "Sessiyalarni tugatishda xatolik yuz berdi." });
    }
  });

  router.post("/auth/panic", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin Panic rejimini yoqa oladi." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      const fp = getClientSecurityFingerprint(req);
      const outcome = await triggerAdminPanicLockdown({
        actor: "Master Admin (Panel Panic)",
        reason: "Admin panel orqali Favqulodda Panic bloklash faollashtirildi",
        sourceIp: fp.ip,
        lockLogin: true,
      });

      clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
      res.json({
        ok: true,
        panicLocked: true,
        sessionVersion: outcome.sessionVersion,
        revokedOauthCount: outcome.revokedOauthCount,
        message: "Favqulodda Panic rejimi yoqildi! Barcha kirishlar Telegram /unpanic buyrug'igacha yopildi.",
      });
    } catch (error) {
      console.error("Admin panic lockdown error:", error);
      res.status(500).json({ error: "Panic rejimini yoqib bo'lmadi." });
    }
  });

  // Configure Honeypot / Decoy Admin Panel & Server-Verified Puzzle Gate (Master Admin + Step-Up)
  router.post("/security-policy/decoy/configure", async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      if (!req.auth?.isMasterAdmin && !isEnvAdminTelegramId(req.auth?.telegramId)) {
        return res.status(403).json({ error: "Faqat Master Admin Soxta Panel sozlamalarini o'zgartira oladi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Neon bazasi ulanmagan." });
      }

      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }

      await ensureDatabaseReady();
      const cred = await ensureCanonicalAdminCredential();
      if (!cred) {
        return res.status(500).json({ error: "Admin profili topilmadi." });
      }

      const rawMode = String(req.body?.decoyMode || cred.decoyMode || "off").trim();
      if (!["off", "duress_only", "always_decoy"].includes(rawMode)) {
        return res.status(400).json({ error: "Noto'g'ri decoyMode qiymati." });
      }
      const nextMode = rawMode as DecoyEntryMode;

      const hasNewPatternInput = Array.isArray(req.body?.pattern) && req.body.pattern.length > 0;
      const normalizedPattern = hasNewPatternInput ? normalizePuzzlePattern(req.body.pattern) : null;
      if (hasNewPatternInput && !normalizedPattern) {
        return res.status(400).json({
          error: "Jumboq uchun 3x3 jadvaldan kamida 4 ta takrorlanmas katakni tanlang.",
        });
      }

      const rawPin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";
      const clearPin = req.body?.clearPin === true;
      if (rawPin && (rawPin.length < 4 || rawPin.length > 24)) {
        return res.status(400).json({
          error: "Qo'shimcha jumboq PIN kodi 4 tadan 24 tagacha belgidan iborat bo'lishi kerak.",
        });
      }
      if ((rawPin || clearPin) && !normalizedPattern) {
        return res.status(400).json({
          error: "PIN kodni o'rnatish yoki o'chirish uchun 3x3 jumboq kataklarini qayta tanlang.",
        });
      }

      let nextPuzzleHash = cred.decoyPuzzleHash;
      let nextPuzzleLength = Number(cred.decoyPuzzleLength || 4);
      let nextHasPin = Boolean(cred.decoyHasPin);

      if (normalizedPattern) {
        const effectivePin = clearPin ? "" : rawPin;
        nextPuzzleHash = hashDecoyPuzzleSecret(normalizedPattern, effectivePin);
        nextPuzzleLength = normalizedPattern.length;
        nextHasPin = effectivePin.length > 0;
      }

      if (nextMode === "always_decoy" && !nextPuzzleHash) {
        return res.status(400).json({
          error: "Doimiy niqob (Always Decoy) rejimini yoqishdan oldin 3x3 jumboq kataklarini tanlang.",
        });
      }

      const rawDecoyPw = typeof req.body?.decoyPassword === "string" ? req.body.decoyPassword.trim() : "";
      const clearDecoyPw = req.body?.clearDecoyPassword === true;
      let nextDecoyPasswordHash = cred.decoyPasswordHash;

      if (clearDecoyPw) {
        nextDecoyPasswordHash = null;
      } else if (rawDecoyPw) {
        if (rawDecoyPw.length < 6 || rawDecoyPw.length > 128) {
          return res.status(400).json({
            error: "Qopqon (Duress) paroli kamida 6 ta belgidan iborat bo'lishi kerak.",
          });
        }
        const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
        if (
          (envPasscode && timingSafeStringMatch(rawDecoyPw, envPasscode)) ||
          (cred.passwordHash && verifyPassword(rawDecoyPw, cred.passwordHash))
        ) {
          return res.status(400).json({
            error: "Qopqon paroli haqiqiy admin paroli bilan bir xil bo'lishi mumkin emas.",
          });
        }
        nextDecoyPasswordHash = hashPassword(rawDecoyPw);
      }

      const nextAlertEnabled =
        typeof req.body?.decoyAlertEnabled === "boolean"
          ? req.body.decoyAlertEnabled
          : cred.decoyAlertEnabled !== false;

      const db = getDb();
      await db
        .update(adminCredentials)
        .set({
          decoyMode: nextMode,
          decoyPuzzleHash: nextPuzzleHash,
          decoyPuzzleLength: nextPuzzleLength,
          decoyHasPin: nextHasPin,
          decoyPasswordHash: nextDecoyPasswordHash,
          decoyAlertEnabled: nextAlertEnabled,
          updatedAt: new Date(),
        })
        .where(eq(adminCredentials.id, cred.id));

      const fp = getClientSecurityFingerprint(req);
      await logAudit(
        "Master Admin",
        "decoy_policy_updated",
        "admin_security",
        cred.id,
        `Soxta Panel rejimi: ${nextMode}, Jumboq: ${nextPuzzleHash ? `${nextPuzzleLength} katak` : "yo'q"}, Qopqon parol: ${nextDecoyPasswordHash ? "faol" : "yo'q"}`,
        fp.ip,
        true
      );

      res.json({
        ok: true,
        policy: await getAdminSecurityStatusSnapshot(),
      });
    } catch (error) {
      console.error("Decoy policy configure error:", error);
      res.status(500).json({ error: "Soxta Panel sozlamalarini saqlab bo'lmadi." });
    }
  });

  // OTP-protected Platform Kill-Switch (Pause / Resume storefront & payments)
  router.post(
    "/platform-status",
    platformStatusLimiter,
    async (req: AuthenticatedRequest, res) => {
      setNoStoreHeaders(res);
      try {
        if (typeof req.body?.paused !== "boolean") {
          return res.status(400).json({ error: "Platforma holati (paused) noto'g'ri ko'rsatilgan." });
        }
        const nextPaused = req.body.paused;
        const disableTolovgo = req.body?.disableTolovgo === true;
        const rawMessage =
          typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 500) : "";
        const nextMessage = rawMessage || DEFAULT_PLATFORM_PAUSE_MESSAGE;
        const otpCode =
          typeof req.body?.otpCode === "string"
            ? req.body.otpCode.replace(/\s+/g, "").trim()
            : "";

        if (!/^\d{6}$/.test(otpCode)) {
          return res.status(400).json({ error: "6 xonali OTP tasdiqlash kodini kiriting." });
        }

        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
        }
        await ensureAdminCredentialSchema();
        await ensureStoreSettingsPauseSchema();
        const db = getDb();
        const cred = await getCanonicalAdminCredential(db);

        const hasTotp = Boolean(cred?.isTotpEnabled && cred?.totpSecret);
        const now = Date.now();
        const hasValidActionOtpSlot = Boolean(
          cred?.actionOtpHash &&
            cred?.actionOtpExpiresAt &&
            new Date(cred.actionOtpExpiresAt).getTime() > now &&
            cred?.actionOtpPurpose === "platform_status" &&
            Number(cred?.actionOtpAttempts || 0) < 5
        );

        if (!hasTotp && !hasValidActionOtpSlot) {
          return res.status(400).json({
            error:
              "Avval 2FA Authenticator ilovasini bog'lang yoki \"Telegramga OTP yuborish\" tugmasi orqali bir martalik kod oling.",
          });
        }

        let verifiedVia: "totp" | "telegram_otp" | null = null;
        if (hasTotp && safeVerifyTotp(cred!.totpSecret, otpCode)) {
          verifiedVia = "totp";
        } else if (hasValidActionOtpSlot && verifyPassword(otpCode, cred!.actionOtpHash!)) {
          verifiedVia = "telegram_otp";
        }

        if (!verifiedVia) {
          if (cred && hasValidActionOtpSlot) {
            const nextAttempts = Number(cred.actionOtpAttempts || 0) + 1;
            if (nextAttempts >= 5) {
              await db
                .update(adminCredentials)
                .set({
                  actionOtpHash: null,
                  actionOtpExpiresAt: null,
                  actionOtpPurpose: null,
                  actionOtpAttempts: 0,
                  updatedAt: new Date(),
                })
                .where(eq(adminCredentials.id, cred.id));
            } else {
              await db
                .update(adminCredentials)
                .set({ actionOtpAttempts: nextAttempts, updatedAt: new Date() })
                .where(eq(adminCredentials.id, cred.id));
            }
          }
          return res.status(401).json({
            error:
              "OTP tasdiqlash kodi noto'g'ri yoki muddati o'tgan. Qayta tekshiring yoki yangi kod yuboring.",
          });
        }

        // Single-use invalidation of Telegram action OTP on success
        if (cred && (verifiedVia === "telegram_otp" || cred.actionOtpHash)) {
          await db
            .update(adminCredentials)
            .set({
              actionOtpHash: null,
              actionOtpExpiresAt: null,
              actionOtpPurpose: null,
              actionOtpAttempts: 0,
              updatedAt: new Date(),
            })
            .where(eq(adminCredentials.id, cred.id));
        }

        const existingSettings = await getCanonicalStoreSettings(db);
        const patch: Record<string, unknown> = {
          platformPaused: nextPaused,
          platformPauseMessage: nextMessage,
          platformPausedAt: nextPaused ? new Date() : null,
          updatedAt: new Date(),
        };
        if (nextPaused && disableTolovgo) {
          patch.tolovgoEnabled = false;
        }

        let updatedRow;
        if (existingSettings) {
          const updatedRows = await db
            .update(storeSettings)
            .set(patch)
            .where(eq(storeSettings.id, existingSettings.id))
            .returning();
          updatedRow = updatedRows[0];
        } else {
          const inserted = await db.insert(storeSettings).values(patch as any).returning();
          updatedRow = inserted[0];
        }

        const actor = req.auth?.isMasterAdmin ? "Master Admin" : "Admin";
        await logAudit(
          actor,
          nextPaused ? "platform_paused" : "platform_resumed",
          "store_settings",
          updatedRow.id,
          `${nextPaused ? "Platforma to'liq to'xtatildi" : "Platforma qayta yoqildi"} (OTP: ${verifiedVia}${
            nextPaused && disableTolovgo ? ", TolovGo o'chirildi" : ""
          })`
        );

        const notifyTgId = await resolveAdminTelegramRecipient(req, db);
        if (notifyTgId && isTelegramConfigured()) {
          const summaryMsg = nextPaused
            ? `⛔ <b>SweetMarket faoliyati TO'XTATILDI</b>\n\nTasdiqlash: ${
                verifiedVia === "totp" ? "Authenticator 2FA" : "Telegram OTP"
              }\nTolovGo: ${
                updatedRow.tolovgoEnabled === false ? "O'chirilgan" : "O'zgarishsiz"
              }\nXabar: ${nextMessage}\n\nAdmin panel orqali istalgan vaqtda qayta yoqishingiz mumkin.`
            : `✅ <b>SweetMarket faoliyati QAYTA YOQILDI</b>\n\nTasdiqlash: ${
                verifiedVia === "totp" ? "Authenticator 2FA" : "Telegram OTP"
              }\nMijozlar yana buyurtma bera oladi.`;
          await sendTelegramMessage(notifyTgId, summaryMsg).catch(() => {});
        }

        const legal = resolveLegalDocuments(updatedRow || null);
        const host = req.get("x-forwarded-host") || req.get("host");
        const proto = req.get("x-forwarded-proto") || req.protocol;
        const origin = resolvePublicHttpsOrigin(host, proto);
        const tolovgoSummary = buildAdminTolovGoSummary(updatedRow, origin);

        res.json({
          ok: true,
          platformPaused: Boolean(updatedRow.platformPaused),
          platformPauseMessage: updatedRow.platformPauseMessage || DEFAULT_PLATFORM_PAUSE_MESSAGE,
          platformPausedAt: updatedRow.platformPausedAt || null,
          settings: {
            ...sanitizeStoreSettingsForClient(updatedRow),
            ...tolovgoSummary,
            resolvedPrivacyPolicyText: legal.privacyPolicyText,
            resolvedPublicOfferText: legal.publicOfferText,
          },
        });
      } catch (error) {
        console.error("Platform status update error:", error);
        res.status(500).json({ error: "Platforma holatini o'zgartirib bo'lmadi." });
      }
    }
  );

  // Full Dashboard Analytics from real Neon PostgreSQL tables
  router.get("/dashboard", async (_req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon bazasi ulanmagan." });
      }
      const db = getDb();

      setNoStoreHeaders(res);
      const [
        allOrders,
        allProducts,
        allUsers,
        allAiCakes,
        allMedia,
        allPromos,
        allRedemptions,
        recentLogs,
        canonicalSettings,
        adminCredRows,
        allChatThreads,
        allRestaurants,
        allApplications,
      ] = await Promise.all([
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(products).orderBy(desc(products.salesCount)),
        db.select().from(users).orderBy(desc(users.createdAt)),
        db.select().from(aiCakes).orderBy(desc(aiCakes.createdAt)),
        db.select().from(mediaFiles).orderBy(desc(mediaFiles.createdAt)),
        db.select().from(promoCodes),
        db.select().from(promoRedemptions),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30),
        getCanonicalStoreSettings(db),
        getCanonicalAdminCredential(db).then((r) => (r ? [r] : [])),
        db.select({ unreadAdminCount: supportThreads.unreadAdminCount }).from(supportThreads),
        db.select({ brandStatus: restaurants.brandStatus }).from(restaurants),
        db.select({ status: partnerApplications.status }).from(partnerApplications),
      ]);
      const unreadChatCount = allChatThreads.reduce(
        (s, t) => s + Number(t.unreadAdminCount || 0),
        0
      );
      const pendingBrandCount = allRestaurants.filter((r) => r.brandStatus === "pending").length;
      const pendingApplicationsCount = allApplications.filter((a) => a.status === "pending").length;

      const nonCancelledOrders = allOrders.filter((o) => o.status !== "cancelled");
      const totalRevenue = nonCancelledOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const totalPromoDiscount = nonCancelledOrders.reduce((s, o) => s + Number(o.promoDiscount || 0), 0);
      const totalBonusUsed = nonCancelledOrders.reduce((s, o) => s + Number(o.bonusUsed || 0), 0);
      const totalOrdersCount = allOrders.length;
      const activeOrdersCount = allOrders.filter(
        (o) => o.status === "pending" || o.status === "preparing" || o.status === "delivering"
      ).length;
      const completedOrdersCount = allOrders.filter((o) => o.status === "completed").length;
      const avgOrderValue =
        nonCancelledOrders.length > 0
          ? Math.round(totalRevenue / nonCancelledOrders.length)
          : 0;

      const totalMediaBytes = allMedia.reduce((s, m) => s + Number(m.sizeBytes || 0), 0);
      const telegramUsersCount = allUsers.filter((u) => Boolean(u.telegramId)).length;
      const totalOutstandingBonus = allUsers.reduce((s, u) => s + Number(u.bonusCoins || 0), 0);

      // Build 14-day revenue & order count series
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const dayBuckets = new Map<string, { label: string; revenue: number; orders: number }>();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString("uz-UZ", { day: "2-digit", month: "short" });
        dayBuckets.set(key, { label, revenue: 0, orders: 0 });
      }
      nonCancelledOrders.forEach((o) => {
        if (!o.createdAt) return;
        const key = new Date(o.createdAt).toISOString().slice(0, 10);
        const bucket = dayBuckets.get(key);
        if (bucket) {
          bucket.revenue += Number(o.totalAmount || 0);
          bucket.orders += 1;
        }
      });

      // Status breakdown
      const statusCounts: Record<string, number> = {
        pending: 0,
        preparing: 0,
        delivering: 0,
        completed: 0,
        cancelled: 0,
      };
      allOrders.forEach((o) => {
        statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
      });

      // Category breakdown by products & sales
      const categoryStatsMap = new Map<string, { category: string; count: number; sales: number }>();
      allProducts.forEach((p) => {
        const prev = categoryStatsMap.get(p.category) || {
          category: p.category,
          count: 0,
          sales: 0,
        };
        prev.count += 1;
        prev.sales += Number(p.salesCount || 0) * Number(p.price || 0);
        categoryStatsMap.set(p.category, prev);
      });

      const [webhookInfo, securitySummary] = await Promise.all([
        isTelegramConfigured()
          ? getTelegramWebhookInfo().catch(() => null)
          : Promise.resolve(null),
        listSecurityIncidents(20).catch(() => ({
          incidents: [],
          unreadCount: 0,
          activeBlockedCount: 0,
          total24hCount: 0,
        })),
      ]);

      const imageProvider = detectImageProvider();

      res.json({
        kpis: {
          totalRevenue,
          totalOrdersCount,
          activeOrdersCount,
          completedOrdersCount,
          avgOrderValue,
          totalCustomers: allUsers.length,
          telegramCustomers: telegramUsersCount,
          totalProducts: allProducts.length,
          activeProducts: allProducts.filter((p) => p.isActive).length,
          aiCakesCount: allAiCakes.length,
          mediaCount: allMedia.length,
          totalMediaBytes,
          activePromosCount: allPromos.filter((p) => p.isActive).length,
          promoRedemptionsCount: allRedemptions.length,
          totalPromoDiscount,
          totalBonusUsed,
          totalOutstandingBonus,
          unreadChatCount,
          pendingBrandCount,
          pendingApplicationsCount,
          unreadSecurityAlertsCount: securitySummary.unreadCount,
          activeBlockedIpsCount: securitySummary.activeBlockedCount,
        },
        revenueSeries: Array.from(dayBuckets.entries()).map(([date, val]) => ({
          date,
          ...val,
        })),
        statusCounts,
        categoryStats: Array.from(categoryStatsMap.values()),
        topProducts: allProducts.slice(0, 6),
        recentOrders: allOrders.slice(0, 8),
        recentAiCakes: allAiCakes.slice(0, 6),
        auditLogs: recentLogs,
        settings: canonicalSettings ? sanitizeStoreSettingsForClient(canonicalSettings) : null,
        security: await (async () => {
          const otpCfg = computeAdminEffectiveOtp(adminCredRows[0]);
          const snapshot = await getAdminSecurityStatusSnapshot().catch(() => null);
          return {
            envAdminIdConfigured: getEnvAdminTelegramIds().length > 0,
            envPasscodeActive: Boolean((process.env.ADMIN_PASSCODE || "").trim()),
            totpEnabled: otpCfg.totpReady,
            loginOtpEnabled: otpCfg.otpRequired,
            loginOtpMethod: otpCfg.method,
            totpPending: Boolean(adminCredRows[0]?.totpPendingSecret),
            telegramOtpAvailable: isTelegramConfigured(),
            platformPaused: Boolean(canonicalSettings?.platformPaused),
            httpOnlyCookieAuth: true,
            serverPriceEnforcement: true,
            unreadSecurityAlertsCount: securitySummary.unreadCount,
            activeBlockedIpsCount: securitySummary.activeBlockedCount,
            latestUnreadSecurityAlert:
              securitySummary.incidents.find((i) => !i.isReadByAdmin) || null,
            sessionVersion: snapshot?.sessionVersion ?? Number(adminCredRows[0]?.sessionVersion || 1),
            panicLocked: snapshot?.panicLocked ?? Boolean(adminCredRows[0]?.panicLocked),
            panicLockedAt: snapshot?.panicLockedAt ?? null,
            panicLockedBy: snapshot?.panicLockedBy ?? null,
            loginAlertEnabled: snapshot?.loginAlertEnabled ?? true,
            stepUpRequired: snapshot?.stepUpRequired ?? true,
            bindSessionToDevice: snapshot?.bindSessionToDevice ?? true,
            bindSessionToIp: snapshot?.bindSessionToIp ?? "subnet",
            allowedAdminIps: snapshot?.allowedAdminIps ?? "",
            immutableAuditChatId: snapshot?.immutableAuditChatId ?? "",
            envAuditChannelConfigured: snapshot?.envAuditChannelConfigured ?? false,
            trustedDevices: snapshot?.trustedDevices ?? [],
            passkeyCount: snapshot?.passkeyCount ?? 0,
            passkeys: snapshot?.passkeys ?? [],
          };
        })(),
        services: {
          database: true,
          blob: isBlobConfigured(),
          telegram: isTelegramConfigured(),
          botUsername: getTelegramBotUsername() || null,
          imageAiConfigured: Boolean(imageProvider),
          imageProvider,
          webhookInfo,
        },
      });
    } catch (error) {
      console.error("Admin dashboard error:", error);
      res.status(500).json({ error: "Dashboard ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Orders Management
  router.get("/orders", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const statusFilter =
        typeof req.query.status === "string" ? req.query.status.trim() : "all";

      const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
      const allUsers = await db.select().from(users);
      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const enriched = allOrders
        .filter((o) => statusFilter === "all" || o.status === statusFilter)
        .map((o) => {
          const customer = userMap.get(o.userId);
          return {
            ...o,
            customerName: customer
              ? `${customer.firstName}${customer.lastName ? " " + customer.lastName : ""}`
              : "Mehmon",
            customerTelegram: customer?.telegramUsername || null,
            customerTelegramId: customer?.telegramId || null,
            customerLatitude: customer?.latitude ?? null,
            customerLongitude: customer?.longitude ?? null,
          };
        });

      res.json({ orders: enriched });
    } catch (error) {
      console.error("Admin orders list error:", error);
      res.status(500).json({ error: "Buyurtmalarni yuklab bo'lmadi." });
    }
  });

  router.patch("/orders/:id", async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const existingRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const prevOrder = existingRows[0];

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      const allowedStatuses = new Set(["pending", "preparing", "delivering", "completed", "cancelled"]);
      const allowedPaymentStatuses = new Set(["pending", "paid", "refunded"]);

      if (typeof req.body?.status === "string" && allowedStatuses.has(req.body.status)) {
        patch.status = req.body.status;
      }
      if (
        typeof req.body?.paymentStatus === "string" &&
        allowedPaymentStatuses.has(req.body.paymentStatus)
      ) {
        patch.paymentStatus = req.body.paymentStatus;
      }
      if (typeof req.body?.courierName === "string") {
        patch.courierName = req.body.courierName.trim().slice(0, 100) || null;
      }
      if (typeof req.body?.adminNote === "string") {
        patch.adminNote = req.body.adminNote.trim().slice(0, 400) || null;
      }

      const updatedRows = await db
        .update(orders)
        .set(patch)
        .where(eq(orders.id, orderId))
        .returning();
      let updated = updatedRows[0];

      // Post-payment reward settlement or clawback on cancellation/refund
      if (updated.paymentStatus === "paid" && updated.status !== "cancelled") {
        const rewardRes = await awardOrderCompletionRewards(orderId);
        if (rewardRes.credited) {
          updated = { ...updated, rewardsCredited: true };
        }
      } else if (
        prevOrder.rewardsCredited &&
        (updated.status === "cancelled" || updated.paymentStatus === "refunded")
      ) {
        const clawedRows = await db
          .update(orders)
          .set({ rewardsCredited: false, updatedAt: new Date() })
          .where(and(eq(orders.id, orderId), eq(orders.rewardsCredited, true)))
          .returning({ id: orders.id });

        if (clawedRows.length > 0) {
          const totalCredited =
            Math.max(0, Number(prevOrder.cashbackAwarded || 0)) +
            Math.max(0, Number(prevOrder.pickupBonusAwarded || 0));
          if (totalCredited > 0) {
            await db
              .update(users)
              .set({
                bonusCoins: sql`GREATEST(0, ${users.bonusCoins} - ${totalCredited})`,
                updatedAt: new Date(),
              })
              .where(eq(users.id, prevOrder.userId));
          }
          updated = { ...updated, rewardsCredited: false };
          await logAudit(
            "Admin",
            "order_rewards_clawback",
            "orders",
            orderId,
            `${updated.orderNumber}: -${totalCredited.toLocaleString()} so'm qaytarib olindi (${updated.status}/${updated.paymentStatus})`
          );
        }
      }

      // Send automatic Telegram notification when status changes
      let notified = false;
      if (patch.status && patch.status !== prevOrder.status && isTelegramConfigured()) {
        const custRows = await db
          .select()
          .from(users)
          .where(eq(users.id, prevOrder.userId))
          .limit(1);
        const customer = custRows[0];
        if (customer?.telegramId && customer.notifyOrders) {
          const statusLabels: Record<string, string> = {
            pending: "⏳ Qabul qilindi (kutilmoqda)",
            preparing: "👨‍🍳 Qandolatchilar tayyorlamoqda",
            delivering: "🚚 Kuryer yo'lga chiqdi",
            completed: "✅ Muvaffaqiyatli yetkazildi",
            cancelled: "❌ Bekor qilindi",
          };
          const statusMsg = statusLabels[updated.status] || updated.status;
          const courierText = updated.courierName
            ? `\n🛵 <b>Kuryer:</b> ${updated.courierName}`
            : "";
          const sent = await sendTelegramMessage(
            customer.telegramId,
            `📦 <b>Buyurtma holati yangilandi: ${updated.orderNumber}</b>\n\nHolat: <b>${statusMsg}</b>${courierText}\n📍 Manzil: ${updated.deliveryAddress}`
          );
          notified = Boolean(sent);
        }
      }

      await logAudit(
        "Admin",
        "order_updated",
        "orders",
        orderId,
        `${updated.orderNumber}: status=${updated.status}, payment=${updated.paymentStatus}${notified ? " (TG yuborildi)" : ""}`
      );

      res.json({ order: updated, telegramNotified: notified });
    } catch (error) {
      console.error("Admin order update error:", error);
      res.status(500).json({ error: "Buyurtmani yangilab bo'lmadi." });
    }
  });

  // Admin Official Fiscal PDF Receipt Data
  router.get("/orders/:id/receipt", async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const oRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!oRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const ord = oRows[0];
      const [restRows, custRows] = await Promise.all([
        ord.restaurantId
          ? db.select().from(restaurants).where(eq(restaurants.id, ord.restaurantId)).limit(1)
          : Promise.resolve([]),
        db.select().from(users).where(eq(users.id, ord.userId)).limit(1),
      ]);
      const receipt = buildOfficialReceiptData({
        order: ord,
        restaurant: restRows[0] || null,
        customer: custRows[0] || null,
      });
      res.json({ receipt });
    } catch (error) {
      console.error("Admin order receipt error:", error);
      res.status(500).json({ error: "Chek ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Products & Categories CRUD
  router.get("/products", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [allProducts, allCategories, allRestaurants] = await Promise.all([
        db.select().from(products).orderBy(products.id),
        db.select().from(categories).orderBy(categories.sortOrder, categories.id),
        db
          .select({
            id: restaurants.id,
            name: restaurants.name,
            partnerCategory: restaurants.partnerCategory,
            isActive: restaurants.isActive,
            isVerified: restaurants.isVerified,
          })
          .from(restaurants)
          .orderBy(restaurants.id),
      ]);
      res.json({ products: allProducts, categories: allCategories, restaurants: allRestaurants });
    } catch (error) {
      console.error("Admin products list error:", error);
      res.status(500).json({ error: "Mahsulotlarni yuklab bo'lmadi." });
    }
  });

  router.post("/products", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();

      const name = String(req.body?.name || "").trim().slice(0, 120);
      if (!name) {
        return res.status(400).json({ error: "Mahsulot nomini kiriting." });
      }
      const category = String(req.body?.category || "Tortlar").trim().slice(0, 60);

      let resolvedRest: typeof restaurants.$inferSelect | null = null;
      if (req.body?.restaurantId != null && String(req.body.restaurantId).trim() !== "") {
        const restId = Number(req.body.restaurantId);
        if (!Number.isInteger(restId) || restId <= 0) {
          return res.status(400).json({ error: "Noto'g'ri hamkor restoran ID." });
        }
        const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restId)).limit(1);
        if (!rRows.length) {
          return res.status(404).json({ error: "Tanlangan restoran / pishiriqchi / sex topilmadi." });
        }
        resolvedRest = rRows[0];
      } else if (typeof req.body?.seller === "string" && req.body.seller.trim()) {
        const allRests = await db.select().from(restaurants);
        resolvedRest =
          allRests.find(
            (r) => r.name.trim().toLowerCase() === req.body.seller.trim().toLowerCase()
          ) || null;
      }

      if (!resolvedRest) {
        return res.status(400).json({
          error: "Mahsulotni qaysi Restoran, Pishiriqchi yoki Sexga bog'lash kerakligini tanlang.",
        });
      }

      const partnerPriceCheck = parseStrictInt(req.body?.partnerPrice ?? req.body?.price, {
        min: 1000,
        max: MAX_MONEY_UZS,
        fieldLabel: "Hamkor tannarxi",
      });
      if (!partnerPriceCheck.ok) {
        return res.status(400).json({ error: partnerPriceCheck.error });
      }

      const markupType = normalizeMarkupType(req.body?.markupType);
      const markupCheck = parseStrictInt(req.body?.markupValue ?? 0, {
        min: 0,
        max: markupType === "percent" ? 500 : MAX_MONEY_UZS,
        fieldLabel: markupType === "percent" ? "Ustama foizi (%)" : "Ustama summasi (so'm)",
      });
      if (!markupCheck.ok) {
        return res.status(400).json({ error: markupCheck.error });
      }

      const pricing = computeCustomerPrice({
        partnerPrice: partnerPriceCheck.value,
        markupType,
        markupValue: markupCheck.value,
      });

      const stockCheck = parseStrictInt(req.body?.stock ?? 20, {
        min: 0,
        max: 100_000,
        fieldLabel: "Ombor qoldig'i",
      });
      if (!stockCheck.ok) {
        return res.status(400).json({ error: stockCheck.error });
      }
      const stock = stockCheck.value;

      const rawImageUrl = String(
        req.body?.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg"
      )
        .trim()
        .slice(0, 600);
      const imageUrl = isSafeProductImageRef(rawImageUrl)
        ? rawImageUrl
        : "/src/assets/images/product_cake_birthday_1796101392891.jpg";
      const galleryImages = sanitizeGalleryImages(req.body?.galleryImages, imageUrl);

      const description =
        typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 500) : "";
      const weight = String(req.body?.weight || "1.0 kg").trim().slice(0, 40);
      const prepTime = String(req.body?.prepTime || "40 daqiqa").trim().slice(0, 40);
      const rating = String(req.body?.rating || resolvedRest.rating || "4.9").trim().slice(0, 10);
      const isSpecialOffer = Boolean(req.body?.isSpecialOffer);
      const isDraft = Boolean(req.body?.isDraft);
      const isActive = isDraft ? false : req.body?.isActive !== false;
      const pricingStatus = normalizePricingStatus(req.body?.pricingStatus ?? "approved");
      const targetGender = normalizeTargetGender(req.body?.targetGender);
      const targetRecipients = normalizeTargetRecipients(req.body?.targetRecipients);
      const tags = Array.isArray(req.body?.tags)
        ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
        : ["Halol", "Yangi pishirilgan"];

      const slug = `${slugify(name)}-${resolvedRest.id}-${Date.now().toString().slice(-4)}`;
      const inserted = await db
        .insert(products)
        .values({
          slug,
          name,
          category,
          price: pricing.finalPrice,
          partnerPrice: pricing.partnerPrice,
          markupType: pricing.markupType,
          markupValue: pricing.markupValue,
          pricingStatus,
          rating,
          imageUrl,
          galleryImages,
          seller: resolvedRest.name,
          restaurantId: resolvedRest.id,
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

      await logAudit(
        "Admin",
        "product_created",
        "products",
        inserted[0].id,
        `${name} → ${resolvedRest.name} (tannarx: ${pricing.partnerPrice.toLocaleString()}, mijoz narxi: ${pricing.finalPrice.toLocaleString()}${isDraft ? ", qoralama" : ""})`
      );
      res.json({ product: inserted[0] });
    } catch (error) {
      console.error("Admin create product error:", error);
      res.status(500).json({ error: "Mahsulot yaratib bo'lmadi." });
    }
  });

  // AI Photo + Caption Auto-Fill for Admin Product Creation
  router.post("/products/ai-analyze", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const catRows = await db.select().from(categories).orderBy(categories.sortOrder, categories.id);
      const categoryNames = catRows.map((c) => c.name).filter(Boolean);

      const imageUrl = typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim().slice(0, 800) : null;
      const imageBase64 =
        typeof req.body?.imageBase64 === "string" && req.body.imageBase64.length <= 9_000_000
          ? req.body.imageBase64
          : null;
      const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.trim().slice(0, 60) : null;
      const caption = typeof req.body?.caption === "string" ? req.body.caption.trim().slice(0, 600) : "";

      const analysis = await analyzeProductPhotoOrCaptionWithAi({
        imageUrl,
        imageBase64,
        mimeType,
        caption,
        categoryNames: categoryNames.length > 0 ? categoryNames : undefined,
      });

      res.json({ analysis });
    } catch (error: any) {
      console.error("Admin AI product analyze error:", error);
      res.status(500).json({ error: error?.message || "AI tahlilida xatolik yuz berdi." });
    }
  });

  // AI Studio Background Enhancement for Product Cover Photos
  router.post("/products/ai-polish-photo", async (req: AuthenticatedRequest, res) => {
    try {
      const imageUrl = typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim().slice(0, 800) : null;
      const imageBase64 =
        typeof req.body?.imageBase64 === "string" && req.body.imageBase64.length <= 9_000_000
          ? req.body.imageBase64
          : null;
      const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.trim().slice(0, 60) : null;
      const productNameHint =
        typeof req.body?.productNameHint === "string" ? req.body.productNameHint.trim().slice(0, 120) : null;

      const result = await polishProductPhotoStudio({
        imageUrl,
        imageBase64,
        mimeType,
        productNameHint,
        userId: req.auth?.userId ?? null,
      });

      await logAudit(
        "Admin",
        "product_photo_studio_polished",
        "media_files",
        null,
        `${result.providerUsed} (${result.modelUsed})`
      );

      res.json(result);
    } catch (error: any) {
      console.error("Admin AI studio polish error:", error);
      res.status(400).json({ error: error?.message || "Rasm fonini yaxshilab bo'lmadi." });
    }
  });

  // Parse pasted Telegram/WhatsApp messages or plain multi-line product lists
  router.post("/products/parse-batch-text", async (req, res) => {
    try {
      const rawText = typeof req.body?.rawText === "string" ? req.body.rawText : "";
      if (!rawText.trim()) {
        return res.status(400).json({ error: "Tahlil qilish uchun matn kiriting." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const catRows = await db.select().from(categories).orderBy(categories.sortOrder, categories.id);
      const categoryNames = catRows.map((c) => c.name).filter(Boolean);

      const parsed = await parseBulkTelegramOrCsvText({
        rawText,
        categoryNames: categoryNames.length > 0 ? categoryNames : undefined,
      });
      res.json(parsed);
    } catch (error: any) {
      console.error("Admin parse batch text error:", error);
      res.status(500).json({ error: "Matnni tahlil qilib bo'lmadi." });
    }
  });

  // Bulk Import Products (Multi-Photo, Telegram Text Import, CSV/Excel)
  router.post("/products/bulk-import", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const itemsRaw = Array.isArray(req.body?.items) ? req.body.items : [];
      if (itemsRaw.length === 0) {
        return res.status(400).json({ error: "Import uchun kamida 1 ta mahsulot yuboring." });
      }
      if (itemsRaw.length > 80) {
        return res.status(400).json({ error: "Bir martada maksimal 80 ta mahsulot import qilish mumkin." });
      }

      const defaultRestId =
        req.body?.defaultRestaurantId != null && String(req.body.defaultRestaurantId).trim() !== ""
          ? Number(req.body.defaultRestaurantId)
          : null;
      const defaultMarkupType = normalizeMarkupType(req.body?.defaultMarkupType ?? "none");
      const defaultMarkupValNum = Number(req.body?.defaultMarkupValue ?? 0);
      const defaultIsDraft = Boolean(req.body?.defaultIsDraft);

      const allRests = await db.select().from(restaurants);
      const restById = new Map(allRests.map((r) => [r.id, r]));
      const restByName = new Map(allRests.map((r) => [r.name.trim().toLowerCase(), r]));

      const created: Array<typeof products.$inferSelect> = [];
      const rowErrors: Array<{ index: number; name?: string; error: string }> = [];

      for (let i = 0; i < itemsRaw.length; i++) {
        const row = itemsRaw[i] || {};
        const name = String(row.name || "").trim().slice(0, 120);
        if (!name) {
          rowErrors.push({ index: i, error: `${i + 1}-qator: Mahsulot nomi bo'sh.` });
          continue;
        }

        let resolvedRest =
          row.restaurantId != null && Number.isInteger(Number(row.restaurantId))
            ? restById.get(Number(row.restaurantId)) || null
            : null;
        if (!resolvedRest && typeof row.seller === "string" && row.seller.trim()) {
          resolvedRest = restByName.get(row.seller.trim().toLowerCase()) || null;
        }
        if (!resolvedRest && defaultRestId && Number.isInteger(defaultRestId)) {
          resolvedRest = restById.get(defaultRestId) || null;
        }
        if (!resolvedRest) {
          rowErrors.push({
            index: i,
            name,
            error: `${i + 1}-qator ("${name}"): Hamkor restoran/pishiriqchi tanlanmagan.`,
          });
          continue;
        }

        const rawPriceInput = row.partnerPrice ?? row.price;
        let parsedPartnerPrice: number | null = null;
        if (typeof rawPriceInput === "string" && /[^\d]/.test(rawPriceInput.trim())) {
          parsedPartnerPrice = parseUzbekExplicitPrice(rawPriceInput);
        } else {
          const check = parseStrictInt(rawPriceInput, {
            min: 1000,
            max: MAX_MONEY_UZS,
            fieldLabel: "Tannarx",
          });
          if (check.ok) parsedPartnerPrice = check.value;
        }

        if (!parsedPartnerPrice || parsedPartnerPrice < 1000 || parsedPartnerPrice > MAX_MONEY_UZS) {
          rowErrors.push({
            index: i,
            name,
            error: `${i + 1}-qator ("${name}"): Tannarx noto'g'ri (kamida 1,000 so'm bo'lishi kerak).`,
          });
          continue;
        }

        const mType = normalizeMarkupType(row.markupType ?? defaultMarkupType);
        const mValRaw = row.markupValue !== undefined ? Number(row.markupValue) : defaultMarkupValNum;
        const mValCheck = parseStrictInt(Number.isFinite(mValRaw) ? mValRaw : 0, {
          min: 0,
          max: mType === "percent" ? 500 : MAX_MONEY_UZS,
          fieldLabel: "Ustama",
        });
        const mVal = mValCheck.ok ? mValCheck.value : 0;

        const pricing = computeCustomerPrice({
          partnerPrice: parsedPartnerPrice,
          markupType: mType,
          markupValue: mVal,
        });

        const stockCheck = parseStrictInt(row.stock ?? 20, {
          min: 0,
          max: 100_000,
          fieldLabel: "Ombor",
        });
        const stock = stockCheck.ok ? stockCheck.value : 20;

        const rawImg = String(
          row.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg"
        )
          .trim()
          .slice(0, 600);
        const imageUrl = isSafeProductImageRef(rawImg)
          ? rawImg
          : "/src/assets/images/product_cake_birthday_1796101392891.jpg";
        const galleryImages = sanitizeGalleryImages(row.galleryImages, imageUrl);

        const isDraft = row.isDraft !== undefined ? Boolean(row.isDraft) : defaultIsDraft;
        const isActive = isDraft ? false : row.isActive !== false;
        const category = String(row.category || "Tortlar").trim().slice(0, 60) || "Tortlar";
        const weight = String(row.weight || "1.0 kg").trim().slice(0, 40) || "1.0 kg";
        const prepTime = String(row.prepTime || "45 daqiqa").trim().slice(0, 40) || "45 daqiqa";
        const description =
          typeof row.description === "string" ? row.description.trim().slice(0, 500) : "";
        const tags = Array.isArray(row.tags)
          ? row.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
          : ["Halol", "Yangi pishirilgan"];
        const targetGender = normalizeTargetGender(row.targetGender);
        const targetRecipients = normalizeTargetRecipients(row.targetRecipients);
        const slug = `${slugify(name)}-${resolvedRest.id}-${Date.now().toString().slice(-4)}-${i}`;

        const inserted = await db
          .insert(products)
          .values({
            slug,
            name,
            category,
            price: pricing.finalPrice,
            partnerPrice: pricing.partnerPrice,
            markupType: pricing.markupType,
            markupValue: pricing.markupValue,
            pricingStatus: "approved",
            rating: String(resolvedRest.rating || "4.9").slice(0, 10),
            imageUrl,
            galleryImages,
            seller: resolvedRest.name,
            restaurantId: resolvedRest.id,
            description: description || null,
            weight,
            prepTime,
            tags,
            targetGender,
            targetRecipients,
            stock,
            isActive,
            isDraft,
            isSpecialOffer: Boolean(row.isSpecialOffer),
          })
          .returning();

        if (inserted[0]) created.push(inserted[0]);
      }

      if (created.length === 0) {
        return res.status(400).json({
          error: rowErrors[0]?.error || "Hech qaysi mahsulotni saqlab bo'lmadi.",
          errors: rowErrors,
        });
      }

      await logAudit(
        "Admin",
        "products_bulk_imported",
        "products",
        created[0].id,
        `${created.length} ta mahsulot ommaviy qo'shildi${rowErrors.length ? ` (${rowErrors.length} ta xato)` : ""}`
      );

      res.json({
        createdCount: created.length,
        created,
        errors: rowErrors,
      });
    } catch (error) {
      console.error("Admin bulk import error:", error);
      res.status(500).json({ error: "Ommaviy import qilishda xatolik yuz berdi." });
    }
  });

  router.patch("/products/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const prevRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!prevRows.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      const prevProd = prevRows[0];

      const patch: Record<string, unknown> = {};
      if (typeof req.body?.name === "string" && req.body.name.trim()) {
        patch.name = req.body.name.trim().slice(0, 120);
      }
      if (typeof req.body?.category === "string" && req.body.category.trim()) {
        patch.category = req.body.category.trim().slice(0, 60);
      }

      if (req.body?.restaurantId != null && String(req.body.restaurantId).trim() !== "") {
        const restId = Number(req.body.restaurantId);
        if (!Number.isInteger(restId) || restId <= 0) {
          return res.status(400).json({ error: "Noto'g'ri hamkor restoran ID." });
        }
        const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restId)).limit(1);
        if (!rRows.length) {
          return res.status(404).json({ error: "Tanlangan restoran / pishiriqchi / sex topilmadi." });
        }
        patch.restaurantId = rRows[0].id;
        patch.seller = rRows[0].name;
      } else if (typeof req.body?.seller === "string" && req.body.seller.trim()) {
        patch.seller = req.body.seller.trim().slice(0, 80);
      }

      const hasPricingUpdate =
        req.body?.partnerPrice !== undefined ||
        req.body?.markupType !== undefined ||
        req.body?.markupValue !== undefined ||
        req.body?.price !== undefined;

      if (hasPricingUpdate) {
        const nextPartnerRaw =
          req.body?.partnerPrice !== undefined
            ? req.body.partnerPrice
            : req.body?.price !== undefined && req.body?.markupType === undefined
            ? req.body.price
            : prevProd.partnerPrice ?? prevProd.price;

        const partnerPriceCheck = parseStrictInt(nextPartnerRaw, {
          min: 1000,
          max: MAX_MONEY_UZS,
          fieldLabel: "Hamkor tannarxi",
        });
        if (!partnerPriceCheck.ok) {
          return res.status(400).json({ error: partnerPriceCheck.error });
        }

        const nextMarkupType = normalizeMarkupType(
          req.body?.markupType !== undefined ? req.body.markupType : prevProd.markupType
        );
        const nextMarkupRaw =
          req.body?.markupValue !== undefined
            ? req.body.markupValue
            : nextMarkupType === "none"
            ? 0
            : prevProd.markupValue ?? 0;

        const markupCheck = parseStrictInt(nextMarkupRaw, {
          min: 0,
          max: nextMarkupType === "percent" ? 500 : MAX_MONEY_UZS,
          fieldLabel: nextMarkupType === "percent" ? "Ustama foizi (%)" : "Ustama summasi (so'm)",
        });
        if (!markupCheck.ok) {
          return res.status(400).json({ error: markupCheck.error });
        }

        const computed = computeCustomerPrice({
          partnerPrice: partnerPriceCheck.value,
          markupType: nextMarkupType,
          markupValue: markupCheck.value,
        });

        patch.partnerPrice = computed.partnerPrice;
        patch.markupType = computed.markupType;
        patch.markupValue = computed.markupValue;
        patch.price = computed.finalPrice;
        patch.pricingStatus = normalizePricingStatus(req.body?.pricingStatus ?? "approved");
      } else if (typeof req.body?.pricingStatus === "string") {
        patch.pricingStatus = normalizePricingStatus(req.body.pricingStatus);
      }

      let resolvedPrimaryImg = prevProd.imageUrl;
      if (typeof req.body?.imageUrl === "string" && isSafeProductImageRef(req.body.imageUrl)) {
        resolvedPrimaryImg = req.body.imageUrl.trim().slice(0, 600);
        patch.imageUrl = resolvedPrimaryImg;
      }
      if (Array.isArray(req.body?.galleryImages)) {
        patch.galleryImages = sanitizeGalleryImages(req.body.galleryImages, resolvedPrimaryImg);
      }
      if (typeof req.body?.description === "string") {
        patch.description = req.body.description.trim().slice(0, 500) || null;
      }
      if (typeof req.body?.weight === "string" && req.body.weight.trim()) {
        patch.weight = req.body.weight.trim().slice(0, 40);
      }
      if (typeof req.body?.prepTime === "string" && req.body.prepTime.trim()) {
        patch.prepTime = req.body.prepTime.trim().slice(0, 40);
      }
      if (typeof req.body?.rating === "string" && req.body.rating.trim()) {
        patch.rating = req.body.rating.trim().slice(0, 10);
      }
      if (req.body?.stock !== undefined) {
        const stockCheck = parseStrictInt(req.body.stock, {
          min: 0,
          max: 100_000,
          fieldLabel: "Ombor qoldig'i",
        });
        if (!stockCheck.ok) {
          return res.status(400).json({ error: stockCheck.error });
        }
        patch.stock = stockCheck.value;
      }
      if (typeof req.body?.isDraft === "boolean") {
        patch.isDraft = req.body.isDraft;
        if (req.body.isDraft) {
          patch.isActive = false;
        } else if (typeof req.body?.isActive === "boolean") {
          patch.isActive = req.body.isActive;
        }
      } else if (typeof req.body?.isActive === "boolean") {
        patch.isActive = prevProd.isDraft ? false : req.body.isActive;
      }
      if (typeof req.body?.isSpecialOffer === "boolean") {
        patch.isSpecialOffer = req.body.isSpecialOffer;
      }
      if (Array.isArray(req.body?.tags)) {
        patch.tags = req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6);
      }
      if (typeof req.body?.targetGender === "string") {
        patch.targetGender = normalizeTargetGender(req.body.targetGender);
      }
      if (Array.isArray(req.body?.targetRecipients)) {
        patch.targetRecipients = normalizeTargetRecipients(req.body.targetRecipients);
      }

      if (Object.keys(patch).length === 0) {
        return res.json({ product: prevProd });
      }

      const updated = await db.update(products).set(patch).where(eq(products.id, id)).returning();
      if (!updated.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      const priceDiff =
        typeof patch.price === "number" && patch.price !== prevProd.price
          ? ` (narx: ${Number(prevProd.price).toLocaleString()} -> ${patch.price.toLocaleString()} so'm)`
          : "";
      await logAudit("Admin", "product_updated", "products", id, `${updated[0].name}${priceDiff}`);
      res.json({ product: updated[0] });
    } catch (error) {
      console.error("Admin update product error:", error);
      res.status(500).json({ error: "Mahsulotni yangilab bo'lmadi." });
    }
  });

  router.delete("/products/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(cartItems).where(eq(cartItems.productId, id));
      const deleted = await db.delete(products).where(eq(products.id, id)).returning();
      if (!deleted.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      await logAudit("Admin", "product_deleted", "products", id, deleted[0].name);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Admin delete product error:", error);
      res.status(500).json({ error: "Mahsulotni o'chirib bo'lmadi." });
    }
  });

  // Categories CRUD
  router.get("/categories", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(categories).orderBy(categories.sortOrder, categories.id);
      res.json({ categories: rows });
    } catch (error) {
      console.error("Categories fetch error:", error);
      res.status(500).json({ error: "Kategoriyalarni yuklab bo'lmadi." });
    }
  });

  router.post("/categories", async (req, res) => {
    try {
      const name = String(req.body?.name || "").trim().slice(0, 60);
      if (!name) return res.status(400).json({ error: "Kategoriya nomini kiriting." });
      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(categories)
        .values({
          slug: `${slugify(name)}-${Date.now().toString().slice(-3)}`,
          name,
          description: typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 200) : null,
          sortOrder: Number(req.body?.sortOrder || 0),
          isActive: req.body?.isActive !== false,
        })
        .returning();
      await logAudit("Admin", "category_created", "categories", inserted[0].id, name);
      res.json({ category: inserted[0] });
    } catch (error) {
      console.error("Category create error:", error);
      res.status(500).json({ error: "Kategoriya yaratib bo'lmadi." });
    }
  });

  router.delete("/categories/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(categories).where(eq(categories.id, id));
      await logAudit("Admin", "category_deleted", "categories", id);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Category delete error:", error);
      res.status(500).json({ error: "Kategoriyani o'chirib bo'lmadi." });
    }
  });

  // Customers CRM (strict role isolation & sensitive field stripping)
  router.get("/customers", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [allUsers, allOrders] = await Promise.all([
        db.select().from(users).orderBy(desc(users.createdAt)),
        db.select().from(orders),
      ]);

      const orderStats = new Map<number, { count: number; totalSpent: number }>();
      allOrders.forEach((o) => {
        if (o.status === "cancelled") return;
        const prev = orderStats.get(o.userId) || { count: 0, totalSpent: 0 };
        prev.count += 1;
        prev.totalSpent += Number(o.totalAmount || 0);
        orderStats.set(o.userId, prev);
      });

      const authSummary = {
        total: allUsers.length,
        both: 0,
        wentric: 0,
        telegram: 0,
        staff: 0,
        guest: 0,
      };

      const enriched = allUsers.map((u) => {
        const { totpSecret: _totp, authCode: _auth, staffPasswordHash: _pw, ...safeUser } = u;
        const stats = orderStats.get(u.id) || { count: 0, totalSpent: 0 };
        const hasWentric = Boolean(u.wentricId);
        const hasTelegram = Boolean(u.telegramId);
        const hasStaff = Boolean(u.staffUsername);
        const authType: "both" | "wentric" | "telegram" | "staff" | "guest" =
          hasWentric && hasTelegram
            ? "both"
            : hasWentric
            ? "wentric"
            : hasTelegram
            ? "telegram"
            : hasStaff
            ? "staff"
            : "guest";
        authSummary[authType] += 1;
        return {
          ...safeUser,
          authType,
          ordersCount: stats.count,
          totalSpent: stats.totalSpent,
        };
      });

      res.json({ customers: enriched, authSummary });
    } catch (error) {
      console.error("Admin customers error:", error);
      res.status(500).json({ error: "Mijozlarni yuklab bo'lmadi." });
    }
  });

  router.get("/customers/:id/orders", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mijoz ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const customerOrders = await db
        .select()
        .from(orders)
        .where(eq(orders.userId, id))
        .orderBy(desc(orders.createdAt))
        .limit(30);
      res.json({ orders: customerOrders });
    } catch (error) {
      console.error("Customer orders fetch error:", error);
      res.status(500).json({ error: "Mijoz buyurtmalarini yuklab bo'lmadi." });
    }
  });

  router.post("/customers/:id/request-location-bot", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mijoz ID." });
      }
      if (!isTelegramConfigured()) {
        return res.status(400).json({ error: "Telegram bot sozlanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Mijoz topilmadi." });
      }
      const cust = rows[0];
      if (!cust.telegramId) {
        return res.status(400).json({ error: "Bu mijozning Telegram ID hisobi ulanmagan." });
      }
      const orderIdRaw = Number(req.body?.orderId || 0);
      await promptCustomerLocationFromBot({
        chatId: cust.telegramId,
        user: cust,
        tgId: cust.telegramId,
        applyToOrderId: Number.isInteger(orderIdRaw) && orderIdRaw > 0 ? orderIdRaw : null,
      });
      await logAudit(
        req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        "admin_requested_customer_location_bot",
        "users",
        cust.id,
        orderIdRaw > 0 ? `Buyurtma #${orderIdRaw} uchun Telegram lokatsiya so'raldi` : "Mijozdan Telegram lokatsiya so'raldi"
      );
      res.json({
        ok: true,
        message: "Mijozga Telegram bot orqali lokatsiya yuborish so'rovi yuborildi!",
      });
    } catch (error: any) {
      console.error("Request customer location error:", error);
      res.status(500).json({ error: error?.message || "Botga so'rov yuborib bo'lmadi." });
    }
  });

  router.post("/orders/:id/request-location-bot", async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      if (!isTelegramConfigured()) {
        return res.status(400).json({ error: "Telegram bot sozlanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const oRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!oRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const ord = oRows[0];
      const uRows = await db.select().from(users).where(eq(users.id, ord.userId)).limit(1);
      const cust = uRows[0];
      if (!cust?.telegramId) {
        return res.status(400).json({ error: "Buyurtma egasi Telegram botga ulanmagan." });
      }
      await promptCustomerLocationFromBot({
        chatId: cust.telegramId,
        user: cust,
        tgId: cust.telegramId,
        applyToOrderId: ord.id,
      });
      await logAudit(
        req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        "admin_requested_order_location_bot",
        "orders",
        ord.id,
        `${ord.orderNumber}: mijozdan Telegram lokatsiya so'raldi`
      );
      res.json({
        ok: true,
        message: `${ord.orderNumber} buyurtmasi bo'yicha mijozga bot orqali lokatsiya so'rovi yuborildi!`,
      });
    } catch (error: any) {
      console.error("Request order location error:", error);
      res.status(500).json({ error: error?.message || "Botga so'rov yuborib bo'lmadi." });
    }
  });

  router.patch("/customers/:id", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mijoz ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const targetRows = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!targetRows.length) {
        return res.status(404).json({ error: "Mijoz topilmadi." });
      }
      const target = targetRows[0];
      const callerIsMaster = Boolean(
        req.auth?.isMasterAdmin || isEnvAdminTelegramId(req.auth?.telegramId)
      );

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (req.body?.bonusCoins !== undefined) {
        const bonusCheck = parseStrictInt(req.body.bonusCoins, {
          min: 0,
          max: MAX_BONUS_COINS_UZS,
          fieldLabel: "Bonus tangalar",
        });
        if (!bonusCheck.ok) {
          return res.status(400).json({ error: bonusCheck.error });
        }
        patch.bonusCoins = bonusCheck.value;
      }
      if (
        typeof req.body?.role === "string" &&
        ["customer", "admin", "manager", "marketer", "courier"].includes(req.body.role)
      ) {
        const nextRole = req.body.role;
        // Strict Role Hierarchy:
        // 1) Admins can NEVER be demoted to normal users/lower roles
        if ((target.role === "admin" || target.isMasterAdmin) && nextRole !== "admin") {
          return res.status(403).json({
            error: "Administrator maqomini oddiy foydalanuvchiga tushirish taqiqlangan.",
          });
        }
        // 2) Only Master Admin can promote someone to admin
        if (nextRole === "admin" && target.role !== "admin" && !callerIsMaster) {
          return res.status(403).json({
            error: "Faqat Master Admin boshqa foydalanuvchini Admin qila oladi.",
          });
        }
        patch.role = nextRole;
      }
      if (typeof req.body?.isBlocked === "boolean") {
        if ((target.isMasterAdmin || isEnvAdminTelegramId(target.telegramId)) && req.body.isBlocked) {
          return res.status(403).json({ error: "Master Admin hisobini bloklab bo'lmaydi." });
        }
        patch.isBlocked = req.body.isBlocked;
      }
      if (typeof req.body?.notes === "string") {
        patch.notes = req.body.notes.trim().slice(0, 400) || null;
      }

      const updated = await db.update(users).set(patch).where(eq(users.id, id)).returning();
      const { totpSecret: _totp, authCode: _auth, staffPasswordHash: _pw, ...safeUpdated } = updated[0];
      const bonusDiff =
        typeof patch.bonusCoins === "number" && patch.bonusCoins !== target.bonusCoins
          ? ` (bonus: ${Number(target.bonusCoins).toLocaleString()} -> ${patch.bonusCoins.toLocaleString()} so'm)`
          : "";
      await logAudit("Admin", "customer_updated", "users", id, `${updated[0].firstName}${bonusDiff}`);
      res.json({ customer: safeUpdated });
    } catch (error) {
      console.error("Admin customer update error:", error);
      res.status(500).json({ error: "Mijozni yangilab bo'lmadi." });
    }
  });

  // Master-Admin-only explicit promotion to Admin
  router.post("/customers/:id/promote", async (req: AuthenticatedRequest, res) => {
    try {
      const callerIsMaster = Boolean(
        req.auth?.isMasterAdmin || isEnvAdminTelegramId(req.auth?.telegramId)
      );
      if (!callerIsMaster) {
        return res.status(403).json({
          error: "Faqat Master Admin foydalanuvchini Admin lavozimiga tayinlay oladi.",
        });
      }
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mijoz ID." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const updated = await db
        .update(users)
        .set({ role: "admin", isBlocked: false, updatedAt: new Date() })
        .where(eq(users.id, id))
        .returning();
      if (!updated.length) {
        return res.status(404).json({ error: "Foydalanuvchi topilmadi." });
      }
      const { totpSecret: _totp, authCode: _auth, staffPasswordHash: _pw, ...safeUpdated } = updated[0];
      const fp = getClientSecurityFingerprint(req);
      await logAudit("Master Admin", "customer_promoted_admin", "users", id, safeUpdated.firstName, fp.ip, true);
      res.json({ customer: safeUpdated });
    } catch (error) {
      console.error("Promote admin error:", error);
      res.status(500).json({ error: "Foydalanuvchini admin qilib bo'lmadi." });
    }
  });

  // AI Cakes Studio & Quote Applications Management
  router.get("/ai-cakes", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [rows, allUsers, allRestaurants] = await Promise.all([
        db.select().from(aiCakes).orderBy(desc(aiCakes.createdAt)),
        db.select().from(users),
        db.select().from(restaurants).orderBy(restaurants.id),
      ]);
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const restMap = new Map(allRestaurants.map((r) => [r.id, r]));
      const enriched = rows.map((c) => {
        const creator = c.userId ? userMap.get(c.userId) : undefined;
        const matchedRest = c.matchedRestaurantId ? restMap.get(c.matchedRestaurantId) : undefined;
        return {
          ...c,
          creatorName: creator?.firstName || "Mehmon",
          creatorPhone: creator?.phone || null,
          creatorTelegramId: creator?.telegramId || null,
          matchedRestaurantName: matchedRest?.name || null,
        };
      });
      res.json({ aiCakes: enriched, restaurants: allRestaurants });
    } catch (error) {
      console.error("Admin AI cakes error:", error);
      res.status(500).json({ error: "AI tortlarni yuklab bo'lmadi." });
    }
  });

  // Restaurant Owner / Admin sets authoritative price quote or rejects AI cake application
  router.post("/ai-cakes/:id/quote", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz AI tort ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(aiCakes).where(eq(aiCakes.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "AI tort arizasi topilmadi." });
      }
      const cake = rows[0];
      if (cake.quoteStatus === "ordered") {
        return res.status(409).json({
          error: "Bu AI tort allaqachon buyurtma qilingan, narxini o'zgartirib bo'lmaydi.",
        });
      }
      const action = req.body?.action === "reject" ? "reject" : "quote";
      const nextRestaurantId = req.body?.matchedRestaurantId
        ? Number(req.body.matchedRestaurantId)
        : cake.matchedRestaurantId;

      if (action === "reject") {
        const ownerNote =
          typeof req.body?.ownerNote === "string" && req.body.ownerNote.trim()
            ? req.body.ownerNote.trim().slice(0, 260)
            : "Hozircha bu dizaynni qabul qila olmaymiz.";
        const updated = await db
          .update(aiCakes)
          .set({
            matchedRestaurantId: nextRestaurantId || null,
            quoteStatus: "rejected",
            status: "rejected",
            ownerNote,
          })
          .where(eq(aiCakes.id, id))
          .returning();
        await logAudit("Admin", "ai_cake_quote_rejected", "ai_cakes", id, ownerNote);
        return res.json({ aiCake: updated[0] });
      }

      const quotePriceCheck = parseStrictInt(req.body?.quotedPrice, {
        min: 50000,
        max: MAX_MONEY_UZS,
        fieldLabel: "Yakuniy narx",
      });
      if (!quotePriceCheck.ok) {
        return res.status(400).json({ error: quotePriceCheck.error });
      }
      const quotedPrice = quotePriceCheck.value;
      const ownerPrepTime =
        typeof req.body?.ownerPrepTime === "string" && req.body.ownerPrepTime.trim()
          ? req.body.ownerPrepTime.trim().slice(0, 60)
          : "3–4 soat";
      const ownerNote =
        typeof req.body?.ownerNote === "string" ? req.body.ownerNote.trim().slice(0, 260) || null : null;

      const updated = await db
        .update(aiCakes)
        .set({
          matchedRestaurantId: nextRestaurantId || null,
          ownerQuotedPrice: quotedPrice,
          price: quotedPrice,
          ownerPrepTime,
          ownerNote,
          quoteStatus: "quoted",
          status: "quoted",
          quotedAt: new Date(),
        })
        .where(eq(aiCakes.id, id))
        .returning();

      let matchedRestName: string | null = null;
      if (nextRestaurantId) {
        const rRows = await db.select().from(restaurants).where(eq(restaurants.id, nextRestaurantId)).limit(1);
        matchedRestName = rRows[0]?.name || null;
      }

      // Notify customer on Telegram with photo & direct Add-to-Cart button
      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const publicOrigin = resolvePublicHttpsOrigin(host, proto);

      await notifyCustomerAiCakeQuoted({
        cake,
        quotedPrice,
        ownerPrepTime,
        ownerNote,
        restaurantName: matchedRestName,
        publicOrigin,
      });

      await logAudit(
        "Admin",
        "ai_cake_quoted",
        "ai_cakes",
        id,
        `${quotedPrice.toLocaleString()} so'm (${matchedRestName || "Admin"})`
      );
      res.json({ aiCake: { ...updated[0], matchedRestaurantName: matchedRestName } });
    } catch (error) {
      console.error("Quote AI cake error:", error);
      res.status(500).json({ error: "AI tortga narx qo'yib bo'lmadi." });
    }
  });

  // Partner Bakeries / Restaurants CRUD + Login Credentials + Brand/Logo Verification
  const RESERVED_SLUGS = new Set([
    "admin",
    "api",
    "assets",
    "src",
    "public",
    "partner",
    "favicon",
    "robots",
    "sitemap",
  ]);

  function normalizeRestaurantSlug(raw: string, fallbackName: string): string {
    const cleaned = (raw || fallbackName)
      .toLowerCase()
      .replace(/['’`]/g, "")
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^[_-]+|[_-]+$/g, "")
      .slice(0, 50);
    if (!cleaned || RESERVED_SLUGS.has(cleaned)) {
      return `rest_${Date.now().toString().slice(-5)}`;
    }
    return cleaned;
  }

  async function resolveRestaurantTelegramOwner(
    db: ReturnType<typeof getDb>,
    body: any
  ): Promise<
    | {
        ok: true;
        apply: boolean;
        ownerUserId: number | null;
        ownerTelegramId: string | null;
        partnerTelegramUsername: string | null;
      }
    | { ok: false; error: string }
  > {
    if (body?.unlinkTelegram === true) {
      return {
        ok: true,
        apply: true,
        ownerUserId: null,
        ownerTelegramId: null,
        partnerTelegramUsername: null,
      };
    }

    const hasAnyField =
      body?.ownerUserId !== undefined ||
      body?.ownerTelegramId !== undefined ||
      body?.partnerTelegramUsername !== undefined;
    if (!hasAnyField) {
      return {
        ok: true,
        apply: false,
        ownerUserId: null,
        ownerTelegramId: null,
        partnerTelegramUsername: null,
      };
    }

    const rawUserId = body?.ownerUserId ? Number(body.ownerUserId) : null;
    const cleanTgId =
      typeof body?.ownerTelegramId === "string"
        ? body.ownerTelegramId.trim().replace(/[^0-9-]/g, "").slice(0, 32)
        : "";
    const cleanUsername =
      typeof body?.partnerTelegramUsername === "string"
        ? body.partnerTelegramUsername
            .trim()
            .replace(/^@/, "")
            .replace(/[^a-zA-Z0-9_]/g, "")
            .slice(0, 64)
        : "";

    if (rawUserId && Number.isInteger(rawUserId) && rawUserId > 0) {
      const uRows = await db.select().from(users).where(eq(users.id, rawUserId)).limit(1);
      if (!uRows.length) {
        return { ok: false, error: "Tanlangan foydalanuvchi topilmadi." };
      }
      const u = uRows[0];
      if (!u.telegramId) {
        return {
          ok: false,
          error: "Tanlangan foydalanuvchi hali Telegram hisobini bog'lamagan.",
        };
      }
      return {
        ok: true,
        apply: true,
        ownerUserId: u.id,
        ownerTelegramId: u.telegramId,
        partnerTelegramUsername: u.telegramUsername || cleanUsername || null,
      };
    }

    if (cleanTgId) {
      if (!/^-?\d{5,20}$/.test(cleanTgId)) {
        return { ok: false, error: "Telegram ID raqamlardan iborat bo'lishi kerak." };
      }
      const uRows = await db.select().from(users).where(eq(users.telegramId, cleanTgId)).limit(1);
      const u = uRows[0];
      return {
        ok: true,
        apply: true,
        ownerUserId: u ? u.id : null,
        ownerTelegramId: cleanTgId,
        partnerTelegramUsername: u?.telegramUsername || cleanUsername || null,
      };
    }

    if (cleanUsername) {
      const allUsers = await db.select().from(users);
      const matched = allUsers.find(
        (u) =>
          !u.isBlocked &&
          u.telegramId &&
          (u.telegramUsername || "").trim().toLowerCase() === cleanUsername.toLowerCase()
      );
      if (!matched || !matched.telegramId) {
        return {
          ok: false,
          error: `@${cleanUsername} foydalanuvchisi topilmadi. Avval foydalanuvchi Telegram botga /start yuborsin yoki raqamli Telegram ID kiriting.`,
        };
      }
      return {
        ok: true,
        apply: true,
        ownerUserId: matched.id,
        ownerTelegramId: matched.telegramId,
        partnerTelegramUsername: matched.telegramUsername || cleanUsername,
      };
    }

    return {
      ok: true,
      apply: true,
      ownerUserId: null,
      ownerTelegramId: null,
      partnerTelegramUsername: null,
    };
  }

  router.get("/restaurants", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [rows, userRows] = await Promise.all([
        db.select().from(restaurants).orderBy(desc(restaurants.brandSubmittedAt), restaurants.id),
        db.select().from(users).orderBy(desc(users.createdAt)),
      ]);
      const telegramUsers = userRows
        .filter((u) => !u.isBlocked && Boolean(u.telegramId))
        .map((u) => ({
          id: u.id,
          firstName: u.firstName,
          lastName: u.lastName,
          telegramId: u.telegramId,
          telegramUsername: u.telegramUsername,
          phone: u.phone,
          role: u.role,
        }));
      res.json({
        restaurants: rows.map(sanitizeRestaurant),
        telegramUsers,
        dnsConfig: resolveServerDnsTargets(),
      });
    } catch (error) {
      console.error("Admin restaurants error:", error);
      res.status(500).json({ error: "Restoranlarni yuklab bo'lmadi." });
    }
  });

  router.post("/restaurants", async (req, res) => {
    try {
      const name = String(req.body?.name || "").trim().slice(0, 100);
      const description = String(req.body?.description || "").trim().slice(0, 300) || null;
      const address = String(req.body?.address || "Toshkent sh.").trim().slice(0, 200);
      const phone = typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 40) || null : null;
      const ownerTelegramId =
        typeof req.body?.ownerTelegramId === "string"
          ? req.body.ownerTelegramId.trim().replace(/[^0-9-]/g, "").slice(0, 32) || null
          : null;
      const ownerUserId = req.body?.ownerUserId ? Number(req.body.ownerUserId) : null;
      const specialties = Array.isArray(req.body?.specialties)
        ? req.body.specialties.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 12)
        : [];
      const rating = String(req.body?.rating || "4.9").slice(0, 10);
      const prepCapacity = Math.max(1, Math.min(200, Math.round(Number(req.body?.prepCapacity || 10))));
      const rawSlug = typeof req.body?.slug === "string" ? req.body.slug.trim() : "";
      const slug = normalizeRestaurantSlug(rawSlug, name);

      const loginUsername =
        typeof req.body?.loginUsername === "string" && req.body.loginUsername.trim()
          ? req.body.loginUsername.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 50)
          : null;
      const rawPassword = typeof req.body?.loginPassword === "string" ? req.body.loginPassword : "";
      if (loginUsername && loginUsername.length < 3) {
        return res.status(400).json({ error: "Login kamida 3 ta belgidan iborat bo'lishi kerak." });
      }
      if (loginUsername && rawPassword.length < 4) {
        return res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak." });
      }
      if (!name) {
        return res.status(400).json({ error: "Restoran nomini kiriting." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const tgResolved = await resolveRestaurantTelegramOwner(db, req.body);
      if (!tgResolved.ok) {
        return res.status(400).json({ error: tgResolved.error });
      }

      const domainCheck = validateCustomDomainInput(req.body?.customDomain);
      if (!domainCheck.ok) {
        return res.status(400).json({ error: domainCheck.error });
      }
      const nextCustomDomain = domainCheck.domain;
      const customDomainTargetMode = normalizeCustomDomainTargetMode(
        req.body?.customDomainTargetMode
      );

      const existingAll = await db.select().from(restaurants);
      if (existingAll.some((r) => r.slug.toLowerCase() === slug)) {
        return res.status(409).json({ error: `/${slug} havolasi allaqachon band. Boshqa nom tanlang.` });
      }
      if (loginUsername && existingAll.some((r) => (r.loginUsername || "").toLowerCase() === loginUsername)) {
        return res.status(409).json({ error: `"${loginUsername}" logini allaqachon band.` });
      }
      if (
        nextCustomDomain &&
        existingAll.some((r) => (r.customDomain || "").toLowerCase() === nextCustomDomain)
      ) {
        return res.status(409).json({
          error: `"${nextCustomDomain}" domeni boshqa hamkor kabinetiga biriktirilgan.`,
        });
      }

      const ownerName =
        typeof req.body?.ownerName === "string" && req.body.ownerName.trim()
          ? req.body.ownerName.trim().slice(0, 120)
          : null;
      const ownerPhone =
        typeof req.body?.ownerPhone === "string" && req.body.ownerPhone.trim()
          ? encryptField(req.body.ownerPhone.trim().slice(0, 40))
          : null;
      const legalName =
        typeof req.body?.legalName === "string" && req.body.legalName.trim()
          ? encryptField(req.body.legalName.trim().slice(0, 180))
          : null;
      const stirInnRaw = typeof req.body?.stirInn === "string" ? req.body.stirInn.replace(/\D/g, "").slice(0, 14) : "";
      const stirInn = stirInnRaw ? encryptField(stirInnRaw) : null;
      const mfoRaw = typeof req.body?.mfo === "string" ? req.body.mfo.replace(/\D/g, "").slice(0, 5) : "";
      const mfo = mfoRaw ? encryptField(mfoRaw) : null;
      const bankAccountRaw = typeof req.body?.bankAccount === "string" ? req.body.bankAccount.replace(/\s+/g, "").slice(0, 34) : "";
      const bankAccount = bankAccountRaw ? encryptField(bankAccountRaw) : null;
      const fiscalTerminalId =
        typeof req.body?.fiscalTerminalId === "string" && req.body.fiscalTerminalId.trim()
          ? encryptField(req.body.fiscalTerminalId.trim().slice(0, 60))
          : null;
      const vatRate = [0, 12, 15].includes(Number(req.body?.vatRate)) ? Number(req.body.vatRate) : 0;
      const partnerCategory = ["Pishiriqchi", "Restoran", "Sexchi"].includes(req.body?.partnerCategory)
        ? String(req.body.partnerCategory)
        : "Restoran";

      const latRaw = req.body?.latitude != null && req.body?.latitude !== "" ? Number(req.body.latitude) : null;
      const lonRaw = req.body?.longitude != null && req.body?.longitude !== "" ? Number(req.body.longitude) : null;
      const hasValidCoords =
        latRaw !== null &&
        lonRaw !== null &&
        Number.isFinite(latRaw) &&
        Number.isFinite(lonRaw) &&
        latRaw >= -90 &&
        latRaw <= 90 &&
        lonRaw >= -180 &&
        lonRaw <= 180;
      const pickupAddressNote =
        typeof req.body?.pickupAddressNote === "string"
          ? req.body.pickupAddressNote.trim().slice(0, 200) || null
          : null;

      const created = await db
        .insert(restaurants)
        .values({
          slug,
          name,
          partnerCategory,
          description,
          address,
          pickupAddressNote,
          latitude: hasValidCoords ? latRaw : null,
          longitude: hasValidCoords ? lonRaw : null,
          locationUpdatedAt: hasValidCoords ? new Date() : null,
          phone,
          specialties,
          ownerName,
          ownerPhone,
          legalName,
          stirInn,
          mfo,
          bankAccount,
          fiscalTerminalId,
          vatRate,
          ownerTelegramId: tgResolved.apply ? tgResolved.ownerTelegramId : ownerTelegramId,
          partnerTelegramUsername: tgResolved.apply ? tgResolved.partnerTelegramUsername : null,
          ownerUserId: tgResolved.apply
            ? tgResolved.ownerUserId
            : ownerUserId && Number.isInteger(ownerUserId)
            ? ownerUserId
            : null,
          loginUsername,
          loginPasswordHash: rawPassword ? hashPassword(rawPassword) : null,
          isVerified: Boolean(req.body?.isVerified),
          acceptsCustomAiCakes: Boolean(req.body?.acceptsCustomAiCakes),
          rating,
          prepCapacity,
          customDomain: nextCustomDomain,
          customDomainTargetMode,
          customDomainStatus: nextCustomDomain ? "pending" : "none",
          customDomainVerificationToken: nextCustomDomain ? generateDomainVerificationToken() : null,
          isActive: req.body?.isActive !== false,
        })
        .returning();

      let telegramNotified = false;
      const linkedTgId = created[0]?.ownerTelegramId;
      if (linkedTgId && req.body?.notifyTelegramOnLink !== false && isTelegramConfigured()) {
        const host = req.get("x-forwarded-host") || req.get("host");
        const proto = req.get("x-forwarded-proto") || req.protocol;
        const origin = resolvePublicHttpsOrigin(host, proto);
        const sentRes = await sendPartnerAccessCardToTelegram({
          chatId: linkedTgId,
          restaurant: created[0],
          tgId: linkedTgId,
          publicOrigin: origin,
          linkedByAdmin: true,
        }).catch(() => ({ sent: false }));
        telegramNotified = sentRes.sent;
      }

      await logAudit(
        "Admin",
        "restaurant_created",
        "restaurants",
        created[0].id,
        `${name} (/${slug}${loginUsername ? `, login: ${loginUsername}` : ""}${linkedTgId ? `, tg: ${linkedTgId}` : ""})`
      );
      res.json({ restaurant: sanitizeRestaurant(created[0]), telegramNotified });
    } catch (error) {
      console.error("Create restaurant error:", error);
      res.status(500).json({ error: "Restoran qo'shib bo'lmadi." });
    }
  });

  router.patch("/restaurants/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();

      const existingAll = await db.select().from(restaurants);
      const current = existingAll.find((r) => r.id === id);
      if (!current) return res.status(404).json({ error: "Restoran topilmadi." });

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.name === "string" && req.body.name.trim()) {
        patch.name = req.body.name.trim().slice(0, 100);
      }
      if (typeof req.body?.slug === "string" && req.body.slug.trim()) {
        const nextSlug = normalizeRestaurantSlug(req.body.slug.trim(), current.name);
        if (existingAll.some((r) => r.id !== id && r.slug.toLowerCase() === nextSlug)) {
          return res.status(409).json({ error: `/${nextSlug} havolasi allaqachon band.` });
        }
        patch.slug = nextSlug;
      }
      if (typeof req.body?.description === "string") {
        patch.description = req.body.description.trim().slice(0, 300) || null;
      }
      if (typeof req.body?.address === "string" && req.body.address.trim()) {
        patch.address = req.body.address.trim().slice(0, 200);
      }
      if (typeof req.body?.phone === "string") {
        patch.phone = req.body.phone.trim().slice(0, 40) || null;
      }
      const tgResolved = await resolveRestaurantTelegramOwner(db, req.body);
      if (!tgResolved.ok) {
        return res.status(400).json({ error: tgResolved.error });
      }
      if (tgResolved.apply) {
        patch.ownerTelegramId = tgResolved.ownerTelegramId;
        patch.partnerTelegramUsername = tgResolved.partnerTelegramUsername;
        patch.ownerUserId = tgResolved.ownerUserId;
      }
      if (typeof req.body?.loginUsername === "string") {
        const cleanedLogin = req.body.loginUsername.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 50);
        if (cleanedLogin && cleanedLogin.length < 3) {
          return res.status(400).json({ error: "Login kamida 3 ta belgidan iborat bo'lishi kerak." });
        }
        if (
          cleanedLogin &&
          existingAll.some((r) => r.id !== id && (r.loginUsername || "").toLowerCase() === cleanedLogin)
        ) {
          return res.status(409).json({ error: `"${cleanedLogin}" logini allaqachon band.` });
        }
        patch.loginUsername = cleanedLogin || null;
      }
      if (typeof req.body?.loginPassword === "string" && req.body.loginPassword.trim()) {
        if (req.body.loginPassword.length < 4) {
          return res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak." });
        }
        patch.loginPasswordHash = hashPassword(req.body.loginPassword);
      }
      if (Array.isArray(req.body?.specialties)) {
        patch.specialties = req.body.specialties.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 12);
      }
      if (req.body?.prepCapacity != null) {
        patch.prepCapacity = Math.max(1, Math.min(200, Math.round(Number(req.body.prepCapacity))));
      }
      if (typeof req.body?.isVerified === "boolean") {
        patch.isVerified = req.body.isVerified;
      }
      if (typeof req.body?.isActive === "boolean") {
        patch.isActive = req.body.isActive;
      }
      if (typeof req.body?.ownerName === "string") {
        patch.ownerName = req.body.ownerName.trim().slice(0, 120) || null;
      }
      if (typeof req.body?.ownerPhone === "string") {
        const clean = req.body.ownerPhone.trim().slice(0, 40);
        patch.ownerPhone = clean ? encryptField(clean) : null;
      }
      if (typeof req.body?.legalName === "string") {
        const clean = req.body.legalName.trim().slice(0, 180);
        patch.legalName = clean ? encryptField(clean) : null;
      }
      if (typeof req.body?.stirInn === "string") {
        const clean = req.body.stirInn.replace(/\D/g, "").slice(0, 14);
        patch.stirInn = clean ? encryptField(clean) : null;
      }
      if (typeof req.body?.mfo === "string") {
        const clean = req.body.mfo.replace(/\D/g, "").slice(0, 5);
        patch.mfo = clean ? encryptField(clean) : null;
      }
      if (typeof req.body?.bankAccount === "string") {
        const clean = req.body.bankAccount.replace(/\s+/g, "").slice(0, 34);
        patch.bankAccount = clean ? encryptField(clean) : null;
      }
      if (typeof req.body?.fiscalTerminalId === "string") {
        const clean = req.body.fiscalTerminalId.trim().slice(0, 60);
        patch.fiscalTerminalId = clean ? encryptField(clean) : null;
      }
      if (req.body?.vatRate != null && [0, 12, 15].includes(Number(req.body.vatRate))) {
        patch.vatRate = Number(req.body.vatRate);
      }
      if (["Pishiriqchi", "Restoran", "Sexchi"].includes(req.body?.partnerCategory)) {
        patch.partnerCategory = String(req.body.partnerCategory);
      }
      if (typeof req.body?.acceptsCustomAiCakes === "boolean") {
        patch.acceptsCustomAiCakes = req.body.acceptsCustomAiCakes;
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

      if (req.body?.customDomain !== undefined) {
        const domainCheck = validateCustomDomainInput(req.body.customDomain);
        if (!domainCheck.ok) {
          return res.status(400).json({ error: domainCheck.error });
        }
        const nextDomain = domainCheck.domain;
        if (!nextDomain) {
          patch.customDomain = null;
          patch.customDomainStatus = "none";
          patch.customDomainVerificationToken = null;
          patch.customDomainVerifiedAt = null;
          patch.customDomainCheckedAt = null;
          patch.customDomainLastError = null;
        } else {
          if (
            existingAll.some(
              (r) => r.id !== id && (r.customDomain || "").toLowerCase() === nextDomain
            )
          ) {
            return res.status(409).json({
              error: `"${nextDomain}" domeni boshqa hamkor kabinetiga allaqachon biriktirilgan.`,
            });
          }
          patch.customDomain = nextDomain;
          if ((current.customDomain || "").toLowerCase() !== nextDomain) {
            patch.customDomainStatus = "pending";
            patch.customDomainVerificationToken = generateDomainVerificationToken();
            patch.customDomainVerifiedAt = null;
            patch.customDomainCheckedAt = null;
            patch.customDomainLastError = null;
          } else if (!current.customDomainVerificationToken) {
            patch.customDomainVerificationToken = generateDomainVerificationToken();
          }
        }
      }
      if (req.body?.customDomainTargetMode !== undefined) {
        patch.customDomainTargetMode = normalizeCustomDomainTargetMode(
          req.body.customDomainTargetMode
        );
      }

      const updated = await db
        .update(restaurants)
        .set(patch)
        .where(eq(restaurants.id, id))
        .returning();

      let telegramNotified = false;
      const newTgId = updated[0]?.ownerTelegramId;
      if (
        tgResolved.apply &&
        newTgId &&
        newTgId !== current.ownerTelegramId &&
        req.body?.notifyTelegramOnLink !== false &&
        isTelegramConfigured()
      ) {
        const host = req.get("x-forwarded-host") || req.get("host");
        const proto = req.get("x-forwarded-proto") || req.protocol;
        const origin = resolvePublicHttpsOrigin(host, proto);
        const sentRes = await sendPartnerAccessCardToTelegram({
          chatId: newTgId,
          restaurant: updated[0],
          tgId: newTgId,
          publicOrigin: origin,
          linkedByAdmin: true,
        }).catch(() => ({ sent: false }));
        telegramNotified = sentRes.sent;
      }

      await logAudit("Admin", "restaurant_updated", "restaurants", id, updated[0].name);
      res.json({ restaurant: sanitizeRestaurant(updated[0]), telegramNotified });
    } catch (error) {
      console.error("Update restaurant error:", error);
      res.status(500).json({ error: "Restoranni yangilab bo'lmadi." });
    }
  });

  // Admin: Verify live Eskiz DNS records (A / CNAME / TXT) for partner custom domain
  router.post("/restaurants/:id/verify-domain", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz restoran ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rows[0];
      if (!rest.customDomain) {
        return res.status(400).json({
          error: "Avval ushbu hamkorga shaxsiy domain kiriting va saqlang.",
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
        .where(eq(restaurants.id, id))
        .returning();

      await logAudit(
        "Admin",
        "restaurant_domain_verified",
        "restaurants",
        id,
        `${rest.customDomain}: ${verification.status} (${verification.diagnosticUz})`
      );

      res.json({
        restaurant: sanitizeRestaurant(updated[0]),
        verification,
      });
    } catch (error) {
      console.error("Verify restaurant custom domain error:", error);
      res.status(500).json({ error: "Domain DNS tekshiruvida xatolik yuz berdi." });
    }
  });

  // Dedicated Admin quick-link / unlink Telegram user for a restaurant + bot auth key card dispatch
  router.post("/restaurants/:id/link-telegram", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz restoran ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      const resolved = await resolveRestaurantTelegramOwner(db, req.body);
      if (!resolved.ok) {
        return res.status(400).json({ error: resolved.error });
      }
      if (!resolved.apply) {
        return res.status(400).json({ error: "Telegram foydalanuvchi yoki ID tanlang." });
      }

      const updated = await db
        .update(restaurants)
        .set({
          ownerUserId: resolved.ownerUserId,
          ownerTelegramId: resolved.ownerTelegramId,
          partnerTelegramUsername: resolved.partnerTelegramUsername,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, id))
        .returning();

      let telegramNotified = false;
      if (resolved.ownerTelegramId && req.body?.notifyTelegram !== false && isTelegramConfigured()) {
        const host = req.get("x-forwarded-host") || req.get("host");
        const proto = req.get("x-forwarded-proto") || req.protocol;
        const origin = resolvePublicHttpsOrigin(host, proto);
        const sentRes = await sendPartnerAccessCardToTelegram({
          chatId: resolved.ownerTelegramId,
          restaurant: updated[0],
          tgId: resolved.ownerTelegramId,
          publicOrigin: origin,
          linkedByAdmin: true,
        }).catch(() => ({ sent: false }));
        telegramNotified = sentRes.sent;
      }

      await logAudit(
        "Admin",
        resolved.ownerTelegramId ? "restaurant_telegram_linked" : "restaurant_telegram_unlinked",
        "restaurants",
        id,
        resolved.ownerTelegramId
          ? `${updated[0].name} -> TG ${resolved.ownerTelegramId}${
              resolved.partnerTelegramUsername ? ` (@${resolved.partnerTelegramUsername})` : ""
            }`
          : `${updated[0].name} -> Telegram uzildi`
      );

      res.json({ restaurant: sanitizeRestaurant(updated[0]), telegramNotified });
    } catch (error) {
      console.error("Admin link restaurant Telegram error:", error);
      res.status(500).json({ error: "Telegram bog'lashda xatolik yuz berdi." });
    }
  });

  router.post("/restaurants/:id/send-bot-link", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz restoran ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rows[0];
      if (!rest.ownerTelegramId) {
        return res.status(400).json({ error: "Bu restoranga Telegram foydalanuvchi bog'lanmagan." });
      }
      if (!isTelegramConfigured()) {
        return res.status(503).json({ error: "Telegram bot ulanmagan." });
      }

      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto);

      const sentRes = await sendPartnerAccessCardToTelegram({
        chatId: rest.ownerTelegramId,
        restaurant: rest,
        tgId: rest.ownerTelegramId,
        publicOrigin: origin,
        linkedByAdmin: false,
      });

      if (!sentRes.sent) {
        return res.status(502).json({
          error: "Telegram xabari yuborilmadi. Ehtimol foydalanuvchi botga hali /start bosmagan.",
        });
      }

      await logAudit(
        "Admin",
        "restaurant_bot_link_sent",
        "restaurants",
        id,
        `${rest.name} -> TG ${rest.ownerTelegramId}`
      );
      res.json({ sent: true });
    } catch (error) {
      console.error("Admin send bot link error:", error);
      res.status(500).json({ error: "Bot havolasini yuborib bo'lmadi." });
    }
  });

  // One-click Brand & Logo Approval / Rejection (sets verified checkmark galochka)
  router.post("/restaurants/:id/brand-review", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz ID." });
      }
      const action = req.body?.action === "reject" ? "reject" : "approve";
      const note =
        typeof req.body?.note === "string" && req.body.note.trim()
          ? req.body.note.trim().slice(0, 260)
          : null;

      await ensureDatabaseReady();
      const db = getDb();

      const rows = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rows[0];
      const now = new Date();

      if (action === "reject") {
        const updated = await db
          .update(restaurants)
          .set({
            brandStatus: "rejected",
            brandReviewedAt: now,
            brandReviewNote: note || "Brend yoki logotip talablarga mos kelmadi.",
            updatedAt: now,
          })
          .where(eq(restaurants.id, id))
          .returning();

        await logAudit("Admin", "restaurant_brand_rejected", "restaurants", id, rest.name);
        return res.json({ restaurant: sanitizeRestaurant(updated[0]) });
      }

      const nextName = rest.pendingBrandName?.trim() || rest.name;
      const nextLogo = rest.pendingLogoUrl || rest.logoUrl || null;
      const nextDesc = rest.pendingDescription ?? rest.description;

      const updated = await db
        .update(restaurants)
        .set({
          name: nextName,
          logoUrl: nextLogo,
          description: nextDesc,
          brandStatus: "approved",
          brandReviewedAt: now,
          brandReviewNote: note || "Brend va logotip tasdiqlandi ✓",
          isVerified: true,
          updatedAt: now,
        })
        .where(eq(restaurants.id, id))
        .returning();

      // Propagate approved brand name to products owned by this restaurant
      await db
        .update(products)
        .set({ seller: nextName })
        .where(eq(products.restaurantId, id));

      if (rest.ownerTelegramId && isTelegramConfigured()) {
        await sendTelegramMessage(
          rest.ownerTelegramId,
          `✅ <b>Tabriklaymiz! Brend va logotipingiz tasdiqlandi!</b>\n\n🏪 <b>${nextName}</b> endi SweetMarket'da rasmiy tasdiqlangan (✓) hamkor sifatida ko'rinadi.`
        ).catch(() => {});
      }

      await logAudit("Admin", "restaurant_brand_approved", "restaurants", id, nextName);
      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Brand review error:", error);
      res.status(500).json({ error: "Brend arizasini ko'rib chiqib bo'lmadi." });
    }
  });

  router.delete("/restaurants/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(restaurants).where(eq(restaurants.id, id));
      await logAudit("Admin", "restaurant_deleted", "restaurants", id);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete restaurant error:", error);
      res.status(500).json({ error: "Restoranni o'chirib bo'lmadi." });
    }
  });

  router.post("/ai-cakes/:id/publish", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz AI tort ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(aiCakes).where(eq(aiCakes.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "AI tort topilmadi." });
      }
      const cake = rows[0];
      const name = String(req.body?.name || `AI Dizayn: ${cake.flavor} Tort`).slice(0, 120);
      const priceCheck = parseStrictInt(
        req.body?.price ?? cake.ownerQuotedPrice ?? cake.estimatedMaxPrice ?? 250000,
        {
          min: 50000,
          max: MAX_MONEY_UZS,
          fieldLabel: "Mahsulot narxi",
        }
      );
      if (!priceCheck.ok) {
        return res.status(400).json({ error: priceCheck.error });
      }
      const price = priceCheck.value;
      const slug = `${slugify(name)}-${cake.id}-${Date.now().toString().slice(-3)}`;

      const created = await db
        .insert(products)
        .values({
          slug,
          name,
          category: "Tortlar",
          price,
          rating: "5.0",
          imageUrl:
            cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
          seller: "SweetMarket AI Studio",
          description:
            cake.aiDescription ||
            `${cake.flavor} ta'mli, ${cake.size} o'lchamli, ${cake.topping} bezakli maxsus AI tort.`,
          weight: cake.size,
          prepTime: cake.ownerPrepTime || "60 daqiqa",
          tags: ["AI Dizayn", "Eksklyuziv", "Buyurtma asosida"],
          stock: 10,
          isActive: true,
          isSpecialOffer: true,
        })
        .returning();

      await db.update(aiCakes).set({ status: "featured" }).where(eq(aiCakes.id, id));
      await logAudit("Admin", "ai_cake_published", "products", created[0].id, name);

      res.json({ product: created[0] });
    } catch (error) {
      console.error("Publish AI cake error:", error);
      res.status(500).json({ error: "AI tortni katalogga chiqarib bo'lmadi." });
    }
  });

  // Promo Codes CRUD
  router.get("/promos", async (_req, res) => {
    try {
      setNoStoreHeaders(res);
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt));
      res.json({ promos: rows });
    } catch (error) {
      console.error("Admin promos error:", error);
      res.status(500).json({ error: "Promokodlarni yuklab bo'lmadi." });
    }
  });

  router.post("/promos", async (req, res) => {
    try {
      const code = String(req.body?.code || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, "")
        .slice(0, 32);
      const title = String(req.body?.title || "").trim().slice(0, 120);
      const discountType = ["bonus_coins", "percent", "fixed"].includes(req.body?.discountType)
        ? (req.body.discountType as "bonus_coins" | "percent" | "fixed")
        : "bonus_coins";

      const valueBounds =
        discountType === "percent"
          ? { min: 1, max: 95, fieldLabel: "Foiz chegirmasi (%)" }
          : discountType === "bonus_coins"
          ? { min: 100, max: 1_000_000, fieldLabel: "Bonus tangalar miqdori" }
          : { min: 1000, max: MAX_MONEY_UZS, fieldLabel: "Chegirma summasi" };
      const valueCheck = parseStrictInt(req.body?.value, valueBounds);
      if (!valueCheck.ok) {
        return res.status(400).json({ error: valueCheck.error });
      }
      const value = valueCheck.value;

      const minOrderCheck = parseStrictInt(req.body?.minOrderAmount ?? 0, {
        min: 0,
        max: MAX_MONEY_UZS,
        fieldLabel: "Minimal buyurtma summasi",
      });
      if (!minOrderCheck.ok) {
        return res.status(400).json({ error: minOrderCheck.error });
      }
      const minOrderAmount = minOrderCheck.value;

      const maxUsesCheck = parseStrictInt(req.body?.maxUses ?? 100, {
        min: 1,
        max: 100_000,
        fieldLabel: "Maksimal foydalanish soni",
      });
      if (!maxUsesCheck.ok) {
        return res.status(400).json({ error: maxUsesCheck.error });
      }
      const maxUses = maxUsesCheck.value;

      if (code.length < 3 || !title) {
        return res.status(400).json({ error: "Kod va tavsifni to'g'ri kiriting." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(promoCodes)
        .values({
          code,
          title,
          discountType,
          value,
          minOrderAmount,
          maxUses,
          isActive: req.body?.isActive !== false,
        })
        .returning();

      await logAudit("Admin", "promo_created", "promo_codes", inserted[0].id, `${code} (${discountType}: ${value})`);
      res.json({ promo: inserted[0] });
    } catch (error: any) {
      console.error("Create promo error:", error);
      if (String(error?.message || "").includes("unique")) {
        return res.status(409).json({ error: "Bunday promokod allaqachon mavjud." });
      }
      res.status(500).json({ error: "Promokod yaratib bo'lmadi." });
    }
  });

  router.patch("/promos/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();

      const existingRows = await db.select().from(promoCodes).where(eq(promoCodes.id, id)).limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ error: "Promokod topilmadi." });
      }
      const existingPromo = existingRows[0];

      const patch: Record<string, unknown> = {};
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (req.body?.value !== undefined) {
        const valueBounds =
          existingPromo.discountType === "percent"
            ? { min: 1, max: 95, fieldLabel: "Foiz chegirmasi (%)" }
            : existingPromo.discountType === "bonus_coins"
            ? { min: 100, max: 1_000_000, fieldLabel: "Bonus tangalar miqdori" }
            : { min: 1000, max: MAX_MONEY_UZS, fieldLabel: "Chegirma summasi" };
        const valueCheck = parseStrictInt(req.body.value, valueBounds);
        if (!valueCheck.ok) {
          return res.status(400).json({ error: valueCheck.error });
        }
        patch.value = valueCheck.value;
      }
      if (req.body?.minOrderAmount !== undefined) {
        const minOrderCheck = parseStrictInt(req.body.minOrderAmount, {
          min: 0,
          max: MAX_MONEY_UZS,
          fieldLabel: "Minimal buyurtma summasi",
        });
        if (!minOrderCheck.ok) {
          return res.status(400).json({ error: minOrderCheck.error });
        }
        patch.minOrderAmount = minOrderCheck.value;
      }
      if (req.body?.maxUses !== undefined) {
        const maxUsesCheck = parseStrictInt(req.body.maxUses, {
          min: 1,
          max: 100_000,
          fieldLabel: "Maksimal foydalanish soni",
        });
        if (!maxUsesCheck.ok) {
          return res.status(400).json({ error: maxUsesCheck.error });
        }
        patch.maxUses = maxUsesCheck.value;
      }

      if (Object.keys(patch).length === 0) {
        return res.json({ promo: existingPromo });
      }

      const updated = await db
        .update(promoCodes)
        .set(patch)
        .where(eq(promoCodes.id, id))
        .returning();
      await logAudit("Admin", "promo_updated", "promo_codes", id, existingPromo.code);
      res.json({ promo: updated[0] });
    } catch (error) {
      console.error("Update promo error:", error);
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
      await logAudit("Admin", "promo_deleted", "promo_codes", id, deleted[0]?.code || undefined);
      res.json({ deleted: true, id });
    } catch (error) {
      console.error("Delete promo error:", error);
      res.status(500).json({ error: "Promokodni o'chirib bo'lmadi." });
    }
  });

  // Banners CRUD
  router.get("/banners", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(banners).orderBy(banners.sortOrder, banners.id);
      res.json({ banners: rows });
    } catch (error) {
      console.error("Admin banners error:", error);
      res.status(500).json({ error: "Bannerlarni yuklab bo'lmadi." });
    }
  });

  router.post("/banners", async (req, res) => {
    try {
      const title = String(req.body?.title || "").trim().slice(0, 120);
      const subtitle = String(req.body?.subtitle || "").trim().slice(0, 200);
      const discountLabel = String(req.body?.discountLabel || "Maxsus Taklif").trim().slice(0, 40);
      const ctaText = String(req.body?.ctaText || "Ko'rish").trim().slice(0, 40);
      const promoCode = typeof req.body?.promoCode === "string" ? req.body.promoCode.trim().toUpperCase() || null : null;
      const imageUrl = String(
        req.body?.imageUrl || "/src/assets/images/product_chocolates_1796101392911.jpg"
      ).trim();

      if (!title || !subtitle) {
        return res.status(400).json({ error: "Sarlavha va matn kiriting." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(banners)
        .values({
          title,
          subtitle,
          discountLabel,
          ctaText,
          promoCode,
          imageUrl,
          sortOrder: Number(req.body?.sortOrder || 0),
          isActive: req.body?.isActive !== false,
        })
        .returning();
      await logAudit("Admin", "banner_created", "banners", inserted[0].id, title);
      res.json({ banner: inserted[0] });
    } catch (error) {
      console.error("Create banner error:", error);
      res.status(500).json({ error: "Banner yaratib bo'lmadi." });
    }
  });

  router.patch("/banners/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      const patch: Record<string, unknown> = {};
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (typeof req.body?.title === "string") patch.title = req.body.title.trim().slice(0, 120);
      if (typeof req.body?.subtitle === "string") patch.subtitle = req.body.subtitle.trim().slice(0, 200);
      if (typeof req.body?.discountLabel === "string") patch.discountLabel = req.body.discountLabel.trim().slice(0, 40);
      if (typeof req.body?.imageUrl === "string") patch.imageUrl = req.body.imageUrl.trim();
      const updated = await db.update(banners).set(patch).where(eq(banners.id, id)).returning();
      res.json({ banner: updated[0] });
    } catch (error) {
      console.error("Update banner error:", error);
      res.status(500).json({ error: "Bannerni yangilab bo'lmadi." });
    }
  });

  router.delete("/banners/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(banners).where(eq(banners.id, id));
      await logAudit("Admin", "banner_deleted", "banners", id);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete banner error:", error);
      res.status(500).json({ error: "Bannerni o'chirib bo'lmadi." });
    }
  });

  // Vercel Blob Media Library
  router.get("/media", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const files = await db.select().from(mediaFiles).orderBy(desc(mediaFiles.createdAt)).limit(60);
      res.json({ files });
    } catch (error) {
      console.error("Admin media list error:", error);
      res.status(500).json({ error: "Media kutubxonasini yuklab bo'lmadi." });
    }
  });

  router.delete("/media/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
      if (!rows.length) return res.status(404).json({ error: "Fayl topilmadi." });

      await deleteBlobByUrl(rows[0].blobUrl);
      await db.delete(mediaFiles).where(eq(mediaFiles.id, id));
      await logAudit("Admin", "media_deleted", "media_files", id, rows[0].fileName);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Admin media delete error:", error);
      res.status(500).json({ error: "Media faylni o'chirib bo'lmadi." });
    }
  });

  const buildAdminSellerDomainPayload = (
    row: typeof storeSettings.$inferSelect | null | undefined,
    dnsConfig = resolveServerDnsTargets()
  ) => {
    const sellerDomain = (row?.sellerDomain ?? DEFAULT_SELLER_DOMAIN).trim();
    const sellerDomainEnabled = row ? row.sellerDomainEnabled !== false : true;
    const sellerDomainTargetMode = normalizeSellerPortalTargetMode(row?.sellerDomainTargetMode);
    const sellerDomainStatus = row?.sellerDomainStatus || (sellerDomain ? "pending" : "none");
    const sellerDomainVerificationToken = row?.sellerDomainVerificationToken || null;
    const sellerDomainDnsGuide = sellerDomain
      ? buildEskizDnsRecords(sellerDomain, sellerDomainVerificationToken, dnsConfig)
      : null;

    const cabinetDomain = (row?.cabinetDomain ?? DEFAULT_CABINET_DOMAIN).trim();
    const cabinetDomainEnabled = row ? row.cabinetDomainEnabled !== false : true;
    const cabinetDomainStatus = row?.cabinetDomainStatus || (cabinetDomain ? "pending" : "none");
    const cabinetDomainVerificationToken = row?.cabinetDomainVerificationToken || null;
    const cabinetDomainDnsGuide = cabinetDomain
      ? buildEskizDnsRecords(cabinetDomain, cabinetDomainVerificationToken, dnsConfig)
      : null;

    return {
      sellerDomain,
      sellerDomainEnabled,
      sellerDomainTargetMode,
      sellerDomainStatus,
      sellerDomainVerificationToken,
      sellerDomainVerifiedAt: row?.sellerDomainVerifiedAt || null,
      sellerDomainCheckedAt: row?.sellerDomainCheckedAt || null,
      sellerDomainLastError: row?.sellerDomainLastError || null,
      sellerDomainDnsGuide,
      cabinetDomain,
      cabinetDomainEnabled,
      cabinetDomainStatus,
      cabinetDomainVerificationToken,
      cabinetDomainVerifiedAt: row?.cabinetDomainVerifiedAt || null,
      cabinetDomainCheckedAt: row?.cabinetDomainCheckedAt || null,
      cabinetDomainLastError: row?.cabinetDomainLastError || null,
      cabinetDomainDnsGuide,
    };
  };

  // Store Settings CRUD
  router.get("/settings", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      const db = getDb();
      let row = await getCanonicalStoreSettings(db);
      if (row) {
        const tokenPatch: Record<string, unknown> = {};
        if (row.sellerDomain && !row.sellerDomainVerificationToken) {
          tokenPatch.sellerDomainVerificationToken = generateDomainVerificationToken();
        }
        if (row.cabinetDomain && !row.cabinetDomainVerificationToken) {
          tokenPatch.cabinetDomainVerificationToken = generateDomainVerificationToken();
        }
        if (Object.keys(tokenPatch).length > 0) {
          const patched = await db
            .update(storeSettings)
            .set(tokenPatch)
            .where(eq(storeSettings.id, row.id))
            .returning();
          if (patched[0]) row = patched[0];
        }
      }
      const legal = resolveLegalDocuments(row);
      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto);
      const tolovgoSummary = buildAdminTolovGoSummary(row, origin);
      const dnsConfig = resolveServerDnsTargets();
      const sellerDomainSummary = buildAdminSellerDomainPayload(row, dnsConfig);

      res.json({
        settings: row
          ? {
              ...sanitizeStoreSettingsForClient(row),
              ...tolovgoSummary,
              ...sellerDomainSummary,
              resolvedPrivacyPolicyText: legal.privacyPolicyText,
              resolvedPublicOfferText: legal.publicOfferText,
            }
          : null,
        legal,
        dnsConfig,
      });
    } catch (error) {
      console.error("Admin settings get error:", error);
      res.status(500).json({ error: "Sozlamalarni yuklab bo'lmadi." });
    }
  });

  router.patch("/settings", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const existingRow = await getCanonicalStoreSettings(db);

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.storeName === "string" && req.body.storeName.trim()) {
        patch.storeName = req.body.storeName.trim().slice(0, 80);
      }
      if (typeof req.body?.tagline === "string" && req.body.tagline.trim()) {
        patch.tagline = req.body.tagline.trim().slice(0, 120);
      }
      if (typeof req.body?.supportPhone === "string" && req.body.supportPhone.trim()) {
        patch.supportPhone = req.body.supportPhone.trim().slice(0, 40);
      }
      if (typeof req.body?.workingHours === "string" && req.body.workingHours.trim()) {
        patch.workingHours = req.body.workingHours.trim().slice(0, 80);
      }
      const numericRules: Array<[string, number, number, string]> = [
        ["freeDeliveryThreshold", 0, MAX_MONEY_UZS, "Bepul yetkazib berish chegarasi"],
        ["deliveryFee", 0, MAX_STORE_FEE_UZS, "Yetkazib berish narxi"],
        ["expressDeliveryFee", 0, MAX_STORE_FEE_UZS, "Tez yetkazish narxi"],
        ["standardDeliveryFee", 0, MAX_STORE_FEE_UZS, "Standart yetkazish narxi"],
        ["slowDeliveryFee", 0, MAX_STORE_FEE_UZS, "Rejali yetkazish narxi"],
        ["serviceFeePercent", 0, 25, "Xizmat haqi (%)"],
        ["serviceFeeMax", 0, 1_000_000, "Maksimal xizmat haqi"],
        ["cashbackPercent", 0, 30, "Keshbek (%)"],
        ["pickupBonusAmount", 0, 500_000, "Olib ketish bonusi"],
        ["welcomeBonusAmount", 0, 1_000_000, "Xush kelibsiz bonusi"],
        ["scheduledDeliveryFee", 0, 1_000_000, "Belgilangan vaqt yetkazish narxi"],
        ["readyCakeMinMinutes", 15, 180, "Tayyor tort minimal vaqti (daq)"],
        ["selfDeliveryMinHours", 1, 72, "Minimal soat"],
        ["selfDeliveryMaxDays", 1, 30, "Maksimal kun"],
      ];

      if (typeof req.body?.welcomeBonusEnabled === "boolean") {
        patch.welcomeBonusEnabled = req.body.welcomeBonusEnabled;
      }

      for (const [key, min, max, fieldLabel] of numericRules) {
        if (req.body?.[key] !== undefined && req.body?.[key] !== null && req.body?.[key] !== "") {
          const check = parseStrictInt(req.body[key], { min, max, fieldLabel });
          if (!check.ok) {
            return res.status(400).json({ error: check.error });
          }
          patch[key] = check.value;
          if (key === "standardDeliveryFee") {
            patch.deliveryFee = check.value;
          }
        }
      }

      if (
        req.body?.selfDeliveryStandardHoursMax !== undefined &&
        req.body?.selfDeliveryStandardHoursMax !== null &&
        req.body?.selfDeliveryStandardHoursMax !== ""
      ) {
        const minH = Number(patch.selfDeliveryMinHours ?? existingRow?.selfDeliveryMinHours ?? 3);
        const check = parseStrictInt(req.body.selfDeliveryStandardHoursMax, {
          min: minH,
          max: 72,
          fieldLabel: "Standart soatlar chegarasi",
        });
        if (!check.ok) {
          return res.status(400).json({ error: check.error });
        }
        patch.selfDeliveryStandardHoursMax = check.value;
      }
      if (Array.isArray(req.body?.selfDeliveryTimeSlots)) {
        const cleanedSlots = req.body.selfDeliveryTimeSlots
          .map((s: unknown) => String(s || "").trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 10);
        if (cleanedSlots.length > 0) {
          patch.selfDeliveryTimeSlots = cleanedSlots;
        }
      }
      if (
        typeof req.body?.aiImageModel === "string" &&
        [
          "black-forest-labs/FLUX.1-schnell",
          "black-forest-labs/FLUX.1-dev",
          "gpt-image-2.5-flare",
        ].includes(req.body.aiImageModel)
      ) {
        patch.aiImageModel = req.body.aiImageModel;
      }
      if (
        typeof req.body?.platformCommissionMode === "string" &&
        ["percent", "fixed", "both"].includes(req.body.platformCommissionMode)
      ) {
        patch.platformCommissionMode = req.body.platformCommissionMode;
      }
      if (req.body?.platformCommissionPercent !== undefined) {
        const val = Number(req.body.platformCommissionPercent);
        if (!Number.isFinite(val) || val < 0 || val > 80) {
          return res.status(400).json({ error: "Platforma foyda foizi 0% dan 80% gacha bo'lishi kerak." });
        }
        patch.platformCommissionPercent = Math.round(val * 100) / 100;
      }
      if (req.body?.platformCommissionFixed !== undefined) {
        const check = parseStrictInt(req.body.platformCommissionFixed, {
          min: 0,
          max: 5_000_000,
          fieldLabel: "Har buyurtmadan olinadigan aniq summa",
        });
        if (!check.ok) {
          return res.status(400).json({ error: check.error });
        }
        patch.platformCommissionFixed = check.value;
      }
      if (typeof req.body?.turnoverTaxName === "string" && req.body.turnoverTaxName.trim()) {
        patch.turnoverTaxName = req.body.turnoverTaxName.trim().slice(0, 80);
      }
      if (req.body?.turnoverTaxPercent !== undefined) {
        const val = Number(req.body.turnoverTaxPercent);
        if (!Number.isFinite(val) || val < 0 || val > 60) {
          return res.status(400).json({ error: "Aylanma soliq stavkasi 0% dan 60% gacha bo'lishi kerak." });
        }
        patch.turnoverTaxPercent = Math.round(val * 100) / 100;
      }
      if (
        typeof req.body?.turnoverTaxBase === "string" &&
        ["gross_turnover", "platform_commission"].includes(req.body.turnoverTaxBase)
      ) {
        patch.turnoverTaxBase = req.body.turnoverTaxBase;
      }
      if (Array.isArray(req.body?.extraTaxesJson)) {
        const sanitizedTaxes = req.body.extraTaxesJson
          .slice(0, 20)
          .map((item: any, idx: number) => {
            const name = String(item?.name || "").trim().slice(0, 80);
            if (!name) return null;
            const type = item?.type === "fixed" ? "fixed" : "percent";
            const rawRate = Number(item?.rate ?? 0);
            const rate =
              type === "percent"
                ? Math.max(0, Math.min(60, Math.round((Number.isFinite(rawRate) ? rawRate : 0) * 100) / 100))
                : Math.max(0, Math.min(5_000_000, Math.round(Number.isFinite(rawRate) ? rawRate : 0)));
            const base = item?.base === "gross_turnover" ? "gross_turnover" : "platform_commission";
            return {
              id: String(item?.id || `tax_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || `tax_${idx + 1}`,
              name,
              type,
              rate,
              base,
              isActive: item?.isActive !== false,
            };
          })
          .filter(Boolean);
        patch.extraTaxesJson = sanitizedTaxes;
      }

      let legalChanged = false;
      if (req.body?.privacyPolicyText !== undefined) {
        patch.privacyPolicyText = sanitizeLegalDocumentInput(req.body.privacyPolicyText);
        legalChanged = true;
      }
      if (req.body?.publicOfferText !== undefined) {
        patch.publicOfferText = sanitizeLegalDocumentInput(req.body.publicOfferText);
        legalChanged = true;
      }
      if (legalChanged) {
        patch.legalUpdatedAt = new Date();
      }

      // TolovGo Gateway Credentials & Webhook Security Settings (encrypted at rest)
      let tolovgoChanged = false;
      if (typeof req.body?.tolovgoEnabled === "boolean") {
        patch.tolovgoEnabled = req.body.tolovgoEnabled;
        tolovgoChanged = true;
      }
      if (typeof req.body?.tolovgoMerchantId === "string") {
        patch.tolovgoMerchantId = req.body.tolovgoMerchantId.trim().slice(0, 120) || null;
        tolovgoChanged = true;
      }
      if (typeof req.body?.tolovgoWebhookDomain === "string") {
        patch.tolovgoWebhookDomain = sanitizeTolovGoWebhookDomain(req.body.tolovgoWebhookDomain);
        tolovgoChanged = true;
      }
      if (req.body?.clearTolovgoApiKey === true) {
        patch.tolovgoApiKeyEncrypted = null;
        tolovgoChanged = true;
      } else if (typeof req.body?.tolovgoApiKey === "string") {
        const rawKey = req.body.tolovgoApiKey.trim();
        if (rawKey && !rawKey.includes("****") && !rawKey.includes("••••")) {
          patch.tolovgoApiKeyEncrypted = encryptField(rawKey.slice(0, 260));
          tolovgoChanged = true;
        }
      }
      if (req.body?.clearTolovgoSecretKey === true) {
        patch.tolovgoSecretKeyEncrypted = null;
        tolovgoChanged = true;
      } else if (typeof req.body?.tolovgoSecretKey === "string") {
        const rawSec = req.body.tolovgoSecretKey.trim();
        if (rawSec && !rawSec.includes("****") && !rawSec.includes("••••")) {
          patch.tolovgoSecretKeyEncrypted = encryptField(rawSec.slice(0, 260));
          tolovgoChanged = true;
        }
      }

      // Seller Portal Subdomain (e.g. seller.sweetmarket.uz) Settings
      let sellerDomainChanged = false;
      if (typeof req.body?.sellerDomainEnabled === "boolean") {
        patch.sellerDomainEnabled = req.body.sellerDomainEnabled;
        if (req.body.sellerDomainEnabled !== Boolean(existingRow?.sellerDomainEnabled ?? true)) {
          sellerDomainChanged = true;
        }
      }
      if (typeof req.body?.sellerDomainTargetMode === "string") {
        const nextMode = normalizeSellerPortalTargetMode(req.body.sellerDomainTargetMode);
        patch.sellerDomainTargetMode = nextMode;
        if (nextMode !== (existingRow?.sellerDomainTargetMode || "apply")) {
          sellerDomainChanged = true;
        }
      }
      if (req.body?.sellerDomain !== undefined) {
        const sellerCheck = validateSellerPortalDomainInput(req.body.sellerDomain);
        if (!sellerCheck.ok) {
          return res.status(400).json({ error: sellerCheck.error });
        }
        const nextDomain = sellerCheck.domain || "";
        if (nextDomain) {
          const restCollision = await db
            .select({ id: restaurants.id, name: restaurants.name })
            .from(restaurants)
            .where(eq(restaurants.customDomain, nextDomain))
            .limit(1);
          if (restCollision.length > 0) {
            return res.status(409).json({
              error: `Bu domen allaqachon "${restCollision[0].name}" hamkoriga biriktirilgan.`,
            });
          }
        }
        const prevDomain = (existingRow?.sellerDomain || "").trim().toLowerCase();
        if (nextDomain !== prevDomain) {
          patch.sellerDomain = nextDomain;
          patch.sellerDomainStatus = nextDomain ? "pending" : "none";
          patch.sellerDomainVerificationToken = nextDomain ? generateDomainVerificationToken() : null;
          patch.sellerDomainVerifiedAt = null;
          patch.sellerDomainCheckedAt = null;
          patch.sellerDomainLastError = null;
          sellerDomainChanged = true;
        } else if (nextDomain && !existingRow?.sellerDomainVerificationToken) {
          patch.sellerDomainVerificationToken = generateDomainVerificationToken();
        }
      }

      // Cabinet Portal Subdomain (e.g. my.sweetmarket.uz) Settings
      let cabinetDomainChanged = false;
      if (typeof req.body?.cabinetDomainEnabled === "boolean") {
        patch.cabinetDomainEnabled = req.body.cabinetDomainEnabled;
        if (req.body.cabinetDomainEnabled !== Boolean(existingRow?.cabinetDomainEnabled ?? true)) {
          cabinetDomainChanged = true;
        }
      }
      if (req.body?.cabinetDomain !== undefined) {
        const cabCheck = validateSellerPortalDomainInput(req.body.cabinetDomain);
        if (!cabCheck.ok) {
          return res.status(400).json({ error: cabCheck.error });
        }
        const nextCabDomain = cabCheck.domain || "";
        const activeSellerCandidate =
          (typeof patch.sellerDomain === "string"
            ? patch.sellerDomain
            : existingRow?.sellerDomain || ""
          )
            .trim()
            .toLowerCase();
        if (nextCabDomain && activeSellerCandidate && nextCabDomain === activeSellerCandidate) {
          return res.status(409).json({
            error: "Kabinet domeni (my.sweetmarket.uz) Seller ariza domenidan farqli bo'lishi kerak.",
          });
        }
        if (nextCabDomain) {
          const restCollision = await db
            .select({ id: restaurants.id, name: restaurants.name })
            .from(restaurants)
            .where(eq(restaurants.customDomain, nextCabDomain))
            .limit(1);
          if (restCollision.length > 0) {
            return res.status(409).json({
              error: `Bu domen allaqachon "${restCollision[0].name}" hamkoriga biriktirilgan.`,
            });
          }
        }
        const prevCabDomain = (existingRow?.cabinetDomain || "").trim().toLowerCase();
        if (nextCabDomain !== prevCabDomain) {
          patch.cabinetDomain = nextCabDomain;
          patch.cabinetDomainStatus = nextCabDomain ? "pending" : "none";
          patch.cabinetDomainVerificationToken = nextCabDomain
            ? generateDomainVerificationToken()
            : null;
          patch.cabinetDomainVerifiedAt = null;
          patch.cabinetDomainCheckedAt = null;
          patch.cabinetDomainLastError = null;
          cabinetDomainChanged = true;
        } else if (nextCabDomain && !existingRow?.cabinetDomainVerificationToken) {
          patch.cabinetDomainVerificationToken = generateDomainVerificationToken();
        }
      }

      if (
        patch.sellerDomain &&
        String(patch.sellerDomain).trim().toLowerCase() ===
          String(
            patch.cabinetDomain !== undefined
              ? patch.cabinetDomain
              : existingRow?.cabinetDomain || ""
          )
            .trim()
            .toLowerCase()
      ) {
        return res.status(409).json({
          error: "Seller domeni va Kabinet domeni bir xil bo'lishi mumkin emas.",
        });
      }

      let updated;
      if (existingRow) {
        const updatedRows = await db
          .update(storeSettings)
          .set(patch)
          .returning();
        const canonicalUpdated =
          updatedRows.find((r) => r.id === existingRow.id) || updatedRows[0];
        updated = canonicalUpdated ? [canonicalUpdated] : [];
      } else {
        updated = await db.insert(storeSettings).values(patch as any).returning();
      }

      const welcomeChanged =
        (typeof patch.welcomeBonusEnabled === "boolean" &&
          patch.welcomeBonusEnabled !== Boolean(existingRow?.welcomeBonusEnabled)) ||
        (typeof patch.welcomeBonusAmount === "number" &&
          patch.welcomeBonusAmount !== Number(existingRow?.welcomeBonusAmount || 0));

      await logAudit(
        "Admin",
        cabinetDomainChanged
          ? "cabinet_domain_updated"
          : sellerDomainChanged
          ? "seller_domain_updated"
          : tolovgoChanged
          ? "tolovgo_settings_updated"
          : welcomeChanged
          ? "welcome_bonus_settings_updated"
          : "settings_updated",
        "store_settings",
        updated[0].id,
        cabinetDomainChanged
          ? `Kabinet domeni: ${updated[0].cabinetDomain || "o'chirilgan"} (${
              updated[0].cabinetDomainEnabled ? "Faol" : "O'chiq"
            })`
          : sellerDomainChanged
          ? `Seller domeni: ${updated[0].sellerDomain || "o'chirilgan"} (${
              updated[0].sellerDomainEnabled ? "Faol" : "O'chiq"
            }, rejim: ${updated[0].sellerDomainTargetMode})`
          : tolovgoChanged
          ? `TolovGo webhook domain: ${updated[0].tolovgoWebhookDomain}`
          : welcomeChanged
          ? `Xush kelibsiz bonusi: ${updated[0].welcomeBonusEnabled ? "Yoqilgan" : "O'chirilgan"} (${Number(
              updated[0].welcomeBonusAmount || 0
            ).toLocaleString()} so'm)`
          : undefined
      );
      const legal = resolveLegalDocuments(updated[0] || null);
      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto);
      const tolovgoSummary = buildAdminTolovGoSummary(updated[0], origin);
      const dnsConfig = resolveServerDnsTargets();
      const sellerDomainSummary = buildAdminSellerDomainPayload(updated[0], dnsConfig);
      res.json({
        settings: {
          ...sanitizeStoreSettingsForClient(updated[0]),
          ...tolovgoSummary,
          ...sellerDomainSummary,
          resolvedPrivacyPolicyText: legal.privacyPolicyText,
          resolvedPublicOfferText: legal.publicOfferText,
        },
        legal,
        dnsConfig,
      });
    } catch (error) {
      console.error("Admin settings update error:", error);
      res.status(500).json({ error: "Sozlamalarni saqlab bo'lmadi." });
    }
  });

  // Verify Seller Portal domain DNS (Eskiz CNAME / A / TXT check)
  router.post("/settings/verify-seller-domain", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const existingRow = await getCanonicalStoreSettings(db);
      if (!existingRow) {
        return res.status(404).json({ error: "Sozlamalar topilmadi." });
      }
      const targetDomain = normalizeCustomDomain(
        req.body?.sellerDomain !== undefined ? req.body.sellerDomain : existingRow.sellerDomain || DEFAULT_SELLER_DOMAIN
      );
      if (!targetDomain) {
        return res.status(400).json({
          error: "Avval Seller domenini kiriting (masalan: seller.sweetmarket.uz).",
        });
      }
      const sellerCheck = validateSellerPortalDomainInput(targetDomain);
      if (!sellerCheck.ok || !sellerCheck.domain) {
        return res.status(400).json({
          error: sellerCheck.ok ? "Seller domeni bo'sh bo'lmasligi kerak." : sellerCheck.error,
        });
      }

      const token = existingRow.sellerDomainVerificationToken || generateDomainVerificationToken();
      const dnsConfig = resolveServerDnsTargets();
      const verification = await verifyCustomDomainDns(sellerCheck.domain, token);

      const updatedRows = await db
        .update(storeSettings)
        .set({
          sellerDomain: sellerCheck.domain,
          sellerDomainVerificationToken: token,
          sellerDomainStatus: verification.status,
          sellerDomainCheckedAt: new Date(),
          sellerDomainVerifiedAt: verification.verified
            ? new Date()
            : existingRow.sellerDomainVerifiedAt || null,
          sellerDomainLastError: verification.verified ? null : verification.diagnosticUz,
          updatedAt: new Date(),
        })
        .where(eq(storeSettings.id, existingRow.id))
        .returning();

      const updatedRow = updatedRows[0] || existingRow;
      await logAudit(
        "Admin",
        "seller_domain_verified",
        "store_settings",
        updatedRow.id,
        `${sellerCheck.domain} -> ${verification.status}: ${verification.diagnosticUz}`
      );

      const legal = resolveLegalDocuments(updatedRow);
      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto);
      const tolovgoSummary = buildAdminTolovGoSummary(updatedRow, origin);
      const sellerDomainSummary = buildAdminSellerDomainPayload(updatedRow, dnsConfig);

      res.json({
        settings: {
          ...sanitizeStoreSettingsForClient(updatedRow),
          ...tolovgoSummary,
          ...sellerDomainSummary,
          resolvedPrivacyPolicyText: legal.privacyPolicyText,
          resolvedPublicOfferText: legal.publicOfferText,
        },
        verification,
        dnsConfig,
      });
    } catch (error) {
      console.error("Verify seller domain error:", error);
      res.status(500).json({ error: "Seller domeni DNS yozuvini tekshirib bo'lmadi." });
    }
  });

  // Verify Unified Partner Cabinet domain DNS (e.g. my.sweetmarket.uz)
  router.post("/settings/verify-cabinet-domain", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const existingRow = await getCanonicalStoreSettings(db);
      if (!existingRow) {
        return res.status(404).json({ error: "Sozlamalar topilmadi." });
      }
      const targetDomain = normalizeCustomDomain(
        req.body?.cabinetDomain !== undefined
          ? req.body.cabinetDomain
          : existingRow.cabinetDomain || DEFAULT_CABINET_DOMAIN
      );
      if (!targetDomain) {
        return res.status(400).json({
          error: "Avval Kabinet domenini kiriting (masalan: my.sweetmarket.uz).",
        });
      }
      const cabCheck = validateSellerPortalDomainInput(targetDomain);
      if (!cabCheck.ok || !cabCheck.domain) {
        return res.status(400).json({
          error: cabCheck.ok ? "Kabinet domeni bo'sh bo'lmasligi kerak." : cabCheck.error,
        });
      }

      const token =
        existingRow.cabinetDomainVerificationToken || generateDomainVerificationToken();
      const dnsConfig = resolveServerDnsTargets();
      const verification = await verifyCustomDomainDns(cabCheck.domain, token);

      const updatedRows = await db
        .update(storeSettings)
        .set({
          cabinetDomain: cabCheck.domain,
          cabinetDomainVerificationToken: token,
          cabinetDomainStatus: verification.status,
          cabinetDomainCheckedAt: new Date(),
          cabinetDomainVerifiedAt: verification.verified
            ? new Date()
            : existingRow.cabinetDomainVerifiedAt || null,
          cabinetDomainLastError: verification.verified ? null : verification.diagnosticUz,
          updatedAt: new Date(),
        })
        .where(eq(storeSettings.id, existingRow.id))
        .returning();

      const updatedRow = updatedRows[0] || existingRow;
      await logAudit(
        "Admin",
        "cabinet_domain_verified",
        "store_settings",
        updatedRow.id,
        `${cabCheck.domain} -> ${verification.status}: ${verification.diagnosticUz}`
      );

      const legal = resolveLegalDocuments(updatedRow);
      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto);
      const tolovgoSummary = buildAdminTolovGoSummary(updatedRow, origin);
      const sellerDomainSummary = buildAdminSellerDomainPayload(updatedRow, dnsConfig);

      res.json({
        settings: {
          ...sanitizeStoreSettingsForClient(updatedRow),
          ...tolovgoSummary,
          ...sellerDomainSummary,
          resolvedPrivacyPolicyText: legal.privacyPolicyText,
          resolvedPublicOfferText: legal.publicOfferText,
        },
        verification,
        dnsConfig,
      });
    } catch (error) {
      console.error("Verify cabinet domain error:", error);
      res.status(500).json({ error: "Kabinet domeni DNS yozuvini tekshirib bo'lmadi." });
    }
  });

  // Safe Admin action: reset untouched legacy 45,000 default bonus on zero-order customer accounts
  router.post("/settings/reset-legacy-welcome-bonus", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const updated = await db
        .update(users)
        .set({ bonusCoins: 0, updatedAt: new Date() })
        .where(
          and(
            eq(users.bonusCoins, 45000),
            eq(users.welcomeBonusClaimed, false),
            eq(users.role, "customer"),
            sql`NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id = ${users.id})`,
            sql`NOT EXISTS (SELECT 1 FROM promo_redemptions pr WHERE pr.user_id = ${users.id})`
          )
        )
        .returning({ id: users.id });

      await logAudit(
        "Admin",
        "legacy_welcome_bonus_cleared",
        "users",
        null,
        `${updated.length} ta buyurtmasiz hisobdan eski 45,000 bonus tozalandi`
      );
      res.json({ clearedCount: updated.length });
    } catch (error) {
      console.error("Reset legacy 45k bonus error:", error);
      res.status(500).json({ error: "Eski bonuslarni tozalab bo'lmadi." });
    }
  });

  // Telegram Broadcast / Direct Notification
  router.post("/telegram/broadcast", async (req, res) => {
    try {
      if (!isTelegramConfigured()) {
        return res.status(400).json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan." });
      }
      const messageText = String(req.body?.message || "").trim().slice(0, 2000);
      const targetUserId = req.body?.targetUserId ? Number(req.body.targetUserId) : null;
      if (!messageText) {
        return res.status(400).json({ error: "Xabar matnini kiriting." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const recipients = targetUserId
        ? await db
            .select()
            .from(users)
            .where(and(eq(users.id, targetUserId), sql`telegram_id IS NOT NULL`))
        : await db.select().from(users).where(sql`telegram_id IS NOT NULL`);

      let sentCount = 0;
      for (const recipient of recipients) {
        if (!recipient.telegramId) continue;
        const ok = await sendTelegramMessage(recipient.telegramId, messageText);
        if (ok) sentCount += 1;
      }

      await logAudit(
        "Admin",
        "telegram_broadcast",
        "telegram",
        targetUserId,
        `${sentCount} ta foydalanuvchiga yuborildi`
      );

      res.json({ sentCount, totalTargeted: recipients.length });
    } catch (error) {
      console.error("Telegram broadcast error:", error);
      res.status(500).json({ error: "Telegram xabarnoma yuborib bo'lmadi." });
    }
  });

  // Bidirectional Customer–Operator Live Chat CRM Endpoints
  router.get("/chats", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const statusFilter =
        typeof req.query.status === "string" ? req.query.status.trim() : "all";

      const threads = await db
        .select()
        .from(supportThreads)
        .orderBy(desc(supportThreads.lastMessageAt));

      const filtered =
        statusFilter === "open" || statusFilter === "closed"
          ? threads.filter((t) => t.status === statusFilter)
          : threads;

      const totalUnread = threads.reduce(
        (sum, t) => sum + Number(t.unreadAdminCount || 0),
        0
      );

      res.json({ threads: filtered, totalUnread });
    } catch (error) {
      console.error("Admin chats list error:", error);
      res.status(500).json({ error: "Suhbatlar ro'yxatini yuklab bo'lmadi." });
    }
  });

  router.get("/chats/tg-media/:fileId", async (req, res) => {
    try {
      const fileId = String(req.params.fileId || "").trim();
      if (!/^[A-Za-z0-9_-]{8,180}$/.test(fileId)) {
        return res.status(400).json({ error: "Yaroqsiz media ID." });
      }
      const token = getTelegramBotToken();
      if (!token) {
        return res.status(404).json({ error: "Telegram bot ulanmagan." });
      }
      const info = await callTelegramBotApi("getFile", { file_id: fileId });
      const filePath = info?.file_path;
      if (!filePath || typeof filePath !== "string") {
        return res.status(404).json({ error: "Media fayli topilmadi." });
      }
      const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
      if (!fileRes.ok) {
        return res.status(502).json({ error: "Media faylini yuklab bo'lmadi." });
      }
      const buf = Buffer.from(await fileRes.arrayBuffer());
      const contentType = filePath.toLowerCase().endsWith(".png")
        ? "image/png"
        : filePath.toLowerCase().endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
      const looksValid =
        (contentType === "image/png" &&
          buf.length >= 8 &&
          buf[0] === 0x89 &&
          buf[1] === 0x50 &&
          buf[2] === 0x4e &&
          buf[3] === 0x47) ||
        (contentType === "image/webp" &&
          buf.length >= 12 &&
          buf.subarray(0, 4).toString("ascii") === "RIFF" &&
          buf.subarray(8, 12).toString("ascii") === "WEBP") ||
        (contentType === "image/jpeg" &&
          buf.length >= 3 &&
          buf[0] === 0xff &&
          buf[1] === 0xd8 &&
          buf[2] === 0xff);
      if (!looksValid) {
        return res.status(415).json({ error: "Noto'g'ri rasm formati." });
      }
      res.setHeader("Content-Type", contentType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.send(buf);
    } catch (error) {
      console.error("Telegram media proxy error:", error);
      res.status(500).json({ error: "Media faylni ko'rsatib bo'lmadi." });
    }
  });

  router.get("/chats/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz suhbat ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const tRows = await db
        .select()
        .from(supportThreads)
        .where(eq(supportThreads.id, id))
        .limit(1);
      if (!tRows.length) {
        return res.status(404).json({ error: "Suhbat topilmadi." });
      }

      if (Number(tRows[0].unreadAdminCount || 0) > 0) {
        await db
          .update(supportThreads)
          .set({ unreadAdminCount: 0, updatedAt: new Date() })
          .where(eq(supportThreads.id, id));
      }

      const msgs = await db
        .select()
        .from(supportMessages)
        .where(eq(supportMessages.threadId, id))
        .orderBy(supportMessages.createdAt, supportMessages.id);

      res.json({
        thread: { ...tRows[0], unreadAdminCount: 0 },
        messages: msgs,
      });
    } catch (error) {
      console.error("Admin chat detail error:", error);
      res.status(500).json({ error: "Suhbat tarixini yuklab bo'lmadi." });
    }
  });

  router.post("/chats/:id/reply", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz suhbat ID." });
      }
      const text =
        typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 2000) : "";
      const photoUrl =
        typeof req.body?.photoUrl === "string" &&
        (req.body.photoUrl.startsWith("https://") || req.body.photoUrl.startsWith("/"))
          ? req.body.photoUrl.trim().slice(0, 500)
          : null;

      if (!text && !photoUrl) {
        return res.status(400).json({ error: "Xabar matni yoki rasm yuboring." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      let adminName = "Operator";
      if (req.auth?.userId && req.auth.userId > 0) {
        const uRows = await db
          .select({ firstName: users.firstName })
          .from(users)
          .where(eq(users.id, req.auth.userId))
          .limit(1);
        if (uRows[0]?.firstName) adminName = uRows[0].firstName;
      }

      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const publicOrigin = resolvePublicHttpsOrigin(host, proto);

      const delivered = await deliverAdminChatReplyToCustomer({
        threadId: id,
        adminName,
        text: text || null,
        photoUrl,
        publicOrigin,
      });

      await logAudit("Admin", "support_chat_replied", "support_threads", id, text.slice(0, 80));
      res.json(delivered);
    } catch (error: any) {
      console.error("Admin chat reply error:", error);
      const status = Number(error?.statusCode || 500);
      res.status(status).json({ error: error?.message || "Javob yuborib bo'lmadi." });
    }
  });

  router.patch("/chats/:id/status", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz suhbat ID." });
      }
      const status = req.body?.status === "closed" ? "closed" : "open";
      await ensureDatabaseReady();
      const db = getDb();

      const updated = await db
        .update(supportThreads)
        .set({ status, unreadAdminCount: 0, updatedAt: new Date() })
        .where(eq(supportThreads.id, id))
        .returning();

      if (!updated.length) {
        return res.status(404).json({ error: "Suhbat topilmadi." });
      }

      if (status === "closed" && updated[0].telegramId && isTelegramConfigured()) {
        await sendTelegramMessage(
          updated[0].telegramId,
          "✅ Murojaatingiz operator tomonidan yakunlandi. Yangi savol bo'lsa /chat yuboring."
        );
      }

      await logAudit("Admin", "support_chat_status", "support_threads", id, status);
      res.json({ thread: updated[0] });
    } catch (error) {
      console.error("Admin chat status error:", error);
      res.status(500).json({ error: "Suhbat holatini yangilab bo'lmadi." });
    }
  });

  // Partner Financial Settlements & Payouts Ledger ("Hisob-kitoblar")
  router.get("/payouts", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [allRests, allOrders, allPayouts] = await Promise.all([
        db.select().from(restaurants).orderBy(restaurants.id),
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(partnerPayouts).orderBy(desc(partnerPayouts.createdAt)),
      ]);

      const restNameMap = new Map(allRests.map((r) => [r.id, r.name]));
      const summaries = allRests.map((r) => {
        const restOrders = allOrders.filter(
          (o) => o.restaurantId === r.id && o.status !== "cancelled"
        );
        const grossSales = restOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
        const platformFees = restOrders.reduce((s, o) => s + Number(o.serviceFee || 0), 0);
        const netOwedTotal = restOrders.reduce((s, o) => {
          const subtotal = Number(o.subtotalAmount || 0);
          const extras = Number(o.birthdayExtrasTotal || 0);
          const selfDelivery = o.deliverySpeed === "scheduled" ? Number(o.deliveryFee || 0) : 0;
          const gross = subtotal + extras + selfDelivery;
          return (
            s +
            (gross > 0
              ? Math.min(Number(o.totalAmount || 0), gross)
              : Math.max(0, Number(o.totalAmount || 0) - Number(o.serviceFee || 0)))
          );
        }, 0);
        const paidTotal = allPayouts
          .filter((p) => p.restaurantId === r.id)
          .reduce((s, p) => s + Number(p.amount || 0), 0);
        return {
          restaurantId: r.id,
          restaurantName: r.name,
          slug: r.slug,
          legalName: decryptField(r.legalName) || r.name,
          stirInn: decryptField(r.stirInn) || null,
          mfo: decryptField(r.mfo) || null,
          bankAccount: decryptField(r.bankAccount) || null,
          ownerName: r.ownerName || null,
          ownerPhone: decryptField(r.ownerPhone) || r.phone || null,
          vatRate: Number(r.vatRate || 0),
          ordersCount: restOrders.length,
          grossSales,
          platformFees,
          netOwedTotal,
          paidTotal,
          balanceDue: Math.max(0, netOwedTotal - paidTotal),
        };
      });

      const enrichedPayouts = allPayouts.map((p) => ({
        ...p,
        referenceNote: p.note || p.referenceNumber || null,
        restaurantName: restNameMap.get(p.restaurantId) || `Hamkor #${p.restaurantId}`,
      }));

      res.json({ summaries, payouts: enrichedPayouts });
    } catch (error) {
      console.error("Admin payouts load error:", error);
      res.status(500).json({ error: "Hisob-kitob ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  router.post("/payouts", async (req, res) => {
    try {
      const restaurantId = Number(req.body?.restaurantId);
      if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
        return res.status(400).json({ error: "Hamkor restoranni tanlang." });
      }
      const amountCheck = parseStrictInt(req.body?.amount, {
        min: 1000,
        max: MAX_MONEY_UZS,
        fieldLabel: "To'lov summasi",
      });
      if (!amountCheck.ok) {
        return res.status(400).json({ error: amountCheck.error });
      }
      const amount = amountCheck.value;
      const paymentMethod = String(req.body?.paymentMethod || "Bank o'tkazmasi").trim().slice(0, 60);
      const periodLabel =
        typeof req.body?.periodLabel === "string" && req.body.periodLabel.trim()
          ? req.body.periodLabel.trim().slice(0, 60)
          : new Date().toLocaleDateString("uz-UZ", { month: "long", year: "numeric" });
      const referenceNote =
        typeof req.body?.referenceNote === "string" && req.body.referenceNote.trim()
          ? req.body.referenceNote.trim().slice(0, 240)
          : null;

      await ensureDatabaseReady();
      const db = getDb();
      const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];

      const inserted = await db
        .insert(partnerPayouts)
        .values({
          restaurantId,
          amount,
          paymentMethod,
          periodLabel,
          note: referenceNote,
        })
        .returning();

      if (rest.ownerTelegramId && isTelegramConfigured()) {
        await sendTelegramMessage(
          rest.ownerTelegramId,
          `💸 <b>Hamkor Hisob-Kitob To'lovi O'tkazildi!</b>\n\n🏪 <b>${rest.name}</b>\n💰 Summa: <b>${amount.toLocaleString()} so'm</b>\n💳 Usul: ${paymentMethod}\n📅 Davr: ${periodLabel}${
            referenceNote ? `\n📝 Izoh: ${referenceNote}` : ""
          }`
        ).catch(() => {});
      }

      await logAudit(
        "Admin",
        "partner_payout_recorded",
        "partner_payouts",
        inserted[0].id,
        `${rest.name}: ${amount.toLocaleString()} so'm (${paymentMethod})`
      );
      res.json({ payout: { ...inserted[0], referenceNote: inserted[0].note || null, restaurantName: rest.name } });
    } catch (error) {
      console.error("Create partner payout error:", error);
      res.status(500).json({ error: "To'lovni qayd qilib bo'lmadi." });
    }
  });

  // Partner Onboarding Applications ("Hamkor bo'ling" Review + Auto-Provisioning)
  router.get("/partner-applications", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(partnerApplications)
        .orderBy(desc(partnerApplications.createdAt));

      const decrypted = rows.map((row) => ({
        ...row,
        entityType: row.businessType,
        legalName: decryptField(row.legalName) || "",
        stirInn: decryptField(row.stirInn) || "",
        mfo: decryptField(row.mfo) || null,
        bankAccount: decryptField(row.bankAccount) || null,
        phone: decryptField(row.phone) || "",
        isEncrypted: Boolean(isEncryptedField(row.stirInn) || isEncryptedField(row.legalName)),
      }));

      res.json({ applications: decrypted });
    } catch (error) {
      console.error("Partner applications list error:", error);
      res.status(500).json({ error: "Hamkorlik arizalarini yuklab bo'lmadi." });
    }
  });

  router.patch("/partner-applications/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz ariza ID." });
      }
      const nextStatus = ["pending", "contacted", "rejected"].includes(req.body?.status)
        ? String(req.body.status)
        : null;
      const adminNote =
        typeof req.body?.adminNote === "string" ? req.body.adminNote.trim().slice(0, 300) || null : undefined;

      await ensureDatabaseReady();
      const db = getDb();
      const patch: Record<string, unknown> = { reviewedAt: new Date() };
      if (nextStatus) patch.status = nextStatus;
      if (adminNote !== undefined) patch.adminNote = adminNote;

      const updated = await db
        .update(partnerApplications)
        .set(patch)
        .where(eq(partnerApplications.id, id))
        .returning();

      if (!updated.length) {
        return res.status(404).json({ error: "Ariza topilmadi." });
      }
      const row = updated[0];
      await logAudit("Admin", "partner_application_updated", "partner_applications", id, `${row.applicationCode}: ${row.status}`).catch(() => {});

      if (row.telegramId && isTelegramConfigured() && (nextStatus === "contacted" || nextStatus === "rejected")) {
        const statusTitle =
          nextStatus === "contacted"
            ? "Arizangiz ko'rib chiqilmoqda (bog'lanildi) 📞"
            : "Arizangiz hozircha rad etildi ❌";
        const noteBlock = row.adminNote
          ? `\n💬 Izoh: <i>${escapeTelegramHtml(row.adminNote)}</i>`
          : "";
        await sendTelegramMessage(
          row.telegramId,
          `📢 <b>Hamkorlik arizasi holati yangilandi</b>\n\n` +
            `🆔 Kod: <code>${escapeTelegramHtml(row.applicationCode)}</code>\n` +
            `🏪 Brend: <b>${escapeTelegramHtml(row.businessName)}</b>\n` +
            `📊 Holat: <b>${statusTitle}</b>${noteBlock}`
        ).catch(() => {});
      }

      res.json({
        application: {
          ...row,
          entityType: row.businessType,
          legalName: decryptField(row.legalName) || "",
          stirInn: decryptField(row.stirInn) || "",
          mfo: decryptField(row.mfo) || null,
          bankAccount: decryptField(row.bankAccount) || null,
          phone: decryptField(row.phone) || "",
          isEncrypted: Boolean(isEncryptedField(row.stirInn)),
        },
      });
    } catch (error) {
      console.error("Update partner application error:", error);
      res.status(500).json({ error: "Ariza holatini yangilab bo'lmadi." });
    }
  });

  router.post("/partner-applications/:id/approve", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz ariza ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(partnerApplications)
        .where(eq(partnerApplications.id, id))
        .limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Ariza topilmadi." });
      }
      const appRow = rows[0];
      if (appRow.status === "approved" && appRow.createdRestaurantId) {
        const existingRest = await db
          .select()
          .from(restaurants)
          .where(eq(restaurants.id, appRow.createdRestaurantId))
          .limit(1);
        if (existingRest.length > 0) {
          return res.status(409).json({
            error: "Ushbu ariza allaqachon tasdiqlangan va kabinet yaratilgan.",
          });
        }
      }

      const existingAll = await db.select().from(restaurants);
      const baseSlug = slugify(appRow.businessName).slice(0, 22) || "hamkor";
      let protectedSlug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;
      while (existingAll.some((r) => r.slug.toLowerCase() === protectedSlug)) {
        protectedSlug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;
      }

      const baseLogin =
        (appRow.businessName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
          .slice(0, 12) || "hamkor") +
        "_" +
        crypto.randomBytes(2).toString("hex");
      let loginUsername = baseLogin;
      while (existingAll.some((r) => (r.loginUsername || "").toLowerCase() === loginUsername)) {
        loginUsername = `${baseLogin}_${Math.floor(Math.random() * 90 + 10)}`;
      }
      const initialPassword = `Sw-${crypto.randomBytes(4).toString("hex")}`;

      const decryptedPhone = decryptField(appRow.phone) || "";
      const vatRate = Number(req.body?.vatRate ?? (appRow.businessType === "MChJ" ? 12 : 0));

      const createdRestRows = await db
        .insert(restaurants)
        .values({
          slug: protectedSlug,
          name: appRow.businessName,
          partnerCategory: appRow.partnerCategory || "Pishiriqchi",
          description:
            appRow.description ||
            `${appRow.partnerCategory || "Pishiriqchi"} (${appRow.businessType}) rasmiy hamkori`,
          address: appRow.cityAddress,
          latitude:
            typeof appRow.latitude === "number" && Number.isFinite(appRow.latitude)
              ? appRow.latitude
              : null,
          longitude:
            typeof appRow.longitude === "number" && Number.isFinite(appRow.longitude)
              ? appRow.longitude
              : null,
          locationUpdatedAt:
            typeof appRow.latitude === "number" && typeof appRow.longitude === "number"
              ? new Date()
              : null,
          phone: decryptedPhone || null,
          specialties: Array.isArray(appRow.specialties) ? appRow.specialties : ["Tortlar"],
          ownerName: appRow.ownerName,
          ownerPhone: appRow.phone, // already AES-256 encrypted
          legalName: appRow.legalName, // already AES-256 encrypted
          stirInn: appRow.stirInn, // already AES-256 encrypted
          mfo: appRow.mfo || null, // already AES-256 encrypted
          bankAccount: appRow.bankAccount || null, // already AES-256 encrypted
          vatRate: [0, 12, 15].includes(vatRate) ? vatRate : 0,
          ownerTelegramId: appRow.telegramId || null,
          loginUsername,
          loginPasswordHash: hashPassword(initialPassword),
          isVerified: true,
          brandStatus: "approved",
          brandReviewedAt: new Date(),
          brandReviewNote: `Ariza ${appRow.applicationCode} asosida tasdiqlandi`,
          isActive: true,
          isAcceptingOrders: true,
        })
        .returning();

      const createdRest = createdRestRows[0];
      const adminNote =
        typeof req.body?.adminNote === "string" && req.body.adminNote.trim()
          ? req.body.adminNote.trim().slice(0, 300)
          : `Tasdiqlandi (${protectedSlug})`;

      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const publicOrigin = resolvePublicHttpsOrigin(host, proto) || "";
      const cabinetOrigin = (await resolveActiveCabinetOrigin(publicOrigin)) || publicOrigin;
      const portalPath = `/partner/${protectedSlug}`;
      const fullPortalUrl = cabinetOrigin ? `${cabinetOrigin}${portalPath}` : portalPath;

      const updatedAppRows = await db
        .update(partnerApplications)
        .set({
          status: "approved",
          adminNote,
          createdRestaurantId: createdRest.id,
          generatedSlug: protectedSlug,
          generatedPortalUrl: fullPortalUrl,
          reviewedAt: new Date(),
        })
        .where(eq(partnerApplications.id, id))
        .returning();

      const welcomeMessage =
        `🎉 Tabriklaymiz, ${appRow.businessName}!\n` +
        `Sizning SweetMarket hamkorlik arizangiz (${appRow.applicationCode}) tasdiqlandi.\n\n` +
        `🔐 Himoyalangan kabinet havolangiz:\n${fullPortalUrl}\n` +
        `👤 Login: ${loginUsername}\n` +
        `🔑 Vaqtinchalik parol: ${initialPassword}\n\n` +
        `Kabinetga kirgach Profil bo'limidan Telegram Auth va 2FA OTP himoyasini yoqib oling.`;

      if (appRow.telegramId && isTelegramConfigured()) {
        await sendTelegramMessage(
          appRow.telegramId,
          `🎉 <b>Tabriklaymiz, ${escapeTelegramHtml(appRow.businessName)}!</b>\n\n` +
            `Sizning SweetMarket hamkorlik arizangiz (<code>${escapeTelegramHtml(appRow.applicationCode)}</code>) <b>tasdiqlandi ✅</b>!\n\n` +
            `🔐 <b>Shaxsiy kabinet havolangiz:</b>\n${escapeTelegramHtml(fullPortalUrl)}\n` +
            `👤 Login: <code>${escapeTelegramHtml(loginUsername)}</code>\n` +
            `🔑 Parol: <code>${escapeTelegramHtml(initialPassword)}</code>\n\n` +
            `Kabinetga kirib parolingizni yangilang va Telegram 2FA himoyasini faollashtiring.`,
          fullPortalUrl.startsWith("https://")
            ? {
                reply_markup: {
                  inline_keyboard: [[{ text: "🔐 Hamkor Kabinetiga Kirish", url: fullPortalUrl }]],
                },
              }
            : undefined
        ).catch(() => {});
      }

      await logAudit(
        "Admin",
        "partner_application_approved",
        "restaurants",
        createdRest.id,
        `${appRow.applicationCode} -> /partner/${protectedSlug}`
      );

      res.json({
        restaurant: sanitizeRestaurant(createdRest),
        application: {
          ...updatedAppRows[0],
          entityType: updatedAppRows[0].businessType,
          legalName: decryptField(updatedAppRows[0].legalName) || "",
          stirInn: decryptField(updatedAppRows[0].stirInn) || "",
          mfo: decryptField(updatedAppRows[0].mfo) || null,
          bankAccount: decryptField(updatedAppRows[0].bankAccount) || null,
          phone: decryptedPhone,
          isEncrypted: true,
        },
        portalUrl: portalPath,
        fullPortalUrl,
        loginUsername,
        initialPassword,
        welcomeMessage,
      });
    } catch (error) {
      console.error("Approve partner application error:", error);
      res.status(500).json({ error: "Arizani tasdiqlab bo'lmadi." });
    }
  });

  // System Health & Integration Diagnostics + Manual Birthday Reminder Trigger
  router.get("/diagnostics", async (_req, res) => {
    try {
      const dbStart = Date.now();
      let dbOk = false;
      let remindersCount = 0;
      let encryptedPartnersCount = 0;
      let totalPartnersCount = 0;

      if (isDatabaseConfigured()) {
        dbOk = await ensureDatabaseReady();
        if (dbOk) {
          const db = getDb();
          const [remRows, restRows] = await Promise.all([
            db.select({ id: birthdayReminders.id }).from(birthdayReminders),
            db.select({ id: restaurants.id, stirInn: restaurants.stirInn, legalName: restaurants.legalName }).from(restaurants),
          ]);
          remindersCount = remRows.length;
          totalPartnersCount = restRows.length;
          encryptedPartnersCount = restRows.filter(
            (r) => isEncryptedField(r.stirInn) || isEncryptedField(r.legalName)
          ).length;
        }
      }
      const dbLatencyMs = Date.now() - dbStart;
      const webhookInfo = isTelegramConfigured()
        ? await getTelegramWebhookInfo().catch(() => null)
        : null;
      const imageProvider = detectImageProvider();

      res.json({
        diagnostics: {
          checkedAt: new Date().toISOString(),
          database: { ok: dbOk, latencyMs: dbLatencyMs },
          telegram: {
            configured: isTelegramConfigured(),
            botUsername: getTelegramBotUsername() || null,
            webhookUrl: webhookInfo?.url || null,
            pendingUpdates: webhookInfo?.pending_update_count ?? 0,
          },
          imageAi: {
            configured: Boolean(imageProvider),
            activeProvider: imageProvider,
            runwareConfigured: Boolean((process.env.RUNWARE_API_KEY || "").trim()),
            stabilityConfigured: Boolean((process.env.STABILITY_API_KEY || "").trim()),
            geminiConfigured: Boolean((process.env.GEMINI_API_KEY || "").trim()),
          },
          tolovgo: { configured: await isTolovGoConfiguredAsync() },
          blobStorage: { configured: isBlobConfigured() },
          encryption: {
            aes256Active: true,
            dedicatedKeyConfigured: Boolean((process.env.DATA_ENCRYPTION_KEY || "").trim()),
            encryptedPartnersCount,
            totalPartnersCount,
          },
          remindersCount,
        },
      });
    } catch (error) {
      console.error("Admin diagnostics error:", error);
      res.status(500).json({ error: "Tizim diagnostikasini o'tkazib bo'lmadi." });
    }
  });

  router.post("/reminders/run-now", async (req, res) => {
    try {
      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto);
      const result = await runBirthdayRemindersCheck(origin);
      await logAudit(
        "Admin",
        "birthday_reminders_triggered",
        "birthday_reminders",
        null,
        `Tekshirildi: ${result.checked}, Yuborildi: ${result.sent}`
      );
      res.json(result);
    } catch (error) {
      console.error("Run reminders error:", error);
      res.status(500).json({ error: "Eslatmalarni tekshirib bo'lmadi." });
    }
  });

  // Financial Monitoring: Turnover, Configured Commission Markup (%/Fixed), Taxes & Net Profit
  router.get("/monitoring", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();

      const period = String(req.query.period || "30d");
      const statusMode = String(req.query.statusMode || "active"); // active | paid
      const fromParam = typeof req.query.from === "string" ? req.query.from : "";
      const toParam = typeof req.query.to === "string" ? req.query.to : "";

      const now = new Date();
      let startDate: Date | null = null;
      let endDate: Date | null = null;

      if (period === "today") {
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      } else if (period === "7d") {
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      } else if (period === "30d") {
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      } else if (period === "month") {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      } else if (period === "custom") {
        if (fromParam) {
          const parsed = new Date(`${fromParam}T00:00:00`);
          if (!Number.isNaN(parsed.getTime())) startDate = parsed;
        }
        if (toParam) {
          const parsed = new Date(`${toParam}T23:59:59.999`);
          if (!Number.isNaN(parsed.getTime())) endDate = parsed;
        }
      }

      const [canonicalCfg, allOrders, allRestaurants] = await Promise.all([
        getCanonicalStoreSettings(db),
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(restaurants),
      ]);

      const cfg = canonicalCfg || ({} as any);
      const commissionMode: "percent" | "fixed" | "both" =
        cfg.platformCommissionMode === "fixed"
          ? "fixed"
          : cfg.platformCommissionMode === "both"
          ? "both"
          : "percent";
      const commissionPercent = Number(cfg.platformCommissionPercent ?? cfg.serviceFeePercent ?? 5);
      const commissionFixed = Number(cfg.platformCommissionFixed ?? 0);
      const turnoverTaxName = String(cfg.turnoverTaxName || "Aylanma (oborot) solig'i");
      const turnoverTaxPercent = Number(cfg.turnoverTaxPercent ?? 4);
      const turnoverTaxBase: "gross_turnover" | "platform_commission" =
        cfg.turnoverTaxBase === "gross_turnover" ? "gross_turnover" : "platform_commission";
      const extraTaxes: Array<{
        id: string;
        name: string;
        type: "percent" | "fixed";
        rate: number;
        base: "gross_turnover" | "platform_commission";
        isActive: boolean;
      }> = Array.isArray(cfg.extraTaxesJson) ? cfg.extraTaxesJson : [];

      const restMap = new Map(allRestaurants.map((r) => [r.id, r]));

      const filteredOrders = allOrders.filter((o) => {
        if (o.status === "cancelled") return false;
        if (statusMode === "paid" && o.paymentStatus !== "paid" && o.status !== "completed") {
          return false;
        }
        const dt = new Date(o.createdAt);
        if (startDate && dt < startDate) return false;
        if (endDate && dt > endDate) return false;
        return true;
      });

      const cancelledCount = allOrders.filter((o) => {
        if (o.status !== "cancelled") return false;
        const dt = new Date(o.createdAt);
        if (startDate && dt < startDate) return false;
        if (endDate && dt > endDate) return false;
        return true;
      }).length;

      let grossTurnover = 0;
      let itemsGross = 0;
      let deliveryCollected = 0;
      let serviceFeeCollected = 0;
      let platformRevenueTotal = 0;
      let turnoverTaxTotal = 0;
      let extraTaxesTotal = 0;
      let partnerShareTotal = 0;

      const extraTaxAccumulator = new Map<
        string,
        { id: string; name: string; type: string; rate: number; base: string; totalAmount: number }
      >();
      for (const tx of extraTaxes) {
        if (tx.isActive) {
          extraTaxAccumulator.set(tx.id, {
            id: tx.id,
            name: tx.name,
            type: tx.type,
            rate: Number(tx.rate || 0),
            base: tx.base,
            totalAmount: 0,
          });
        }
      }

      const categoryMap = new Map<
        string,
        { category: string; ordersCount: number; grossTurnover: number; platformRevenue: number; totalTaxes: number; netProfit: number }
      >();
      for (const cat of ["Pishiriqchi", "Restoran", "Sexchi", "SweetMarket"]) {
        categoryMap.set(cat, {
          category: cat,
          ordersCount: 0,
          grossTurnover: 0,
          platformRevenue: 0,
          totalTaxes: 0,
          netProfit: 0,
        });
      }

      const orderRows = filteredOrders.map((ord) => {
        const rest = ord.restaurantId ? restMap.get(ord.restaurantId) : null;
        const categoryName = rest?.partnerCategory || "SweetMarket";

        const gross = Number(ord.totalAmount || 0);
        const subtotalItems = Number(ord.subtotalAmount || 0) + Number(ord.birthdayExtrasTotal || 0);
        const delivery = Number(ord.deliveryFee || 0);
        const collectedSvc = Number(ord.serviceFee || 0);

        let platformCut = 0;
        if (commissionMode === "percent") {
          platformCut = Math.round(gross * (commissionPercent / 100));
        } else if (commissionMode === "fixed") {
          platformCut = commissionFixed;
        } else {
          platformCut = Math.round(gross * (commissionPercent / 100)) + commissionFixed;
        }

        const turnoverBaseAmt = turnoverTaxBase === "platform_commission" ? platformCut : gross;
        const turnoverTaxAmt = Math.round(turnoverBaseAmt * (turnoverTaxPercent / 100));

        let orderExtraTaxAmt = 0;
        for (const tx of extraTaxes) {
          if (!tx.isActive) continue;
          const baseAmt = tx.base === "platform_commission" ? platformCut : gross;
          const amt =
            tx.type === "percent"
              ? Math.round(baseAmt * (Number(tx.rate || 0) / 100))
              : Math.round(Number(tx.rate || 0));
          orderExtraTaxAmt += amt;
          const acc = extraTaxAccumulator.get(tx.id);
          if (acc) acc.totalAmount += amt;
        }

        const orderTotalTaxes = turnoverTaxAmt + orderExtraTaxAmt;
        const orderNetProfit = platformCut - orderTotalTaxes;
        const partnerShare = Math.max(0, gross - platformCut - delivery);

        grossTurnover += gross;
        itemsGross += subtotalItems;
        deliveryCollected += delivery;
        serviceFeeCollected += collectedSvc;
        platformRevenueTotal += platformCut;
        turnoverTaxTotal += turnoverTaxAmt;
        extraTaxesTotal += orderExtraTaxAmt;
        partnerShareTotal += partnerShare;

        const catBucket =
          categoryMap.get(categoryName) ||
          categoryMap.get("SweetMarket")!;
        catBucket.ordersCount += 1;
        catBucket.grossTurnover += gross;
        catBucket.platformRevenue += platformCut;
        catBucket.totalTaxes += orderTotalTaxes;
        catBucket.netProfit += orderNetProfit;

        return {
          id: ord.id,
          orderNumber: ord.orderNumber,
          createdAt: ord.createdAt,
          status: ord.status,
          paymentStatus: ord.paymentStatus,
          paymentMethod: ord.paymentMethod,
          restaurantName: rest?.name || "SweetMarket",
          partnerCategory: categoryName,
          grossTurnover: gross,
          deliveryFee: delivery,
          collectedServiceFee: collectedSvc,
          platformCut,
          turnoverTax: turnoverTaxAmt,
          extraTaxes: orderExtraTaxAmt,
          totalTaxes: orderTotalTaxes,
          netProfit: orderNetProfit,
          partnerShare,
        };
      });

      const totalTaxes = turnoverTaxTotal + extraTaxesTotal;
      const netProfit = platformRevenueTotal - totalTaxes;
      const profitMarginPercent =
        platformRevenueTotal > 0 ? Math.round((netProfit / platformRevenueTotal) * 10000) / 100 : 0;
      const taxableTurnover =
        turnoverTaxBase === "platform_commission" ? platformRevenueTotal : grossTurnover;

      const taxBreakdown = [
        {
          id: "turnover_tax",
          name: turnoverTaxName,
          type: "percent",
          rate: turnoverTaxPercent,
          base: turnoverTaxBase,
          totalAmount: turnoverTaxTotal,
        },
        ...Array.from(extraTaxAccumulator.values()),
      ];

      res.json({
        period,
        statusMode,
        summary: {
          ordersCount: filteredOrders.length,
          cancelledCount,
          grossTurnover,
          taxableTurnover,
          itemsGross,
          deliveryCollected,
          serviceFeeCollected,
          platformRevenue: platformRevenueTotal,
          turnoverTaxTotal,
          extraTaxesTotal,
          totalTaxes,
          netProfit,
          profitMarginPercent,
          partnerShareTotal,
          avgOrderValue:
            filteredOrders.length > 0 ? Math.round(grossTurnover / filteredOrders.length) : 0,
        },
        taxBreakdown,
        byCategory: Array.from(categoryMap.values()).filter((c) => c.ordersCount > 0 || c.category !== "SweetMarket"),
        orders: orderRows.slice(0, 150),
        config: {
          platformCommissionMode: commissionMode,
          platformCommissionPercent: commissionPercent,
          platformCommissionFixed: commissionFixed,
          turnoverTaxName,
          turnoverTaxPercent,
          turnoverTaxBase,
          extraTaxesJson: extraTaxes,
        },
      });
    } catch (error) {
      console.error("Admin monitoring error:", error);
      res.status(500).json({ error: "Monitoring ma'lumotlarini hisoblab bo'lmadi." });
    }
  });

  // Native Android & Partner API Keys, Security Policies, Filters & DOCX Guide
  const VALID_API_SCOPES = ["catalog", "auth", "orders", "ai_cake", "profile", "reminders", "legal"];

  function normalizeScopes(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [...VALID_API_SCOPES];
    const clean = raw
      .map((s) => String(s).trim())
      .filter((s) => VALID_API_SCOPES.includes(s));
    return clean.length > 0 ? Array.from(new Set(clean)) : [...VALID_API_SCOPES];
  }

  router.get("/api-keys", requireAdmin, async (_req, res) => {
    try {
      const db = getDb();
      const [rows, st] = await Promise.all([
        db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt)),
        getCanonicalStoreSettings(db),
      ]);
      res.json({
        ok: true,
        apiKeys: rows,
        securityConfig: {
          androidApiEnabled: st?.androidApiEnabled ?? true,
          androidMinVersionCode: Number(st?.androidMinVersionCode ?? 1),
          androidMaintenanceMessage:
            st?.androidMaintenanceMessage ||
            "Ilovada texnik yangilanish ishlari olib borilmoqda. Tez orada qaytamiz.",
        },
        availableScopes: VALID_API_SCOPES,
      });
    } catch (err) {
      console.error("List API keys error:", err);
      res.status(500).json({ ok: false, error: "API kalitlarini yuklab bo'lmadi." });
    }
  });

  router.post("/api-keys", requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          ok: false,
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      const body = req.body || {};
      const keyName = String(body.name || "Android Native App").trim().slice(0, 80);
      if (keyName.length < 2) {
        return res.status(400).json({ ok: false, error: "API kalit nomi kamida 2 ta belgi bo'lishi kerak." });
      }
      const bId = String(body.bundleId || "uz.sweetmarket.app").trim().slice(0, 120);
      const sha256Cert =
        typeof body.sha256Cert === "string" && body.sha256Cert.trim()
          ? body.sha256Cert.trim().slice(0, 160)
          : null;
      const limit = Math.max(10, Math.min(5000, Math.round(Number(body.rateLimitPerMinute || 120))));
      const minAppVersionCode = Math.max(1, Math.min(999999, Math.round(Number(body.minAppVersionCode || 1))));
      const enforceBundleId = Boolean(body.enforceBundleId);
      const requireSignature = Boolean(body.requireSignature);
      const allowedIps =
        typeof body.allowedIps === "string" && body.allowedIps.trim()
          ? body.allowedIps.trim().slice(0, 500)
          : null;
      const allowedScopes = normalizeScopes(body.allowedScopes);

      const randomToken = "sm_live_" + crypto.randomBytes(18).toString("hex");
      const signingSecret = "sm_sec_" + crypto.randomBytes(24).toString("hex");

      const db = getDb();
      const inserted = await db
        .insert(apiKeys)
        .values({
          key: randomToken,
          signingSecret,
          name: keyName,
          bundleId: bId,
          sha256Cert,
          enforceBundleId,
          requireSignature,
          minAppVersionCode,
          rateLimitPerMinute: limit,
          allowedIps,
          allowedScopes,
          isActive: true,
        })
        .returning();

      const fp = getClientSecurityFingerprint(req);
      await logAudit(
        req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        "create_api_key",
        "api_key",
        inserted[0]?.id,
        `${keyName} (${bId})`,
        fp.ip,
        true
      );

      res.json({ ok: true, apiKey: inserted[0] });
    } catch (err) {
      console.error("Create API key error:", err);
      res.status(500).json({ ok: false, error: "API kalitini yaratib bo'lmadi." });
    }
  });

  router.patch("/api-keys/:id", requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const keyId = Number(req.params.id) || 0;
      if (!keyId || keyId <= 0) {
        return res.status(400).json({ ok: false, error: "Noto'g'ri API kalit ID." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          ok: false,
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      const body = req.body || {};
      const patch: Record<string, any> = { updatedAt: new Date() };

      if (typeof body.name === "string" && body.name.trim()) {
        patch.name = body.name.trim().slice(0, 80);
      }
      if (typeof body.bundleId === "string" && body.bundleId.trim()) {
        patch.bundleId = body.bundleId.trim().slice(0, 120);
      }
      if (typeof body.sha256Cert === "string") {
        patch.sha256Cert = body.sha256Cert.trim().slice(0, 160) || null;
      }
      if (typeof body.allowedIps === "string") {
        patch.allowedIps = body.allowedIps.trim().slice(0, 500) || null;
      }
      if (typeof body.enforceBundleId === "boolean") {
        patch.enforceBundleId = body.enforceBundleId;
      }
      if (typeof body.requireSignature === "boolean") {
        patch.requireSignature = body.requireSignature;
      }
      if (typeof body.isActive === "boolean") {
        patch.isActive = body.isActive;
      }
      if (body.rateLimitPerMinute !== undefined) {
        patch.rateLimitPerMinute = Math.max(10, Math.min(5000, Math.round(Number(body.rateLimitPerMinute || 120))));
      }
      if (body.minAppVersionCode !== undefined) {
        patch.minAppVersionCode = Math.max(1, Math.min(999999, Math.round(Number(body.minAppVersionCode || 1))));
      }
      if (Array.isArray(body.allowedScopes)) {
        patch.allowedScopes = normalizeScopes(body.allowedScopes);
      }
      if (body.rotateKey === true) {
        patch.key = "sm_live_" + crypto.randomBytes(18).toString("hex");
      }
      if (body.rotateSecret === true) {
        patch.signingSecret = "sm_sec_" + crypto.randomBytes(24).toString("hex");
      }

      const db = getDb();
      const updated = await db
        .update(apiKeys)
        .set(patch)
        .where(eq(apiKeys.id, keyId))
        .returning();

      if (!updated.length) {
        return res.status(404).json({ ok: false, error: "API kaliti topilmadi." });
      }

      const fp = getClientSecurityFingerprint(req);
      await logAudit(
        req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        "update_api_key",
        "api_key",
        keyId,
        body.rotateKey ? "Kalit yangilandi (rotate)" : `Yangilandi: ${updated[0].name}`,
        fp.ip,
        true
      );

      res.json({ ok: true, apiKey: updated[0] });
    } catch (err) {
      console.error("Update API key error:", err);
      res.status(500).json({ ok: false, error: "API kalitini yangilab bo'lmadi." });
    }
  });

  router.delete("/api-keys/:id", requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const keyId = Number(req.params.id) || 0;
      if (!keyId || keyId <= 0) {
        return res.status(400).json({ ok: false, error: "Noto'g'ri API kalit ID." });
      }
      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          ok: false,
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }
      const db = getDb();
      await db.delete(apiKeys).where(eq(apiKeys.id, keyId));
      const fp = getClientSecurityFingerprint(req);
      await logAudit(
        req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        "delete_api_key",
        "api_key",
        keyId,
        `API kalit #${keyId} o'chirildi`,
        fp.ip,
        true
      );
      res.json({ ok: true, message: "API kaliti muvaffaqiyatli o'chirildi." });
    } catch (err) {
      console.error("Delete API key error:", err);
      res.status(500).json({ ok: false, error: "API kalitini o'chirib bo'lmadi." });
    }
  });

  router.patch("/api-security", requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const existing = await getCanonicalStoreSettings(db);
      const patch: Record<string, any> = { updatedAt: new Date() };
      if (typeof req.body?.androidApiEnabled === "boolean") {
        patch.androidApiEnabled = req.body.androidApiEnabled;
      }
      if (req.body?.androidMinVersionCode !== undefined) {
        patch.androidMinVersionCode = Math.max(
          1,
          Math.min(999999, Math.round(Number(req.body.androidMinVersionCode || 1)))
        );
      }
      if (typeof req.body?.androidMaintenanceMessage === "string") {
        patch.androidMaintenanceMessage =
          req.body.androidMaintenanceMessage.trim().slice(0, 300) ||
          "Ilovada texnik yangilanish ishlari olib borilmoqda. Tez orada qaytamiz.";
      }

      if (existing) {
        const updatedRows = await db
          .update(storeSettings)
          .set(patch)
          .returning();
        const canonicalUpdated = updatedRows.find((r) => r.id === existing.id) || updatedRows[0];
        await logAudit(
          req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
          "update_android_api_security",
          "store_settings",
          existing.id
        );
        return res.json({
          ok: true,
          securityConfig: {
            androidApiEnabled: canonicalUpdated.androidApiEnabled,
            androidMinVersionCode: canonicalUpdated.androidMinVersionCode,
            androidMaintenanceMessage: canonicalUpdated.androidMaintenanceMessage,
          },
        });
      }
      res.status(404).json({ ok: false, error: "Sozlamalar topilmadi." });
    } catch (err) {
      console.error("Update API security error:", err);
      res.status(500).json({ ok: false, error: "Global API himoyasini saqlab bo'lmadi." });
    }
  });

  router.get("/api-docs/docx", requireAdmin, async (req, res) => {
    try {
      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const origin = resolvePublicHttpsOrigin(host, proto) || "https://sweetmarket.uz";

      const db = getDb();
      const [keys, canonicalSettings] = await Promise.all([
        db.select().from(apiKeys).where(eq(apiKeys.isActive, true)).limit(1),
        getCanonicalStoreSettings(db),
      ]);

      const buffer = await buildAndroidApiDocx({
        baseUrl: origin,
        sampleApiKey: keys[0]?.key || "sm_live_android_dev_key_2026",
        sampleBundleId: keys[0]?.bundleId || "uz.sweetmarket.app",
        minVersionCode: Math.max(
          Number(canonicalSettings?.androidMinVersionCode || 1),
          Number(keys[0]?.minAppVersionCode || 1)
        ),
      });

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="SweetMarket_Kotlin_Android_API_Guide.docx"'
      );
      res.send(buffer);
    } catch (err) {
      console.error("Admin API DOCX download error:", err);
      res.status(500).json({ ok: false, error: "DOCX hujjatni yuklab bo'lmadi." });
    }
  });

  // Security Patents & Intrusion Incidents CRM endpoints
  router.get("/security-alerts", async (_req, res) => {
    try {
      const data = await listSecurityIncidents(80);
      res.json(data);
    } catch (error) {
      console.error("List security alerts error:", error);
      res.status(500).json({ error: "Xavfsizlik patentlarini yuklab bo'lmadi." });
    }
  });

  router.post("/security-alerts/read-all", async (_req, res) => {
    try {
      await markAllSecurityIncidentsRead();
      res.json({ ok: true });
    } catch (error) {
      console.error("Mark all security alerts read error:", error);
      res.status(500).json({ error: "Holatni yangilab bo'lmadi." });
    }
  });

  router.post("/security-alerts/:id/read", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Patent ID noto'g'ri." });
      }
      const ok = await markSecurityIncidentRead(id);
      if (!ok) return res.status(404).json({ error: "Patent topilmadi." });
      res.json({ ok: true });
    } catch (error) {
      console.error("Mark security alert read error:", error);
      res.status(500).json({ error: "Patent holatini saqlab bo'lmadi." });
    }
  });

  router.post("/security-alerts/:id/unblock", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Patent ID noto'g'ri." });
      }
      const actor = req.auth?.isMasterAdmin ? "Master Admin" : "Admin";
      const incident = await unblockSecurityIncidentByIdOrIp({ id, actor });
      if (!incident) return res.status(404).json({ error: "Bloklangan yozuv topilmadi." });
      res.json({ ok: true, incident });
    } catch (error) {
      console.error("Unblock security alert error:", error);
      res.status(500).json({ error: "IP blokini yechib bo'lmadi." });
    }
  });

  router.post("/security-alerts/:id/reblock", async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Patent ID noto'g'ri." });
      }
      const durationMinutes = Number(req.body?.durationMinutes || 60);
      const actor = req.auth?.isMasterAdmin ? "Master Admin" : "Admin";
      const incident = await reblockSecurityIncident(id, durationMinutes, actor);
      if (!incident) return res.status(404).json({ error: "Patent topilmadi." });
      res.json({ ok: true, incident });
    } catch (error) {
      console.error("Reblock security alert error:", error);
      res.status(500).json({ error: "IP ni qayta bloklab bo'lmadi." });
    }
  });

  router.delete("/security-alerts/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Patent ID noto'g'ri." });
      }
      const deleted = await deleteSecurityIncident(id);
      if (!deleted) return res.status(404).json({ error: "Patent topilmadi." });
      res.json({ ok: true });
    } catch (error) {
      console.error("Delete security alert error:", error);
      res.status(500).json({ error: "Patentni o'chirib bo'lmadi." });
    }
  });

  router.get("/ready-cake-requests", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [reqs, allProducts, allRests, allUsers] = await Promise.all([
        db.select().from(readyCakeEditRequests).orderBy(desc(readyCakeEditRequests.createdAt)).limit(100),
        db.select({ id: products.id, name: products.name, imageUrl: products.imageUrl, price: products.price }).from(products),
        db.select({ id: restaurants.id, name: restaurants.name }).from(restaurants),
        db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone }).from(users),
      ]);
      const pMap = new Map(allProducts.map((p) => [p.id, p]));
      const rMap = new Map(allRests.map((r) => [r.id, r]));
      const uMap = new Map(allUsers.map((u) => [u.id, u]));
      res.json({
        requests: reqs.map((item) => {
          const prod = pMap.get(item.productId);
          const rest = item.restaurantId ? rMap.get(item.restaurantId) : null;
          const cust = uMap.get(item.userId);
          return {
            ...item,
            productName: prod?.name || "Mahsulot",
            productImage: prod?.imageUrl || null,
            productBasePrice: prod?.price ?? null,
            restaurantName: rest?.name || null,
            customerName: cust ? `${cust.firstName}${cust.lastName ? " " + cust.lastName : ""}` : "Mijoz",
            customerPhone: item.deliveryPhone || cust?.phone || null,
          };
        }),
      });
    } catch (error) {
      console.error("Admin ready cake requests fetch error:", error);
      res.status(500).json({ error: "Arizalarni yuklab bo'lmadi." });
    }
  });

  registerPitchDeckAdminRoutes(router);
  registerMailAdminRoutes(router);
  registerMailOAuthAdminRoutes(router);

  return router;
}
