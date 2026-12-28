import crypto from "crypto";
import net from "net";
import type { Request } from "express";
import { and, desc, eq, gt, isNull, lt, sql as drizzleSql } from "drizzle-orm";
import {
  ensureAdminCredentialSchema,
  ensureDatabaseReady,
  getCanonicalAdminCredential,
  getDb,
  isDatabaseConfigured,
} from "../db/index.ts";
import {
  adminCredentials,
  adminPasskeys,
  adminWebauthnChallenges,
  auditLogs,
  mailOauthTokens,
  type AdminTrustedDeviceEntry,
} from "../db/schema.ts";
import {
  getEnvAdminTelegramIds,
  hashPassword,
  signInternalHmac,
  timingSafeStringMatch,
  verifyInternalHmac,
  verifyPassword,
  type SessionPayload,
} from "./auth.ts";
import {
  normalizeClientIp,
  reportSessionHijackAttempt,
  resolveRequestGeoTelemetry,
} from "./intrusionDefense.ts";
import {
  escapeTelegramHtml,
  isTelegramConfigured,
  sendTelegramMessage,
} from "./telegramHelpers.ts";
import { verifyTotpToken } from "./totp.ts";

export type IpBindingMode = "off" | "subnet" | "strict";

export interface ClientSecurityFingerprint {
  ip: string;
  ipPrefix: string;
  ipHash: string;
  ipPrefixHash: string;
  uaRaw: string;
  uaLabel: string;
  uaHash: string;
  deviceFingerprint: string;
}

const STEP_UP_TTL_SECONDS = 5 * 60;
let lastAuditChainHash = "";

function shortHmac(val: string): string {
  return signInternalHmac(val).slice(0, 24);
}

export function summarizeUserAgent(rawUa?: string | null): string {
  const ua = String(rawUa || "").trim();
  if (!ua) return "Noma'lum qurilma";

  let browser = "Brauzer";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";
  else if (/Telegram/i.test(ua)) browser = "Telegram WebView";
  else if (/curl|wget|python|postman|insomnia/i.test(ua)) browser = "CLI / API Mijoz";

  let os = "Noma'lum OS";
  if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Linux/i.test(ua)) os = "Linux";

  return `${browser} / ${os}`;
}

export function computeIpPrefix(ip: string): string {
  const clean = String(ip || "").replace(/^::ffff:/i, "").trim();
  const ver = net.isIP(clean);
  if (ver === 4) {
    const parts = clean.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    }
  }
  if (ver === 6) {
    // Expand compressed IPv6 safely into 8 hextets and take /48 (first 3 hextets)
    const [leftRaw, rightRaw] = clean.split("::");
    const left = leftRaw ? leftRaw.split(":").filter(Boolean) : [];
    const right = rightRaw ? rightRaw.split(":").filter(Boolean) : [];
    const missing = Math.max(0, 8 - left.length - right.length);
    const full = [...left, ...Array(missing).fill("0"), ...right]
      .slice(0, 8)
      .map((h) => h.padStart(4, "0").toLowerCase());
    if (full.length >= 3) {
      return `${full[0]}:${full[1]}:${full[2]}::/48`;
    }
  }
  return clean || "unknown";
}

export function getClientSecurityFingerprint(req: Request): ClientSecurityFingerprint {
  const ip = normalizeClientIp(req);
  const ipPrefix = computeIpPrefix(ip);
  const uaRaw = String(req.get("user-agent") || "")
    .replace(/[\r\n<>]/g, "")
    .trim()
    .slice(0, 260);
  const uaLabel = summarizeUserAgent(uaRaw);
  const ipHash = shortHmac(`ip:${ip}`);
  const ipPrefixHash = shortHmac(`ipp:${ipPrefix}`);
  const uaHash = shortHmac(`ua:${uaLabel}:${uaRaw.toLowerCase().slice(0, 120)}`);
  const deviceFingerprint = shortHmac(`dev:${uaHash}:${ipPrefixHash}`).slice(0, 16);

  return {
    ip,
    ipPrefix,
    ipHash,
    ipPrefixHash,
    uaRaw: uaRaw || "Noma'lum qurilma",
    uaLabel,
    uaHash,
    deviceFingerprint,
  };
}

function ipv4ToUint32(ip: string): number | null {
  if (net.isIP(ip) !== 4) return null;
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return null;
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

export function isIpAllowedByList(ip: string, rawAllowlist?: string | null): boolean {
  const raw = String(rawAllowlist || "").trim();
  if (!raw) return true;

  const entries = raw
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  if (!entries.length) return true;

  const cleanIp = String(ip || "").replace(/^::ffff:/i, "").trim();
  if (!cleanIp || cleanIp === "unknown") return false;
  const ipInt = ipv4ToUint32(cleanIp);

  for (const entry of entries) {
    if (entry.includes("/")) {
      const [base, maskStr] = entry.split("/");
      const bits = Number(maskStr);
      const baseInt = ipv4ToUint32(base.trim());
      if (baseInt !== null && ipInt !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32) {
        const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
        if ((ipInt & mask) === (baseInt & mask)) {
          return true;
        }
      } else if (net.isIP(cleanIp) === 6 && bits === 48) {
        if (computeIpPrefix(cleanIp) === computeIpPrefix(base.trim())) {
          return true;
        }
      }
      continue;
    }

    if (cleanIp.toLowerCase() === entry.replace(/^::ffff:/i, "").toLowerCase()) {
      return true;
    }
  }

  return false;
}

export async function ensureCanonicalAdminCredential(): Promise<
  typeof adminCredentials.$inferSelect | null
> {
  if (!isDatabaseConfigured()) return null;
  await ensureDatabaseReady();
  await ensureAdminCredentialSchema();
  let cred = await getCanonicalAdminCredential();
  if (!cred) {
    const db = getDb();
    const inserted = await db
      .insert(adminCredentials)
      .values({
        label: "Master Admin",
        isMasterAdmin: true,
        sessionVersion: 1,
        panicLocked: false,
        loginAlertEnabled: true,
        stepUpRequired: true,
        bindSessionToDevice: true,
        bindSessionToIp: "subnet",
      })
      .returning();
    cred = inserted[0] || null;
  }
  return cred;
}

export async function verifyAdminSessionBinding(
  req: Request,
  payload: SessionPayload
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  panicLocked?: boolean;
  reason?: string;
}> {
  if (!isDatabaseConfigured()) {
    return { ok: true };
  }

  const cred = await getCanonicalAdminCredential().catch(() => null);
  if (!cred) {
    return { ok: true };
  }

  if (cred.panicLocked) {
    return {
      ok: false,
      status: 423,
      panicLocked: true,
      reason: "panic_locked",
      error:
        "Tizim Favqulodda Panic rejimida bloklangan. Telegram orqali /unpanic buyrug'i bilan oching.",
    };
  }

  const expectedSv = Number(cred.sessionVersion || 1);
  if (typeof payload.sv !== "number" || payload.sv !== expectedSv) {
    return {
      ok: false,
      status: 401,
      reason: "session_version_revoked",
      error: "Barcha admin sessiyalari yangilangan yoki bekor qilingan. Qaytadan kiring.",
    };
  }

  const fp = getClientSecurityFingerprint(req);

  if (!isIpAllowedByList(fp.ip, cred.allowedAdminIps)) {
    await reportSessionHijackAttempt(req, {
      userId: payload.userId,
      reason: "ip_not_allowlisted",
      detail: `Ruxsat etilmagan IP (${fp.ip}) bilan admin sessiyasidan foydalanishga urinildi.`,
    }).catch(() => {});
    return {
      ok: false,
      status: 403,
      reason: "ip_not_allowlisted",
      error: "Sizning IP manzilingiz admin xavfsizlik ro'yxatida (Allowlist) ruxsat etilmagan.",
    };
  }

  if (cred.bindSessionToDevice) {
    if (!payload.ua || !timingSafeStringMatch(payload.ua, fp.uaHash)) {
      await reportSessionHijackAttempt(req, {
        userId: payload.userId,
        reason: "device_ua_mismatch",
        detail: `Cookie boshqa qurilma/brauzerda ishlatildi (${fp.uaLabel}, IP: ${fp.ip}).`,
      }).catch(() => {});
      return {
        ok: false,
        status: 401,
        reason: "device_ua_mismatch",
        error: "Sessiya boshqa brauzer/qurilmaga mos kelmadi va xavfsizlik uchun tugatildi.",
      };
    }
  }

  const ipMode = (cred.bindSessionToIp || "subnet") as IpBindingMode;
  if (ipMode === "strict") {
    if (!payload.ip || !timingSafeStringMatch(payload.ip, fp.ipHash)) {
      await reportSessionHijackAttempt(req, {
        userId: payload.userId,
        reason: "strict_ip_mismatch",
        detail: `Strict IP himoyasi buzildi: sessiya boshqa IP manzildan (${fp.ip}) keldi.`,
      }).catch(() => {});
      return {
        ok: false,
        status: 401,
        reason: "strict_ip_mismatch",
        error: "IP manzilingiz o'zgargani sababli sessiya tugatildi (Strict IP rejimi).",
      };
    }
  } else if (ipMode === "subnet") {
    if (!payload.ipp || !timingSafeStringMatch(payload.ipp, fp.ipPrefixHash)) {
      await reportSessionHijackAttempt(req, {
        userId: payload.userId,
        reason: "subnet_ip_mismatch",
        detail: `Tarmoq hududi (/24 subnet) keskin o'zgardi (${fp.ipPrefix}, IP: ${fp.ip}).`,
      }).catch(() => {});
      return {
        ok: false,
        status: 401,
        reason: "subnet_ip_mismatch",
        error: "Tarmoq hududingiz keskin o'zgargani sababli sessiya xavfsizlik uchun yopildi.",
      };
    }
  }

  return { ok: true };
}

export async function getAdminPasskeyCount(): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  await ensureDatabaseReady();
  const db = getDb();
  const rows = await db.select({ id: adminPasskeys.id }).from(adminPasskeys);
  return rows.length;
}

export function createStepUpToken(params: {
  userId: number;
  sessionVersion: number;
  uaHash: string;
  method: string;
}): string {
  const exp = Math.floor(Date.now() / 1000) + STEP_UP_TTL_SECONDS;
  const body = Buffer.from(
    JSON.stringify({
      userId: params.userId,
      sv: params.sessionVersion,
      ua: params.uaHash,
      method: params.method,
      exp,
    })
  ).toString("base64url");
  const sig = signInternalHmac(`stepup:${body}`);
  return `${body}.${sig}`;
}

export function verifyStepUpToken(
  token: string,
  expected: { userId: number; sessionVersion: number; uaHash: string }
): { ok: boolean; method?: string } {
  try {
    const parts = String(token || "").trim().split(".");
    if (parts.length !== 2) return { ok: false };
    const [body, sig] = parts;
    if (!verifyInternalHmac(`stepup:${body}`, sig)) {
      return { ok: false };
    }
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      userId: number;
      sv: number;
      ua: string;
      method: string;
      exp: number;
    };
    if (!parsed || parsed.exp < Math.floor(Date.now() / 1000)) {
      return { ok: false };
    }
    if (parsed.userId !== expected.userId || parsed.sv !== expected.sessionVersion) {
      return { ok: false };
    }
    if (!parsed.ua || !timingSafeStringMatch(parsed.ua, expected.uaHash)) {
      return { ok: false };
    }
    return { ok: true, method: parsed.method || "stepup" };
  } catch {
    return { ok: false };
  }
}

export async function consumeAdminActionOtp(
  cred: typeof adminCredentials.$inferSelect,
  rawCode: string,
  allowedPurposes: string[] = ["step_up"]
): Promise<{ ok: boolean; error?: string }> {
  const code = String(rawCode || "").replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: "6 xonali tasdiqlash kodi kiritilishi kerak." };
  }
  const db = getDb();
  if (
    !cred.actionOtpHash ||
    !cred.actionOtpExpiresAt ||
    !allowedPurposes.includes(cred.actionOtpPurpose || "") ||
    new Date(cred.actionOtpExpiresAt) <= new Date()
  ) {
    return { ok: false, error: "Tasdiqlash kodi muddati tugagan yoki yuborilmagan." };
  }
  if ((cred.actionOtpAttempts || 0) >= 5) {
    return { ok: false, error: "Noto'g'ri kodlar ko'payib ketdi. Yangi kod so'rang." };
  }

  const valid = cred.actionOtpHash.includes(":")
    ? verifyPassword(code, cred.actionOtpHash)
    : timingSafeStringMatch(
        crypto.createHash("sha256").update(`admin-otp:${code}`).digest("hex"),
        cred.actionOtpHash
      );
  if (!valid) {
    await db
      .update(adminCredentials)
      .set({
        actionOtpAttempts: (cred.actionOtpAttempts || 0) + 1,
        updatedAt: new Date(),
      })
      .where(eq(adminCredentials.id, cred.id));
    return { ok: false, error: "Tasdiqlash kodi noto'g'ri." };
  }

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

  return { ok: true };
}

export async function verifyAdminSecondFactorCode(
  cred: typeof adminCredentials.$inferSelect,
  rawCode: string,
  allowedPurposes: string[] = ["step_up"]
): Promise<{ ok: boolean; method?: "totp" | "telegram"; error?: string }> {
  const code = String(rawCode || "").replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: "6 xonali tasdiqlash kodi kiritilishi kerak." };
  }

  if (cred.isTotpEnabled && cred.totpSecret) {
    if (verifyTotpToken({ secret: cred.totpSecret, token: code })) {
      return { ok: true, method: "totp" };
    }
  }

  if (
    cred.actionOtpHash &&
    cred.actionOtpExpiresAt &&
    allowedPurposes.includes(cred.actionOtpPurpose || "") &&
    new Date(cred.actionOtpExpiresAt) > new Date()
  ) {
    const tgRes = await consumeAdminActionOtp(cred, code, allowedPurposes);
    if (tgRes.ok) {
      return { ok: true, method: "telegram" };
    }
    return { ok: false, error: tgRes.error || "Kod noto'g'ri." };
  }

  return { ok: false, error: "Tasdiqlash kodi noto'g'ri yoki muddati tugagan." };
}

export async function getAvailableStepUpMethods(
  cred?: typeof adminCredentials.$inferSelect | null
): Promise<{
  totp: boolean;
  telegram: boolean;
  passkey: boolean;
  hasAnyFactor: boolean;
}> {
  const passkeyCount = await getAdminPasskeyCount().catch(() => 0);
  const totp = Boolean(cred?.isTotpEnabled && cred?.totpSecret);
  const telegram = Boolean(isTelegramConfigured() && getEnvAdminTelegramIds().length > 0);
  const passkey = passkeyCount > 0;
  return {
    totp,
    telegram,
    passkey,
    hasAnyFactor: totp || telegram || passkey,
  };
}

export async function enforceAdminStepUpFromReq(
  req: Request,
  userId: number,
  inlineOtpCode?: string
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  stepUpRequired?: boolean;
  methods?: { totp: boolean; telegram: boolean; passkey: boolean };
  methodUsed?: string;
}> {
  if (!isDatabaseConfigured()) {
    return { ok: true, methodUsed: "local_dev" };
  }

  const cred = await ensureCanonicalAdminCredential();
  if (!cred || cred.stepUpRequired === false) {
    return { ok: true, methodUsed: "disabled" };
  }

  const methods = await getAvailableStepUpMethods(cred);
  if (!methods.hasAnyFactor) {
    return { ok: true, methodUsed: "no_factor_configured" };
  }

  const fp = getClientSecurityFingerprint(req);
  const sv = Number(cred.sessionVersion || 1);

  const headerToken = String(req.get("x-admin-stepup") || "").trim();
  if (headerToken) {
    const tokenRes = verifyStepUpToken(headerToken, {
      userId,
      sessionVersion: sv,
      uaHash: fp.uaHash,
    });
    if (tokenRes.ok) {
      return { ok: true, methodUsed: tokenRes.method || "stepup_token" };
    }
  }

  const codeCandidate =
    inlineOtpCode ||
    (typeof req.body?.stepUpCode === "string" ? req.body.stepUpCode : "") ||
    (typeof req.body?.otpCode === "string" ? req.body.otpCode : "");

  if (codeCandidate && /^\d{6}$/.test(codeCandidate.replace(/\s+/g, ""))) {
    const verified = await verifyAdminSecondFactorCode(cred, codeCandidate, [
      "step_up",
      "totp_disable",
      "password_change",
      "login_otp_config",
    ]);
    if (verified.ok) {
      return { ok: true, methodUsed: verified.method };
    }
    return {
      ok: false,
      status: 428,
      stepUpRequired: true,
      methods: { totp: methods.totp, telegram: methods.telegram, passkey: methods.passkey },
      error: verified.error || "Step-Up tasdiqlash kodi noto'g'ri.",
    };
  }

  return {
    ok: false,
    status: 428,
    stepUpRequired: true,
    methods: { totp: methods.totp, telegram: methods.telegram, passkey: methods.passkey },
    error: "Ushbu muhim amal uchun qayta 2FA (Step-Up) yoki Passkey tasdiqlashi talab qilinadi.",
  };
}

export async function triggerAdminPanicLockdown(params: {
  actor: string;
  reason: string;
  sourceIp?: string;
  lockLogin?: boolean;
}): Promise<{
  sessionVersion: number;
  revokedOauthCount: number;
  panicLocked: boolean;
}> {
  const cred = await ensureCanonicalAdminCredential();
  if (!cred) {
    return { sessionVersion: 1, revokedOauthCount: 0, panicLocked: Boolean(params.lockLogin) };
  }

  const db = getDb();
  const now = new Date();
  const lock = params.lockLogin !== false;
  const nextVersion = Number(cred.sessionVersion || 1) + 1;

  await db
    .update(adminCredentials)
    .set({
      sessionVersion: nextVersion,
      panicLocked: lock,
      panicLockedAt: lock ? now : null,
      panicLockedBy: lock ? params.actor.slice(0, 120) : null,
      updatedAt: now,
    })
    .where(eq(adminCredentials.id, cred.id));

  const revokedRows = await db
    .update(mailOauthTokens)
    .set({ revokedAt: now })
    .where(isNull(mailOauthTokens.revokedAt))
    .returning({ id: mailOauthTokens.id });

  await writeAdminAuditLog({
    actor: params.actor,
    action: lock ? "admin_panic_lockdown" : "admin_sessions_revoked_all",
    entityType: "admin_security",
    entityId: `v${nextVersion}`,
    details: `${params.reason} (Session v${nextVersion}, OAuth tokenlar bekor qilindi: ${revokedRows.length} ta).`,
    ipAddress: params.sourceIp,
    critical: true,
  });

  if (isTelegramConfigured()) {
    const adminIds = getEnvAdminTelegramIds();
    const timeText = now.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
    const text =
      `🛑 <b>${lock ? "FAVQULODDA PANIC BLOKLASH FAOLLASHTIRILDI!" : "BARCHA ADMIN SESSIYALARI TUGATILDI"}</b>\n\n` +
      `👤 Tashabbuskor: <b>${escapeTelegramHtml(params.actor)}</b>\n` +
      `📌 Sabab: ${escapeTelegramHtml(params.reason)}\n` +
      `🔢 Yangi sessiya versiyasi: <code>v${nextVersion}</code>\n` +
      `🔌 Bekor qilingan AI/OAuth tokenlar: <b>${revokedRows.length} ta</b>\n` +
      `🕒 Vaqt: ${escapeTelegramHtml(timeText)}\n\n` +
      (lock
        ? `🔒 Yangi admin kirishlari bloklandi. Tiklash uchun <code>/unpanic</code> yuboring yoki quyidagi tugmani bosing.`
        : `✅ Barcha eski sessiyalar yopildi. Endi ishonchli qurilmadan qayta kirishingiz mumkin.`);

    for (const adminId of adminIds) {
      sendTelegramMessage(adminId, text, {
        ...(lock
          ? {
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🔓 Panic blokni yechish (/unpanic)", callback_data: "adm_unpanic" }],
                ],
              },
            }
          : {}),
      }).catch(() => {});
    }
  }

  return {
    sessionVersion: nextVersion,
    revokedOauthCount: revokedRows.length,
    panicLocked: lock,
  };
}

export async function unlockAdminPanic(params: { actor: string }): Promise<{
  sessionVersion: number;
  panicLocked: boolean;
}> {
  const cred = await ensureCanonicalAdminCredential();
  if (!cred) {
    return { sessionVersion: 1, panicLocked: false };
  }
  const db = getDb();
  const now = new Date();
  await db
    .update(adminCredentials)
    .set({
      panicLocked: false,
      panicLockedAt: null,
      panicLockedBy: null,
      updatedAt: now,
    })
    .where(eq(adminCredentials.id, cred.id));

  await writeAdminAuditLog({
    actor: params.actor,
    action: "admin_panic_unlocked",
    entityType: "admin_security",
    entityId: `v${cred.sessionVersion}`,
    details: `Panic bloklash Master Admin (${params.actor}) tomonidan yechildi.`,
    critical: true,
  });

  return {
    sessionVersion: Number(cred.sessionVersion || 1),
    panicLocked: false,
  };
}

export function isTrustedDevice(
  cred: typeof adminCredentials.$inferSelect | null | undefined,
  fingerprint: string
): boolean {
  const list = Array.isArray(cred?.trustedDevicesJson) ? cred!.trustedDevicesJson : [];
  return list.some((d) => d.fingerprint === fingerprint);
}

export async function trustAdminDeviceFingerprint(
  fingerprint: string,
  meta?: { label?: string; ip?: string }
): Promise<boolean> {
  const cred = await ensureCanonicalAdminCredential();
  if (!cred) return false;
  const db = getDb();
  const cleanFp = String(fingerprint || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  if (!cleanFp) return false;

  const existing: AdminTrustedDeviceEntry[] = Array.isArray(cred.trustedDevicesJson)
    ? cred.trustedDevicesJson
    : [];
  const filtered = existing.filter((d) => d.fingerprint !== cleanFp);
  const nextList: AdminTrustedDeviceEntry[] = [
    {
      fingerprint: cleanFp,
      label: String(meta?.label || "Ishonchli qurilma").slice(0, 80),
      ip: String(meta?.ip || "—").slice(0, 64),
      addedAt: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, 12);

  await db
    .update(adminCredentials)
    .set({ trustedDevicesJson: nextList, updatedAt: new Date() })
    .where(eq(adminCredentials.id, cred.id));

  return true;
}

export async function removeTrustedAdminDevice(fingerprint: string): Promise<AdminTrustedDeviceEntry[]> {
  const cred = await ensureCanonicalAdminCredential();
  if (!cred) return [];
  const db = getDb();
  const existing: AdminTrustedDeviceEntry[] = Array.isArray(cred.trustedDevicesJson)
    ? cred.trustedDevicesJson
    : [];
  const nextList = existing.filter((d) => d.fingerprint !== fingerprint);
  await db
    .update(adminCredentials)
    .set({ trustedDevicesJson: nextList, updatedAt: new Date() })
    .where(eq(adminCredentials.id, cred.id));
  return nextList;
}

export async function notifyMasterAdminLogin(params: {
  req: Request;
  method: string;
  role: string;
  isMasterAdmin: boolean;
  actorLabel?: string;
}): Promise<void> {
  if (!isTelegramConfigured()) return;
  const cred = await getCanonicalAdminCredential().catch(() => null);
  if (cred && cred.loginAlertEnabled === false) return;

  const adminIds = getEnvAdminTelegramIds();
  if (!adminIds.length) return;

  const fp = getClientSecurityFingerprint(params.req);
  const geo = await resolveRequestGeoTelemetry(params.req, fp.ip).catch(() => ({
    country: "O'zbekiston",
    region: "Aniqlanmagan",
    city: "Aniqlanmagan",
    isp: "Aniqlanmagan",
    timezone: "Asia/Tashkent",
    coordinates: null,
  }));
  const trusted = isTrustedDevice(cred, fp.deviceFingerprint);
  const timeText = new Date().toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });

  const msg =
    `${trusted ? "🔐" : "⚠️"} <b>ADMIN PANELGA KIRILDI!</b>\n\n` +
    `👤 Subyekt: <b>${escapeTelegramHtml(params.actorLabel || params.role.toUpperCase())}</b>${
      params.isMasterAdmin ? " (Master Admin)" : ""
    }\n` +
    `🔑 Usul: <code>${escapeTelegramHtml(params.method)}</code>\n` +
    `🌐 IP: <code>${escapeTelegramHtml(fp.ip)}</code> (${escapeTelegramHtml(fp.ipPrefix)})\n` +
    `📍 Hudud: <b>${escapeTelegramHtml(`${geo.country}, ${geo.city}`)}</b> (${escapeTelegramHtml(geo.isp)})\n` +
    `📱 Qurilma: <code>${escapeTelegramHtml(fp.uaLabel)}</code> ${
      trusted ? "✅ <i>(Ishonchli qurilma)</i>" : "🆕 <i>(Yangi qurilma!)</i>"
    }\n` +
    `🕒 Vaqt: ${escapeTelegramHtml(timeText)}\n\n` +
    `Agar bu siz bo'lmasangiz, 1 soniyada barcha sessiyalarni bloklang:`;

  const inlineKeyboard: Array<Array<{ text: string; callback_data: string }>> = [
    [{ text: "🚨 Bu men emasman! Hammasini blokla", callback_data: "adm_panic_kill" }],
  ];
  if (!trusted) {
    inlineKeyboard.push([
      {
        text: "✅ Ha, bu men (Ishonchli qurilma)",
        callback_data: `adm_trust_dev:${fp.deviceFingerprint}`,
      },
    ]);
  }

  for (const adminId of adminIds) {
    sendTelegramMessage(adminId, msg, {
      reply_markup: { inline_keyboard: inlineKeyboard },
    }).catch(() => {});
  }
}

const CRITICAL_AUDIT_PREFIXES = [
  "admin_",
  "security_",
  "mail_oauth_",
  "api_key_",
  "customer_role_",
  "platform_",
  "totp_",
  "passkey_",
  "password_",
  "login_otp_",
];

export async function writeAdminAuditLog(params: {
  actor: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: string;
  ipAddress?: string;
  critical?: boolean;
}): Promise<void> {
  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      await db.insert(auditLogs).values({
        actor: params.actor,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : null,
        details: params.details || null,
      });
    } catch (err) {
      console.error("Failed to persist admin audit log:", err);
    }
  }

  const isCritical =
    Boolean(params.critical) ||
    CRITICAL_AUDIT_PREFIXES.some((prefix) => params.action.startsWith(prefix));

  if (isCritical) {
    mirrorAuditToImmutableChannel(params).catch(() => {});
  }
}

export async function mirrorAuditToImmutableChannel(params: {
  actor: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: string;
  ipAddress?: string;
}): Promise<boolean> {
  if (!isTelegramConfigured()) return false;

  let channelId = (process.env.ADMIN_AUDIT_CHANNEL_ID || "").trim();
  if (isDatabaseConfigured()) {
    const cred = await getCanonicalAdminCredential().catch(() => null);
    if (cred?.immutableAuditChatId && cred.immutableAuditChatId.trim()) {
      channelId = cred.immutableAuditChatId.trim();
    }
  }
  if (!channelId) return false;

  const ts = new Date().toISOString();
  const payloadStr = `${lastAuditChainHash}|${ts}|${params.actor}|${params.action}|${
    params.entityType
  }|${params.entityId ?? ""}|${params.details ?? ""}`;
  const chainHash = crypto.createHash("sha256").update(payloadStr).digest("hex").slice(0, 16);
  lastAuditChainHash = chainHash;

  const tashkentTime = new Date().toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
  const text =
    `📜 <b>IMMUTABLE AUDIT LOG</b>\n` +
    `⚡ Amal: <code>${escapeTelegramHtml(params.action)}</code>\n` +
    `👤 Subyekt: <b>${escapeTelegramHtml(params.actor)}</b>\n` +
    `📦 Obyekt: <code>${escapeTelegramHtml(params.entityType)}${
      params.entityId !== undefined && params.entityId !== null ? `#${escapeTelegramHtml(params.entityId)}` : ""
    }</code>\n` +
    (params.ipAddress ? `🌐 IP: <code>${escapeTelegramHtml(params.ipAddress)}</code>\n` : "") +
    (params.details ? `📝 Tafsilot: ${escapeTelegramHtml(params.details)}\n` : "") +
    `🕒 Vaqt: ${escapeTelegramHtml(tashkentTime)}\n` +
    `🔗 Integrity Tag: <code>${chainHash}</code>`;

  const res = await sendTelegramMessage(channelId, text);
  return Boolean(res);
}

// =========================================================================
// WebAuthn / Passkey helpers (Stateless Serverless via Neon PostgreSQL)
// =========================================================================

export function resolveWebAuthnConfig(req: Request): {
  rpID: string;
  rpName: string;
  expectedOrigins: string[];
} {
  const protoRaw = (req.get("x-forwarded-proto") || req.protocol || "https")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const hostRaw = (req.get("x-forwarded-host") || req.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const hostname = hostRaw.split(":")[0] || "localhost";
  const proto = protoRaw === "http" && (hostname === "localhost" || hostname === "127.0.0.1") ? "http" : "https";

  const rpID =
    hostname === "www.sweetmarket.uz" || hostname.endsWith(".sweetmarket.uz")
      ? "sweetmarket.uz"
      : hostname;

  const expectedOrigins = new Set<string>();
  if (hostRaw) {
    expectedOrigins.add(`${proto}://${hostRaw}`);
  }
  const envOrigins = [
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
  ];
  for (const raw of envOrigins) {
    const t = (raw || "").trim();
    if (!t || t === "MY_APP_URL") continue;
    try {
      const parsed = new URL(t);
      if (parsed.hostname === rpID || parsed.hostname.endsWith(`.${rpID}`)) {
        expectedOrigins.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed env origin
    }
  }
  if (hostname === "sweetmarket.uz" || hostname === "www.sweetmarket.uz") {
    expectedOrigins.add("https://www.sweetmarket.uz");
    expectedOrigins.add("https://sweetmarket.uz");
  }

  return {
    rpID,
    rpName: "SweetMarket Master Admin",
    expectedOrigins: Array.from(expectedOrigins),
  };
}

export function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function base64UrlToUint8Array(str: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(String(str || ""), "base64url");
  const ab = new ArrayBuffer(buf.length);
  const view = new Uint8Array(ab);
  view.set(buf);
  return view;
}

export async function issueWebAuthnChallenge(params: {
  challenge: string;
  purpose: "register" | "login" | "step_up";
  userId?: number;
  ttlSeconds?: number;
}): Promise<void> {
  await ensureDatabaseReady();
  await ensureAdminCredentialSchema();
  const db = getDb();
  const now = new Date();
  await db.delete(adminWebauthnChallenges).where(lt(adminWebauthnChallenges.expiresAt, now)).catch(() => {});

  const challengeHash = crypto
    .createHash("sha256")
    .update(`wa:${params.purpose}:${params.challenge}`)
    .digest("hex");
  const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? 300) * 1000);

  await db
    .insert(adminWebauthnChallenges)
    .values({
      challengeHash,
      challenge: params.challenge,
      purpose: params.purpose,
      userId: params.userId ?? 0,
      expiresAt,
    })
    .onConflictDoNothing();
}

export async function consumeWebAuthnChallenge(params: {
  challenge: string;
  purpose: "register" | "login" | "step_up";
  userId?: number;
}): Promise<boolean> {
  await ensureDatabaseReady();
  await ensureAdminCredentialSchema();
  const db = getDb();
  const now = new Date();
  const challengeHash = crypto
    .createHash("sha256")
    .update(`wa:${params.purpose}:${params.challenge}`)
    .digest("hex");

  const deleted = await db
    .delete(adminWebauthnChallenges)
    .where(
      and(
        eq(adminWebauthnChallenges.challengeHash, challengeHash),
        eq(adminWebauthnChallenges.purpose, params.purpose),
        gt(adminWebauthnChallenges.expiresAt, now)
      )
    )
    .returning({ id: adminWebauthnChallenges.id, userId: adminWebauthnChallenges.userId });

  if (!deleted.length) return false;
  if (params.userId !== undefined && deleted[0].userId !== 0 && deleted[0].userId !== params.userId) {
    return false;
  }
  return true;
}

export async function getAdminPasskeySummaryList() {
  if (!isDatabaseConfigured()) return [];
  await ensureDatabaseReady();
  await ensureAdminCredentialSchema();
  const db = getDb();
  const rows = await db
    .select({
      id: adminPasskeys.id,
      label: adminPasskeys.label,
      deviceType: adminPasskeys.deviceType,
      backedUp: adminPasskeys.backedUp,
      transports: adminPasskeys.transports,
      createdBy: adminPasskeys.createdBy,
      lastUsedAt: adminPasskeys.lastUsedAt,
      createdAt: adminPasskeys.createdAt,
    })
    .from(adminPasskeys)
    .orderBy(desc(adminPasskeys.createdAt));

  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    deviceType: r.deviceType,
    backedUp: r.backedUp,
    transports: r.transports || [],
    createdBy: r.createdBy || null,
    lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export type DecoyEntryMode = "off" | "duress_only" | "always_decoy";

export function normalizePuzzlePattern(rawPattern: unknown): number[] | null {
  if (!Array.isArray(rawPattern)) return null;
  const cleaned: number[] = [];
  const seen = new Set<number>();
  for (const item of rawPattern) {
    const n = Number(item);
    if (!Number.isInteger(n) || n < 1 || n > 9) return null;
    if (seen.has(n)) return null;
    seen.add(n);
    cleaned.push(n);
  }
  if (cleaned.length < 4 || cleaned.length > 9) return null;
  return cleaned;
}

export function hashDecoyPuzzleSecret(pattern: number[], rawPin?: string): string {
  const pin = String(rawPin || "").trim();
  return hashPassword(`pattern:${pattern.join("-")}|pin:${pin}`);
}

export function verifyDecoyPuzzleAnswer(
  cred: typeof adminCredentials.$inferSelect | null | undefined,
  rawPattern: unknown,
  rawPin?: unknown
): boolean {
  if (!cred?.decoyPuzzleHash) return false;
  const pattern = normalizePuzzlePattern(rawPattern);
  if (!pattern) return false;
  const pin = typeof rawPin === "string" ? rawPin.trim() : "";
  if (cred.decoyHasPin && !pin) return false;
  return verifyPassword(`pattern:${pattern.join("-")}|pin:${pin}`, cred.decoyPuzzleHash);
}

export function createDecoySessionToken(req: Request, trigger = "duress"): string {
  const fp = getClientSecurityFingerprint(req);
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 8;
  const body = Buffer.from(
    JSON.stringify({
      role: "decoy_admin",
      trigger,
      ua: fp.uaHash,
      exp,
    })
  ).toString("base64url");
  const sig = signInternalHmac(`decoy_sess:${body}`);
  return `${body}.${sig}`;
}

export function verifyDecoySessionToken(req: Request, rawToken?: string | null): boolean {
  try {
    const parts = String(rawToken || "").trim().split(".");
    if (parts.length !== 2) return false;
    const [body, sig] = parts;
    if (!verifyInternalHmac(`decoy_sess:${body}`, sig)) return false;
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      role?: string;
      ua?: string;
      exp?: number;
    };
    if (!parsed || parsed.role !== "decoy_admin" || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    const fp = getClientSecurityFingerprint(req);
    return Boolean(parsed.ua && timingSafeStringMatch(parsed.ua, fp.uaHash));
  } catch {
    return false;
  }
}

export function createDecoyGateToken(req: Request, sessionVersion: number): string {
  const fp = getClientSecurityFingerprint(req);
  const exp = Math.floor(Date.now() / 1000) + 3 * 60;
  const body = Buffer.from(
    JSON.stringify({
      gate: "unlocked",
      sv: sessionVersion,
      ua: fp.uaHash,
      exp,
    })
  ).toString("base64url");
  const sig = signInternalHmac(`decoy_gate:${body}`);
  return `${body}.${sig}`;
}

export function verifyDecoyGateToken(
  req: Request,
  rawToken?: string | null,
  expectedSessionVersion = 1
): boolean {
  try {
    const parts = String(rawToken || "").trim().split(".");
    if (parts.length !== 2) return false;
    const [body, sig] = parts;
    if (!verifyInternalHmac(`decoy_gate:${body}`, sig)) return false;
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      gate?: string;
      sv?: number;
      ua?: string;
      exp?: number;
    };
    if (!parsed || parsed.gate !== "unlocked" || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    if (parsed.sv !== expectedSessionVersion) return false;
    const fp = getClientSecurityFingerprint(req);
    return Boolean(parsed.ua && timingSafeStringMatch(parsed.ua, fp.uaHash));
  } catch {
    return false;
  }
}

export function buildDecoySandboxDataset() {
  const now = Date.now();
  const days = ["Dush", "Sesh", "Chor", "Pay", "Jum", "Shan", "Yak"];
  const revenueSeries = [1420000, 1890000, 1650000, 2340000, 2780000, 3420000, 2910000].map(
    (rev, idx) => ({
      day: days[idx],
      revenue: rev,
      orders: 7 + idx * 2,
    })
  );

  return {
    metrics: {
      totalRevenue: 16410000,
      todayRevenue: 2910000,
      totalOrders: 142,
      todayOrders: 19,
      activeProducts: 24,
      lowStockProducts: 2,
      activePartners: 5,
      pendingPayouts: 3840000,
    },
    revenueSeries,
    orders: [
      {
        id: 4821,
        orderCode: "SM-4821",
        customerName: "Dilnoza Karimova",
        phone: "+998 90 *** 14 22",
        address: "Yunusobod t., 11-mavze, 24-uy",
        itemsSummary: "Qulupnayli Napoleon (1.5 kg) x1",
        totalAmount: 245000,
        status: "delivering",
        paymentMethod: "TolovGo",
        paymentStatus: "paid",
        courierName: "Azizbek R.",
        createdAt: new Date(now - 28 * 60 * 1000).toISOString(),
      },
      {
        id: 4820,
        orderCode: "SM-4820",
        customerName: "Javohir Tursunov",
        phone: "+998 93 *** 88 05",
        address: "Mirzo Ulug'bek t., Buyuk Ipak Yo'li 42",
        itemsSummary: "Belgiya Shokoladli Medovik x1, Makaron to'plam x1",
        totalAmount: 360000,
        status: "preparing",
        paymentMethod: "Payme",
        paymentStatus: "paid",
        courierName: "Sarvar K.",
        createdAt: new Date(now - 54 * 60 * 1000).toISOString(),
      },
      {
        id: 4819,
        orderCode: "SM-4819",
        customerName: "Madina Umarova",
        phone: "+998 97 *** 31 90",
        address: "Chilonzor t., 6-kvartal, 18-uy",
        itemsSummary: "Pistali Malinali Bento Tort x2",
        totalAmount: 290000,
        status: "pending",
        paymentMethod: "Naqd",
        paymentStatus: "pending",
        courierName: null,
        createdAt: new Date(now - 95 * 60 * 1000).toISOString(),
      },
      {
        id: 4818,
        orderCode: "SM-4818",
        customerName: "Otabek Alimov",
        phone: "+998 99 *** 55 11",
        address: "Yakkasaroy t., Shota Rustaveli 71",
        itemsSummary: "Royal Red Velvet (2 kg) x1",
        totalAmount: 420000,
        status: "completed",
        paymentMethod: "TolovGo",
        paymentStatus: "paid",
        courierName: "Azizbek R.",
        createdAt: new Date(now - 4 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 4817,
        orderCode: "SM-4817",
        customerName: "Sevara Xamidova",
        phone: "+998 91 *** 72 40",
        address: "Shayxontohur t., Labzak 12",
        itemsSummary: "Klassik Tiramisu Porsiya x4",
        totalAmount: 196000,
        status: "completed",
        paymentMethod: "Click",
        paymentStatus: "paid",
        courierName: "Behruz M.",
        createdAt: new Date(now - 6 * 60 * 60 * 1000).toISOString(),
      },
    ],
    products: [
      {
        id: 301,
        name: "Qulupnayli Napoleon Klassik",
        category: "Tortlar",
        price: 245000,
        stock: 14,
        salesCount: 64,
        seller: "Safia Lab Toshkent",
        isActive: true,
      },
      {
        id: 302,
        name: "Belgiya Shokoladli Medovik",
        category: "Tortlar",
        price: 215000,
        stock: 9,
        salesCount: 51,
        seller: "Bon! Patisserie",
        isActive: true,
      },
      {
        id: 303,
        name: "Pistali Malinali Bento Tort",
        category: "Bento Tortlar",
        price: 145000,
        stock: 3,
        salesCount: 88,
        seller: "Creme Studio",
        isActive: true,
      },
      {
        id: 304,
        name: "Royal Red Velvet Bayram",
        category: "Bayram Tortlari",
        price: 420000,
        stock: 6,
        salesCount: 29,
        seller: "La Tartine",
        isActive: true,
      },
      {
        id: 305,
        name: "Fransuz Makaron To'plami (12 dona)",
        category: "Pirojniylar",
        price: 145000,
        stock: 2,
        salesCount: 73,
        seller: "Bon! Patisserie",
        isActive: true,
      },
      {
        id: 306,
        name: "Klassik Italyancha Tiramisu",
        category: "Pirojniylar",
        price: 49000,
        stock: 18,
        salesCount: 112,
        seller: "Creme Studio",
        isActive: true,
      },
    ],
    restaurants: [
      {
        id: 11,
        name: "Safia Lab Toshkent",
        partnerCategory: "Restoran",
        address: "Yunusobod t., Amir Temur 98",
        rating: "4.9",
        monthlySales: 5840000,
        commissionPercent: 12,
        isVerified: true,
        isActive: true,
      },
      {
        id: 12,
        name: "Bon! Patisserie",
        partnerCategory: "Pishiriqchi",
        address: "Mirzo Ulug'bek t., Mustaqillik 52",
        rating: "4.8",
        monthlySales: 4320000,
        commissionPercent: 12,
        isVerified: true,
        isActive: true,
      },
      {
        id: 13,
        name: "Creme Studio",
        partnerCategory: "Sexchi",
        address: "Chilonzor t., Bunyodkor 14",
        rating: "4.9",
        monthlySales: 3910000,
        commissionPercent: 10,
        isVerified: true,
        isActive: true,
      },
    ],
    customers: [
      { id: 901, firstName: "Dilnoza Karimova", ordersCount: 9, totalSpent: 2140000, bonusCoins: 45000, role: "customer" },
      { id: 902, firstName: "Javohir Tursunov", ordersCount: 6, totalSpent: 1580000, bonusCoins: 22000, role: "customer" },
      { id: 903, firstName: "Madina Umarova", ordersCount: 12, totalSpent: 3490000, bonusCoins: 68000, role: "customer" },
      { id: 904, firstName: "Otabek Alimov", ordersCount: 4, totalSpent: 980000, bonusCoins: 15000, role: "customer" },
    ],
    apiKeys: [
      {
        id: 81,
        name: "SweetMarket Android Production",
        bundleId: "uz.sweetmarket.app",
        maskedKey: "sm_live_98a1••••••••44f0",
        isActive: true,
        rateLimitPerMinute: 180,
      },
      {
        id: 82,
        name: "Partner Courier Sync",
        bundleId: "uz.sweetmarket.courier",
        maskedKey: "sm_live_32c7••••••••91b2",
        isActive: true,
        rateLimitPerMinute: 120,
      },
    ],
    auditLogs: [
      {
        id: 701,
        actor: "Master Admin",
        action: "order_status_updated",
        details: "SM-4821 -> Yetkazilmoqda (Azizbek R.)",
        createdAt: new Date(now - 25 * 60 * 1000).toISOString(),
      },
      {
        id: 702,
        actor: "System",
        action: "backup_snapshot_ok",
        details: "Neon kunlik zaxira nusxasi muvaffaqiyatli tekshirildi",
        createdAt: new Date(now - 120 * 60 * 1000).toISOString(),
      },
      {
        id: 703,
        actor: "Master Admin",
        action: "product_stock_sync",
        details: "Pistali Malinali Bento Tort zaxirasi yangilandi",
        createdAt: new Date(now - 210 * 60 * 1000).toISOString(),
      },
    ],
  };
}

export async function getAdminSecurityStatusSnapshot() {
  const cred = await getCanonicalAdminCredential().catch(() => null);
  const passkeys = await getAdminPasskeySummaryList().catch(() => []);
  return {
    sessionVersion: Number(cred?.sessionVersion || 1),
    panicLocked: Boolean(cred?.panicLocked),
    panicLockedAt: cred?.panicLockedAt ? cred.panicLockedAt.toISOString() : null,
    panicLockedBy: cred?.panicLockedBy || null,
    loginAlertEnabled: cred ? cred.loginAlertEnabled !== false : true,
    stepUpRequired: cred ? cred.stepUpRequired !== false : true,
    bindSessionToDevice: cred ? cred.bindSessionToDevice !== false : true,
    bindSessionToIp: (cred?.bindSessionToIp || "subnet") as IpBindingMode,
    allowedAdminIps: cred?.allowedAdminIps || "",
    immutableAuditChatId: cred?.immutableAuditChatId || "",
    envAuditChannelConfigured: Boolean((process.env.ADMIN_AUDIT_CHANNEL_ID || "").trim()),
    trustedDevices: Array.isArray(cred?.trustedDevicesJson) ? cred!.trustedDevicesJson : [],
    passkeyCount: passkeys.length,
    passkeys,
    totpEnabled: Boolean(cred?.isTotpEnabled && cred?.totpSecret),
    telegramConfigured: Boolean(isTelegramConfigured() && getEnvAdminTelegramIds().length > 0),
    decoyMode: (cred?.decoyMode || "off") as DecoyEntryMode,
    decoyPuzzleConfigured: Boolean(cred?.decoyPuzzleHash),
    decoyPuzzleLength: Number(cred?.decoyPuzzleLength || 4),
    decoyHasPin: Boolean(cred?.decoyHasPin),
    decoyPasswordConfigured: Boolean(cred?.decoyPasswordHash),
    decoyAlertEnabled: cred ? cred.decoyAlertEnabled !== false : true,
  };
}
