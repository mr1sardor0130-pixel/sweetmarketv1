import crypto from "crypto";
import dns from "dns/promises";
import type express from "express";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb, isDatabaseConfigured } from "../db/index.ts";
import { storeSettings } from "../db/schema.ts";
import { decryptField, maskSecretValue } from "./cryptoField.ts";
import { getClientIp } from "./security.ts";

export interface TolovGoCreateParams {
  amountUzs: number;
  orderNumber: string;
  note: string;
  callbackUrl: string;
  returnUrl: string;
}

export interface TolovGoCreateResult {
  configured: boolean;
  ok: boolean;
  tolovgoOrderId: string | null;
  payUrl: string | null;
  error?: string;
}

export interface TolovGoStatusResult {
  configured: boolean;
  ok: boolean;
  paid: boolean;
  status: string | null;
  amount: number | null;
  raw?: Record<string, unknown>;
  error?: string;
}

export interface TolovGoRuntimeConfig {
  enabled: boolean;
  merchantId: string | null;
  apiKey: string;
  secretKey: string;
  webhookDomain: string;
  source: "database" | "env" | "hybrid" | "none";
}

export interface TolovGoWebhookVerifyResult {
  ok: boolean;
  status: number;
  mode: "secret_key" | "cors_domain" | "rejected";
  reason: string;
  matchedOrigin: string | null;
}

const TOLOVGO_BASE_URL = "https://pay.tolovgo.uz";
const DEFAULT_TOLOVGO_DOMAINS = ["tolovgo.uz", "pay.tolovgo.uz", "api.tolovgo.uz"];
const dnsIpCache = new Map<string, { ips: Set<string>; expiresAt: number }>();

function safeTimingEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  if (aBuf.length === 0 || bBuf.length === 0 || aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function normalizeHostnameToken(raw: string): string | null {
  let cleaned = String(raw || "").trim().toLowerCase();
  if (!cleaned) return null;
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      cleaned = new URL(cleaned).hostname.toLowerCase();
    } catch {
      return null;
    }
  } else {
    cleaned = cleaned.split("/")[0]?.split(":")[0]?.trim() || "";
  }
  cleaned = cleaned.replace(/^\*+\./, "").replace(/\.+$/, "");
  if (!cleaned || cleaned.length > 253) return null;
  // Block localhost, loopback, IPs, or invalid hostnames
  if (
    cleaned === "localhost" ||
    cleaned.endsWith(".local") ||
    cleaned.endsWith(".internal") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned) ||
    cleaned.includes(":") ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned)
  ) {
    return null;
  }
  return cleaned;
}

export function sanitizeTolovGoWebhookDomain(raw: unknown): string {
  if (typeof raw !== "string") return "tolovgo.uz";
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => normalizeHostnameToken(t))
    .filter((t): t is string => Boolean(t));
  const unique = Array.from(new Set(tokens)).slice(0, 8);
  return unique.length > 0 ? unique.join(", ") : "tolovgo.uz";
}

export function resolveTolovGoAllowedHosts(configuredDomain?: string | null): string[] {
  const cleanStr = sanitizeTolovGoWebhookDomain(configuredDomain || "tolovgo.uz");
  const custom = cleanStr
    .split(/[\s,;]+/)
    .map((s) => normalizeHostnameToken(s))
    .filter((s): s is string => Boolean(s));
  return Array.from(new Set([...custom, ...DEFAULT_TOLOVGO_DOMAINS]));
}

export function isHostAllowedByTolovGoDomain(hostname: string, configuredDomain?: string | null): boolean {
  const cleanHost = String(hostname || "").trim().toLowerCase().replace(/\.+$/, "");
  if (!cleanHost) return false;
  const allowedHosts = resolveTolovGoAllowedHosts(configuredDomain);
  return allowedHosts.some(
    (allowed) => cleanHost === allowed || cleanHost.endsWith(`.${allowed}`)
  );
}

export function matchTolovGoOriginHeader(
  originHeader: string | undefined | null,
  configuredDomain?: string | null
): string | null {
  if (!originHeader || typeof originHeader !== "string") return null;
  const trimmed = originHeader.trim();
  if (!trimmed || trimmed === "null") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (isHostAllowedByTolovGoDomain(parsed.hostname, configuredDomain)) {
      return `${parsed.protocol}//${parsed.host}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function setTolovGoCorsHeaders(
  req: express.Request,
  res: express.Response,
  configuredDomain?: string | null
): string | null {
  const existingVary = String(res.getHeader("Vary") || "").trim();
  if (!existingVary.toLowerCase().includes("origin")) {
    res.setHeader("Vary", existingVary ? `${existingVary}, Origin` : "Origin");
  }
  const matchedOrigin = matchTolovGoOriginHeader(req.get("origin"), configuredDomain);
  if (matchedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", matchedOrigin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Api-Key, X-TolovGo-Signature, X-Signature, X-Webhook-Secret, X-Secret-Key"
    );
    res.setHeader("Access-Control-Max-Age", "600");
  }
  return matchedOrigin;
}

export function isTolovGoConfigured(): boolean {
  const key = (process.env.TOLOVGO_API_KEY || "").trim();
  return Boolean(key && key !== "MY_TOLOVGO_API_KEY");
}

export async function getTolovGoRuntimeConfig(): Promise<TolovGoRuntimeConfig> {
  const envApiKey =
    (process.env.TOLOVGO_API_KEY || "").trim() === "MY_TOLOVGO_API_KEY"
      ? ""
      : (process.env.TOLOVGO_API_KEY || "").trim();
  const envSecretKey = (process.env.TOLOVGO_SECRET_KEY || "").trim();
  const envMerchantId = (process.env.TOLOVGO_MERCHANT_ID || "").trim() || null;
  const envDomain = sanitizeTolovGoWebhookDomain(process.env.TOLOVGO_WEBHOOK_DOMAIN || "tolovgo.uz");

  let dbRow: typeof storeSettings.$inferSelect | null = null;
  if (isDatabaseConfigured()) {
    try {
      const ready = await ensureDatabaseReady();
      if (ready) {
        const db = getDb();
        dbRow = await getCanonicalStoreSettings(db);
      }
    } catch {
      dbRow = null;
    }
  }

  const dbApiKey = (decryptField(dbRow?.tolovgoApiKeyEncrypted) || "").trim();
  const dbSecretKey = (decryptField(dbRow?.tolovgoSecretKeyEncrypted) || "").trim();
  const dbMerchantId = (dbRow?.tolovgoMerchantId || "").trim() || null;
  const dbDomain = dbRow?.tolovgoWebhookDomain
    ? sanitizeTolovGoWebhookDomain(dbRow.tolovgoWebhookDomain)
    : envDomain;

  const apiKey = dbApiKey || envApiKey;
  const secretKey = dbSecretKey || envSecretKey;
  const merchantId = dbMerchantId || envMerchantId;
  const enabled = dbRow ? dbRow.tolovgoEnabled !== false : true;

  let source: TolovGoRuntimeConfig["source"] = "none";
  if (dbApiKey && envApiKey) source = "hybrid";
  else if (dbApiKey || dbSecretKey) source = "database";
  else if (envApiKey || envSecretKey) source = "env";

  return {
    enabled,
    merchantId,
    apiKey,
    secretKey,
    webhookDomain: dbDomain,
    source,
  };
}

export async function isTolovGoConfiguredAsync(): Promise<boolean> {
  const cfg = await getTolovGoRuntimeConfig();
  return cfg.enabled && Boolean(cfg.apiKey);
}

export function sanitizeStoreSettingsForClient<T extends Record<string, any> | null | undefined>(
  row: T
): Omit<
  NonNullable<T>,
  | "tolovgoApiKeyEncrypted"
  | "tolovgoSecretKeyEncrypted"
  | "sellerDomainVerificationToken"
  | "sellerDomainLastError"
  | "cabinetDomainVerificationToken"
  | "cabinetDomainLastError"
> | null {
  if (!row) return null;
  const {
    tolovgoApiKeyEncrypted: _apiEnc,
    tolovgoSecretKeyEncrypted: _secEnc,
    sellerDomainVerificationToken: _sellerTok,
    sellerDomainLastError: _sellerErr,
    cabinetDomainVerificationToken: _cabTok,
    cabinetDomainLastError: _cabErr,
    ...safe
  } = row as Record<string, any>;
  return safe as any;
}

export function buildAdminTolovGoSummary(
  row: typeof storeSettings.$inferSelect | null | undefined,
  publicOrigin?: string | null
) {
  const envApiKey =
    (process.env.TOLOVGO_API_KEY || "").trim() === "MY_TOLOVGO_API_KEY"
      ? ""
      : (process.env.TOLOVGO_API_KEY || "").trim();
  const envSecretKey = (process.env.TOLOVGO_SECRET_KEY || "").trim();
  const envMerchantId = (process.env.TOLOVGO_MERCHANT_ID || "").trim() || null;

  const hasDbApiKey = Boolean(decryptField(row?.tolovgoApiKeyEncrypted));
  const hasDbSecretKey = Boolean(decryptField(row?.tolovgoSecretKeyEncrypted));
  const hasApiKey = hasDbApiKey || Boolean(envApiKey);
  const hasSecretKey = hasDbSecretKey || Boolean(envSecretKey);
  const webhookDomain = sanitizeTolovGoWebhookDomain(
    row?.tolovgoWebhookDomain || process.env.TOLOVGO_WEBHOOK_DOMAIN || "tolovgo.uz"
  );
  const origin = (publicOrigin || process.env.APP_URL || "").replace(/\/+$/, "");

  return {
    tolovgoEnabled: row ? row.tolovgoEnabled !== false : true,
    tolovgoMerchantId: row?.tolovgoMerchantId || envMerchantId || "",
    tolovgoWebhookDomain: webhookDomain,
    tolovgoConfigured: (row ? row.tolovgoEnabled !== false : true) && hasApiKey,
    hasTolovgoApiKey: hasApiKey,
    tolovgoApiKeyMasked:
      maskSecretValue(row?.tolovgoApiKeyEncrypted) || (envApiKey ? maskSecretValue(envApiKey) : null),
    hasTolovgoSecretKey: hasSecretKey,
    tolovgoSecretKeyMasked:
      maskSecretValue(row?.tolovgoSecretKeyEncrypted) ||
      (envSecretKey ? maskSecretValue(envSecretKey) : null),
    tolovgoCallbackUrl: origin ? `${origin}/api/payments/tolovgo/callback` : "/api/payments/tolovgo/callback",
    tolovgoWebhookUrl: origin ? `${origin}/api/payments/tolovgo/webhook` : "/api/payments/tolovgo/webhook",
    tolovgoEnvFallbackActive: !hasDbApiKey && Boolean(envApiKey),
  };
}

async function resolveAllowedHostIps(configuredDomain: string): Promise<Set<string>> {
  const hosts = resolveTolovGoAllowedHosts(configuredDomain);
  const cacheKey = hosts.join(",");
  const now = Date.now();
  const cached = dnsIpCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.ips;
  }

  const ips = new Set<string>();
  await Promise.all(
    hosts.map(async (host) => {
      try {
        const resolved = await dns.resolve4(host);
        for (const ip of resolved) ips.add(ip.trim());
      } catch {
        // Ignore individual subdomain DNS resolution failures
      }
    })
  );
  dnsIpCache.set(cacheKey, { ips, expiresAt: now + 5 * 60 * 1000 });
  return ips;
}

function extractProvidedWebhookSecret(req: express.Request): string | null {
  const authHeader = (req.get("authorization") || "").trim();
  const bearerSecret = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const candidates = [
    req.get("x-tolovgo-signature"),
    req.get("x-tolovgo-secret"),
    req.get("x-webhook-secret"),
    req.get("x-secret-key"),
    req.get("x-signature"),
    bearerSecret,
    typeof req.body?.secret === "string" ? req.body.secret : null,
    typeof req.body?.secret_key === "string" ? req.body.secret_key : null,
    typeof req.body?.webhook_secret === "string" ? req.body.webhook_secret : null,
    typeof req.body?.signature === "string" ? req.body.signature : null,
    typeof req.body?.sign === "string" ? req.body.sign : null,
    typeof req.query?.secret === "string" ? req.query.secret : null,
    typeof req.query?.sign === "string" ? req.query.sign : null,
    typeof req.query?.signature === "string" ? req.query.signature : null,
  ];

  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      return c.trim();
    }
  }
  return null;
}

function verifySecretOrSignature(
  provided: string,
  secretKey: string,
  req: express.Request
): boolean {
  const cleanProvided = provided.replace(/^sha256=/i, "").trim();
  if (!cleanProvided || !secretKey) return false;

  // 1. Direct Secret Key match (timing-safe)
  if (safeTimingEqual(cleanProvided, secretKey)) {
    return true;
  }

  // 2. HMAC-SHA256 over raw body or canonical order fields
  const rawBody = typeof (req as any).rawBody === "string" ? (req as any).rawBody : "";
  const candidatePayloads: string[] = [];
  if (rawBody) candidatePayloads.push(rawBody);
  if (req.body && typeof req.body === "object" && Object.keys(req.body).length > 0) {
    candidatePayloads.push(JSON.stringify(req.body));
  }
  const orderIdVal = String(req.body?.order_id ?? req.body?.id ?? req.query?.order_id ?? "").trim();
  const amountVal = String(req.body?.amount ?? req.query?.amount ?? "").trim();
  if (orderIdVal) {
    candidatePayloads.push(orderIdVal);
    if (amountVal) {
      candidatePayloads.push(`${orderIdVal}:${amountVal}`);
      candidatePayloads.push(`${orderIdVal}${amountVal}`);
    }
  }

  const lowerProvided = cleanProvided.toLowerCase();
  for (const payload of candidatePayloads) {
    const hmacHex = crypto
      .createHmac("sha256", secretKey)
      .update(payload)
      .digest("hex")
      .toLowerCase();
    if (safeTimingEqual(lowerProvided, hmacHex)) return true;

    const sha256Hex = crypto
      .createHash("sha256")
      .update(`${payload}${secretKey}`)
      .digest("hex")
      .toLowerCase();
    if (safeTimingEqual(lowerProvided, sha256Hex)) return true;
  }

  return false;
}

/**
 * Hybrid TolovGo Webhook & Callback Security:
 * 1) Strict CORS headers allowing ONLY Admin-configured TolovGo domains (never wildcard '*').
 * 2) If Secret Key / Signature header/field is provided -> enforces cryptographic timing-safe verification (401 on invalid).
 * 3) If NO Secret Key is provided -> strictly enforces configured TolovGo domain via Origin, Referer, or verified TolovGo server DNS IP (403 on untrusted source).
 * Note: Caller STILL verifies payment status & exact amount server-to-server via checkTolovGoPaymentStatus().
 */
export async function verifyTolovGoWebhookSecurity(
  req: express.Request,
  res: express.Response,
  config?: TolovGoRuntimeConfig
): Promise<TolovGoWebhookVerifyResult> {
  const cfg = config || (await getTolovGoRuntimeConfig());
  const matchedOrigin = setTolovGoCorsHeaders(req, res, cfg.webhookDomain);

  const originHeader = (req.get("origin") || "").trim();
  const refererHeader = (req.get("referer") || "").trim();
  const providedSecret = extractProvidedWebhookSecret(req);

  // If browser/CORS Origin header is explicitly present, never accept an untrusted foreign Origin
  if (originHeader && !matchedOrigin) {
    return {
      ok: false,
      status: 403,
      mode: "rejected",
      reason: `CORS bloklandi: '${originHeader}' ruxsat etilgan TolovGo domeniga (${cfg.webhookDomain}) mos kelmadi.`,
      matchedOrigin: null,
    };
  }

  // Case A: Request arrived WITH Secret Key / Signature
  if (providedSecret) {
    if (!cfg.secretKey) {
      return {
        ok: false,
        status: 401,
        mode: "rejected",
        reason: "Admin panelda TolovGo Secret Key hali kiritilmagan.",
        matchedOrigin,
      };
    }
    const sigValid = verifySecretOrSignature(providedSecret, cfg.secretKey, req);
    if (!sigValid) {
      return {
        ok: false,
        status: 401,
        mode: "rejected",
        reason: "TolovGo Webhook Secret Key yoki imzo noto'g'ri.",
        matchedOrigin,
      };
    }
    return {
      ok: true,
      status: 200,
      mode: "secret_key",
      reason: "Secret Key / HMAC imzosi tasdiqlandi.",
      matchedOrigin,
    };
  }

  // Case B: Request arrived WITHOUT Secret Key -> enforce exact configured TolovGo domain (CORS / Referer / DNS IP)
  if (matchedOrigin) {
    return {
      ok: true,
      status: 200,
      mode: "cors_domain",
      reason: `TolovGo CORS Origin tasdiqlandi (${matchedOrigin}).`,
      matchedOrigin,
    };
  }

  if (refererHeader) {
    try {
      const parsedRef = new URL(refererHeader);
      if (
        parsedRef.protocol === "https:" &&
        isHostAllowedByTolovGoDomain(parsedRef.hostname, cfg.webhookDomain)
      ) {
        return {
          ok: true,
          status: 200,
          mode: "cors_domain",
          reason: `TolovGo Referer domeni tasdiqlandi (${parsedRef.hostname}).`,
          matchedOrigin: `${parsedRef.protocol}//${parsedRef.host}`,
        };
      }
      return {
        ok: false,
        status: 403,
        mode: "rejected",
        reason: `Referer domeni (${parsedRef.hostname}) ruxsat etilgan TolovGo domeniga mos emas.`,
        matchedOrigin: null,
      };
    } catch {
      return {
        ok: false,
        status: 403,
        mode: "rejected",
        reason: "Referer sarlavhasi noto'g'ri formatda.",
        matchedOrigin: null,
      };
    }
  }

  // Server-to-server webhook without Origin/Referer and without Secret Key: validate caller IP matches TolovGo domain DNS
  const clientIp = getClientIp(req);
  const allowedIps = await resolveAllowedHostIps(cfg.webhookDomain);
  if (clientIp && allowedIps.has(clientIp)) {
    return {
      ok: true,
      status: 200,
      mode: "cors_domain",
      reason: `TolovGo server IP (${clientIp}) ruxsat etilgan domen DNS bilan tasdiqlandi.`,
      matchedOrigin: null,
    };
  }

  return {
    ok: false,
    status: 403,
    mode: "rejected",
    reason: `Kalitsiz webhook so'rovi rad etildi: so'rov faqat ruxsat etilgan TolovGo domenidan (${cfg.webhookDomain}) kelishi shart.`,
    matchedOrigin: null,
  };
}

export async function createTolovGoPayment(
  params: TolovGoCreateParams
): Promise<TolovGoCreateResult> {
  const cfg = await getTolovGoRuntimeConfig();
  if (!cfg.enabled || !cfg.apiKey) {
    return {
      configured: false,
      ok: false,
      tolovgoOrderId: null,
      payUrl: null,
      error: !cfg.enabled
        ? "TolovGo tizimi Admin paneldan vaqtincha o'chirilgan."
        : "TolovGo API kaliti sozlanmagan (Admin panel > Sozlamalar).",
    };
  }

  const amount = Math.round(Number(params.amountUzs));
  if (!Number.isFinite(amount) || amount < 1000 || amount > 50_000_000) {
    return {
      configured: true,
      ok: false,
      tolovgoOrderId: null,
      payUrl: null,
      error: "TolovGo to'lov summasi 1,000 so'mdan 50,000,000 so'mgacha bo'lishi kerak.",
    };
  }
  const note = String(params.note || `SweetMarket ${params.orderNumber}`).trim().slice(0, 480);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);

    const payloadBody: Record<string, unknown> = {
      amount,
      note,
      callback_url: params.callbackUrl,
      return_url: params.returnUrl,
    };
    if (cfg.merchantId) {
      payloadBody.merchant_id = cfg.merchantId;
    }

    const response = await fetch(`${TOLOVGO_BASE_URL}/api/create`, {
      method: "POST",
      headers: {
        "X-Api-Key": cfg.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payloadBody),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const json: any = await response.json().catch(() => ({}));
    const rawPayUrl =
      typeof json?.pay_url === "string"
        ? json.pay_url
        : typeof json?.payUrl === "string"
        ? json.payUrl
        : typeof json?.url === "string"
        ? json.url
        : typeof json?.data?.pay_url === "string"
        ? json.data.pay_url
        : null;

    let payUrl: string | null = null;
    if (rawPayUrl) {
      try {
        const parsedPayUrl = new URL(rawPayUrl);
        if (parsedPayUrl.protocol === "https:") {
          payUrl = parsedPayUrl.toString();
        }
      } catch {
        payUrl = null;
      }
    }

    const tolovgoOrderId =
      json?.order_id != null
        ? String(json.order_id)
        : json?.id != null
        ? String(json.id)
        : json?.uuid != null
        ? String(json.uuid)
        : json?.data?.order_id != null
        ? String(json.data.order_id)
        : json?.data?.id != null
        ? String(json.data.id)
        : null;

    if (!response.ok || !payUrl) {
      return {
        configured: true,
        ok: false,
        tolovgoOrderId,
        payUrl: null,
        error:
          json?.message ||
          json?.error ||
          `TolovGo to'lov havolasini yaratishda xatolik (HTTP ${response.status})`,
      };
    }

    return {
      configured: true,
      ok: true,
      tolovgoOrderId,
      payUrl,
    };
  } catch (err: any) {
    return {
      configured: true,
      ok: false,
      tolovgoOrderId: null,
      payUrl: null,
      error: err?.message || "TolovGo serveriga ulanib bo'lmadi.",
    };
  }
}

export async function checkTolovGoPaymentStatus(
  tolovgoOrderId: string
): Promise<TolovGoStatusResult> {
  const cfg = await getTolovGoRuntimeConfig();
  if (!cfg.enabled || !cfg.apiKey) {
    return {
      configured: false,
      ok: false,
      paid: false,
      status: null,
      amount: null,
      error: "TolovGo API kaliti sozlanmagan.",
    };
  }

  const cleanId = String(tolovgoOrderId || "").trim();
  if (!cleanId) {
    return {
      configured: true,
      ok: false,
      paid: false,
      status: null,
      amount: null,
      error: "TolovGo order ID ko'rsatilmagan.",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(
      `${TOLOVGO_BASE_URL}/api/status/${encodeURIComponent(cleanId)}`,
      {
        method: "GET",
        headers: {
          "X-Api-Key": cfg.apiKey,
          Accept: "application/json",
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    const json: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        configured: true,
        ok: false,
        paid: false,
        status: null,
        amount: null,
        error: json?.message || json?.error || `TolovGo status HTTP ${response.status}`,
      };
    }

    const rawStatus = String(
      json?.status ?? json?.state ?? json?.data?.status ?? ""
    )
      .trim()
      .toLowerCase();
    const paid =
      rawStatus === "paid" ||
      rawStatus === "completed" ||
      rawStatus === "success" ||
      Boolean(json?.paid === true);
    const amountRaw = Number(json?.amount ?? json?.data?.amount ?? NaN);

    return {
      configured: true,
      ok: true,
      paid,
      status: rawStatus || null,
      amount: Number.isFinite(amountRaw) ? amountRaw : null,
      raw: json,
    };
  } catch (err: any) {
    return {
      configured: true,
      ok: false,
      paid: false,
      status: null,
      amount: null,
      error: err?.message || "TolovGo statusini tekshirib bo'lmadi.",
    };
  }
}
