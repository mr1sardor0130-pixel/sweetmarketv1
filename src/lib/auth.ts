import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

export const USER_COOKIE_NAME = "sw_session";
export const ADMIN_COOKIE_NAME = "sw_admin_session";

let cachedEphemeralSecret: string | null = null;

function getSessionSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || "").trim();
  if (envSecret.length >= 16) {
    return envSecret;
  }
  if (!cachedEphemeralSecret) {
    cachedEphemeralSecret = crypto.randomBytes(32).toString("hex");
  }
  return cachedEphemeralSecret;
}

export function getEnvAdminTelegramIds(): string[] {
  return (process.env.ADMIN_TELEGRAM_ID || "")
    .split(",")
    .map((id) => id.trim())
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

export function setSessionCookie(
  res: Response,
  cookieName: string,
  token: string,
  maxAgeSeconds = 60 * 60 * 24 * 7
) {
  const attrs = [
    `${cookieName}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
    "Secure",
    "SameSite=None",
    "Partitioned",
  ];
  res.append("Set-Cookie", attrs.join("; "));
}

export function clearSessionCookie(res: Response, cookieName: string) {
  const attrs = [
    `${cookieName}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    "Secure",
    "SameSite=None",
    "Partitioned",
  ];
  res.append("Set-Cookie", attrs.join("; "));
}

export function verifyCookieOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const originHeader = (req.get("origin") || "").trim();
  const host = (req.get("x-forwarded-host") || req.get("host") || "").trim().toLowerCase();
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (host && parsed.host.toLowerCase() === host) {
        return true;
      }
      const appUrl = (process.env.APP_URL || "").trim();
      if (appUrl && appUrl !== "MY_APP_URL") {
        const appParsed = new URL(appUrl);
        if (parsed.origin === appParsed.origin) return true;
      }
    } catch {
      return false;
    }
    return false;
  }
  // If no Origin header, verify Referer host if present
  const referer = (req.get("referer") || "").trim();
  if (referer && host) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  // Same-origin non-browser or header-checked fallback requires X-Requested-With if cookies are used without Origin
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

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const { token, source } = extractAuthToken(req, USER_COOKIE_NAME);
  if (token) {
    const payload = verifySessionToken(token);
    if (payload) {
      req.auth = payload;
      req.authSource = source ?? undefined;
    }
  } else {
    // Also check admin cookie if storefront cookie wasn't set
    const adminCheck = extractAuthToken(req, ADMIN_COOKIE_NAME);
    if (adminCheck.token) {
      const payload = verifySessionToken(adminCheck.token);
      if (payload) {
        req.auth = payload;
        req.authSource = adminCheck.source ?? undefined;
      }
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { token, source } = extractAuthToken(req, USER_COOKIE_NAME);
  if (!token) {
    return res.status(401).json({ error: "Avtorizatsiya talab qilinadi." });
  }
  if (source === "cookie" && !verifyCookieOrigin(req)) {
    return res.status(403).json({ error: "So'rov manbasi (Origin) tasdiqlanmadi." });
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    return res.status(401).json({ error: "Sessiya muddati tugagan yoki yaroqsiz." });
  }
  req.auth = payload;
  req.authSource = source ?? undefined;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { token, source } = extractAuthToken(req, ADMIN_COOKIE_NAME);
  if (!token) {
    return res.status(401).json({ error: "Admin avtorizatsiyasi talab qilinadi." });
  }
  if (source === "cookie" && !verifyCookieOrigin(req)) {
    return res.status(403).json({ error: "Admin so'rovi manbasi tasdiqlanmadi." });
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    return res.status(401).json({ error: "Admin sessiyasi yaroqsiz yoki muddati tugagan." });
  }
  if (payload.role !== "admin" && payload.role !== "manager") {
    return res.status(403).json({ error: "Bu bo'lim faqat administratorlar uchun." });
  }
  req.auth = payload;
  req.authSource = source ?? undefined;
  next();
}
