import crypto from "node:crypto";
import express, { type NextFunction, type Request, type Response, type Router } from "express";
import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import {
  ensureDatabaseReady,
  getCanonicalAdminCredential,
  getCanonicalStoreSettings,
  getDb,
  isDatabaseConfigured,
} from "../db/index.ts";
import {
  apiKeys,
  auditLogs,
  mailOauthClients,
  mailOauthCodes,
  mailOauthTokens,
  mailSenderAliases,
  users,
} from "../db/schema.ts";
import {
  ADMIN_COOKIE_NAME,
  type AuthenticatedRequest,
  isEnvAdminTelegramId,
  parseCookies,
  signInternalHmac,
  timingSafeStringMatch,
  verifyCookieOrigin,
  verifyInternalHmac,
  verifySessionToken,
} from "../lib/auth.ts";
import {
  createRateLimiter,
  isSafeExternalHttpsUrl,
  parseStrictInt,
  setNoStoreHeaders,
} from "../lib/security.ts";
import {
  enforceAdminStepUpFromReq,
  verifyAdminSessionBinding,
  writeAdminAuditLog,
} from "../lib/adminSecurity.ts";
import { resolveOriginFromSeoRequest } from "../lib/serverSeo.ts";
import { isBlobConfigured } from "../lib/blob.ts";
import { isResendConfigured } from "../lib/resendClient.ts";
import { getTelegramBotUsername, isTelegramConfigured } from "../lib/telegramHelpers.ts";
import { seedDefaultMailDataIfEmpty } from "./mailRoutes.ts";

export const SWEETMAIL_SCOPES = ["mail:read", "mail:write", "contacts:read"] as const;
export const STORE_MCP_SCOPES = [
  "store:read",
  "store:orders:write",
  "store:catalog:write",
  "store:catalog:create",
  "store:media:write",
  "store:security:read",
  "store:settings:write",
] as const;
export const ALL_OAUTH_SCOPES = [...SWEETMAIL_SCOPES, ...STORE_MCP_SCOPES] as const;

const CONSENT_CSRF_COOKIE = "sm_oauth_consent_csrf";
const CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const ACCESS_TTL_MS = 60 * 60 * 1000; // 1 hour
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface SweetMailAuthContext {
  tokenId: number;
  userId: number;
  isMasterAdmin: boolean;
  clientId: string;
  clientName: string;
  scopes: string[];
  allowedMailboxes: string[]; // empty array = all active SweetMarket mailboxes
}

export interface SweetMailAuthenticatedRequest extends Request {
  sweetMailAuth?: SweetMailAuthContext;
}

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.get("x-forwarded-proto") || req.protocol || "").toLowerCase();
  if (proto.includes("https")) return true;
  const host = String(req.get("x-forwarded-host") || req.get("host") || "").toLowerCase();
  return Boolean(host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1"));
}

function getRequestOrigin(req: Request): string {
  return resolveOriginFromSeoRequest(req).replace(/\/+$/, "");
}

const ALLOWED_NATIVE_REDIRECT_URIS = new Set([
  "cursor://anysphere.cursor-mcp/oauth/callback",
  "vscode://anysphere.cursor-mcp/oauth/callback",
]);

function isValidOAuthRedirectUri(rawUri: string): boolean {
  const trimmed = String(rawUri || "").trim();
  if (!trimmed || trimmed.length > 1000 || /\*/.test(trimmed)) return false;
  if (ALLOWED_NATIVE_REDIRECT_URIS.has(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password || parsed.hash) return false;
    if (parsed.protocol === "https:") {
      return isSafeExternalHttpsUrl(trimmed);
    }
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function parseValidScopes(rawScope: unknown, allowedList: readonly string[] = ALL_OAUTH_SCOPES): string[] {
  const allowed = new Set<string>(allowedList);
  const parts = String(rawScope || "")
    .trim()
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => allowed.has(s));
  return Array.from(new Set(parts));
}

function normalizeScopes(rawScope: unknown, defaultList: readonly string[] = SWEETMAIL_SCOPES): string[] {
  const parsed = parseValidScopes(rawScope, ALL_OAUTH_SCOPES);
  if (parsed.length === 0) {
    return [...defaultList];
  }
  return parsed;
}

export function setSweetMailCorsHeaders(req: Request, res: Response, methods = "GET, POST, DELETE, OPTIONS"): void {
  const origin = String(req.get("origin") || "").trim();
  if (!origin) return;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const reqHost = String(req.get("x-forwarded-host") || req.get("host") || "")
      .split(",")[0]
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, "");

    const allowed =
      host === reqHost ||
      host === "sweetmarket.uz" ||
      host.endsWith(".sweetmarket.uz") ||
      host === "chatgpt.com" ||
      host === "chat.openai.com" ||
      host === "platform.openai.com" ||
      host === "claude.ai" ||
      host === "localhost" ||
      host === "127.0.0.1";

    if (allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", methods);
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type, Accept, Mcp-Session-Id, Last-Event-ID"
      );
      res.setHeader("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id");
    }
  } catch {
    // ignore malformed Origin
  }
}

async function resolveAuthenticatedAdminFromCookie(req: Request): Promise<{
  id: number;
  firstName: string;
  lastName: string | null;
  role: string;
  isMasterAdmin: boolean;
} | null> {
  const cookies = parseCookies(req);
  const adminToken = cookies[ADMIN_COOKIE_NAME];
  if (!adminToken) return null;
  const payload = verifySessionToken(adminToken);
  if (!payload || (payload.role !== "admin" && payload.role !== "manager")) {
    return null;
  }
  if (!isDatabaseConfigured()) return null;
  const ready = await ensureDatabaseReady().catch(() => false);
  if (!ready) return null;

  const binding = await verifyAdminSessionBinding(req, payload);
  if (!binding.ok) return null;

  const db = getDb();
  const rows = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      role: users.role,
      isBlocked: users.isBlocked,
      isMasterAdmin: users.isMasterAdmin,
      telegramId: users.telegramId,
    })
    .from(users)
    .where(eq(users.id, payload.userId))
    .limit(1);

  const u = rows[0];
  if (!u || u.isBlocked) return null;
  const envAdmin = isEnvAdminTelegramId(u.telegramId);
  if (u.role !== "admin" && u.role !== "manager" && !envAdmin) {
    return null;
  }
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    role: envAdmin ? "admin" : u.role,
    isMasterAdmin: Boolean(u.isMasterAdmin || envAdmin),
  };
}

function renderOAuthPageHtml(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="uz">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0; min-height: 100vh; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        background: linear-gradient(135deg, #F8FAFC 0%, #F1EDE7 100%);
        color: #0F172A; display: flex; align-items: center; justify-content: center; padding: 20px;
      }
      .card {
        width: 100%; max-width: 470px; background: #fff; border: 1px solid #E2E8F0;
        border-radius: 20px; box-shadow: 0 20px 50px rgba(15, 23, 42, 0.08); overflow: hidden;
      }
      .head {
        background: #2A160B; color: #fff; padding: 20px 24px; display: flex; align-items: center; gap: 14px;
      }
      .head img {
        width: 42px; height: 42px; border-radius: 12px; object-fit: cover; background: #fff; border: 1px solid rgba(255,255,255,0.2);
      }
      .body { padding: 22px 24px; }
      .badge {
        display: inline-block; padding: 3px 9px; border-radius: 7px; font-size: 11px; font-weight: 700;
        background: #FEF3C7; color: #78350F; border: 1px solid #FDE68A;
      }
      .box {
        background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 12px 14px; margin: 14px 0; font-size: 13px;
      }
      .btn-primary {
        width: 100%; padding: 12px 16px; border: none; border-radius: 11px; background: #5B2E10; color: #fff;
        font-size: 14px; font-weight: 700; cursor: pointer; text-decoration: none; display: inline-block; text-align: center;
      }
      .btn-primary:hover { background: #4A240C; }
      .btn-secondary {
        width: 100%; padding: 11px 16px; border: 1px solid #CBD5E1; border-radius: 11px; background: #fff; color: #334155;
        font-size: 13px; font-weight: 600; cursor: pointer;
      }
      .btn-secondary:hover { background: #F8FAFC; }
      label.mb-row {
        display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid #E2E8F0;
        border-radius: 10px; margin-bottom: 7px; cursor: pointer; font-size: 12.5px;
      }
      label.mb-row:hover { background: #F8FAFC; }
      ul.scopes { margin: 8px 0 0; padding-left: 18px; font-size: 12.5px; color: #334155; line-height: 1.65; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="head">
        <img src="/assets/aistudio/sweetmarket_icon_trimmed.png" alt="SweetMail" />
        <div>
          <div style="font-size:15px;font-weight:800;">SweetMail OAuth 2.0</div>
          <div style="font-size:11.5px;opacity:0.8;">SweetMarket Pochta &amp; MCP Server</div>
        </div>
      </div>
      <div class="body">${bodyHtml}</div>
    </div>
  </body>
</html>`;
}

async function verifyOAuthBearerWithPolicy(
  req: SweetMailAuthenticatedRequest,
  res: Response,
  next: NextFunction,
  opts: {
    resourceMetadataPath: string;
    challengeScope: string;
    requiredAnyScopes: readonly string[];
    missingScopeDescription: string;
  }
) {
  const origin = getRequestOrigin(req);
  const challengeHeader = `Bearer resource_metadata="${origin}${opts.resourceMetadataPath}", scope="${opts.challengeScope}"`;

  const authHeader = String(req.headers.authorization || "");
  if (!authHeader.startsWith("Bearer ")) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(401).json({
      error: "invalid_token",
      error_description: "SweetMarket OAuth Bearer token talab qilinadi.",
    });
  }

  const rawToken = authHeader.slice(7).trim();
  if (!rawToken || rawToken.length < 20) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(401).json({
      error: "invalid_token",
      error_description: "Yaroqsiz Bearer token.",
    });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
  }
  const dbReady = await ensureDatabaseReady().catch(() => false);
  if (!dbReady) {
    return res.status(503).json({ error: "Ma'lumotlar bazasi tayyor emas." });
  }

  const db = getDb();
  const adminCred = await getCanonicalAdminCredential(db).catch(() => null);
  if (adminCred?.panicLocked) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(401).json({
      error: "invalid_token",
      error_description: "Admin tizimi Panic rejimida bloklangan — barcha tashqi tokenlar vaqtincha to'xtatilgan.",
    });
  }
  const tokenHash = sha256Hex(rawToken);
  const rows = await db
    .select()
    .from(mailOauthTokens)
    .where(and(eq(mailOauthTokens.accessTokenHash, tokenHash), isNull(mailOauthTokens.revokedAt)))
    .limit(1);

  if (rows.length === 0) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(401).json({
      error: "invalid_token",
      error_description: "Token topilmadi yoki bekor qilingan.",
    });
  }

  const tok = rows[0];
  if (new Date(tok.accessExpiresAt).getTime() <= Date.now()) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(401).json({
      error: "invalid_token",
      error_description: "Access token muddati tugagan (refresh_token ishlating).",
    });
  }

  const [userRows, clientRows] = await Promise.all([
    db
      .select({
        id: users.id,
        role: users.role,
        isBlocked: users.isBlocked,
        isMasterAdmin: users.isMasterAdmin,
        telegramId: users.telegramId,
      })
      .from(users)
      .where(eq(users.id, tok.userId))
      .limit(1),
    db
      .select({ isActive: mailOauthClients.isActive })
      .from(mailOauthClients)
      .where(eq(mailOauthClients.clientId, tok.clientId))
      .limit(1),
  ]);

  const owner = userRows[0];
  const envAdmin = owner ? isEnvAdminTelegramId(owner.telegramId) : false;
  if (!owner || owner.isBlocked || (!envAdmin && owner.role !== "admin" && owner.role !== "manager")) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(403).json({ error: "Admin ruxsati faol emas." });
  }
  if (!clientRows.length || !clientRows[0].isActive) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(401).json({ error: "OAuth ilova faol emas yoki o'chirilgan." });
  }

  const tokenScopes = tok.scope.split(/\s+/).filter(Boolean);
  const hasRequiredAny = opts.requiredAnyScopes.some((s) => tokenScopes.includes(s));
  if (!hasRequiredAny) {
    res.setHeader("WWW-Authenticate", challengeHeader);
    return res.status(403).json({
      error: "insufficient_scope",
      error_description: opts.missingScopeDescription,
    });
  }

  const lastUsedMs = tok.lastUsedAt ? new Date(tok.lastUsedAt).getTime() : 0;
  if (Date.now() - lastUsedMs > 60_000) {
    void db
      .update(mailOauthTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(mailOauthTokens.id, tok.id))
      .catch(() => {});
  }

  req.sweetMailAuth = {
    tokenId: tok.id,
    userId: tok.userId,
    isMasterAdmin: Boolean(owner.isMasterAdmin || envAdmin),
    clientId: tok.clientId,
    clientName: tok.clientName,
    scopes: tokenScopes,
    allowedMailboxes: Array.isArray(tok.allowedMailboxes) ? tok.allowedMailboxes : [],
  };

  next();
}

export async function verifySweetMailBearer(
  req: SweetMailAuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  return verifyOAuthBearerWithPolicy(req, res, next, {
    resourceMetadataPath: "/.well-known/oauth-protected-resource",
    challengeScope: "mail:read mail:write contacts:read",
    requiredAnyScopes: SWEETMAIL_SCOPES,
    missingScopeDescription: "Bu token faqat do'kon boshqaruvi uchun berilgan; SweetMail ruxsati yo'q.",
  });
}

export async function verifyStoreMcpBearer(
  req: SweetMailAuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  return verifyOAuthBearerWithPolicy(req, res, next, {
    resourceMetadataPath: "/.well-known/oauth-protected-resource/store-mcp",
    challengeScope:
      "store:read store:orders:write store:catalog:write store:catalog:create store:media:write store:security:read",
    requiredAnyScopes: STORE_MCP_SCOPES,
    missingScopeDescription: "Bu token SweetMail uchun berilgan; Do'kon boshqaruvi (store:*) ruxsati yo'q.",
  });
}

export function registerSweetMailOAuthRoutes(app: express.Express): void {
  const registerLimiter = createRateLimiter({
    name: "sweetmail_oauth_register",
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    message: "Juda ko'p OAuth client ro'yxatdan o'tkazish so'rovi.",
  });

  const tokenLimiter = createRateLimiter({
    name: "sweetmail_oauth_token",
    windowMs: 5 * 60 * 1000,
    maxRequests: 40,
    message: "Juda ko'p OAuth token so'rovi.",
  });

  // Ensure form-urlencoded works on OAuth token & consent endpoints
  app.use("/oauth", express.urlencoded({ extended: false }));

  // 1a. RFC 9728 Protected Resource Metadata — SweetMail (/mcp)
  const sendProtectedResourceMeta = (req: Request, res: Response) => {
    setSweetMailCorsHeaders(req, res, "GET, OPTIONS");
    const origin = getRequestOrigin(req);
    res.json({
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      scopes_supported: [...SWEETMAIL_SCOPES],
      bearer_methods_supported: ["header"],
      resource_name: "SweetMail MCP Server",
      resource_documentation: `${origin}/llms.txt`,
    });
  };
  app.options(
    [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/oauth-protected-resource/api/mcp",
      "/api/.well-known/oauth-protected-resource",
    ],
    (req, res) => {
      setSweetMailCorsHeaders(req, res, "GET, OPTIONS");
      res.status(204).end();
    }
  );
  app.get(
    [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/oauth-protected-resource/api/mcp",
      "/api/.well-known/oauth-protected-resource",
    ],
    sendProtectedResourceMeta
  );

  // 1b. RFC 9728 Protected Resource Metadata — SweetMarket Store Control (/store-mcp)
  const sendStoreProtectedResourceMeta = (req: Request, res: Response) => {
    setSweetMailCorsHeaders(req, res, "GET, OPTIONS");
    const origin = getRequestOrigin(req);
    res.json({
      resource: `${origin}/store-mcp`,
      authorization_servers: [origin],
      scopes_supported: [...STORE_MCP_SCOPES],
      bearer_methods_supported: ["header"],
      resource_name: "SweetMarket Store Control MCP",
      resource_documentation: `${origin}/admin`,
    });
  };
  app.options(
    [
      "/.well-known/oauth-protected-resource/store-mcp",
      "/.well-known/oauth-protected-resource/api/store-mcp",
    ],
    (req, res) => {
      setSweetMailCorsHeaders(req, res, "GET, OPTIONS");
      res.status(204).end();
    }
  );
  app.get(
    [
      "/.well-known/oauth-protected-resource/store-mcp",
      "/.well-known/oauth-protected-resource/api/store-mcp",
    ],
    sendStoreProtectedResourceMeta
  );

  // 2. RFC 8414 OAuth 2.0 Authorization Server Metadata
  const sendAuthServerMeta = (req: Request, res: Response) => {
    setSweetMailCorsHeaders(req, res, "GET, OPTIONS");
    const origin = getRequestOrigin(req);
    res.json({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: [...ALL_OAUTH_SCOPES],
      service_documentation: `${origin}/admin/mail`,
    });
  };
  app.options(
    [
      "/.well-known/oauth-authorization-server",
      "/.well-known/openid-configuration",
      "/api/.well-known/oauth-authorization-server",
    ],
    (req, res) => {
      setSweetMailCorsHeaders(req, res, "GET, OPTIONS");
      res.status(204).end();
    }
  );
  app.get(
    [
      "/.well-known/oauth-authorization-server",
      "/.well-known/openid-configuration",
      "/api/.well-known/oauth-authorization-server",
    ],
    sendAuthServerMeta
  );

  // 3. RFC 7591 Dynamic Client Registration
  app.options("/oauth/register", (req, res) => {
    setSweetMailCorsHeaders(req, res, "POST, OPTIONS");
    res.status(204).end();
  });
  app.post("/oauth/register", registerLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    setSweetMailCorsHeaders(req, res, "POST, OPTIONS");
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "server_error", error_description: "Database unavailable." });
      }
      const ready = await ensureDatabaseReady().catch(() => false);
      if (!ready) {
        return res.status(503).json({ error: "server_error", error_description: "Database unavailable." });
      }

      const body = req.body || {};
      const clientName = String(body.client_name || body.clientName || "AI Connector")
        .replace(/[\r\n<>]/g, "")
        .trim()
        .slice(0, 80) || "AI Connector";

      const rawUris: unknown[] = Array.isArray(body.redirect_uris)
        ? body.redirect_uris
        : typeof body.redirect_uri === "string"
          ? [body.redirect_uri]
          : [];
      const redirectUris = rawUris
        .map((u) => String(u || "").trim())
        .filter((u) => isValidOAuthRedirectUri(u))
        .slice(0, 10);

      if (redirectUris.length === 0) {
        return res.status(400).json({
          error: "invalid_redirect_uri",
          error_description: "Kamida bitta yaroqli HTTPS (yoki localhost) redirect_uri kerak.",
        });
      }

      const authMethod =
        body.token_endpoint_auth_method === "client_secret_post" ||
        body.token_endpoint_auth_method === "client_secret_basic"
          ? body.token_endpoint_auth_method
          : "none";

      const clientId = `sm_client_${crypto.randomBytes(12).toString("hex")}`;
      const rawSecret =
        authMethod === "none" ? null : `sm_sec_${crypto.randomBytes(24).toString("hex")}`;
      const secretHash = rawSecret ? sha256Hex(rawSecret) : null;
      const scopes = normalizeScopes(body.scope, ALL_OAUTH_SCOPES).join(" ");

      const db = getDb();
      await db.insert(mailOauthClients).values({
        clientId,
        clientSecretHash: secretHash,
        clientName,
        redirectUris,
        grantTypes: ["authorization_code", "refresh_token"],
        tokenEndpointAuthMethod: authMethod,
        scopes,
        isActive: true,
      });

      const issuedAt = Math.floor(Date.now() / 1000);
      return res.status(201).json({
        client_id: clientId,
        ...(rawSecret ? { client_secret: rawSecret } : {}),
        client_id_issued_at: issuedAt,
        client_name: clientName,
        redirect_uris: redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: authMethod,
        scope: scopes,
      });
    } catch (err) {
      console.error("OAuth dynamic client registration error:", err);
      return res.status(500).json({ error: "server_error", error_description: "Ro'yxatdan o'tkazib bo'lmadi." });
    }
  });

  // 4. OAuth 2.0 Authorization Endpoint (Admin Consent Screen — Mail or Store Control)
  app.get("/oauth/authorize", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const responseType = String(req.query.response_type || "").trim();
      const clientId = String(req.query.client_id || "").trim();
      const redirectUri = String(req.query.redirect_uri || "").trim();
      const state = String(req.query.state || "").trim().slice(0, 512);
      const codeChallenge = String(req.query.code_challenge || "").trim();
      const codeChallengeMethod = String(req.query.code_challenge_method || "").trim();
      const resourceParam = String(req.query.resource || "").trim().toLowerCase();
      const explicitQueryScopes = parseValidScopes(req.query.scope, ALL_OAUTH_SCOPES);

      if (responseType !== "code") {
        return res
          .status(400)
          .type("html")
          .send(renderOAuthPageHtml("Noto'g'ri so'rov", "<p>Faqat <code>response_type=code</code> qo'llab-quvvatlanadi.</p>"));
      }
      if (!clientId || !redirectUri) {
        return res
          .status(400)
          .type("html")
          .send(renderOAuthPageHtml("Noto'g'ri so'rov", "<p><code>client_id</code> va <code>redirect_uri</code> majburiy.</p>"));
      }
      if (!codeChallenge || codeChallengeMethod !== "S256") {
        return res
          .status(400)
          .type("html")
          .send(
            renderOAuthPageHtml(
              "PKCE talab qilinadi",
              "<p>Xavfsizlik uchun <code>code_challenge</code> (<code>code_challenge_method=S256</code>) majburiy.</p>"
            )
          );
      }

      if (!isDatabaseConfigured()) {
        return res.status(503).type("html").send(renderOAuthPageHtml("Xato", "<p>Ma'lumotlar bazasi ulanmagan.</p>"));
      }
      await ensureDatabaseReady();
      await seedDefaultMailDataIfEmpty().catch(() => {});

      const db = getDb();
      const clientRows = await db
        .select()
        .from(mailOauthClients)
        .where(and(eq(mailOauthClients.clientId, clientId), eq(mailOauthClients.isActive, true)))
        .limit(1);

      if (clientRows.length === 0) {
        return res
          .status(400)
          .type("html")
          .send(renderOAuthPageHtml("Ilova topilmadi", "<p>Ro'yxatdan o'tgan OAuth client topilmadi.</p>"));
      }
      const client = clientRows[0];
      if (!client.redirectUris.includes(redirectUri)) {
        return res
          .status(400)
          .type("html")
          .send(
            renderOAuthPageHtml(
              "Redirect URI mos kelmadi",
              "<p>Yuborilgan <code>redirect_uri</code> ilova ro'yxatida mavjud emas.</p>"
            )
          );
      }

      const clientSavedScopes = parseValidScopes(client.scopes, ALL_OAUTH_SCOPES);
      const isStoreMode =
        resourceParam.includes("/store-mcp") ||
        explicitQueryScopes.some((s) => s.startsWith("store:")) ||
        (explicitQueryScopes.length === 0 &&
          clientSavedScopes.length > 0 &&
          clientSavedScopes.every((s) => s.startsWith("store:")));

      const requestedScopes = isStoreMode
        ? parseValidScopes(
            explicitQueryScopes.filter((s) => s.startsWith("store:")).join(" ") ||
              clientSavedScopes.filter((s) => s.startsWith("store:")).join(" ") ||
              "store:read store:orders:write store:catalog:write store:catalog:create store:media:write store:security:read",
            STORE_MCP_SCOPES
          )
        : normalizeScopes(
            explicitQueryScopes.filter((s) => !s.startsWith("store:")).join(" "),
            SWEETMAIL_SCOPES
          );

      const adminUser = await resolveAuthenticatedAdminFromCookie(req);
      if (!adminUser) {
        const returnTarget = encodeURIComponent(req.originalUrl);
        return res.status(200).type("html").send(
          renderOAuthPageHtml(
            isStoreMode ? "Admin Kirishi Talab Qilinadi — SweetMarket Store" : "Admin Kirishi Talab Qilinadi — SweetMail",
            `
              <span class="badge">${escapeHtml(client.clientName)}</span>
              <h2 style="margin:12px 0 8px;font-size:18px;">
                ${isStoreMode ? "Do'kon boshqaruvini ulash uchun Admin panelga kiring" : "SweetMail hisobingizni ulash uchun Admin panelga kiring"}
              </h2>
              <p style="font-size:13px;color:#475569;line-height:1.55;">
                <strong>${escapeHtml(client.clientName)}</strong> ilovasi ${
              isStoreMode ? "SweetMarket Do'kon CRM & MCP tizimiga" : "SweetMarket pochtangizga"
            } OAuth 2.0 orqali kirish so'ramoqda. Davom etish uchun avval SweetMarket Administrator sifatida tizimga kiring.
              </p>
              <a class="btn-primary" href="/admin?oauth_return=${returnTarget}">Admin sifatida kirish &rarr;</a>
            `
          )
        );
      }

      const csrfToken = crypto.randomBytes(24).toString("hex");
      const https = isHttpsRequest(req);
      res.append(
        "Set-Cookie",
        [
          `${CONSENT_CSRF_COOKIE}=${encodeURIComponent(csrfToken)}`,
          "Path=/oauth/authorize",
          "Max-Age=600",
          "HttpOnly",
          ...(https ? ["Secure", "SameSite=Lax"] : ["SameSite=Lax"]),
        ].join("; ")
      );

      const effectiveScopes = isStoreMode
        ? requestedScopes.filter((s) => s !== "store:settings:write" || adminUser.isMasterAdmin)
        : requestedScopes;

      const paramsPayload = Buffer.from(
        JSON.stringify({
          mode: isStoreMode ? "store" : "mail",
          clientId,
          redirectUri,
          state,
          codeChallenge,
          scope: effectiveScopes.join(" "),
          exp: Date.now() + 10 * 60 * 1000,
        })
      ).toString("base64url");
      const paramsSig = signInternalHmac(`sm_consent:${paramsPayload}:${csrfToken}`);

      let redirectHost = redirectUri;
      try {
        redirectHost = new URL(redirectUri).host;
      } catch {
        // keep raw
      }

      if (isStoreMode) {
        const storeScopeDescriptions: Array<{
          scope: string;
          title: string;
          desc: string;
          checkedByDefault: boolean;
          masterOnly?: boolean;
        }> = [
          {
            scope: "store:read",
            title: "Do'kon tahlili va o'qish (tavsiya etiladi)",
            desc: "Buyurtmalar, mahsulotlar, hamkorlar va savdo ko'rsatkichlarini ko'rish",
            checkedByDefault: true,
          },
          {
            scope: "store:orders:write",
            title: "Buyurtma holatini boshqarish",
            desc: "Buyurtma statusini yangilash, kuryer belgilash va mijozga xabar yuborish",
            checkedByDefault: effectiveScopes.includes("store:orders:write"),
          },
          {
            scope: "store:catalog:write",
            title: "Mavjud mahsulotlarni tahrirlash (narx, ustama, zaxira)",
            desc: "Mahsulotni faollashtirish/yopish, qoldiq, do'kon narxi va ustamasini yangilash",
            checkedByDefault: effectiveScopes.includes("store:catalog:write"),
          },
          {
            scope: "store:catalog:create",
            title: "Yangi mahsulot qo'shish va do'konga biriktirish",
            desc: "Yangi mahsulot yaratish, hamkor restoran/sexga ulash, do'kon narxi va ustama (% yoki so'm) belgilash",
            checkedByDefault:
              effectiveScopes.includes("store:catalog:create") ||
              effectiveScopes.includes("store:catalog:write"),
          },
          {
            scope: "store:media:write",
            title: "Mahsulot rasmini yaratish va yuklash (Upload)",
            desc: "Yangi mahsulot rasmlarini yaratish yoki do'kon CDN xotirasiga yuklash",
            checkedByDefault:
              effectiveScopes.includes("store:media:write") ||
              effectiveScopes.includes("store:catalog:write"),
          },
          {
            scope: "store:security:read",
            title: "Xavfsizlik patentlari va audit jurnali",
            desc: "Bloklangan IP urinishlari va admin amallari tarixini ko'rish",
            checkedByDefault: effectiveScopes.includes("store:security:read"),
          },
          {
            scope: "store:settings:write",
            title: "Do'konni texnik tanaffusga qo'yish (Master Admin)",
            desc: "Platformani vaqtincha pauza qilish yoki qayta ochish",
            checkedByDefault: false,
            masterOnly: true,
          },
        ];

        const scopeCheckboxes = storeScopeDescriptions
          .filter((item) => !item.masterOnly || adminUser.isMasterAdmin)
          .map(
            (item) => `
              <label class="mb-row">
                <input type="checkbox" name="storeScope" value="${escapeHtml(item.scope)}" ${item.checkedByDefault ? "checked" : ""} />
                <span>
                  <strong>${escapeHtml(item.title)}</strong><br/>
                  <span style="color:#64748B;font-size:11.5px;">${escapeHtml(item.desc)}</span>
                </span>
              </label>`
          )
          .join("");

        return res.status(200).type("html").send(
          renderOAuthPageHtml(
            "Ruxsat berish — SweetMarket Store Control MCP",
            `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span class="badge">${escapeHtml(client.clientName)} · STORE MCP</span>
                <span style="font-size:11.5px;color:#64748B;">Admin: <strong>${escapeHtml(adminUser.firstName)}</strong></span>
              </div>
              <h2 style="margin:12px 0 6px;font-size:18px;">Ilovaga Do'kon boshqaruv ruxsatini berasizmi?</h2>
              <p style="margin:0;font-size:12.5px;color:#475569;">
                Qaytish manzili: <code>${escapeHtml(redirectHost)}</code>
              </p>

              <div class="box" style="background:#FFFBEB;border-color:#FDE68A;color:#78350F;font-size:12px;">
                <strong>Xavfsizlik kafolati:</strong> To'lov holatini soxtalashtirish, buyurtma o'chirish, bank/STIR ma'lumotlari va parollar AI'ga ochilmaydi. Barcha amallar Audit jurnalida yoziladi.
              </div>

              <form method="POST" action="/oauth/authorize/decision">
                <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}" />
                <input type="hidden" name="paramsPayload" value="${escapeHtml(paramsPayload)}" />
                <input type="hidden" name="paramsSig" value="${escapeHtml(paramsSig)}" />

                <div style="margin:14px 0;">
                  <div style="font-size:12px;font-weight:700;margin-bottom:8px;">Ruxsat beriladigan vakolatlar:</div>
                  ${scopeCheckboxes}
                </div>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px;">
                  <button type="submit" name="decision" value="deny" class="btn-secondary">Bekor qilish</button>
                  <button type="submit" name="decision" value="approve" class="btn-primary">Ruxsat berish</button>
                </div>
              </form>
            `
          )
        );
      }

      const aliases = await db
        .select()
        .from(mailSenderAliases)
        .where(eq(mailSenderAliases.isActive, true))
        .orderBy(desc(mailSenderAliases.isDefault), mailSenderAliases.id);

      const mailboxCheckboxes = aliases
        .map(
          (al) => `
          <label class="mb-row">
            <input type="checkbox" name="mailbox" value="${escapeHtml(al.email)}" />
            <span>
              <strong>${escapeHtml(al.displayName)}</strong><br/>
              <span style="color:#64748B;font-size:11.5px;">${escapeHtml(al.email)}</span>
            </span>
          </label>`
        )
        .join("");

      return res.status(200).type("html").send(
        renderOAuthPageHtml(
          "Ruxsat berish — SweetMail OAuth",
          `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span class="badge">${escapeHtml(client.clientName)}</span>
              <span style="font-size:11.5px;color:#64748B;">Admin: <strong>${escapeHtml(adminUser.firstName)}</strong></span>
            </div>
            <h2 style="margin:12px 0 6px;font-size:18px;">Ilovaga SweetMail ruxsatini berasizmi?</h2>
            <p style="margin:0;font-size:12.5px;color:#475569;">
              Qaytish manzili: <code>${escapeHtml(redirectHost)}</code>
            </p>

            <div class="box">
              <div style="font-weight:700;font-size:12px;color:#0F172A;">So'ralayotgan ruxsatlar:</div>
              <ul class="scopes">
                ${requestedScopes.includes("mail:read") ? "<li>Kiruvchi va chiquvchi xatlarni o‘qish, qidirish va papkalarni ko‘rish</li>" : ""}
                ${requestedScopes.includes("mail:write") ? "<li>SweetMarket pochtalaridan yangi xat yuborish va javob qaytarish</li>" : ""}
                ${requestedScopes.includes("contacts:read") ? "<li>Resend kontaktlari va yozishma manzillarini ko‘rish</li>" : ""}
              </ul>
            </div>

            <form method="POST" action="/oauth/authorize/decision">
              <input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}" />
              <input type="hidden" name="paramsPayload" value="${escapeHtml(paramsPayload)}" />
              <input type="hidden" name="paramsSig" value="${escapeHtml(paramsSig)}" />

              <div style="margin:14px 0;">
                <div style="font-size:12px;font-weight:700;margin-bottom:8px;">Qaysi pochtalarga ruxsat berilsin?</div>
                <label class="mb-row" style="background:#FFFBEB;border-color:#FDE68A;">
                  <input type="checkbox" name="allMailboxes" value="1" checked />
                  <span>
                    <strong>Barcha SweetMarket pochtalari</strong><br/>
                    <span style="color:#78350F;font-size:11px;">(Tanlamasangiz faqat belgilangan pochtalar bilan cheklanadi)</span>
                  </span>
                </label>
                ${mailboxCheckboxes}
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px;">
                <button type="submit" name="decision" value="deny" class="btn-secondary">Bekor qilish</button>
                <button type="submit" name="decision" value="approve" class="btn-primary">Ruxsat berish</button>
              </div>
            </form>
          `
        )
      );
    } catch (err) {
      console.error("OAuth authorize error:", err);
      return res.status(500).type("html").send(renderOAuthPageHtml("Xatolik", "<p>Avtorizatsiya sahifasini ochib bo'lmadi.</p>"));
    }
  });

  app.post("/oauth/authorize/decision", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      if (!verifyCookieOrigin(req)) {
        return res.status(403).type("html").send(renderOAuthPageHtml("Taqiqlandi", "<p>So'rov manbasi tasdiqlanmadi.</p>"));
      }
      const adminUser = await resolveAuthenticatedAdminFromCookie(req);
      if (!adminUser) {
        return res.status(401).type("html").send(renderOAuthPageHtml("Sessiya tugagan", "<p>Qayta Admin sifatida kiring.</p>"));
      }

      const cookies = parseCookies(req);
      const cookieCsrf = cookies[CONSENT_CSRF_COOKIE] || "";
      const csrfToken = String(req.body?.csrfToken || "");
      const paramsPayload = String(req.body?.paramsPayload || "");
      const paramsSig = String(req.body?.paramsSig || "");
      const decision = String(req.body?.decision || "deny");

      if (!cookieCsrf || !csrfToken || !timingSafeStringMatch(cookieCsrf, csrfToken)) {
        return res.status(403).type("html").send(renderOAuthPageHtml("CSRF xatosi", "<p>Xavfsizlik belgisi mos kelmadi. Sahifani yangilab qayta urinib ko'ring.</p>"));
      }
      if (!verifyInternalHmac(`sm_consent:${paramsPayload}:${csrfToken}`, paramsSig)) {
        return res.status(400).type("html").send(renderOAuthPageHtml("Imzo xatosi", "<p>So'rov parametrlari buzilgan.</p>"));
      }

      const parsed = JSON.parse(Buffer.from(paramsPayload, "base64url").toString("utf8")) as {
        mode?: "mail" | "store";
        clientId: string;
        redirectUri: string;
        state: string;
        codeChallenge: string;
        scope: string;
        exp: number;
      };
      if (!parsed || parsed.exp < Date.now()) {
        return res.status(400).type("html").send(renderOAuthPageHtml("Muddati tugadi", "<p>Consent oynasi muddati tugadi. Qayta urining.</p>"));
      }

      const db = getDb();
      const clientRows = await db
        .select()
        .from(mailOauthClients)
        .where(and(eq(mailOauthClients.clientId, parsed.clientId), eq(mailOauthClients.isActive, true)))
        .limit(1);
      if (!clientRows.length || !clientRows[0].redirectUris.includes(parsed.redirectUri)) {
        return res.status(400).type("html").send(renderOAuthPageHtml("Xato", "<p>Ilova yoki redirect URI topilmadi.</p>"));
      }

      const redirectUrl = new URL(parsed.redirectUri);
      if (decision !== "approve") {
        redirectUrl.searchParams.set("error", "access_denied");
        if (parsed.state) redirectUrl.searchParams.set("state", parsed.state);
        return res.redirect(302, redirectUrl.toString());
      }

      let grantedScope = parsed.scope;
      let selectedList: string[] = [];

      if (parsed.mode === "store") {
        const allowedStoreSet = new Set<string>(STORE_MCP_SCOPES);
        const rawStore = req.body?.storeScope;
        const chosen = (Array.isArray(rawStore) ? rawStore : rawStore ? [rawStore] : [])
          .map((s: unknown) => String(s || "").trim())
          .filter((s: string) => allowedStoreSet.has(s) && (s !== "store:settings:write" || adminUser.isMasterAdmin));
        const finalStoreScopes = chosen.length > 0 ? Array.from(new Set(chosen)) : ["store:read"];
        grantedScope = finalStoreScopes.join(" ");

        await db.insert(auditLogs).values({
          actor: adminUser.isMasterAdmin ? "Master Admin" : adminUser.firstName,
          action: "store_mcp_oauth_authorized",
          entityType: "oauth",
          entityId: parsed.clientId,
          details: `${clientRows[0].clientName}: scopes=[${grantedScope}]`,
        }).catch(() => {});
      } else {
        const allChecked = req.body?.allMailboxes === "1";
        const rawSelected = req.body?.mailbox;
        selectedList = allChecked
          ? []
          : (Array.isArray(rawSelected) ? rawSelected : rawSelected ? [rawSelected] : [])
              .map((e: unknown) => String(e || "").trim().toLowerCase())
              .filter(Boolean);
      }

      const rawCode = `sm_code_${crypto.randomBytes(24).toString("hex")}`;
      await db.insert(mailOauthCodes).values({
        codeHash: sha256Hex(rawCode),
        clientId: parsed.clientId,
        userId: adminUser.id,
        redirectUri: parsed.redirectUri,
        scope: grantedScope,
        allowedMailboxes: selectedList,
        codeChallenge: parsed.codeChallenge,
        codeChallengeMethod: "S256",
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      });

      redirectUrl.searchParams.set("code", rawCode);
      if (parsed.state) redirectUrl.searchParams.set("state", parsed.state);
      return res.redirect(302, redirectUrl.toString());
    } catch (err) {
      console.error("OAuth consent decision error:", err);
      return res.status(500).type("html").send(renderOAuthPageHtml("Xatolik", "<p>Ruxsatni saqlab bo'lmadi.</p>"));
    }
  });

  // 5. OAuth 2.0 Token Endpoint (Authorization Code + PKCE & Refresh Token)
  app.options("/oauth/token", (req, res) => {
    setSweetMailCorsHeaders(req, res, "POST, OPTIONS");
    res.status(204).end();
  });
  app.post("/oauth/token", tokenLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    setSweetMailCorsHeaders(req, res, "POST, OPTIONS");
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "server_error", error_description: "Database unavailable." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const adminCred = await getCanonicalAdminCredential(db).catch(() => null);
      if (adminCred?.panicLocked) {
        return res.status(403).json({
          error: "access_denied",
          error_description: "Admin tizimi Favqulodda Panic rejimida bloklangan.",
        });
      }
      const body = req.body || {};

      // Parse client credentials from Basic header or POST body
      let clientId = String(body.client_id || "").trim();
      let clientSecret = String(body.client_secret || "").trim();
      const authHdr = String(req.headers.authorization || "");
      if (authHdr.startsWith("Basic ")) {
        try {
          const decoded = Buffer.from(authHdr.slice(6).trim(), "base64").toString("utf8");
          const sep = decoded.indexOf(":");
          if (sep > 0) {
            clientId = decodeURIComponent(decoded.slice(0, sep));
            clientSecret = decodeURIComponent(decoded.slice(sep + 1));
          }
        } catch {
          // ignore malformed basic header
        }
      }

      if (!clientId) {
        return res.status(400).json({ error: "invalid_request", error_description: "client_id kerak." });
      }

      const clientRows = await db
        .select()
        .from(mailOauthClients)
        .where(and(eq(mailOauthClients.clientId, clientId), eq(mailOauthClients.isActive, true)))
        .limit(1);
      if (!clientRows.length) {
        return res.status(401).json({ error: "invalid_client", error_description: "OAuth client topilmadi." });
      }
      const client = clientRows[0];

      if (client.clientSecretHash) {
        if (!clientSecret || !timingSafeStringMatch(sha256Hex(clientSecret), client.clientSecretHash)) {
          return res.status(401).json({ error: "invalid_client", error_description: "client_secret noto'g'ri." });
        }
      }

      const grantType = String(body.grant_type || "").trim();

      if (grantType === "authorization_code") {
        const code = String(body.code || "").trim();
        const redirectUri = String(body.redirect_uri || "").trim();
        const codeVerifier = String(body.code_verifier || "").trim();
        if (!code || !redirectUri || !codeVerifier) {
          return res.status(400).json({
            error: "invalid_request",
            error_description: "code, redirect_uri va code_verifier majburiy.",
          });
        }

        const codeHash = sha256Hex(code);
        const consumed = await db
          .update(mailOauthCodes)
          .set({ usedAt: new Date() })
          .where(and(eq(mailOauthCodes.codeHash, codeHash), isNull(mailOauthCodes.usedAt)))
          .returning();

        if (!consumed.length) {
          return res.status(400).json({ error: "invalid_grant", error_description: "Kod topilmadi yoki avval ishlatilgan." });
        }
        const row = consumed[0];
        if (new Date(row.expiresAt).getTime() <= Date.now()) {
          return res.status(400).json({ error: "invalid_grant", error_description: "Kod muddati tugagan." });
        }
        if (row.clientId !== client.clientId || row.redirectUri !== redirectUri) {
          return res.status(400).json({ error: "invalid_grant", error_description: "client_id yoki redirect_uri mos kelmadi." });
        }

        const expectedChallenge = crypto
          .createHash("sha256")
          .update(codeVerifier, "utf8")
          .digest("base64url");
        if (!timingSafeStringMatch(expectedChallenge, row.codeChallenge)) {
          return res.status(400).json({ error: "invalid_grant", error_description: "PKCE code_verifier mos kelmadi." });
        }

        const accessToken = `sm_at_${crypto.randomBytes(28).toString("hex")}`;
        const refreshToken = `sm_rt_${crypto.randomBytes(32).toString("hex")}`;

        await db.insert(mailOauthTokens).values({
          clientId: client.clientId,
          clientName: client.clientName,
          userId: row.userId,
          scope: row.scope,
          allowedMailboxes: row.allowedMailboxes,
          accessTokenHash: sha256Hex(accessToken),
          refreshTokenHash: sha256Hex(refreshToken),
          accessExpiresAt: new Date(Date.now() + ACCESS_TTL_MS),
          refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        });

        return res.json({
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: Math.floor(ACCESS_TTL_MS / 1000),
          refresh_token: refreshToken,
          scope: row.scope,
        });
      }

      if (grantType === "refresh_token") {
        const incomingRefresh = String(body.refresh_token || "").trim();
        if (!incomingRefresh) {
          return res.status(400).json({ error: "invalid_request", error_description: "refresh_token kerak." });
        }
        const rtHash = sha256Hex(incomingRefresh);
        const existingRows = await db
          .select()
          .from(mailOauthTokens)
          .where(
            and(
              eq(mailOauthTokens.refreshTokenHash, rtHash),
              eq(mailOauthTokens.clientId, client.clientId),
              isNull(mailOauthTokens.revokedAt)
            )
          )
          .limit(1);

        if (!existingRows.length) {
          return res.status(400).json({ error: "invalid_grant", error_description: "Yaroqsiz refresh_token." });
        }
        const prev = existingRows[0];
        if (new Date(prev.refreshExpiresAt).getTime() <= Date.now()) {
          return res.status(400).json({ error: "invalid_grant", error_description: "Refresh token muddati tugagan." });
        }

        // Re-verify owning admin user
        const ownerRows = await db
          .select({ id: users.id, role: users.role, isBlocked: users.isBlocked, telegramId: users.telegramId })
          .from(users)
          .where(eq(users.id, prev.userId))
          .limit(1);
        const owner = ownerRows[0];
        const envAdmin = owner ? isEnvAdminTelegramId(owner.telegramId) : false;
        if (!owner || owner.isBlocked || (!envAdmin && owner.role !== "admin" && owner.role !== "manager")) {
          return res.status(403).json({ error: "invalid_grant", error_description: "Admin ruxsati bekor qilingan." });
        }

        const nextAccess = `sm_at_${crypto.randomBytes(28).toString("hex")}`;
        const nextRefresh = `sm_rt_${crypto.randomBytes(32).toString("hex")}`;

        await db
          .update(mailOauthTokens)
          .set({
            accessTokenHash: sha256Hex(nextAccess),
            refreshTokenHash: sha256Hex(nextRefresh),
            accessExpiresAt: new Date(Date.now() + ACCESS_TTL_MS),
            refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS),
            lastUsedAt: new Date(),
          })
          .where(eq(mailOauthTokens.id, prev.id));

        return res.json({
          access_token: nextAccess,
          token_type: "Bearer",
          expires_in: Math.floor(ACCESS_TTL_MS / 1000),
          refresh_token: nextRefresh,
          scope: prev.scope,
        });
      }

      return res.status(400).json({ error: "unsupported_grant_type", error_description: "Faqat authorization_code va refresh_token qo'llanadi." });
    } catch (err) {
      console.error("OAuth token endpoint error:", err);
      return res.status(500).json({ error: "server_error", error_description: "Token chiqarib bo'lmadi." });
    }
  });

  // 6. RFC 7009 Token Revocation
  app.post("/oauth/revoke", async (req, res) => {
    setNoStoreHeaders(res);
    setSweetMailCorsHeaders(req, res, "POST, OPTIONS");
    try {
      const token = String(req.body?.token || "").trim();
      if (token && isDatabaseConfigured()) {
        await ensureDatabaseReady();
        const db = getDb();
        const h = sha256Hex(token);
        await db
          .update(mailOauthTokens)
          .set({ revokedAt: new Date() })
          .where(
            and(
              isNull(mailOauthTokens.revokedAt),
              sql`(${mailOauthTokens.accessTokenHash} = ${h} OR ${mailOauthTokens.refreshTokenHash} = ${h})`
            )
          );
      }
      return res.status(200).json({ revoked: true });
    } catch {
      return res.status(200).json({ revoked: true });
    }
  });
}

// ================= ADMIN MANAGEMENT ROUTES (/api/admin/mail/oauth/*) =================

export function registerMailOAuthAdminRoutes(router: Router): void {
  router.get("/mail/oauth/clients", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      if (!isDatabaseConfigured()) return res.status(503).json({ error: "Database unavailable." });
      await ensureDatabaseReady();
      const db = getDb();

      const [clients, tokens] = await Promise.all([
        db
          .select({
            id: mailOauthClients.id,
            clientId: mailOauthClients.clientId,
            clientName: mailOauthClients.clientName,
            redirectUris: mailOauthClients.redirectUris,
            tokenEndpointAuthMethod: mailOauthClients.tokenEndpointAuthMethod,
            scopes: mailOauthClients.scopes,
            isActive: mailOauthClients.isActive,
            createdAt: mailOauthClients.createdAt,
          })
          .from(mailOauthClients)
          .where(eq(mailOauthClients.isActive, true))
          .orderBy(desc(mailOauthClients.createdAt))
          .limit(50),
        db
          .select({
            id: mailOauthTokens.id,
            clientId: mailOauthTokens.clientId,
            clientName: mailOauthTokens.clientName,
            scope: mailOauthTokens.scope,
            allowedMailboxes: mailOauthTokens.allowedMailboxes,
            accessExpiresAt: mailOauthTokens.accessExpiresAt,
            refreshExpiresAt: mailOauthTokens.refreshExpiresAt,
            lastUsedAt: mailOauthTokens.lastUsedAt,
            createdAt: mailOauthTokens.createdAt,
          })
          .from(mailOauthTokens)
          .where(isNull(mailOauthTokens.revokedAt))
          .orderBy(desc(mailOauthTokens.createdAt))
          .limit(50),
      ]);

      return res.json({ clients, tokens });
    } catch (error) {
      console.error("Admin mail oauth list error:", error);
      return res.status(500).json({ error: "OAuth ilovalar ro'yxatini yuklab bo'lmadi." });
    }
  });

  router.post("/mail/oauth/clients", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      if (!isDatabaseConfigured()) return res.status(503).json({ error: "Database unavailable." });
      await ensureDatabaseReady();

      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }

      const clientName = String(req.body?.clientName || "ChatGPT App").trim().slice(0, 80);
      const rawRedirect = String(req.body?.redirectUri || "https://chatgpt.com/connector_platform_oauth_redirect").trim();
      if (!isValidOAuthRedirectUri(rawRedirect)) {
        return res.status(400).json({ error: "Redirect URI yaroqli HTTPS manzil bo'lishi kerak." });
      }

      const withSecret = req.body?.withSecret !== false;
      const resourceType = req.body?.resourceType === "store" ? "store" : "mail";
      const clientId = `sm_client_${crypto.randomBytes(12).toString("hex")}`;
      const clientSecret = withSecret ? `sm_sec_${crypto.randomBytes(24).toString("hex")}` : null;
      const defaultScopes =
        resourceType === "store"
          ? "store:read store:orders:write store:catalog:write store:catalog:create store:media:write store:security:read"
          : SWEETMAIL_SCOPES.join(" ");

      const db = getDb();
      const [created] = await db
        .insert(mailOauthClients)
        .values({
          clientId,
          clientSecretHash: clientSecret ? sha256Hex(clientSecret) : null,
          clientName,
          redirectUris: [rawRedirect],
          grantTypes: ["authorization_code", "refresh_token"],
          tokenEndpointAuthMethod: withSecret ? "client_secret_post" : "none",
          scopes: defaultScopes,
          createdByAdmin: req.auth?.isMasterAdmin ? "Master Admin" : req.auth?.role || "Admin",
          isActive: true,
        })
        .returning({
          id: mailOauthClients.id,
          clientId: mailOauthClients.clientId,
          clientName: mailOauthClients.clientName,
          redirectUris: mailOauthClients.redirectUris,
          tokenEndpointAuthMethod: mailOauthClients.tokenEndpointAuthMethod,
          scopes: mailOauthClients.scopes,
          createdAt: mailOauthClients.createdAt,
        });

      await writeAdminAuditLog({
        actor: req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        action: "mail_oauth_client_created",
        entityType: "oauth",
        entityId: created.clientId,
        details: `${created.clientName} (${resourceType}) OAuth ilovasi yaratildi`,
        critical: true,
      });

      return res.json({ client: created, clientSecret });
    } catch (error) {
      console.error("Admin mail oauth create error:", error);
      return res.status(500).json({ error: "OAuth client yaratib bo'lmadi." });
    }
  });

  router.post("/mail/oauth/tokens/:id/revoke", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const parsed = parseStrictInt(req.params.id, { min: 1, max: 1_000_000_000 });
      if (!parsed.ok) return res.status(400).json({ error: "Noto'g'ri token ID." });
      if (!isDatabaseConfigured()) return res.status(503).json({ error: "Database unavailable." });
      await ensureDatabaseReady();
      const db = getDb();
      await db
        .update(mailOauthTokens)
        .set({ revokedAt: new Date() })
        .where(eq(mailOauthTokens.id, parsed.value));
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Tokenni bekor qilib bo'lmadi." });
    }
  });

  router.delete("/mail/oauth/clients/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const parsed = parseStrictInt(req.params.id, { min: 1, max: 1_000_000_000 });
      if (!parsed.ok) return res.status(400).json({ error: "Noto'g'ri client ID." });
      if (!isDatabaseConfigured()) return res.status(503).json({ error: "Database unavailable." });
      await ensureDatabaseReady();

      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }

      const db = getDb();

      const rows = await db
        .select({ clientId: mailOauthClients.clientId, clientName: mailOauthClients.clientName })
        .from(mailOauthClients)
        .where(eq(mailOauthClients.id, parsed.value))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ error: "OAuth ilova topilmadi." });
      }

      const target = rows[0];
      await db
        .update(mailOauthTokens)
        .set({ revokedAt: new Date() })
        .where(eq(mailOauthTokens.clientId, target.clientId));

      await db.delete(mailOauthClients).where(eq(mailOauthClients.id, parsed.value));

      await writeAdminAuditLog({
        actor: req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        action: "mail_oauth_client_deleted",
        entityType: "oauth",
        entityId: target.clientId,
        details: `${target.clientName} ilovasi va uning barcha tokenlari o'chirildi`,
        critical: true,
      });

      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "OAuth ilovani o'chirib bo'lmadi." });
    }
  });

  router.patch("/mail/oauth/clients/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const parsed = parseStrictInt(req.params.id, { min: 1, max: 1_000_000_000 });
      if (!parsed.ok) return res.status(400).json({ error: "Noto'g'ri client ID." });
      if (!isDatabaseConfigured()) return res.status(503).json({ error: "Database unavailable." });
      await ensureDatabaseReady();

      const stepUp = await enforceAdminStepUpFromReq(req, req.auth?.userId || 0);
      if (!stepUp.ok) {
        return res.status(stepUp.status || 428).json({
          error: stepUp.error,
          stepUpRequired: true,
          methods: stepUp.methods,
        });
      }

      const db = getDb();

      const existingRows = await db
        .select()
        .from(mailOauthClients)
        .where(eq(mailOauthClients.id, parsed.value))
        .limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ error: "OAuth ilova topilmadi." });
      }
      const existing = existingRows[0];

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      const changes: string[] = [];

      if (typeof req.body?.clientName === "string") {
        const cleanName = req.body.clientName.replace(/[\r\n<>]/g, "").trim().slice(0, 80);
        if (!cleanName) {
          return res.status(400).json({ error: "Ilova nomi bo'sh bo'lmasligi kerak." });
        }
        patch.clientName = cleanName;
        if (cleanName !== existing.clientName) changes.push(`nom=${cleanName}`);
      }

      if (typeof req.body?.isActive === "boolean") {
        patch.isActive = req.body.isActive;
        changes.push(req.body.isActive ? "faollashtirildi" : "pauza qilindi");
      }

      let updatedScopesList: string[] | null = null;
      if (req.body?.scopes !== undefined) {
        const rawList: string[] = Array.isArray(req.body.scopes)
          ? (req.body.scopes as unknown[]).map((s) => String(s || "").trim())
          : String(req.body.scopes || "")
              .split(/\s+/)
              .map((s) => s.trim());
        const allowedAllSet = new Set<string>(ALL_OAUTH_SCOPES);
        const filtered: string[] = Array.from(
          new Set<string>(rawList.filter((s: string) => allowedAllSet.has(s)))
        );
        if (!filtered.length) {
          return res.status(400).json({ error: "Kamida bitta ruxsat (scope) tanlanishi shart." });
        }
        if (
          filtered.includes("store:settings:write") &&
          !existing.scopes.split(/\s+/).includes("store:settings:write") &&
          !req.auth?.isMasterAdmin
        ) {
          return res.status(403).json({
            error: "store:settings:write huquqini faqat Master Admin bera oladi.",
          });
        }
        updatedScopesList = filtered;
        patch.scopes = filtered.join(" ");
        changes.push(`scopes=[${patch.scopes}]`);
      }

      if (Array.isArray(req.body?.redirectUris)) {
        const cleanUris = req.body.redirectUris
          .map((u: unknown) => String(u || "").trim())
          .filter((u: string) => isValidOAuthRedirectUri(u))
          .slice(0, 10);
        if (!cleanUris.length) {
          return res.status(400).json({ error: "Kamida bitta yaroqli Redirect URI kerak." });
        }
        patch.redirectUris = cleanUris;
      }

      const [updated] = await db
        .update(mailOauthClients)
        .set(patch)
        .where(eq(mailOauthClients.id, parsed.value))
        .returning({
          id: mailOauthClients.id,
          clientId: mailOauthClients.clientId,
          clientName: mailOauthClients.clientName,
          redirectUris: mailOauthClients.redirectUris,
          tokenEndpointAuthMethod: mailOauthClients.tokenEndpointAuthMethod,
          scopes: mailOauthClients.scopes,
          isActive: mailOauthClients.isActive,
          createdAt: mailOauthClients.createdAt,
          updatedAt: mailOauthClients.updatedAt,
        });

      // Immediately propagate scope updates or client name updates to active tokens
      if (updatedScopesList || patch.clientName) {
        const activeTokens = await db
          .select()
          .from(mailOauthTokens)
          .where(and(eq(mailOauthTokens.clientId, existing.clientId), isNull(mailOauthTokens.revokedAt)));
        for (const tok of activeTokens) {
          const tokPatch: Record<string, unknown> = {};
          if (patch.clientName) tokPatch.clientName = patch.clientName;
          if (updatedScopesList) {
            const existingTokScopes = tok.scope.split(/\s+/).filter(Boolean);
            const nextTokScopes = existingTokScopes.filter((s) => updatedScopesList!.includes(s));
            // Also grant newly enabled scopes for the same product domain if admin toggled them on
            const hasStoreNow = updatedScopesList.some((s) => s.startsWith("store:"));
            const hadStoreBefore = existingTokScopes.some((s) => s.startsWith("store:"));
            const finalTokScopes =
              hasStoreNow && hadStoreBefore
                ? updatedScopesList.filter((s) => s.startsWith("store:"))
                : nextTokScopes.length > 0
                ? nextTokScopes
                : updatedScopesList;
            tokPatch.scope = finalTokScopes.join(" ");
          }
          if (Object.keys(tokPatch).length > 0) {
            await db.update(mailOauthTokens).set(tokPatch).where(eq(mailOauthTokens.id, tok.id));
          }
        }
      }

      if (changes.length > 0) {
        await writeAdminAuditLog({
          actor: req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
          action: "mail_oauth_client_updated",
          entityType: "oauth",
          entityId: existing.clientId,
          details: `${updated.clientName}: ${changes.join(", ")}`,
          critical: true,
        });
      }

      return res.json({ client: updated });
    } catch (error) {
      console.error("Admin oauth client patch error:", error);
      return res.status(500).json({ error: "OAuth ilova sozlamalarini saqlab bo'lmadi." });
    }
  });

  router.post("/mail/oauth/clients/:id/revoke-tokens", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const parsed = parseStrictInt(req.params.id, { min: 1, max: 1_000_000_000 });
      if (!parsed.ok) return res.status(400).json({ error: "Noto'g'ri client ID." });
      if (!isDatabaseConfigured()) return res.status(503).json({ error: "Database unavailable." });
      await ensureDatabaseReady();
      const db = getDb();

      const rows = await db
        .select({ clientId: mailOauthClients.clientId, clientName: mailOauthClients.clientName })
        .from(mailOauthClients)
        .where(eq(mailOauthClients.id, parsed.value))
        .limit(1);
      if (!rows.length) return res.status(404).json({ error: "OAuth ilova topilmadi." });

      const revoked = await db
        .update(mailOauthTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(mailOauthTokens.clientId, rows[0].clientId), isNull(mailOauthTokens.revokedAt)))
        .returning({ id: mailOauthTokens.id });

      await writeAdminAuditLog({
        actor: req.auth?.isMasterAdmin ? "Master Admin" : "Admin",
        action: "mail_oauth_tokens_revoked",
        entityType: "oauth",
        entityId: rows[0].clientId,
        details: `${rows[0].clientName}: ${revoked.length} ta faol token uzildi`,
        critical: true,
      });

      return res.json({ ok: true, revokedCount: revoked.length });
    } catch (error) {
      return res.status(500).json({ error: "Tokenlarni bekor qilib bo'lmadi." });
    }
  });

  router.get("/integrations/hub", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      if (!isDatabaseConfigured()) return res.status(503).json({ error: "Database unavailable." });
      await ensureDatabaseReady();
      const db = getDb();

      const [clients, tokens, aliases, keys, settings, recentLogs] = await Promise.all([
        db
          .select({
            id: mailOauthClients.id,
            clientId: mailOauthClients.clientId,
            clientName: mailOauthClients.clientName,
            redirectUris: mailOauthClients.redirectUris,
            tokenEndpointAuthMethod: mailOauthClients.tokenEndpointAuthMethod,
            scopes: mailOauthClients.scopes,
            createdByAdmin: mailOauthClients.createdByAdmin,
            isActive: mailOauthClients.isActive,
            createdAt: mailOauthClients.createdAt,
            updatedAt: mailOauthClients.updatedAt,
          })
          .from(mailOauthClients)
          .orderBy(desc(mailOauthClients.createdAt))
          .limit(100),
        db
          .select({
            id: mailOauthTokens.id,
            clientId: mailOauthTokens.clientId,
            clientName: mailOauthTokens.clientName,
            scope: mailOauthTokens.scope,
            allowedMailboxes: mailOauthTokens.allowedMailboxes,
            accessExpiresAt: mailOauthTokens.accessExpiresAt,
            refreshExpiresAt: mailOauthTokens.refreshExpiresAt,
            lastUsedAt: mailOauthTokens.lastUsedAt,
            createdAt: mailOauthTokens.createdAt,
          })
          .from(mailOauthTokens)
          .where(isNull(mailOauthTokens.revokedAt))
          .orderBy(desc(mailOauthTokens.createdAt))
          .limit(100),
        db
          .select({ id: mailSenderAliases.id, email: mailSenderAliases.email, isActive: mailSenderAliases.isActive })
          .from(mailSenderAliases)
          .where(eq(mailSenderAliases.isActive, true)),
        db
          .select({ id: apiKeys.id, isActive: apiKeys.isActive, requestCount: apiKeys.requestCount })
          .from(apiKeys),
        getCanonicalStoreSettings(db),
        db
          .select({
            id: auditLogs.id,
            actor: auditLogs.actor,
            action: auditLogs.action,
            entityType: auditLogs.entityType,
            entityId: auditLogs.entityId,
            details: auditLogs.details,
            createdAt: auditLogs.createdAt,
          })
          .from(auditLogs)
          .where(
            or(
              like(auditLogs.action, "store_mcp_%"),
              like(auditLogs.action, "sweetmail_%"),
              like(auditLogs.action, "%oauth%")
            )
          )
          .orderBy(desc(auditLogs.createdAt))
          .limit(40),
      ]);

      return res.json({
        clients,
        tokens,
        auditLogs: recentLogs,
        services: {
          telegram: {
            configured: isTelegramConfigured(),
            botUsername: getTelegramBotUsername() || null,
          },
          resend: {
            configured: isResendConfigured(),
            activeAliasesCount: aliases.length,
            aliases: aliases.map((a) => a.email),
          },
          tolovgo: {
            enabled: Boolean(settings?.tolovgoEnabled),
            merchantConfigured: Boolean(settings?.tolovgoMerchantId),
            webhookDomain: settings?.tolovgoWebhookDomain || "tolovgo.uz",
          },
          androidApi: {
            enabled: Boolean(settings?.androidApiEnabled ?? true),
            minVersionCode: Number(settings?.androidMinVersionCode ?? 1),
            activeKeysCount: keys.filter((k) => k.isActive).length,
            totalKeysCount: keys.length,
            totalRequests: keys.reduce((acc, k) => acc + Number(k.requestCount || 0), 0),
          },
          blob: {
            configured: isBlobConfigured(),
          },
          storefront: {
            paused: Boolean(settings?.platformPaused),
            pauseMessage: settings?.platformPauseMessage || "",
            storeName: settings?.storeName || "SweetMarket",
          },
        },
      });
    } catch (error) {
      console.error("Admin integrations hub error:", error);
      return res.status(500).json({ error: "Integratsiyalar markazini yuklab bo'lmadi." });
    }
  });
}
