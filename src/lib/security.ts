import type { NextFunction, Request, Response } from "express";

export const MAX_MONEY_UZS = 50_000_000;
export const MAX_STORE_FEE_UZS = 10_000_000;
export const MAX_BONUS_COINS_UZS = 100_000_000;

export type StrictIntResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

/**
 * Strictly validates an untrusted numeric input against NaN, Infinity, non-numeric strings,
 * and safe integer min/max bounds to prevent integer overflow or negative/NaN price corruption.
 */
export function parseStrictInt(
  raw: unknown,
  opts: { min: number; max: number; fieldLabel?: string }
): StrictIntResult {
  const label = opts.fieldLabel || "Qiymat";
  if (raw === null || raw === undefined || typeof raw === "boolean" || typeof raw === "object") {
    return { ok: false, error: `${label} noto'g'ri formatda.` };
  }

  let num: number;
  if (typeof raw === "number") {
    num = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, error: `${label} bo'sh bo'lmasligi kerak.` };
    }
    num = Number(trimmed);
  } else {
    return { ok: false, error: `${label} noto'g'ri formatda.` };
  }

  if (!Number.isFinite(num) || Number.isNaN(num)) {
    return { ok: false, error: `${label} yaroqli son bo'lishi shart.` };
  }

  const rounded = Math.round(num);
  if (!Number.isSafeInteger(rounded) || rounded < opts.min || rounded > opts.max) {
    return {
      ok: false,
      error: `${label} ${opts.min.toLocaleString()} va ${opts.max.toLocaleString()} oralig'ida bo'lishi kerak.`,
    };
  }

  return { ok: true, value: rounded };
}

export function getClientIp(req: Request): string {
  const fwd = req.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 64);
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(opts: {
  name: string;
  windowMs: number;
  maxRequests: number;
  message: string;
  keyGenerator?: (req: Request) => string;
}) {
  const store = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (store.size > 5000) {
      for (const [k, bucket] of store.entries()) {
        if (bucket.resetAt <= now) {
          store.delete(k);
        }
      }
    }

    const identity = opts.keyGenerator
      ? opts.keyGenerator(req)
      : `${getClientIp(req)}:${(req as any).auth?.userId ?? "anon"}`;
    const key = `${opts.name}:${identity}`;

    const current = store.get(key);
    if (!current || current.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + opts.windowMs });
      return next();
    }

    if (current.count >= opts.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: opts.message,
        retryAfterSeconds: retryAfterSec,
      });
    }

    current.count += 1;
    return next();
  };
}

export function setNoStoreHeaders(res: Response) {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0"
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Surrogate-Control", "no-store");
}

export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Permissions-Policy", "camera=(), microphone=()");
  next();
}

/**
 * Validates that an outbound URL is strictly HTTPS, contains no embedded credentials,
 * and does not target loopback, link-local, metadata, private RFC1918, CGNAT, or IPv6-local hosts.
 */
export function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return false;

    if (
      host === "localhost" ||
      host === "ip6-localhost" ||
      host === "ip6-loopback" ||
      host === "::1" ||
      host === "::" ||
      host === "0.0.0.0" ||
      host.startsWith("::ffff:") ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".localhost")
    ) {
      return false;
    }

    // Block obfuscated single-integer, hex, or octal IPv4 forms (e.g., 2130706433, 0x7f000001)
    if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
      return false;
    }

    const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 198 && (b === 18 || b === 19)) ||
        a >= 224
      ) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function validateStrongPasswordPolicy(password: unknown): string | null {
  if (typeof password !== "string") return "Parol kiritilishi shart.";
  if (password.length < 8) return "Parol kamida 8 ta belgidan iborat bo'lishi kerak.";
  if (password.length > 128) return "Parol 128 ta belgidan oshmasligi kerak.";
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return "Parolda kamida bitta harf va bitta raqam bo'lishi kerak.";
  }
  return null;
}

