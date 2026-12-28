import crypto from "crypto";
import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { restaurants, users } from "../db/schema.ts";

export const USER_COOKIE_NAME = "sw_session";
export const ADMIN_COOKIE_NAME = "sw_admin_session";
export const PARTNER_COOKIE_NAME = "sw_partner_session";
export const MARKETING_COOKIE_NAME = "sw_marketing_session";
export const TEAM_COOKIE_NAME = "sw_team_session";
export const DECOY_COOKIE_NAME = "sw_decoy_session";
export const DECOY_GATE_COOKIE_NAME = "sw_decoy_gate";

let cachedEphemeralSecret: string | null = null;

function getSessionSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || "").trim();
  if (envSecret.length >= 16) {
    return envSecret;
  }
  if (!cachedEphemeralSecret) {
    const stableSeed = [
      process.env.DATABASE_URL || "",
      process.env.ADMIN_PASSCODE || "",
      process.env.ADMIN_TELEGRAM_ID || "",
      process.env.TELEGRAM_BOT_TOKEN || "",
      process.env.GEMINI_API_KEY || "",
      process.env.BLOB_READ_WRITE_TOKEN || "",
    ]
      .map((v) => v.trim())
      .filter(Boolean)
      .join("|");

    if (stableSeed) {
      cachedEphemeralSecret = crypto
        .createHmac("sha256", "sweetmarket-cookie-session-v1")
        .update(stableSeed)
        .digest("hex");
    } else {
      cachedEphemeralSecret = crypto.randomBytes(32).toString("hex");
    }
  }
  return cachedEphemeralSecret;
}

export function getEnvAdminTelegramIds(): string[] {
  return (process.env.ADMIN_TELEGRAM_ID || "")
    .split(/[\s,;]+/)
    .map((id) => id.trim().replace(/^["'@]+|["']+$/g, ""))
    .filter(Boolean);
}

export function isEnvAdminTelegramId(telegramId?: string | null): boolean {
  if (!telegramId) return false;
  const ids = getEnvAdminTelegramIds();
  if (!ids.length) return false;
  const normalized = String(telegramId).trim();
  return ids.some((allowed) => timingSafeStringMatch(allowed, normalized));
}

export function hasEnvAdminGate(): boolean {
  return getEnvAdminTelegramIds().length > 0 || (process.env.ADMIN_PASSCODE || "").trim().length > 0;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, expectedHex] = storedHash.split(":");
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signInternalHmac(payload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
}

export function verifyInternalHmac(payload: string, signatureHex: string): boolean {
  if (!signatureHex) return false;
  const expected = signInternalHmac(payload);
  return timingSafeStringMatch(expected, signatureHex.trim().toLowerCase());
}

export interface SessionPayload {
  userId: number;
  telegramId?: string | null;
  role: string;
  isMasterAdmin?: boolean;
  restaurantId?: number;
  restaurantSlug?: string;
  sv?: number;
  ip?: string;
  ipp?: string;
  ua?: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: SessionPayload;
  authSource?: "bearer" | "cookie";
}

export function createSessionToken(
  payload: Omit<SessionPayload, "exp">,
  ttlSeconds = 60 * 60 * 24 * 7
): string {
  const fullPayload: SessionPayload = {
    ...payload,
    isMasterAdmin: Boolean(payload.isMasterAdmin),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", getSessionSecret())
      .update(encoded)
      .digest("base64url");

    const sigBuf = Buffer.from(providedSig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed || typeof parsed.userId !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  const pairs = header.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return true;
  if (req.secure) return true;
  const proto = (req.get("x-forwarded-proto") || req.protocol || "").toLowerCase();
  if (proto.includes("https")) return true;
  const origin = (req.get("origin") || req.get("referer") || "").toLowerCase();
  if (origin.startsWith("https://")) return true;
  const host = (req.get("x-forwarded-host") || req.get("host") || "").toLowerCase();
  if (host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
    return true;
  }
  return false;
}

export function setSessionCookie(
  res: Response,
  cookieName: string,
  token: string,
  maxAgeSeconds = 60 * 60 * 24 * 14,
  req?: Request
) {
  const https = isHttpsRequest(req);
  const attrs = [
    `${cookieName}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
    ...(https ? ["Secure", "SameSite=None", "Partitioned"] : ["SameSite=Lax"]),
  ];
  res.append("Set-Cookie", attrs.join("; "));
}

export function clearSessionCookie(res: Response, cookieName: string, req?: Request) {
  const https = isHttpsRequest(req);
  const attrs = [
    `${cookieName}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    ...(https ? ["Secure", "SameSite=None", "Partitioned"] : ["SameSite=Lax"]),
  ];
  res.append("Set-Cookie", attrs.join("; "));
}

function normalizeForwardedHost(rawHost: string): string {
  return rawHost.split(",")[0].trim().toLowerCase();
}

function getConfiguredAppOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawCandidates = [
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
  ];
  for (const candidate of rawCandidates) {
    const trimmed = (candidate || "").trim();
    if (!trimmed || trimmed === "MY_APP_URL") continue;
    try {
      origins.add(new URL(trimmed).origin.toLowerCase());
    } catch {
      // Ignore malformed env origin
    }
  }
  return origins;
}

export function verifyCookieOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const secFetchSite = (req.get("sec-fetch-site") || "").trim().toLowerCase();
  // Never trust "same-site" alone because shared PaaS subdomains (*.vercel.app, *.run.app) are same-site.
  if (secFetchSite === "same-origin") {
    return true;
  }

  const originHeader = (req.get("origin") || "").trim();
  const forwardedHost = normalizeForwardedHost(req.get("x-forwarded-host") || "");
  const directHost = normalizeForwardedHost(req.get("host") || "");
  const allowedHosts = new Set([forwardedHost, directHost].filter(Boolean));
  const configuredOrigins = getConfiguredAppOrigins();

  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return false;
      }
      if (allowedHosts.has(parsed.host.toLowerCase())) {
        return true;
      }
      if (configuredOrigins.has(parsed.origin.toLowerCase())) {
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  const referer = (req.get("referer") || "").trim();
  if (referer) {
    try {
      const refParsed = new URL(referer);
      if (allowedHosts.has(refParsed.host.toLowerCase())) {
        return true;
      }
      if (configuredOrigins.has(refParsed.origin.toLowerCase())) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // Non-browser XHR/API clients without Origin/Referer must explicitly supply X-Requested-With
  return Boolean(req.get("x-requested-with"));
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.slice(7).trim() || null;
}

export function extractAuthToken(
  req: Request,
  preferredCookie: string = USER_COOKIE_NAME
): { token: string | null; source: "bearer" | "cookie" | null } {
  const bearer = extractBearerToken(req);
  if (bearer) {
    return { token: bearer, source: "bearer" };
  }
  const cookies = parseCookies(req);
  const fromCookie = cookies[preferredCookie] || null;
  if (fromCookie) {
    return { token: fromCookie, source: "cookie" };
  }
  return { token: null, source: null };
}

export function getAllValidAuthPayloads(req: Request): Array<{ payload: SessionPayload; source: "bearer" | "cookie"; cookieName?: string }> {
  const results: Array<{ payload: SessionPayload; source: "bearer" | "cookie"; cookieName?: string }> = [];
  const bearer = extractBearerToken(req);
  if (bearer) {
    const p = verifySessionToken(bearer);
    if (p) results.push({ payload: p, source: "bearer" });
  }
  const cookies = parseCookies(req);
  if (cookies[USER_COOKIE_NAME]) {
    const p = verifySessionToken(cookies[USER_COOKIE_NAME]);
    if (p) results.push({ payload: p, source: "cookie", cookieName: USER_COOKIE_NAME });
  }
  if (cookies[ADMIN_COOKIE_NAME]) {
    const p = verifySessionToken(cookies[ADMIN_COOKIE_NAME]);
    if (p) results.push({ payload: p, source: "cookie", cookieName: ADMIN_COOKIE_NAME });
  }
  if (cookies[MARKETING_COOKIE_NAME]) {
    const p = verifySessionToken(cookies[MARKETING_COOKIE_NAME]);
    if (p) results.push({ payload: p, source: "cookie", cookieName: MARKETING_COOKIE_NAME });
  }
  if (cookies[TEAM_COOKIE_NAME]) {
    const p = verifySessionToken(cookies[TEAM_COOKIE_NAME]);
    if (p) results.push({ payload: p, source: "cookie", cookieName: TEAM_COOKIE_NAME });
  }
  return results;
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const valid = getAllValidAuthPayloads(req);
  if (valid.length > 0) {
    // Prefer an elevated or Telegram-identified token over a bare anonymous guest cookie if multiple exist
    const preferred =
      valid.find(
        (v) =>
          v.payload.role === "admin" ||
          v.payload.role === "manager" ||
          v.payload.role === "marketer" ||
          Boolean(v.payload.telegramId)
      ) || valid[0];
    req.auth = preferred.payload;
    req.authSource = preferred.source;
  }
  next();
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  let payload: SessionPayload | null = null;
  let source: "bearer" | "cookie" | null = null;

  const bearer = extractBearerToken(req);
  if (bearer) {
    const verified = verifySessionToken(bearer);
    if (verified) {
      payload = verified;
      source = "bearer";
    }
  }

  if (!payload) {
    const cookies = parseCookies(req);
    const cookieToken = cookies[USER_COOKIE_NAME] || cookies[ADMIN_COOKIE_NAME];
    if (!cookieToken) {
      return res.status(401).json({ error: "Avtorizatsiya talab qilinadi." });
    }
    if (!verifyCookieOrigin(req)) {
      return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
    }
    const verified = verifySessionToken(cookieToken);
    if (!verified) {
      return res.status(401).json({ error: "Sessiya muddati tugagan yoki yaroqsiz." });
    }
    payload = verified;
    source = "cookie";
  }

  // Live DB enforcement: immediately revoke blocked users instead of honoring stale tokens
  if (payload.userId > 0 && isDatabaseConfigured()) {
    try {
      const dbReady = await ensureDatabaseReady();
      if (dbReady) {
        const db = getDb();
        const rows = await db
          .select({ id: users.id, isBlocked: users.isBlocked, role: users.role })
          .from(users)
          .where(eq(users.id, payload.userId))
          .limit(1);
        if (!rows.length || rows[0].isBlocked) {
          clearSessionCookie(res, USER_COOKIE_NAME, req);
          clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
          return res.status(403).json({ error: "Hisobingiz bloklangan yoki mavjud emas." });
        }
        const effectiveRole = isEnvAdminTelegramId(payload.telegramId) ? "admin" : rows[0].role;
        if (effectiveRole === "admin" || effectiveRole === "manager") {
          const { verifyAdminSessionBinding } = await import("./adminSecurity.ts");
          const binding = await verifyAdminSessionBinding(req, payload);
          if (!binding.ok) {
            clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
            clearSessionCookie(res, USER_COOKIE_NAME, req);
            return res.status(binding.status || 401).json({
              error: binding.error || "Admin sessiyasi bekor qilindi.",
              panicLocked: Boolean(binding.panicLocked),
              reason: binding.reason,
            });
          }
        }
      }
    } catch (err) {
      console.error("requireAuth DB check failed:", err);
      return res.status(503).json({ error: "Sessiyani tekshirib bo'lmadi." });
    }
  } else if (payload.role === "admin" || payload.role === "manager") {
    const { verifyAdminSessionBinding } = await import("./adminSecurity.ts");
    const binding = await verifyAdminSessionBinding(req, payload);
    if (!binding.ok) {
      clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
      clearSessionCookie(res, USER_COOKIE_NAME, req);
      return res.status(binding.status || 401).json({
        error: binding.error || "Admin sessiyasi bekor qilindi.",
        panicLocked: Boolean(binding.panicLocked),
        reason: binding.reason,
      });
    }
  }

  req.auth = payload;
  req.authSource = source!;
  next();
}

export async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  let payload: SessionPayload | null = null;
  let source: "bearer" | "cookie" | null = null;

  const bearer = extractBearerToken(req);
  if (bearer) {
    const verified = verifySessionToken(bearer);
    if (verified) {
      if (verified.role !== "admin" && verified.role !== "manager") {
        return res.status(403).json({ error: "Bu bo'lim faqat administratorlar uchun." });
      }
      payload = verified;
      source = "bearer";
    }
  }

  if (!payload) {
    const cookies = parseCookies(req);
    const adminCookieToken = cookies[ADMIN_COOKIE_NAME];
    if (!adminCookieToken) {
      return res.status(401).json({ error: "Admin avtorizatsiyasi talab qilinadi." });
    }
    if (!verifyCookieOrigin(req)) {
      return res.status(403).json({ error: "Admin so'rovi manbasi tasdiqlanmadi." });
    }
    const verified = verifySessionToken(adminCookieToken);
    if (!verified) {
      return res.status(401).json({ error: "Admin sessiyasi yaroqsiz yoki muddati tugagan." });
    }
    if (verified.role !== "admin" && verified.role !== "manager") {
      return res.status(403).json({ error: "Bu bo'lim faqat administratorlar uchun." });
    }
    payload = verified;
    source = "cookie";
  }

  // Live DB enforcement: immediately revoke blocked or demoted admin/manager accounts
  if (payload.userId > 0 && isDatabaseConfigured()) {
    try {
      const dbReady = await ensureDatabaseReady();
      if (dbReady) {
        const db = getDb();
        const rows = await db
          .select({
            id: users.id,
            role: users.role,
            isBlocked: users.isBlocked,
            isMasterAdmin: users.isMasterAdmin,
            telegramId: users.telegramId,
          })
          .from(users)
          .where(eq(users.id, payload.userId))
          .limit(1);
        const u = rows[0];
        const envAdmin = isEnvAdminTelegramId(u?.telegramId);
        const stillAdmin = Boolean(u && !u.isBlocked && (u.role === "admin" || u.role === "manager" || envAdmin));
        if (!stillAdmin) {
          clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
          return res.status(403).json({ error: "Administrator huquqi bekor qilingan yoki hisob bloklangan." });
        }
        payload = {
          ...payload,
          role: envAdmin ? "admin" : u.role,
          isMasterAdmin: Boolean(u.isMasterAdmin || envAdmin),
        };
      }
    } catch (err) {
      console.error("requireAdmin DB check failed:", err);
      return res.status(503).json({ error: "Admin sessiyasini tekshirib bo'lmadi." });
    }
  }

  if (isDatabaseConfigured()) {
    try {
      const { verifyAdminSessionBinding } = await import("./adminSecurity.ts");
      const binding = await verifyAdminSessionBinding(req, payload);
      if (!binding.ok) {
        clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
        return res.status(binding.status || 401).json({
          error: binding.error || "Admin sessiyasi xavfsizlik qoidasiga ko'ra tugatildi.",
          panicLocked: Boolean(binding.panicLocked),
          reason: binding.reason,
        });
      }
    } catch (err) {
      console.error("requireAdmin binding check failed:", err);
      return res.status(503).json({ error: "Xavfsizlik tekshiruvida xatolik yuz berdi." });
    }
  }

  req.auth = payload;
  req.authSource = source!;
  next();
}

export async function requirePartnerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  let payload: SessionPayload | null = null;
  let source: "bearer" | "cookie" | null = null;

  const bearer = extractBearerToken(req);
  if (bearer) {
    const verified = verifySessionToken(bearer);
    if (verified && verified.role === "partner" && verified.restaurantId && verified.restaurantId > 0) {
      payload = verified;
      source = "bearer";
    }
  }

  if (!payload) {
    const cookies = parseCookies(req);
    const partnerCookieToken = cookies[PARTNER_COOKIE_NAME];
    if (!partnerCookieToken) {
      return res.status(401).json({ error: "Restoran hamkor avtorizatsiyasi talab qilinadi." });
    }
    if (!verifyCookieOrigin(req)) {
      return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
    }
    const verified = verifySessionToken(partnerCookieToken);
    if (!verified || verified.role !== "partner" || !verified.restaurantId || verified.restaurantId <= 0) {
      return res.status(401).json({ error: "Hamkor sessiyasi yaroqsiz yoki muddati tugagan." });
    }
    payload = verified;
    source = "cookie";
  }

  if (isDatabaseConfigured()) {
    try {
      const dbReady = await ensureDatabaseReady();
      if (dbReady) {
        const db = getDb();
        const rRows = await db
          .select({ id: restaurants.id, isActive: restaurants.isActive })
          .from(restaurants)
          .where(eq(restaurants.id, payload.restaurantId!))
          .limit(1);
        if (!rRows.length || !rRows[0].isActive) {
          clearSessionCookie(res, PARTNER_COOKIE_NAME, req);
          return res.status(403).json({ error: "Restoran kabineti faol emas yoki topilmadi." });
        }
      }
    } catch (err) {
      console.error("requirePartnerAuth DB check failed:", err);
      return res.status(503).json({ error: "Hamkor sessiyasini tekshirib bo'lmadi." });
    }
  }

  req.auth = payload;
  req.authSource = source!;
  next();
}

export async function requireCourierOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  let payload: SessionPayload | null = null;
  let source: "bearer" | "cookie" | null = null;

  const bearer = extractBearerToken(req);
  if (bearer) {
    const verified = verifySessionToken(bearer);
    if (verified) {
      payload = verified;
      source = "bearer";
    }
  }

  if (!payload) {
    const cookies = parseCookies(req);
    const cookieToken = cookies[ADMIN_COOKIE_NAME] || cookies[USER_COOKIE_NAME];
    if (!cookieToken) {
      return res.status(401).json({ error: "Kuryer yoki admin avtorizatsiyasi talab qilinadi." });
    }
    if (!verifyCookieOrigin(req)) {
      return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
    }
    const verified = verifySessionToken(cookieToken);
    if (!verified) {
      return res.status(401).json({ error: "Sessiya muddati tugagan yoki yaroqsiz." });
    }
    payload = verified;
    source = "cookie";
  }

  if (payload.userId > 0 && isDatabaseConfigured()) {
    try {
      const dbReady = await ensureDatabaseReady();
      if (dbReady) {
        const db = getDb();
        const rows = await db
          .select({
            id: users.id,
            role: users.role,
            isBlocked: users.isBlocked,
            isMasterAdmin: users.isMasterAdmin,
            telegramId: users.telegramId,
          })
          .from(users)
          .where(eq(users.id, payload.userId))
          .limit(1);
        const u = rows[0];
        const envAdmin = isEnvAdminTelegramId(u?.telegramId);
        const effectiveRole = envAdmin ? "admin" : u?.role || "";
        const allowed = Boolean(
          u && !u.isBlocked && (effectiveRole === "courier" || effectiveRole === "admin" || effectiveRole === "manager")
        );
        if (!allowed) {
          return res.status(403).json({ error: "Bu bo'lim faqat kuryer va administratorlar uchun." });
        }
        payload = {
          ...payload,
          role: effectiveRole,
          isMasterAdmin: Boolean(u.isMasterAdmin || envAdmin),
        };
        if (effectiveRole === "admin" || effectiveRole === "manager") {
          const { verifyAdminSessionBinding } = await import("./adminSecurity.ts");
          const binding = await verifyAdminSessionBinding(req, payload);
          if (!binding.ok) {
            clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
            return res.status(binding.status || 401).json({
              error: binding.error || "Admin sessiyasi bekor qilindi.",
              panicLocked: Boolean(binding.panicLocked),
              reason: binding.reason,
            });
          }
        }
      }
    } catch (err) {
      console.error("requireCourierOrAdmin DB check failed:", err);
      return res.status(503).json({ error: "Sessiyani tekshirib bo'lmadi." });
    }
  } else if (!["courier", "admin", "manager"].includes(payload.role)) {
    return res.status(403).json({ error: "Bu bo'lim faqat kuryer va administratorlar uchun." });
  }

  req.auth = payload;
  req.authSource = source!;
  next();
}

export async function requireMarketingAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  let payload: SessionPayload | null = null;
  let source: "bearer" | "cookie" | null = null;

  const bearer = extractBearerToken(req);
  if (bearer) {
    const verified = verifySessionToken(bearer);
    if (verified) {
      payload = verified;
      source = "bearer";
    }
  }

  if (!payload) {
    const cookies = parseCookies(req);
    const cookieToken =
      cookies[MARKETING_COOKIE_NAME] || cookies[ADMIN_COOKIE_NAME] || cookies[USER_COOKIE_NAME];
    if (!cookieToken) {
      return res.status(401).json({ error: "Marketing panel avtorizatsiyasi talab qilinadi." });
    }
    if (!verifyCookieOrigin(req)) {
      return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
    }
    const candidates = [
      cookies[MARKETING_COOKIE_NAME],
      cookies[ADMIN_COOKIE_NAME],
      cookies[USER_COOKIE_NAME],
    ]
      .filter((t): t is string => Boolean(t))
      .map((t) => verifySessionToken(t))
      .filter((p): p is SessionPayload => Boolean(p));

    if (!candidates.length) {
      return res.status(401).json({ error: "Marketing sessiyasi yaroqsiz yoki muddati tugagan." });
    }
    payload =
      candidates.find((c) => ["admin", "manager", "marketer"].includes(c.role) || isEnvAdminTelegramId(c.telegramId)) ||
      candidates[0];
    source = "cookie";
  }

  const allowedRoles = ["admin", "manager", "marketer"];
  if (payload.userId > 0 && isDatabaseConfigured()) {
    try {
      const dbReady = await ensureDatabaseReady();
      if (dbReady) {
        const db = getDb();
        const rows = await db
          .select({
            id: users.id,
            role: users.role,
            isBlocked: users.isBlocked,
            isMasterAdmin: users.isMasterAdmin,
            telegramId: users.telegramId,
          })
          .from(users)
          .where(eq(users.id, payload.userId))
          .limit(1);
        const u = rows[0];
        const envAdmin = isEnvAdminTelegramId(u?.telegramId);
        const effectiveRole = envAdmin ? "admin" : u?.role || "";
        const allowed = Boolean(u && !u.isBlocked && allowedRoles.includes(effectiveRole));
        if (!allowed) {
          clearSessionCookie(res, MARKETING_COOKIE_NAME, req);
          return res.status(403).json({
            error: "Bu bo'lim faqat Marketingchi va Administratorlar uchun.",
          });
        }
        payload = {
          ...payload,
          role: effectiveRole,
          isMasterAdmin: Boolean(u.isMasterAdmin || envAdmin),
        };
        if (effectiveRole === "admin" || effectiveRole === "manager") {
          const { verifyAdminSessionBinding } = await import("./adminSecurity.ts");
          const binding = await verifyAdminSessionBinding(req, payload);
          if (!binding.ok) {
            clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
            clearSessionCookie(res, MARKETING_COOKIE_NAME, req);
            return res.status(binding.status || 401).json({
              error: binding.error || "Admin sessiyasi bekor qilindi.",
              panicLocked: Boolean(binding.panicLocked),
              reason: binding.reason,
            });
          }
        }
      }
    } catch (err) {
      console.error("requireMarketingAccess DB check failed:", err);
      return res.status(503).json({ error: "Marketing sessiyasini tekshirib bo'lmadi." });
    }
  } else if (!allowedRoles.includes(payload.role) && !isEnvAdminTelegramId(payload.telegramId)) {
    return res.status(403).json({
      error: "Bu bo'lim faqat Marketingchi va Administratorlar uchun.",
    });
  }

  req.auth = payload;
  req.authSource = source!;
  next();
}
