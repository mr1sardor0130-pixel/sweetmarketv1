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
