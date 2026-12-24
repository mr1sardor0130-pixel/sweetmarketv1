import crypto from "node:crypto";
import type express from "express";
import { eq } from "drizzle-orm";
import { ensureDatabaseReady, getDb, getSqlClient, isDatabaseConfigured } from "../db/index.ts";
import { users } from "../db/schema.ts";
import {
  USER_COOKIE_NAME,
  createSessionToken,
  parseCookies,
  verifySessionToken,
} from "../lib/auth.ts";
import { isBlobConfigured, isValidBinarySignature, uploadImageToBlob } from "../lib/blob.ts";
import { isSafeExternalHttpsUrl } from "../lib/security.ts";

const STATE_COOKIE_NAME = "wentric_oauth_state";
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;

const DEFAULT_WENTRIC_AUTH_URL = "https://www.wentric.uz/id";
const DEFAULT_WENTRIC_TOKEN_URL = "https://www.wentric.uz/api/oauth/token";
const DEFAULT_WENTRIC_USERINFO_URL = "https://www.wentric.uz/api/oauth/userinfo";
const DEFAULT_WENTRIC_SCOPE = "openid profile email orders";

interface PendingWentricState {
  nonceHash: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __wentricOAuthPendingStates?: Map<string, PendingWentricState>;
};

const pendingStates = (globalStore.__wentricOAuthPendingStates ??= new Map());

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function escapeHtmlText(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getWentricConfig() {
  const clientId = String(process.env["WENTRIC_CLIENT_ID"] || "").trim();
  const clientSecret = String(process.env["WENTRIC_CLIENT_SECRET"] || "").trim();
  const apiKey = String(process.env["WENTRIC_API_KEY"] || "").trim();
  const authUrl = String(process.env["WENTRIC_AUTH_URL"] || DEFAULT_WENTRIC_AUTH_URL).trim();
  const tokenUrl = String(process.env["WENTRIC_TOKEN_URL"] || DEFAULT_WENTRIC_TOKEN_URL).trim();
  const userInfoUrl = String(process.env["WENTRIC_USERINFO_URL"] || DEFAULT_WENTRIC_USERINFO_URL).trim();
  const scope = String(process.env["WENTRIC_SCOPE"] || DEFAULT_WENTRIC_SCOPE).trim();
  return {
    clientId,
    clientSecret,
    apiKey,
    authUrl,
    tokenUrl,
    userInfoUrl,
    scope,
    configured: Boolean(clientId && clientSecret),
  };
}

function getAppUrl(): string {
  const vercelProd = String(process.env["VERCEL_PROJECT_PRODUCTION_URL"] || "").trim();
  const vercelPreview = String(process.env["VERCEL_URL"] || "").trim();
  const candidates = [
    String(process.env["APP_URL"] || "").trim(),
    vercelProd ? (vercelProd.startsWith("http") ? vercelProd : `https://${vercelProd}`) : "",
    vercelPreview ? (vercelPreview.startsWith("http") ? vercelPreview : `https://${vercelPreview}`) : "",
  ];
  for (const raw of candidates) {
    if (raw && raw !== "MY_APP_URL" && /^https?:\/\//i.test(raw)) {
      return raw.replace(/\/+$/, "");
    }
  }
  return "http://localhost:3000";
}

function getRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = String(req.get("x-forwarded-proto") || req.protocol || "").toLowerCase();
  if (proto.includes("https")) return true;
  const host = String(req.get("x-forwarded-host") || req.get("host") || "").toLowerCase();
  return Boolean(host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1"));
}

function getSharedCookieDomain(req: express.Request): string | null {
  const rawHost = String(req.get("x-forwarded-host") || req.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
  if (rawHost === "sweetmarket.uz" || rawHost.endsWith(".sweetmarket.uz")) {
    return ".sweetmarket.uz";
  }
  return null;
}

function setStateCookie(res: express.Response, nonce: string, req: express.Request): void {
  const https = isHttpsRequest(req);
  const sharedDomain = getSharedCookieDomain(req);
  const attrs = [
    `${STATE_COOKIE_NAME}=${encodeURIComponent(nonce)}`,
    "Path=/auth/callback",
    ...(sharedDomain ? [`Domain=${sharedDomain}`] : []),
    `Max-Age=${Math.floor(STATE_TTL_MS / 1000)}`,
    "HttpOnly",
    ...(https ? ["Secure", "SameSite=None"] : ["SameSite=Lax"]),
  ];
  res.append("Set-Cookie", attrs.join("; "));
}

function clearStateCookie(res: express.Response, req: express.Request): void {
  const https = isHttpsRequest(req);
  const sharedDomain = getSharedCookieDomain(req);
  const attrs = [
    `${STATE_COOKIE_NAME}=`,
    "Path=/auth/callback",
    ...(sharedDomain ? [`Domain=${sharedDomain}`] : []),
    "Max-Age=0",
    "HttpOnly",
    ...(https ? ["Secure", "SameSite=None"] : ["SameSite=Lax"]),
  ];
  res.append("Set-Cookie", attrs.join("; "));
}

async function createOAuthState(): Promise<{ state: string; nonce: string }> {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  const nonceHash = sha256Hex(nonce);
  const expiresAt = new Date(now + STATE_TTL_MS);

  pendingStates.set(state, {
    nonceHash,
    expiresAt: expiresAt.getTime(),
  });

  if (isDatabaseConfigured()) {
    try {
      const dbReady = await ensureDatabaseReady();
      if (dbReady) {
        const sqlClient = getSqlClient();
        if (sqlClient) {
          await sqlClient`DELETE FROM wentric_oauth_states WHERE expires_at < NOW()`;
          await sqlClient`
            INSERT INTO wentric_oauth_states (state, nonce_hash, expires_at)
            VALUES (${state}, ${nonceHash}, ${expiresAt.toISOString()})
          `;
        }
      }
    } catch (err) {
      console.warn("Wentric OAuth state DB insert fallback to memory:", err);
    }
  }

  return { state, nonce };
}

async function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): Promise<{ ok: boolean; reason?: string }> {
  if (!incomingState) return { ok: false, reason: "OAuth state parametri qaytmadi." };
  if (!cookieNonce) {
    return {
      ok: false,
      reason: "Brauzer cookie (state) topilmadi. www.sweetmarket.uz sahifasidan qayta kiring.",
    };
  }

  let stored: PendingWentricState | null = null;

  if (isDatabaseConfigured()) {
    try {
      const dbReady = await ensureDatabaseReady();
      if (dbReady) {
        const sqlClient = getSqlClient();
        if (sqlClient) {
          const rows = await sqlClient`
            DELETE FROM wentric_oauth_states
            WHERE state = ${incomingState}
            RETURNING nonce_hash, expires_at
          `;
          if (rows && rows.length > 0) {
            const row = rows[0] as { nonce_hash: string; expires_at: string | Date };
            stored = {
              nonceHash: String(row.nonce_hash),
              expiresAt: new Date(row.expires_at).getTime(),
            };
          }
        }
      }
    } catch (err) {
      console.warn("Wentric OAuth state DB consume fallback to memory:", err);
    }
  }

  if (!stored) {
    const memEntry = pendingStates.get(incomingState) || null;
    if (memEntry) {
      pendingStates.delete(incomingState);
      stored = memEntry;
    }
  } else {
    pendingStates.delete(incomingState);
  }

  if (!stored) {
    return { ok: false, reason: "OAuth state topilmadi yoki avval ishlatilgan." };
  }
  if (stored.expiresAt <= Date.now()) {
    return { ok: false, reason: "OAuth state muddati tugagan (10 daqiqa)." };
  }

  const expectedBuf = Buffer.from(stored.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), "utf8");
  const matched =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!matched) {
    return { ok: false, reason: "OAuth state cookie mos kelmadi." };
  }
  return { ok: true };
}

function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const safeErr = errorMessage ? String(errorMessage).slice(0, 180) : "Kirish amalga oshmadi.";
  const payload = success
    ? { type: "OAUTH_AUTH_SUCCESS" }
    : { type: "OAUTH_AUTH_ERROR", error: safeErr };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const statusText = success
    ? "Wentric orqali muvaffaqiyatli kirdingiz. Oyna avtomatik yopiladi..."
    : escapeHtmlText(safeErr);

  return `<!doctype html>
<html lang="uz">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Wentric OAuth</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; display: flex; min-height: 100vh; margin: 0; align-items: center; justify-content: center; background: #FAF6F0; color: #0A0A0C; padding: 24px; text-align: center; }
      .card { background: #fff; border: 1px solid #E8DFD3; border-radius: 24px; padding: 28px 32px; max-width: 380px; box-shadow: 0 18px 40px rgba(10,10,12,0.08); }
      .logo { width: 56px; height: 56px; margin: 0 auto 16px; border-radius: 16px; background: #000; overflow: hidden; display: flex; align-items: center; justify-content: center; box-shadow: 0 6px 18px rgba(0,0,0,0.18); }
      .logo img { width: 100%; height: 100%; object-fit: cover; transform: scale(1.25); }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="logo"><img src="/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg" alt="Wentric" /></div>
      <p style="margin:0 0 6px;font-size:15px;font-weight:700;letter-spacing:-0.01em;">Wentric ID</p>
      <p style="margin:0;font-size:13px;font-weight:500;color:#52525B;line-height:1.5;">${statusText}</p>
      ${
        success
          ? ""
          : `<div style="margin-top:18px;display:flex;gap:8px;justify-content:center;">
              <button type="button" onclick="if(window.opener){window.close();}else{window.location.href='/';}" style="background:#0A0A0C;color:#fff;border:none;border-radius:12px;padding:10px 18px;font-size:12.5px;font-weight:700;cursor:pointer;">Bosh sahifaga qaytish</button>
            </div>`
      }
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          if (${success ? "true" : "false"}) {
            window.close();
          }
        } else if (${success ? "true" : "false"}) {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}

function resolveSafeAvatarSource(raw: unknown, baseUrl: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 7_000_000) return null;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.length > 1000) return null;
  try {
    const parsed = new URL(trimmed, baseUrl);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

const MAX_AVATAR_IMPORT_BYTES = 4 * 1024 * 1024;
const ALLOWED_AVATAR_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

async function importWentricAvatarPermanently(
  rawAvatar: unknown,
  baseUrl: string
): Promise<string | null> {
  const source = resolveSafeAvatarSource(rawAvatar, baseUrl);
  if (!source) return null;

  // Handle inline data URI avatar if Wentric returns base64
  if (source.startsWith("data:")) {
    if (!isBlobConfigured()) return null;
    const match = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/i.exec(source);
    if (!match) return null;
    try {
      const mime = match[1].toLowerCase();
      const uploaded = await uploadImageToBlob({
        dataBase64: match[2],
        contentType: mime,
        originalName: "wentric-avatar",
        purpose: "avatar",
      });
      return uploaded.url;
    } catch {
      return null;
    }
  }

  // If Blob isn't configured, store the safe external URL directly
  if (!isBlobConfigured()) {
    return source;
  }

  // SSRF-safe server-side download & permanent re-host into SweetMarket Blob storage
  if (!isSafeExternalHttpsUrl(source)) {
    return source;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(source, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: { Accept: "image/jpeg,image/png,image/webp,image/gif,*/*;q=0.5" },
    });
    if (!resp.ok) return source;
    if (resp.url && !isSafeExternalHttpsUrl(resp.url)) return source;

    const rawMime = (resp.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const mime = ALLOWED_AVATAR_MIMES.has(rawMime) ? rawMime : "";
    if (!mime) return source;

    const contentLength = Number(resp.headers.get("content-length") || "0");
    if (contentLength > MAX_AVATAR_IMPORT_BYTES) return source;

    const arrBuf = await resp.arrayBuffer();
    if (!arrBuf.byteLength || arrBuf.byteLength > MAX_AVATAR_IMPORT_BYTES) return source;
    const buffer = Buffer.from(arrBuf);
    if (!isValidBinarySignature(buffer, mime)) return source;

    const uploaded = await uploadImageToBlob({
      dataBase64: buffer.toString("base64"),
      contentType: mime,
      originalName: "wentric-avatar",
      purpose: "avatar",
    });
    return uploaded.url;
  } catch {
    return source;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeNumericWentricCode(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[\s\-_]/g, "").trim();
  if (/^\d{9}$/.test(cleaned)) return cleaned;
  return null;
}

function extractWentricCode(profile: Record<string, any>, fallbackSub: string): string | null {
  const candidates = [
    profile["public_id"],
    profile["publicId"],
    profile["wentric_number"],
    profile["wentricNumber"],
    profile["wentric_id_number"],
    profile["numeric_id"],
    profile["numericId"],
    profile["short_id"],
    profile["shortId"],
    profile["wentric_code"],
    profile["wentricCode"],
    profile["account_number"],
    profile["accountNumber"],
    profile["wid"],
    fallbackSub,
  ];
  for (const candidate of candidates) {
    const code = normalizeNumericWentricCode(candidate);
    if (code) return code;
  }
  return null;
}

export interface RegisterWentricOAuthDeps {
  sanitizeUser: (user: any) => any;
  getAdminAccessFlags: (user: any) => {
    canAccessAdmin: boolean;
    canAccessMarketing: boolean;
    isMasterAdmin: boolean;
  };
}

export function registerWentricOAuthRoutes(
  app: express.Express,
  deps: RegisterWentricOAuthDeps
): void {
  // 1. Provide Wentric authorization URL and set browser-bound CSRF state cookie
  app.get("/api/auth/wentric/url", async (req, res) => {
    const cfg = getWentricConfig();
    if (!cfg.configured) {
      res.status(500).json({
        error: "WENTRIC_CLIENT_ID va WENTRIC_CLIENT_SECRET server sozlamalarida kiritilmagan.",
      });
      return;
    }

    const { state, nonce } = await createOAuthState();
    setStateCookie(res, nonce, req);

    const redirectUri = getRedirectUri();
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: cfg.scope,
      state,
    });
    res.json({ url: `${cfg.authUrl}?${params.toString()}`, redirectUri });
  });

  // 2. OAuth callback — exchange authorization code server-side, fetch profile, issue SweetMarket session cookie
  app.get(["/auth/callback", "/auth/callback/"], async (req, res) => {
    const error = typeof req.query["error"] === "string" ? req.query["error"] : undefined;
    const code = typeof req.query["code"] === "string" ? req.query["code"] : undefined;
    const state = typeof req.query["state"] === "string" ? req.query["state"] : undefined;
    const cookies = parseCookies(req);
    const stateNonce = cookies[STATE_COOKIE_NAME];

    clearStateCookie(res, req);

    if (error || !code) {
      res
        .status(400)
        .type("html")
        .send(renderOAuthCallbackHtml(false, error || "Wentric avtorizatsiya kodi qaytmadi."));
      return;
    }

    const stateCheck = await consumeOAuthState(state, stateNonce);
    if (!stateCheck.ok) {
      res
        .status(400)
        .type("html")
        .send(
          renderOAuthCallbackHtml(
            false,
            stateCheck.reason || "OAuth xavfsizlik tekshiruvi (state) tasdiqlanmadi."
          )
        );
      return;
    }

    const cfg = getWentricConfig();
    if (!cfg.configured) {
      res
        .status(500)
        .type("html")
        .send(renderOAuthCallbackHtml(false, "Wentric OAuth server kalitlari sozlanmagan."));
      return;
    }

    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        res
          .status(500)
          .type("html")
          .send(renderOAuthCallbackHtml(false, "Ma'lumotlar bazasi vaqtincha mavjud emas."));
        return;
      }

      const tokenHeaders: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      };
      if (cfg.apiKey) tokenHeaders["X-API-Key"] = cfg.apiKey;

      const tokenResp = await fetch(cfg.tokenUrl, {
        method: "POST",
        headers: tokenHeaders,
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          code,
          redirect_uri: getRedirectUri(),
        }),
      });

      const tokenData = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        console.error("Wentric token exchange rejected:", tokenResp.status, tokenData.error || "");
        throw new Error(tokenData.error_description || tokenData.error || "Token olishda xatolik yuz berdi.");
      }

      const profileHeaders: Record<string, string> = {
        Accept: "application/json",
        Authorization: `Bearer ${tokenData.access_token}`,
      };
      if (cfg.apiKey) profileHeaders["X-API-Key"] = cfg.apiKey;

      const profileResp = await fetch(cfg.userInfoUrl, { headers: profileHeaders });
      const rawProfileJson = (await profileResp.json().catch(() => ({}))) as Record<string, any>;
      if (!profileResp.ok) {
        throw new Error("Wentric profil ma'lumotlarini olib bo'lmadi.");
      }
      const profile: Record<string, any> =
        rawProfileJson && typeof rawProfileJson["user"] === "object" && rawProfileJson["user"]
          ? rawProfileJson["user"]
          : rawProfileJson && typeof rawProfileJson["data"] === "object" && rawProfileJson["data"]
          ? rawProfileJson["data"]
          : rawProfileJson;

      const rawId =
        profile["sub"] ?? profile["id"] ?? profile["user_id"] ?? profile["userId"] ?? profile["wentric_id"];
      const wentricId = String(rawId || "").trim().slice(0, 128);
      if (!wentricId) {
        throw new Error("Wentric foydalanuvchi identifikatori (sub) topilmadi.");
      }
      const wentricCode = extractWentricCode(profile, wentricId);

      const rawFirst = String(
        profile["given_name"] ||
          profile["first_name"] ||
          profile["firstName"] ||
          ""
      ).trim();
      const rawFull = String(
        profile["name"] ||
          profile["full_name"] ||
          profile["fullName"] ||
          profile["display_name"] ||
          profile["displayName"] ||
          ""
      ).trim();
      const fullParts = rawFull ? rawFull.split(/\s+/) : [];
      const firstName = (rawFirst || fullParts[0] || "Wentric mijoz").slice(0, 60);
      const lastNameRaw = String(
        profile["family_name"] ||
          profile["last_name"] ||
          profile["lastName"] ||
          (!rawFirst && fullParts.length > 1 ? fullParts.slice(1).join(" ") : "")
      ).trim();
      const lastName = lastNameRaw ? lastNameRaw.slice(0, 60) : null;
      const emailRaw = String(profile["email"] || "").trim().toLowerCase();
      const email = emailRaw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw.slice(0, 160) : null;
      const rawAvatarCandidate =
        profile["picture"] ??
        profile["avatar_url"] ??
        profile["avatarUrl"] ??
        profile["avatar"] ??
        profile["photo_url"] ??
        profile["photoUrl"];
      const resolvedExternalAvatar = resolveSafeAvatarSource(rawAvatarCandidate, cfg.userInfoUrl);

      const db = getDb();
      const existingByWentric = await db
        .select()
        .from(users)
        .where(eq(users.wentricId, wentricId))
        .limit(1);

      let userRecord = existingByWentric[0] || null;

      // Helper: import permanently into Vercel Blob when user has no permanent SweetMarket Blob avatar yet
      const pickNextAvatar = async (existingAvatar: string | null | undefined): Promise<string | null> => {
        if (!resolvedExternalAvatar) return existingAvatar ?? null;
        const alreadySweetMarketBlob = Boolean(
          existingAvatar && existingAvatar.includes("blob.vercel-storage.com")
        );
        // Preserve a permanent SweetMarket Blob avatar if the user already has one;
        // otherwise permanently import Wentric's avatar into SweetMarket Blob storage.
        if (alreadySweetMarketBlob) {
          return existingAvatar!;
        }
        if (existingAvatar && existingAvatar === resolvedExternalAvatar) {
          return existingAvatar;
        }
        const imported = await importWentricAvatarPermanently(rawAvatarCandidate, cfg.userInfoUrl);
        return imported ?? existingAvatar ?? null;
      };

      if (userRecord) {
        const nextPhotoUrl = await pickNextAvatar(userRecord.photoUrl);
        const updated = await db
          .update(users)
          .set({
            firstName: firstName || userRecord.firstName,
            lastName: lastName ?? userRecord.lastName,
            email: email ?? userRecord.email,
            wentricCode: wentricCode ?? userRecord.wentricCode,
            photoUrl: nextPhotoUrl,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userRecord.id))
          .returning();
        userRecord = updated[0] || userRecord;
      } else {
        // Safely link to an already-signed-in SweetMarket user cookie if unlinked
        const currentCookie = cookies[USER_COOKIE_NAME];
        const currentPayload = currentCookie ? verifySessionToken(currentCookie) : null;
        if (currentPayload?.userId) {
          const currentRows = await db
            .select()
            .from(users)
            .where(eq(users.id, currentPayload.userId))
            .limit(1);
          const currentUser = currentRows[0];
          if (currentUser && !currentUser.wentricId && !currentUser.isBlocked) {
            const nextPhotoUrl = await pickNextAvatar(currentUser.photoUrl);
            const linked = await db
              .update(users)
              .set({
                wentricId,
                wentricCode: wentricCode ?? currentUser.wentricCode,
                email: email ?? currentUser.email,
                firstName:
                  currentUser.firstName && currentUser.firstName !== "Mehmon"
                    ? currentUser.firstName
                    : firstName,
                lastName: currentUser.lastName ?? lastName,
                photoUrl: nextPhotoUrl,
                updatedAt: new Date(),
              })
              .where(eq(users.id, currentUser.id))
              .returning();
            userRecord = linked[0] || currentUser;
          }
        }
      }

      if (!userRecord) {
        const importedPhotoUrl = await importWentricAvatarPermanently(
          rawAvatarCandidate,
          cfg.userInfoUrl
        );
        const inserted = await db
          .insert(users)
          .values({
            wentricId,
            wentricCode,
            firstName,
            lastName,
            email,
            photoUrl: importedPhotoUrl,
            bonusCoins: 0,
            role: "customer",
          })
          .returning();
        userRecord = inserted[0];
      }

      if (userRecord.isBlocked) {
        res
          .status(403)
          .type("html")
          .send(renderOAuthCallbackHtml(false, "Hisobingiz bloklangan."));
        return;
      }

      const flags = deps.getAdminAccessFlags(userRecord);
      const token = createSessionToken({
        userId: userRecord.id,
        telegramId: userRecord.telegramId,
        role: userRecord.role,
        isMasterAdmin: flags.isMasterAdmin,
      });
      const https = isHttpsRequest(req);
      const sharedDomain = getSharedCookieDomain(req);
      res.append(
        "Set-Cookie",
        [
          `${USER_COOKIE_NAME}=${encodeURIComponent(token)}`,
          "Path=/",
          ...(sharedDomain ? [`Domain=${sharedDomain}`] : []),
          `Max-Age=${60 * 60 * 24 * 14}`,
          "HttpOnly",
          ...(https ? ["Secure", "SameSite=None"] : ["SameSite=Lax"]),
        ].join("; ")
      );

      res.status(200).type("html").send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error("Wentric OAuth callback error:", err);
      res
        .status(500)
        .type("html")
        .send(renderOAuthCallbackHtml(false, "Wentric orqali kirishda xatolik yuz berdi."));
    }
  });

  // 3. Check current Wentric connection & return authenticated SweetMarket user payload
  app.get("/api/auth/wentric/status", async (req, res) => {
    const cfg = getWentricConfig();
    const cookies = parseCookies(req);
    const cookieToken = cookies[USER_COOKIE_NAME];
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : undefined;
    const rawToken = cookieToken || bearerToken;
    const payload = rawToken ? verifySessionToken(rawToken) : null;

    if (!payload?.userId) {
      res.json({
        configured: cfg.configured,
        connected: false,
        user: null,
        redirectUri: getRedirectUri(),
      });
      return;
    }

    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        res.json({
          configured: cfg.configured,
          connected: false,
          user: null,
          redirectUri: getRedirectUri(),
        });
        return;
      }
      const rows = await getDb()
        .select()
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);
      const user = rows[0];
      if (!user || user.isBlocked) {
        res.json({
          configured: cfg.configured,
          connected: false,
          user: null,
          redirectUri: getRedirectUri(),
        });
        return;
      }
      const flags = deps.getAdminAccessFlags(user);
      res.json({
        configured: cfg.configured,
        connected: Boolean(user.wentricId),
        user: deps.sanitizeUser(user),
        redirectUri: getRedirectUri(),
        canAccessAdmin: flags.canAccessAdmin,
        canAccessMarketing: flags.canAccessMarketing,
        isMasterAdmin: flags.isMasterAdmin,
      });
    } catch {
      res.json({
        configured: cfg.configured,
        connected: false,
        user: null,
        redirectUri: getRedirectUri(),
      });
    }
  });
}
