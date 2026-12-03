import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

export const USER_COOKIE_NAME = "sw_session";
export const ADMIN_COOKIE_NAME = "sw_admin_session";
export const PARTNER_COOKIE_NAME = "sw_partner_session";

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

export interface SessionPayload {
  userId: number;
  telegramId?: string | null;
  role: string;
  isMasterAdmin?: boolean;
  restaurantId?: number;
  restaurantSlug?: string;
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

export function verifyCookieOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const secFetchSite = (req.get("sec-fetch-site") || "").trim().toLowerCase();
  if (secFetchSite === "same-origin" || secFetchSite === "same-site") {
    return true;
  }

  const originHeader = (req.get("origin") || "").trim();
  const forwardedHost = normalizeForwardedHost(req.get("x-forwarded-host") || "");
  const directHost = normalizeForwardedHost(req.get("host") || "");
  const allowedHosts = new Set([forwardedHost, directHost].filter(Boolean));

  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (allowedHosts.has(parsed.host.toLowerCase())) {
        return true;
      }
      const appUrl = (process.env.APP_URL || "").trim();
      if (appUrl && appUrl !== "MY_APP_URL") {
        const appParsed = new URL(appUrl);
        if (parsed.origin === appParsed.origin) return true;
      }
      const refererHeader = (req.get("referer") || "").trim();
      if (refererHeader) {
        const refParsed = new URL(refererHeader);
        if (refParsed.origin === parsed.origin) return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  const referer = (req.get("referer") || "").trim();
  if (referer && allowedHosts.size > 0) {
    try {
      return allowedHosts.has(new URL(referer).host.toLowerCase());
    } catch {
      return false;
    }
  }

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
  return results;
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const valid = getAllValidAuthPayloads(req);
  if (valid.length > 0) {
    // Prefer a Telegram/Admin-identified token over a bare anonymous guest cookie if multiple exist
    const preferred =
      valid.find((v) => v.payload.role === "admin" || v.payload.role === "manager" || Boolean(v.payload.telegramId)) ||
      valid[0];
    req.auth = preferred.payload;
    req.authSource = preferred.source;
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const payload = verifySessionToken(bearer);
    if (payload) {
      req.auth = payload;
      req.authSource = "bearer";
      return next();
    }
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[USER_COOKIE_NAME] || cookies[ADMIN_COOKIE_NAME];
  if (!cookieToken) {
    return res.status(401).json({ error: "Avtorizatsiya talab qilinadi." });
  }
  if (!verifyCookieOrigin(req)) {
    return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
  }
  const payload = verifySessionToken(cookieToken);
  if (!payload) {
    return res.status(401).json({ error: "Sessiya muddati tugagan yoki yaroqsiz." });
  }
  req.auth = payload;
  req.authSource = "cookie";
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const payload = verifySessionToken(bearer);
    if (payload) {
      if (payload.role !== "admin" && payload.role !== "manager") {
        return res.status(403).json({ error: "Bu bo'lim faqat administratorlar uchun." });
      }
      req.auth = payload;
      req.authSource = "bearer";
      return next();
    }
  }

  const cookies = parseCookies(req);
  const adminCookieToken = cookies[ADMIN_COOKIE_NAME];
  if (!adminCookieToken) {
    return res.status(401).json({ error: "Admin avtorizatsiyasi talab qilinadi." });
  }
  if (!verifyCookieOrigin(req)) {
    return res.status(403).json({ error: "Admin so'rovi manbasi tasdiqlanmadi." });
  }
  const payload = verifySessionToken(adminCookieToken);
  if (!payload) {
    return res.status(401).json({ error: "Admin sessiyasi yaroqsiz yoki muddati tugagan." });
  }
  if (payload.role !== "admin" && payload.role !== "manager") {
    return res.status(403).json({ error: "Bu bo'lim faqat administratorlar uchun." });
  }
  req.auth = payload;
  req.authSource = "cookie";
  next();
}

export function requirePartnerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const payload = verifySessionToken(bearer);
    if (payload && payload.role === "partner" && payload.restaurantId && payload.restaurantId > 0) {
      req.auth = payload;
      req.authSource = "bearer";
      return next();
    }
  }

  const cookies = parseCookies(req);
  const partnerCookieToken = cookies[PARTNER_COOKIE_NAME];
  if (!partnerCookieToken) {
    return res.status(401).json({ error: "Restoran hamkor avtorizatsiyasi talab qilinadi." });
  }
  if (!verifyCookieOrigin(req)) {
    return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
  }
  const payload = verifySessionToken(partnerCookieToken);
  if (!payload || payload.role !== "partner" || !payload.restaurantId || payload.restaurantId <= 0) {
    return res.status(401).json({ error: "Hamkor sessiyasi yaroqsiz yoki muddati tugagan." });
  }
  req.auth = payload;
  req.authSource = "cookie";
  next();
}
