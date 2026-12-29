import crypto from "crypto";
import express from "express";
import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakeDrafts,
  AiCakeDraftPayload,
  aiCakes,
  auditLogs,
  banners,
  birthdayReminders,
  cartItems,
  categories,
  favorites,
  mediaFiles,
  orders,
  partnerApplications,
  products,
  promoCodes,
  promoRedemptions,
  readyCakeEditRequests,
  restaurants,
  reviews,
  storeSettings,
  teamMembers,
  telegramAuthSessions,
  users,
} from "../db/schema.ts";
import {
  ADMIN_COOKIE_NAME,
  AuthenticatedRequest,
  USER_COOKIE_NAME,
  clearSessionCookie,
  createSessionToken,
  getEnvAdminTelegramIds,
  isEnvAdminTelegramId,
  optionalAuth,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  timingSafeStringMatch,
  verifyCookieOrigin,
} from "../lib/auth.ts";
import { deleteBlobByUrl, isBlobConfigured, uploadImageToBlob } from "../lib/blob.ts";
import { encryptField } from "../lib/cryptoField.ts";
import { buildOfficialReceiptData } from "../lib/receiptBuilder.ts";
import {
  DEFAULT_CABINET_DOMAIN,
  DEFAULT_SELLER_DOMAIN,
  isReservedOrPlatformDomain,
  normalizeCustomDomain,
  normalizeSellerPortalTargetMode,
} from "../lib/customDomain.ts";
import {
  matchesGiftAudience,
  normalizeSingleRecipient,
  normalizeTargetGender,
} from "../lib/cakeRules.ts";
import { startBirthdayReminderScheduler } from "../lib/reminderScheduler.ts";
import {
  computeAuthoritativeOrderCharges,
  estimateAdvisoryCakePriceAndMatchRestaurant,
  normalizeDeliverySpeed,
} from "../lib/aiCakeMatcher.ts";
import {
  detectImageProvider,
  generateAiCakeAndSave,
  ImageProviderMissingError,
  InvalidCakePromptError,
  notifyCustomerAiCakeQuoted,
  submitAiCakeQuoteApplication,
} from "../lib/aiCakeService.ts";
import { GiftDatabaseUnavailableError, runGiftAssistantSearch } from "../lib/giftAssistantService.ts";
import {
  normalizeOnlinePaymentMethod,
  validateConfectioneryPrompt,
} from "../lib/cakeRules.ts";
import {
  awardOrderCompletionRewards,
  cancelUnpaidOrderForUser,
  createAuthoritativeOrderForUser,
  createOrRefreshTolovGoLinkForOrder,
  verifyAndFinalizeTolovGoPayment,
} from "../lib/orderService.ts";
import {
  applyBannerPromoForUser,
  computeCheckoutPreviewForUser,
  redeemPromoCodeForUser,
  sanitizeBannerForClient,
} from "../lib/promoService.ts";
import {
  applySecurityHeaders,
  createRateLimiter,
  MAX_MONEY_UZS,
  parseStrictInt,
  setNoStoreHeaders,
} from "../lib/security.ts";
import {
  checkActiveIpLockdown,
  clearAuthAttemptCounter,
  enforceAuthIpLockdown,
  recordFailedAuthAttempt,
  reportTamperingAttempt,
} from "../lib/intrusionDefense.ts";
import { extractCoordsFromAddress, isValidLatLng, reverseGeocodeUzbekCoords } from "../lib/locationGeo.ts";
import { getAllValidAuthPayloads } from "../lib/auth.ts";
import { resolveLegalDocuments } from "../lib/legalDocuments.ts";
import {
  checkTolovGoPaymentStatus,
  getTolovGoRuntimeConfig,
  isTolovGoConfiguredAsync,
  sanitizeStoreSettingsForClient,
  setTolovGoCorsHeaders,
  verifyTolovGoWebhookSecurity,
} from "../lib/tolovgo.ts";
import {
  ensureTelegramWebhook,
  escapeTelegramHtml,
  generateSpecialNumericCode,
  getTelegramBotToken,
  getTelegramBotUsername,
  getTelegramWebhookInfo,
  getTelegramWebhookSecret,
  handleTelegramUpdate,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
  sendTelegramPhoto,
  upsertTelegramUser,
  verifyTelegramWebAppInitData,
} from "../lib/telegram.ts";
import fs from "fs";
import path from "path";
import {
  generateLlmsTxt,
  injectSeoMetadataIntoHtml,
  resolveOriginFromSeoRequest,
  resolveRouteSeoMetadata,
} from "../lib/serverSeo.ts";
import { createAdminRouter } from "./adminRoutes.ts";
import { createMarketingRouter } from "./marketingRoutes.ts";
import { createPartnerRouter } from "./partnerRoutes.ts";
import { createTeamRouter } from "./teamRoutes.ts";
import { createV1ApiRouter } from "./v1ApiRoutes.ts";
import { registerResendWebhookRoute } from "./mailRoutes.ts";
import { registerSweetMailOAuthRoutes } from "./sweetmailOAuth.ts";
import { registerSweetMailMcpAndApiRoutes } from "./sweetmailMcp.ts";
import { registerStoreMcpRoutes } from "./storeMcp.ts";
import { registerWentricOAuthRoutes } from "./wentricOAuth.ts";
import { registerPitchDeckPublicRoutes } from "./pitchDeckRoutes.ts";

function getAdminAccessFlags(user: any): {
  canAccessAdmin: boolean;
  canAccessMarketing: boolean;
  isMasterAdmin: boolean;
} {
  if (!user || user.isBlocked) {
    return { canAccessAdmin: false, canAccessMarketing: false, isMasterAdmin: false };
  }
  const envIds = getEnvAdminTelegramIds();
  const matchesEnvId = isEnvAdminTelegramId(user.telegramId);
  const isMasterAdmin = Boolean(user.isMasterAdmin || matchesEnvId);
  const isDbAdmin = user.role === "admin" || user.role === "manager";
  const canAccessAdmin = envIds.length > 0 ? matchesEnvId || isDbAdmin : isDbAdmin;
  const canAccessMarketing = canAccessAdmin || user.role === "marketer";
  return { canAccessAdmin, canAccessMarketing, isMasterAdmin };
}

function sanitizeUser(user: any) {
  if (!user) return null;
  const {
    totpSecret: _totpSecret,
    authCode: _authCode,
    staffPasswordHash: _staffPasswordHash,
    staffUsername: _staffUsername,
    isTotpEnabled: _isTotpEnabled,
    notes: _notes,
    ...safe
  } = user;
  return safe;
}

function sanitizeProductForStorefront(p: any) {
  if (!p) return p;
  const {
    partnerPrice: _partnerPrice,
    markupType: _markupType,
    markupValue: _markupValue,
    pricingStatus: _pricingStatus,
    isDraft: _isDraft,
    ...safe
  } = p;
  return {
    ...safe,
    galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
  };
}

export interface CreateApiAppOptions {
  enableSsrHtml?: boolean;
}

export function createApiApp(options: CreateApiAppOptions = {}) {
  const app = express();
  app.set("trust proxy", true);
  app.use(applySecurityHeaders);
  app.use(
    express.json({
      limit: "10mb",
      verify: (req: any, _res, buf) => {
        if (buf && buf.length > 0) {
          req.rawBody = buf.toString("utf8");
        }
      },
    })
  );
  startBirthdayReminderScheduler();

  const partnerApplyLimiter = createRateLimiter({
    name: "partner_apply",
    windowMs: 15 * 60 * 1000,
    maxRequests: 8,
    message: "Juda ko'p hamkorlik arizasi yuborildi. 15 daqiqadan so'ng urinib ko'ring.",
  });
  const reviewLimiter = createRateLimiter({
    name: "review_create",
    windowMs: 10 * 60 * 1000,
    maxRequests: 15,
    message: "Juda ko'p sharh yuborildi. Biroz kuting.",
  });

  const promoLimiter = createRateLimiter({
    name: "promo_redeem",
    windowMs: 5 * 60 * 1000,
    maxRequests: 12,
    message: "Juda ko'p promokod urinishi. Iltimos, biroz kuting.",
  });
  const checkoutLimiter = createRateLimiter({
    name: "checkout_order",
    windowMs: 5 * 60 * 1000,
    maxRequests: 10,
    message: "Juda ko'p buyurtma urinishi. Birozdan so'ng qayta urinib ko'ring.",
  });
  const cartLimiter = createRateLimiter({
    name: "cart_mutate",
    windowMs: 60 * 1000,
    maxRequests: 60,
    message: "Savatcha so'rovlari juda tez yuborildi. Biroz kuting.",
  });
  const paymentLimiter = createRateLimiter({
    name: "tolovgo_verify",
    windowMs: 60 * 1000,
    maxRequests: 30,
    message: "To'lov tekshirish so'rovlari chegaradan oshdi. Biroz kuting.",
  });
  const authGuestLimiter = createRateLimiter({
    name: "auth_guest",
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    message: "Kirish so'rovlari juda ko'p. Birozdan so'ng qayta urinib ko'ring.",
  });
  const tgCodeCreateLimiter = createRateLimiter({
    name: "tg_code_create",
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    message: "Juda ko'p tasdiqlash kodi so'raldi. Biroz kuting.",
  });
  const tgCodePollLimiter = createRateLimiter({
    name: "tg_code_poll",
    windowMs: 5 * 60 * 1000,
    maxRequests: 150,
    message: "Kod holatini tekshirish so'rovlari juda tez yuborildi.",
  });
  const aiGenLimiter = createRateLimiter({
    name: "ai_cake_generate",
    windowMs: 10 * 60 * 1000,
    maxRequests: 10,
    message: "AI rasm yaratish limiti (10 daqiqada 10 ta) tugadi. Biroz kuting.",
  });
  const aiRecommendLimiter = createRateLimiter({
    name: "ai_recommend",
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    message: "AI maslahatchiga so'rovlar juda ko'p. Biroz kuting.",
  });
  const blobUploadLimiter = createRateLimiter({
    name: "blob_upload",
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    message: "Fayl yuklash limiti to'ldi. Birozdan so'ng urinib ko'ring.",
  });
  const quoteSubmitLimiter = createRateLimiter({
    name: "quote_submit",
    windowMs: 10 * 60 * 1000,
    maxRequests: 15,
    message: "Juda ko'p ariza yuborildi. Biroz kuting.",
  });
  const webhookSetupLimiter = createRateLimiter({
    name: "webhook_setup",
    windowMs: 10 * 60 * 1000,
    maxRequests: 15,
    message: "Webhook sozlash so'rovlari juda ko'p.",
  });

  function getAiClient(): GoogleGenAI {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      throw new Error("GEMINI_API_KEY sozlanmagan. Settings > Secrets bo'limidan kalitni kiriting.");
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }

  function getOriginFromReq(req: express.Request): string | null {
    const host = req.get("x-forwarded-host") || req.get("host");
    const proto = req.get("x-forwarded-proto") || req.protocol;
    return resolvePublicHttpsOrigin(host, proto);
  }

  async function tryAutoSetupWebhook(req: express.Request) {
    if (!isTelegramConfigured()) return null;
    const origin = getOriginFromReq(req);
    if (!origin) return null;
    try {
      return await ensureTelegramWebhook(origin);
    } catch (error) {
      console.error("Auto Telegram webhook setup failed:", error);
      return null;
    }
  }

  // Mount Admin Panel API router
  app.use("/api/admin", createAdminRouter());

  // Mount Dedicated Marketing Dashboard API router (Admin + Marketer RBAC)
  app.use("/api/marketing", createMarketingRouter());

  // Mount SweetTeam Group Inc. Strategy & Team Workspace API router
  app.use("/api/team", createTeamRouter());

  // Mount Dedicated Partner Restaurant Portal API router (cookie-authenticated)
  app.use("/api/partner/portal", createPartnerRouter());

  // Mount Native Android & Partner Secure API v1 router
  app.use("/api/v1", createV1ApiRouter());

  // Mount Resend Inbound & Event Webhook (Svix HMAC-SHA256 verified)
  registerResendWebhookRoute(app);

  // Mount SweetMail OAuth 2.0 Authorization Server & SweetMail / Store Control MCP APIs
  registerSweetMailOAuthRoutes(app);
  registerSweetMailMcpAndApiRoutes(app);
  registerStoreMcpRoutes(app);

  // Public Pitch Deck endpoint (/api/pitch-deck/public -> serves frozen published snapshot)
  registerPitchDeckPublicRoutes(app);

  // Public Security Lockdown Status check for current caller IP
  app.get("/api/security/lockdown-status", async (req, res) => {
    try {
      setNoStoreHeaders(res);
      const incident = await checkActiveIpLockdown(req);
      if (!incident) {
        return res.json({ locked: false, incident: null });
      }
      const surface = String(req.query.surface || "");
      const validPayloads = getAllValidAuthPayloads(req);
      const hasVerifiedAdminSession = validPayloads.some(
        (v) =>
          v.payload.role === "admin" ||
          v.payload.role === "manager" ||
          isEnvAdminTelegramId(v.payload.telegramId)
      );
      if (surface === "admin" && hasVerifiedAdminSession) {
        return res.json({
          locked: false,
          adminBypass: true,
          incident: null,
          activeIncident: incident,
        });
      }
      return res.json({ locked: true, incident });
    } catch (error) {
      console.error("Lockdown status check failed:", error);
      res.json({ locked: false, incident: null });
    }
  });

  // Google Search Console verification + SEO Robots & Dynamic Sitemap
  const sendGoogleVerifyFile = (_req: express.Request, res: express.Response) => {
    res
      .status(200)
      .setHeader("Cache-Control", "public, max-age=300, s-maxage=300")
      .type("text/html; charset=utf-8")
      .send("google-site-verification: google5053840b9156b3d0.html");
  };
  app.get("/google5053840b9156b3d0.html", sendGoogleVerifyFile);
  app.get("/api/google5053840b9156b3d0.html", sendGoogleVerifyFile);

  const resolveSellerPortalMatch = (
    host: string | null,
    settingsRow?: {
      sellerDomain?: string | null;
      sellerDomainEnabled?: boolean | null;
      sellerDomainTargetMode?: string | null;
      sellerDomainStatus?: string | null;
    } | null
  ) => {
    const enabled = settingsRow ? settingsRow.sellerDomainEnabled !== false : true;
    const configured = normalizeCustomDomain(
      settingsRow ? settingsRow.sellerDomain : DEFAULT_SELLER_DOMAIN
    );
    if (!enabled || !host || !configured || host !== configured) return null;
    return {
      domain: configured,
      targetMode: normalizeSellerPortalTargetMode(settingsRow?.sellerDomainTargetMode),
      status: settingsRow?.sellerDomainStatus || "pending",
    };
  };

  const resolveCabinetPortalMatch = (
    host: string | null,
    settingsRow?: {
      cabinetDomain?: string | null;
      cabinetDomainEnabled?: boolean | null;
      cabinetDomainStatus?: string | null;
    } | null
  ) => {
    const enabled = settingsRow ? settingsRow.cabinetDomainEnabled !== false : true;
    const configured = normalizeCustomDomain(
      settingsRow ? settingsRow.cabinetDomain : DEFAULT_CABINET_DOMAIN
    );
    if (!enabled || !host || !configured || host !== configured) return null;
    return {
      domain: configured,
      status: settingsRow?.cabinetDomainStatus || "pending",
    };
  };

  const resolveSeoPortalKind = async (
    req: express.Request
  ): Promise<"seller" | "cabinet" | "main"> => {
    const rawHost = String(req.get("x-forwarded-host") || req.get("host") || "")
      .split(",")[0]
      .trim();
    const host = normalizeCustomDomain(rawHost);
    if (!host) return "main";
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady().catch(() => false) : false;
      const canonicalSettings = dbReady ? await getCanonicalStoreSettings(getDb()) : null;
      if (resolveCabinetPortalMatch(host, canonicalSettings)) return "cabinet";
      if (resolveSellerPortalMatch(host, canonicalSettings)) return "seller";
      return "main";
    } catch {
      if (resolveCabinetPortalMatch(host, null)) return "cabinet";
      if (resolveSellerPortalMatch(host, null)) return "seller";
      return "main";
    }
  };

  const sendRobotsTxt = async (req: express.Request, res: express.Response) => {
    const origin = resolveOriginFromSeoRequest(req);
    const portalKind = await resolveSeoPortalKind(req);
    const disallowRules = [
      "Disallow: /admin/",
      "Disallow: /admin$",
      "Disallow: /marketing/",
      "Disallow: /marketing$",
      "Disallow: /team/",
      "Disallow: /team$",
      "Disallow: /partner/",
      "Disallow: /partner$",
      "Disallow: /kabinet",
      "Disallow: /login",
      "Disallow: /api/",
    ];

    if (portalKind === "cabinet") {
      res
        .status(200)
        .setHeader("Cache-Control", "public, max-age=300, s-maxage=3600")
        .setHeader("X-Robots-Tag", "noindex, nofollow")
        .type("text/plain; charset=utf-8")
        .send("User-agent: *\nDisallow: /\n");
      return;
    }

    if (portalKind === "seller") {
      const sellerLines = [
        "User-agent: *",
        "Allow: /",
        "Allow: /llms.txt",
        "Allow: /llms-full.txt",
        ...disallowRules,
        "",
        "User-agent: Googlebot",
        "Allow: /",
        "Allow: /llms.txt",
        ...disallowRules,
        "",
        `Sitemap: ${origin}/sitemap.xml`,
        `# LLMs guide: ${origin}/llms.txt`,
      ];
      res
        .status(200)
        .setHeader("Cache-Control", "public, max-age=300, s-maxage=3600")
        .type("text/plain; charset=utf-8")
        .send(sellerLines.join("\n"));
      return;
    }

    const publicAllowRules = [
      "Allow: /",
      "Allow: /katalog",
      "Allow: /ai-tort",
      "Allow: /restoranlar",
      "Allow: /product/",
      "Allow: /partner-store/",
      "Allow: /hamkor-bolish",
      "Allow: /group",
      "Allow: /privacy",
      "Allow: /maxfiylik",
      "Allow: /offer",
      "Allow: /oferta",
      "Allow: /llms.txt",
      "Allow: /llms-full.txt",
    ];
    const aiAgents = [
      "GPTBot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "ClaudeBot",
      "Claude-Web",
      "PerplexityBot",
      "Google-Extended",
      "Applebot-Extended",
      "Bingbot",
    ];
    const lines = [
      "User-agent: *",
      ...publicAllowRules,
      ...disallowRules,
      "",
      "User-agent: Googlebot",
      "Allow: /",
      "Allow: /partner-store/",
      "Allow: /product/",
      "Allow: /llms.txt",
      ...disallowRules,
      "",
      ...aiAgents.flatMap((agent) => [
        `User-agent: ${agent}`,
        "Allow: /",
        "Allow: /llms.txt",
        "Allow: /llms-full.txt",
        ...disallowRules,
        "",
      ]),
      `Sitemap: ${origin}/sitemap.xml`,
      `# LLMs guide: ${origin}/llms.txt`,
    ];

    res
      .status(200)
      .setHeader("Cache-Control", "public, max-age=300, s-maxage=3600")
      .type("text/plain; charset=utf-8")
      .send(lines.join("\n"));
  };

  app.get("/robots.txt", sendRobotsTxt);
  app.get("/robot.txt", sendRobotsTxt);
  app.get("/api/robots.txt", sendRobotsTxt);

  const sendLlmsTxt = (full: boolean) => async (req: express.Request, res: express.Response) => {
    try {
      const origin = resolveOriginFromSeoRequest(req);
      const body = await generateLlmsTxt(origin, full);
      res
        .status(200)
        .setHeader("Cache-Control", "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400")
        .type("text/plain; charset=utf-8")
        .send(body);
    } catch (err) {
      console.error("llms.txt generation error:", err);
      res
        .status(200)
        .type("text/plain; charset=utf-8")
        .send("# SweetMarket\n\n> O'zbekiston pishiriqchilari, restoranlari va AI tortlar marketpleysi.\n");
    }
  };
  app.get("/llms.txt", sendLlmsTxt(false));
  app.get("/api/llms.txt", sendLlmsTxt(false));
  app.get("/llms-full.txt", sendLlmsTxt(true));
  app.get("/api/llms-full.txt", sendLlmsTxt(true));

  const escapeXml = (str: string) =>
    String(str || "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");

  const toAbsoluteMediaUrl = (origin: string, rawPath: string | null | undefined): string | null => {
    const val = String(rawPath || "")
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .trim();
    if (!val || val.length > 1800) return null;
    if (/^(?:data|blob|javascript|mailto):/i.test(val)) return null;
    const candidate = /^https?:\/\//i.test(val)
      ? val
      : val.startsWith("//")
      ? `https:${val}`
      : val.startsWith("/")
      ? `${origin}${val}`
      : `${origin}/${val}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      return parsed.toString();
    } catch {
      return null;
    }
  };

  const toSafeIsoDate = (rawDate: unknown, fallbackIso: string): string => {
    if (!rawDate) return fallbackIso;
    try {
      const d = new Date(rawDate as any);
      if (Number.isNaN(d.getTime())) return fallbackIso;
      return d.toISOString().slice(0, 10);
    } catch {
      return fallbackIso;
    }
  };

  const sendSitemapXml = async (req: express.Request, res: express.Response) => {
    const origin = resolveOriginFromSeoRequest(req);
    const todayIso = new Date().toISOString().slice(0, 10);
    const portalKind = await resolveSeoPortalKind(req);

    if (portalKind === "cabinet") {
      res
        .status(200)
        .setHeader("Cache-Control", "public, max-age=300, s-maxage=3600")
        .setHeader("X-Robots-Tag", "noindex, nofollow")
        .type("application/xml; charset=utf-8")
        .send(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>`
        );
      return;
    }

    if (portalKind === "seller") {
      const sellerLogo = toAbsoluteMediaUrl(origin, "/assets/aistudio/sweetmarket_icon_trimmed.png");
      const sellerImageBlock = sellerLogo
        ? `\n    <image:image>\n      <image:loc>${escapeXml(
            sellerLogo
          )}</image:loc>\n      <image:title>${escapeXml(
            "Hamkor (Seller) bo'lish – SweetMarket"
          )}</image:title>\n    </image:image>`
        : "";
      const sellerXml =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
        `  <url>\n` +
        `    <loc>${escapeXml(`${origin}/`)}</loc>\n` +
        `    <lastmod>${escapeXml(todayIso)}</lastmod>\n` +
        `    <changefreq>weekly</changefreq>\n` +
        `    <priority>1.0</priority>${sellerImageBlock}\n` +
        `  </url>\n` +
        `</urlset>`;
      res
        .status(200)
        .setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400")
        .type("application/xml; charset=utf-8")
        .send(sellerXml);
      return;
    }

    const urlMap = new Map<
      string,
      {
        loc: string;
        lastmod: string;
        changefreq: string;
        priority: string;
        imageLoc?: string | null;
        imageTitle?: string | null;
      }
    >();

    const pushUrl = (entry: {
      loc: string;
      lastmod?: string;
      changefreq: string;
      priority: string;
      imageLoc?: string | null;
      imageTitle?: string | null;
    }) => {
      try {
        const normalizedLoc = new URL(entry.loc).toString();
        if (!urlMap.has(normalizedLoc)) {
          urlMap.set(normalizedLoc, {
            ...entry,
            loc: normalizedLoc,
            lastmod: entry.lastmod || todayIso,
          });
        }
      } catch {
        // Skip invalid URL entries so XML stays 100% valid
      }
    };

    pushUrl({
      loc: `${origin}/`,
      lastmod: todayIso,
      changefreq: "daily",
      priority: "1.0",
      imageLoc: toAbsoluteMediaUrl(origin, "/assets/aistudio/sweetmarket_icon_trimmed.png"),
      imageTitle: "SweetMarket – Pishiriqchilar, Restoranlar va Tortlar Bozori",
    });
    pushUrl({ loc: `${origin}/katalog`, lastmod: todayIso, changefreq: "daily", priority: "0.9" });
    pushUrl({ loc: `${origin}/ai-tort`, lastmod: todayIso, changefreq: "weekly", priority: "0.9" });
    pushUrl({ loc: `${origin}/restoranlar`, lastmod: todayIso, changefreq: "daily", priority: "0.9" });
    pushUrl({ loc: `${origin}/hamkor-bolish`, lastmod: todayIso, changefreq: "weekly", priority: "0.8" });
    pushUrl({
      loc: `${origin}/about`,
      lastmod: todayIso,
      changefreq: "monthly",
      priority: "0.8",
      imageLoc:
        "https://mmomtizirkskl0sb.public.blob.vercel-storage.com/sweetmarket/avatar/5c537cf7-cd15-4e96-9f82-485bc95511f2.jpg",
      imageTitle: "Sardor Tuyginov — Founder & CEO, SweetMarket",
    });
    pushUrl({ loc: `${origin}/group`, lastmod: todayIso, changefreq: "weekly", priority: "0.7" });
    pushUrl({ loc: `${origin}/privacy`, lastmod: todayIso, changefreq: "monthly", priority: "0.5" });
    pushUrl({ loc: `${origin}/offer`, lastmod: todayIso, changefreq: "monthly", priority: "0.5" });

    try {
      const dbPromise = (async () => {
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) return;
        const db = getDb();
        const [activeCats, activeProds, activeRests] = await Promise.all([
          db.select({ slug: categories.slug }).from(categories).where(eq(categories.isActive, true)).limit(500),
          db
            .select({
              id: products.id,
              name: products.name,
              imageUrl: products.imageUrl,
              createdAt: products.createdAt,
            })
            .from(products)
            .where(and(eq(products.isActive, true), eq(products.isDraft, false)))
            .orderBy(desc(products.id))
            .limit(5000),
          db
            .select({
              id: restaurants.id,
              slug: restaurants.slug,
              name: restaurants.name,
              logoUrl: restaurants.logoUrl,
              bannerImageUrl: restaurants.bannerImageUrl,
              updatedAt: restaurants.updatedAt,
            })
            .from(restaurants)
            .where(eq(restaurants.isActive, true))
            .orderBy(desc(restaurants.id))
            .limit(1000),
        ]);

        for (const c of activeCats) {
          const cleanSlug = String(c.slug || "").trim();
          if (!cleanSlug) continue;
          pushUrl({
            loc: `${origin}/katalog/${encodeURIComponent(cleanSlug)}`,
            lastmod: todayIso,
            changefreq: "daily",
            priority: "0.8",
          });
        }

        for (const p of activeProds) {
          pushUrl({
            loc: `${origin}/product/${p.id}`,
            lastmod: toSafeIsoDate(p.createdAt, todayIso),
            changefreq: "weekly",
            priority: "0.8",
            imageLoc: toAbsoluteMediaUrl(origin, p.imageUrl),
            imageTitle: p.name,
          });
        }

        for (const r of activeRests) {
          const restIdentifier = String(r.slug || r.id).trim();
          if (!restIdentifier) continue;
          pushUrl({
            loc: `${origin}/partner-store/${encodeURIComponent(restIdentifier)}`,
            lastmod: toSafeIsoDate(r.updatedAt, todayIso),
            changefreq: "weekly",
            priority: "0.8",
            imageLoc: toAbsoluteMediaUrl(origin, r.bannerImageUrl || r.logoUrl),
            imageTitle: r.name,
          });
        }

        // Public Wentric team member profile pages (/group/:username)
        try {
          const publicMembers = await db
            .select({
              username: teamMembers.username,
              displayName: teamMembers.displayName,
              avatarUrl: teamMembers.avatarUrl,
              updatedAt: teamMembers.updatedAt,
            })
            .from(teamMembers)
            .where(and(eq(teamMembers.isActive, true), eq(teamMembers.isPublicProfile, true)))
            .limit(200);
          for (const m of publicMembers) {
            const uname = String(m.username || "").trim().toLowerCase();
            if (!/^[a-z0-9._-]{2,60}$/.test(uname)) continue;
            pushUrl({
              loc: `${origin}/group/${encodeURIComponent(uname)}`,
              lastmod: toSafeIsoDate(m.updatedAt, todayIso),
              changefreq: "monthly",
              priority: "0.6",
              imageLoc: toAbsoluteMediaUrl(origin, m.avatarUrl),
              imageTitle: m.displayName,
            });
          }
        } catch {
          // Ignore if team_members table is not initialized yet
        }
      })();

      const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 12000));
      await Promise.race([dbPromise, timeoutPromise]);
    } catch (err) {
      console.error("Sitemap dynamic database fetch error:", err);
    }

    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
      Array.from(urlMap.values())
        .map((u) => {
          const cleanTitle = u.imageTitle ? String(u.imageTitle).trim().slice(0, 200) : "";
          const imageBlock = u.imageLoc
            ? `\n    <image:image>\n      <image:loc>${escapeXml(u.imageLoc)}</image:loc>${
                cleanTitle ? `\n      <image:title>${escapeXml(cleanTitle)}</image:title>` : ""
              }\n    </image:image>`
            : "";
          return (
            `  <url>\n` +
            `    <loc>${escapeXml(u.loc)}</loc>\n` +
            `    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n` +
            `    <changefreq>${u.changefreq}</changefreq>\n` +
            `    <priority>${u.priority}</priority>${imageBlock}\n` +
            `  </url>`
          );
        })
        .join("\n") +
      `\n</urlset>`;

    res
      .status(200)
      .setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400")
      .type("application/xml; charset=utf-8")
      .send(xml);
  };

  app.get("/sitemap.xml", sendSitemapXml);
  app.get("/sitemap.xml/", sendSitemapXml);
  app.get("/api/sitemap.xml", sendSitemapXml);

  // Health & Readiness endpoint
  app.get("/api/health", async (req, res) => {
    let dbReady = false;
    if (isDatabaseConfigured()) {
      try {
        dbReady = await ensureDatabaseReady();
      } catch {
        dbReady = false;
      }
    }
    const webhookStatus = await tryAutoSetupWebhook(req);
    const imageProvider = detectImageProvider();

    res.json({
      ok: true,
      services: {
        database: dbReady,
        blob: isBlobConfigured(),
        telegram: isTelegramConfigured(),
        imageAiConfigured: Boolean(imageProvider),
        imageProvider,
        botUsername: getTelegramBotUsername() || null,
        webhookConfigured: Boolean(webhookStatus?.configured),
      },
    });
  });

  // Resolve active custom domain tenant, Seller Portal, or Partner Cabinet domain from Host header
  app.get("/api/tenant/resolve", async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const rawHost = String(req.get("x-forwarded-host") || req.get("host") || "")
        .split(",")[0]
        .trim();
      const host = normalizeCustomDomain(rawHost);
      if (!host) {
        return res.json({
          customDomainMatched: false,
          sellerPortalMatched: false,
          cabinetPortalMatched: false,
          host: null,
          tenant: null,
          sellerPortal: null,
          cabinetPortal: null,
        });
      }
      const dbReady = isDatabaseConfigured() && (await ensureDatabaseReady());
      if (!dbReady) {
        const fallbackSeller = resolveSellerPortalMatch(host, null);
        const fallbackCabinet = fallbackSeller ? null : resolveCabinetPortalMatch(host, null);
        return res.json({
          customDomainMatched: false,
          sellerPortalMatched: Boolean(fallbackSeller),
          cabinetPortalMatched: Boolean(fallbackCabinet),
          host,
          tenant: null,
          sellerPortal: fallbackSeller,
          cabinetPortal: fallbackCabinet,
        });
      }
      const db = getDb();
      const canonicalSettings = await getCanonicalStoreSettings(db);
      const sellerPortal = resolveSellerPortalMatch(host, canonicalSettings);
      if (sellerPortal) {
        return res.json({
          customDomainMatched: false,
          sellerPortalMatched: true,
          cabinetPortalMatched: false,
          host,
          tenant: null,
          sellerPortal,
          cabinetPortal: null,
        });
      }
      const cabinetPortal = resolveCabinetPortalMatch(host, canonicalSettings);
      if (cabinetPortal) {
        return res.json({
          customDomainMatched: false,
          sellerPortalMatched: false,
          cabinetPortalMatched: true,
          host,
          tenant: null,
          sellerPortal: null,
          cabinetPortal,
        });
      }
      if (isReservedOrPlatformDomain(host)) {
        return res.json({
          customDomainMatched: false,
          sellerPortalMatched: false,
          cabinetPortalMatched: false,
          host,
          tenant: null,
          sellerPortal: null,
          cabinetPortal: null,
        });
      }
      const matched = await db
        .select({
          id: restaurants.id,
          slug: restaurants.slug,
          name: restaurants.name,
          partnerCategory: restaurants.partnerCategory,
          description: restaurants.description,
          address: restaurants.address,
          phone: restaurants.phone,
          logoUrl: restaurants.logoUrl,
          bannerImageUrl: restaurants.bannerImageUrl,
          isVerified: restaurants.isVerified,
          workingHours: restaurants.workingHours,
          isAcceptingOrders: restaurants.isAcceptingOrders,
          customDomain: restaurants.customDomain,
          customDomainTargetMode: restaurants.customDomainTargetMode,
          customDomainStatus: restaurants.customDomainStatus,
          isActive: restaurants.isActive,
        })
        .from(restaurants)
        .where(and(eq(restaurants.customDomain, host), eq(restaurants.isActive, true)))
        .limit(1);

      if (!matched.length) {
        return res.json({
          customDomainMatched: false,
          sellerPortalMatched: false,
          cabinetPortalMatched: false,
          host,
          tenant: null,
          sellerPortal: null,
          cabinetPortal: null,
        });
      }
      return res.json({
        customDomainMatched: true,
        sellerPortalMatched: false,
        cabinetPortalMatched: false,
        host,
        tenant: matched[0],
        sellerPortal: null,
        cabinetPortal: null,
      });
    } catch (error) {
      console.error("Tenant resolve error:", error);
      return res.json({
        customDomainMatched: false,
        sellerPortalMatched: false,
        cabinetPortalMatched: false,
        host: null,
        tenant: null,
        sellerPortal: null,
        cabinetPortal: null,
      });
    }
  });

  // Bootstrap state (real catalog, categories, banners, store settings, session user, favorites, cart, orders, AI cakes)
  app.get("/api/bootstrap", optionalAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      await tryAutoSetupWebhook(req);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const imageProvider = detectImageProvider();
      const rawBootstrapHost = String(req.get("x-forwarded-host") || req.get("host") || "")
        .split(",")[0]
        .trim();
      const normalizedBootstrapHost = normalizeCustomDomain(rawBootstrapHost);

      if (!dbReady) {
        const offlineSellerPortal = resolveSellerPortalMatch(normalizedBootstrapHost, null);
        const offlineCabinetPortal = offlineSellerPortal
          ? null
          : resolveCabinetPortalMatch(normalizedBootstrapHost, null);
        return res.json({
          dbConnected: false,
          blobConfigured: isBlobConfigured(),
          telegramConfigured: isTelegramConfigured(),
          imageAiConfigured: Boolean(imageProvider),
          imageProvider,
          botUsername: getTelegramBotUsername() || null,
          customDomainTenant: null,
          sellerPortalConfig: offlineSellerPortal,
          cabinetPortalConfig: offlineCabinetPortal,
          products: [],
          categories: [],
          banners: [],
          restaurants: [],
          storeSettings: null,
          user: null,
          canAccessAdmin: false,
          canAccessMarketing: false,
          isMasterAdmin: false,
          isRestaurantPartner: false,
          favoriteProductIds: [],
          favoriteOccasions: {},
          cartItems: [],
          orders: [],
          aiCakes: [],
          readyCakeRequests: [],
          mediaFiles: [],
        });
      }

      const db = getDb();
      const [catalog, activeCategories, activeBanners, activeRestaurants, canonicalStoreSettings] = await Promise.all([
        db
          .select()
          .from(products)
          .where(and(eq(products.isActive, true), eq(products.isDraft, false)))
          .orderBy(products.id),
        db
          .select()
          .from(categories)
          .where(eq(categories.isActive, true))
          .orderBy(categories.sortOrder, categories.id),
        db
          .select()
          .from(banners)
          .where(eq(banners.isActive, true))
          .orderBy(banners.sortOrder, banners.id),
        db
          .select({
            id: restaurants.id,
            slug: restaurants.slug,
            name: restaurants.name,
            partnerCategory: restaurants.partnerCategory,
            description: restaurants.description,
            address: restaurants.address,
            phone: restaurants.phone,
            logoUrl: restaurants.logoUrl,
            bannerImageUrl: restaurants.bannerImageUrl,
            pickupAddressNote: restaurants.pickupAddressNote,
            latitude: restaurants.latitude,
            longitude: restaurants.longitude,
            locationUpdatedAt: restaurants.locationUpdatedAt,
            isVerified: restaurants.isVerified,
            workingHours: restaurants.workingHours,
            isAcceptingOrders: restaurants.isAcceptingOrders,
            acceptsCustomAiCakes: restaurants.acceptsCustomAiCakes,
            selfDeliveryEnabled: restaurants.selfDeliveryEnabled,
            customDeliveryHoursMin: restaurants.customDeliveryHoursMin,
            minOrderAmount: restaurants.minOrderAmount,
            specialties: restaurants.specialties,
            rating: restaurants.rating,
            customDomain: restaurants.customDomain,
            customDomainTargetMode: restaurants.customDomainTargetMode,
            customDomainStatus: restaurants.customDomainStatus,
            isActive: restaurants.isActive,
          })
          .from(restaurants)
          .where(eq(restaurants.isActive, true))
          .orderBy(restaurants.id),
        getCanonicalStoreSettings(db),
      ]);

      const restNameMap = new Map(activeRestaurants.map((r) => [r.id, r.name]));
      const restByIdMap = new Map(activeRestaurants.map((r) => [r.id, r]));
      const restByNameMap = new Map(activeRestaurants.map((r) => [r.name.toLowerCase(), r]));
      const prodByIdMap = new Map(catalog.map((p) => [p.id, p]));

      let currentUser = null;
      let favoriteIds: number[] = [];
      const favoriteOccasions: Record<string, string> = {};
      let userCart: any[] = [];
      let userOrders: any[] = [];
      let userAiCakes: any[] = [];
      let userDrafts: any[] = [];
      let userBirthdayReminders: any[] = [];
      let userReadyCakeRequests: any[] = [];
      let recentMedia: any[] = [];
      let isRestaurantPartner = false;

      if (req.auth?.userId && req.auth.userId > 0) {
        const foundUsers = await db
          .select()
          .from(users)
          .where(eq(users.id, req.auth.userId))
          .limit(1);

        if (foundUsers.length > 0 && foundUsers[0].isBlocked) {
          clearSessionCookie(res, USER_COOKIE_NAME, req);
          clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
        } else if (foundUsers.length > 0) {
          currentUser = foundUsers[0];
          if (isEnvAdminTelegramId(currentUser.telegramId) && (currentUser.role !== "admin" || !currentUser.isMasterAdmin)) {
            const promoted = await db
              .update(users)
              .set({ role: "admin", isMasterAdmin: true, updatedAt: new Date() })
              .where(eq(users.id, currentUser.id))
              .returning();
            currentUser = promoted[0] || currentUser;
          }
          const bootFlags = getAdminAccessFlags(currentUser);
          const refreshedUserToken = createSessionToken({
            userId: currentUser.id,
            telegramId: currentUser.telegramId,
            role: currentUser.role,
            isMasterAdmin: bootFlags.isMasterAdmin,
          });
          setSessionCookie(res, USER_COOKIE_NAME, refreshedUserToken, 60 * 60 * 24 * 14, req);
          const [favRows, cartRows, orderRows, cakeRows, draftRows, reminderRows, mediaRows, allRestaurants, readyReqRows] = await Promise.all([
            db.select().from(favorites).where(eq(favorites.userId, currentUser.id)),
            db
              .select()
              .from(cartItems)
              .where(eq(cartItems.userId, currentUser.id))
              .orderBy(desc(cartItems.createdAt)),
            db
              .select()
              .from(orders)
              .where(eq(orders.userId, currentUser.id))
              .orderBy(desc(orders.createdAt))
              .limit(25),
            db
              .select()
              .from(aiCakes)
              .where(and(eq(aiCakes.userId, currentUser.id), eq(aiCakes.deletedByUser, false)))
              .orderBy(desc(aiCakes.createdAt))
              .limit(30),
            db
              .select()
              .from(aiCakeDrafts)
              .where(eq(aiCakeDrafts.userId, currentUser.id))
              .orderBy(desc(aiCakeDrafts.updatedAt))
              .limit(20),
            db
              .select()
              .from(birthdayReminders)
              .where(eq(birthdayReminders.userId, currentUser.id))
              .orderBy(birthdayReminders.birthMonth, birthdayReminders.birthDay)
              .limit(50),
            db
              .select()
              .from(mediaFiles)
              .where(and(eq(mediaFiles.userId, currentUser.id), eq(mediaFiles.deletedByUser, false)))
              .orderBy(desc(mediaFiles.createdAt))
              .limit(30),
            db.select().from(restaurants),
            db
              .select()
              .from(readyCakeEditRequests)
              .where(eq(readyCakeEditRequests.userId, currentUser.id))
              .orderBy(desc(readyCakeEditRequests.createdAt))
              .limit(40),
          ]);

          isRestaurantPartner = allRestaurants.some(
            (r) =>
              (r.ownerUserId && r.ownerUserId === currentUser!.id) ||
              (r.ownerTelegramId && currentUser!.telegramId && r.ownerTelegramId.trim() === currentUser!.telegramId)
          );

          favoriteIds = favRows.map((f) => f.productId);
          favRows.forEach((f) => {
            favoriteOccasions[String(f.productId)] = f.occasionTag || "Tantana";
          });
          userCart = cartRows;
          userOrders = orderRows.map(({ adminNote: _adminNote, attachmentsJson: _atts, ...safeOrd }) => safeOrd);
          userAiCakes = cakeRows.map((c) => ({
            ...c,
            matchedRestaurantName: c.matchedRestaurantId ? restNameMap.get(c.matchedRestaurantId) || null : null,
          }));
          userDrafts = draftRows;
          userBirthdayReminders = reminderRows;
          userReadyCakeRequests = readyReqRows.map((rr) => {
            const p = prodByIdMap.get(rr.productId);
            return {
              ...rr,
              productName: p?.name || `Mahsulot #${rr.productId}`,
              productImage: p?.imageUrl || null,
              productBasePrice: p?.price ?? null,
              restaurantName: rr.restaurantId ? restNameMap.get(rr.restaurantId) || null : null,
            };
          });
          recentMedia = mediaRows;
        }
      }

      const adminFlags = getAdminAccessFlags(currentUser);

      const enrichedProducts = catalog.map((p) => {
        const matchedRest =
          (p.restaurantId ? restByIdMap.get(p.restaurantId) : undefined) ||
          restByNameMap.get(String(p.seller || "").toLowerCase());
        return {
          ...sanitizeProductForStorefront(p),
          sellerVerified: Boolean(matchedRest?.isVerified),
          sellerLogoUrl: matchedRest?.logoUrl || null,
          sellerSlug: matchedRest?.slug || null,
        };
      });

      const recentReviews = await db
        .select({
          id: reviews.id,
          orderId: reviews.orderId,
          productId: reviews.productId,
          restaurantId: reviews.restaurantId,
          userId: reviews.userId,
          rating: reviews.rating,
          comment: reviews.comment,
          createdAt: reviews.createdAt,
        })
        .from(reviews)
        .orderBy(desc(reviews.createdAt))
        .limit(80);

      const sellerPortalConfig = resolveSellerPortalMatch(
        normalizedBootstrapHost,
        canonicalStoreSettings
      );
      const cabinetPortalConfig = sellerPortalConfig
        ? null
        : resolveCabinetPortalMatch(normalizedBootstrapHost, canonicalStoreSettings);
      const customDomainTenant =
        !sellerPortalConfig &&
        !cabinetPortalConfig &&
        normalizedBootstrapHost &&
        !isReservedOrPlatformDomain(normalizedBootstrapHost)
          ? activeRestaurants.find(
              (r) => (r.customDomain || "").toLowerCase() === normalizedBootstrapHost
            ) || null
          : null;

      res.json({
        dbConnected: true,
        blobConfigured: isBlobConfigured(),
        telegramConfigured: isTelegramConfigured(),
        tolovgoConfigured: await isTolovGoConfiguredAsync(),
        imageAiConfigured: Boolean(imageProvider),
        imageProvider,
        botUsername: getTelegramBotUsername() || null,
        sellerPortalConfig,
        cabinetPortalConfig,
        customDomainTenant: customDomainTenant
          ? {
              id: customDomainTenant.id,
              slug: customDomainTenant.slug,
              name: customDomainTenant.name,
              partnerCategory: customDomainTenant.partnerCategory,
              logoUrl: customDomainTenant.logoUrl,
              bannerImageUrl: customDomainTenant.bannerImageUrl,
              customDomain: customDomainTenant.customDomain,
              customDomainTargetMode: customDomainTenant.customDomainTargetMode,
              customDomainStatus: customDomainTenant.customDomainStatus,
              isVerified: customDomainTenant.isVerified,
            }
          : null,
        products: enrichedProducts,
        categories: activeCategories,
        banners: activeBanners.map(sanitizeBannerForClient),
        restaurants: activeRestaurants,
        storeSettings: sanitizeStoreSettingsForClient(canonicalStoreSettings),
        user: sanitizeUser(currentUser),
        canAccessAdmin: adminFlags.canAccessAdmin,
        canAccessMarketing: adminFlags.canAccessMarketing,
        isMasterAdmin: adminFlags.isMasterAdmin,
        isRestaurantPartner,
        favoriteProductIds: favoriteIds,
        favoriteOccasions,
        cartItems: userCart,
        orders: userOrders,
        aiCakes: userAiCakes,
        aiCakeDrafts: userDrafts,
        birthdayReminders: userBirthdayReminders,
        readyCakeRequests: userReadyCakeRequests,
        mediaFiles: recentMedia,
        reviews: recentReviews,
      });
    } catch (error: any) {
      console.error("Bootstrap failed:", error);
      res.status(500).json({ error: "Ma'lumotlarni yuklashda xatolik yuz berdi." });
    }
  });

  // Lightweight targeted live-sync endpoint for background polling (no full reload)
  app.get("/api/live-sync", optionalAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.json({
          dbConnected: false,
          products: [],
          restaurants: [],
          storeSettings: null,
          cartItems: [],
          orders: [],
          aiCakes: [],
          readyCakeRequests: [],
          syncedAt: new Date().toISOString(),
        });
      }

      const db = getDb();
      const [catalog, activeRestaurants, canonicalStoreSettings] = await Promise.all([
        db
          .select()
          .from(products)
          .where(and(eq(products.isActive, true), eq(products.isDraft, false)))
          .orderBy(products.id),
        db
          .select({
            id: restaurants.id,
            slug: restaurants.slug,
            name: restaurants.name,
            partnerCategory: restaurants.partnerCategory,
            description: restaurants.description,
            address: restaurants.address,
            phone: restaurants.phone,
            logoUrl: restaurants.logoUrl,
            pickupAddressNote: restaurants.pickupAddressNote,
            latitude: restaurants.latitude,
            longitude: restaurants.longitude,
            locationUpdatedAt: restaurants.locationUpdatedAt,
            isVerified: restaurants.isVerified,
            workingHours: restaurants.workingHours,
            isAcceptingOrders: restaurants.isAcceptingOrders,
            acceptsCustomAiCakes: restaurants.acceptsCustomAiCakes,
            selfDeliveryEnabled: restaurants.selfDeliveryEnabled,
            customDeliveryHoursMin: restaurants.customDeliveryHoursMin,
            minOrderAmount: restaurants.minOrderAmount,
            specialties: restaurants.specialties,
            rating: restaurants.rating,
            customDomain: restaurants.customDomain,
            customDomainTargetMode: restaurants.customDomainTargetMode,
            customDomainStatus: restaurants.customDomainStatus,
            isActive: restaurants.isActive,
          })
          .from(restaurants)
          .where(eq(restaurants.isActive, true))
          .orderBy(restaurants.id),
        getCanonicalStoreSettings(db),
      ]);

      const restNameMap = new Map(activeRestaurants.map((r) => [r.id, r.name]));
      const restByIdMap = new Map(activeRestaurants.map((r) => [r.id, r]));
      const restByNameMap = new Map(activeRestaurants.map((r) => [r.name.toLowerCase(), r]));
      const prodByIdMap = new Map(catalog.map((p) => [p.id, p]));

      const enrichedProducts = catalog.map((p) => {
        const matchedRest =
          (p.restaurantId ? restByIdMap.get(p.restaurantId) : undefined) ||
          restByNameMap.get(String(p.seller || "").toLowerCase());
        return {
          ...sanitizeProductForStorefront(p),
          sellerVerified: Boolean(matchedRest?.isVerified),
          sellerLogoUrl: matchedRest?.logoUrl || null,
          sellerSlug: matchedRest?.slug || null,
        };
      });

      let userCart: any[] = [];
      let userOrders: any[] = [];
      let userAiCakes: any[] = [];
      let userReadyCakeRequests: any[] = [];

      if (req.auth?.userId && req.auth.userId > 0) {
        const [cartRows, orderRows, cakeRows, readyReqRows] = await Promise.all([
          db
            .select()
            .from(cartItems)
            .where(eq(cartItems.userId, req.auth.userId))
            .orderBy(desc(cartItems.createdAt)),
          db
            .select()
            .from(orders)
            .where(eq(orders.userId, req.auth.userId))
            .orderBy(desc(orders.createdAt))
            .limit(25),
          db
            .select()
            .from(aiCakes)
            .where(and(eq(aiCakes.userId, req.auth.userId), eq(aiCakes.deletedByUser, false)))
            .orderBy(desc(aiCakes.createdAt))
            .limit(30),
          db
            .select()
            .from(readyCakeEditRequests)
            .where(eq(readyCakeEditRequests.userId, req.auth.userId))
            .orderBy(desc(readyCakeEditRequests.createdAt))
            .limit(40),
        ]);
        userCart = cartRows;
        userOrders = orderRows.map(({ adminNote: _adminNote, attachmentsJson: _atts, ...safeOrd }) => safeOrd);
        userAiCakes = cakeRows.map((c) => ({
          ...c,
          matchedRestaurantName: c.matchedRestaurantId ? restNameMap.get(c.matchedRestaurantId) || null : null,
        }));
        userReadyCakeRequests = readyReqRows.map((rr) => {
          const p = prodByIdMap.get(rr.productId);
          return {
            ...rr,
            productName: p?.name || `Mahsulot #${rr.productId}`,
            productImage: p?.imageUrl || null,
            productBasePrice: p?.price ?? null,
            restaurantName: rr.restaurantId ? restNameMap.get(rr.restaurantId) || null : null,
          };
        });
      }

      res.json({
        dbConnected: true,
        products: enrichedProducts,
        restaurants: activeRestaurants,
        storeSettings: sanitizeStoreSettingsForClient(canonicalStoreSettings),
        cartItems: userCart,
        orders: userOrders,
        aiCakes: userAiCakes,
        readyCakeRequests: userReadyCakeRequests,
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Live-sync error:", error);
      res.status(500).json({ error: "Ma'lumotlarni yangilab bo'lmadi." });
    }
  });

  // Public Legal Documents (Maxfiylik siyosati & Ommaviy oferta)
  app.get("/api/legal", async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.json(resolveLegalDocuments(null));
      }
      const db = getDb();
      const canonicalSettings = await getCanonicalStoreSettings(db);
      res.json(resolveLegalDocuments(canonicalSettings));
    } catch (error) {
      console.error("Legal documents load error:", error);
      res.json(resolveLegalDocuments(null));
    }
  });

  // Public products list
  app.get("/api/products", async (req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.json({ products: [], dbConnected: false });
      }
      const db = getDb();
      let rows = await db
        .select()
        .from(products)
        .where(and(eq(products.isActive, true), eq(products.isDraft, false)))
        .orderBy(products.id);

      const targetGender = typeof req.query.targetGender === "string" ? req.query.targetGender : "all";
      const targetRecipient =
        typeof req.query.targetRecipient === "string" ? req.query.targetRecipient : "all";
      if (targetGender !== "all" || targetRecipient !== "all") {
        rows = rows.filter((p) => matchesGiftAudience(p, targetGender, targetRecipient));
      }

      res.json({ products: rows.map(sanitizeProductForStorefront), dbConnected: true });
    } catch (error) {
      console.error("Products query error:", error);
      res.status(500).json({ error: "Mahsulotlarni yuklab bo'lmadi." });
    }
  });

  // Create real Neon guest customer session so storefront actions persist without demo arrays
  app.post("/api/auth/guest", authGuestLimiter, async (req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon ma'lumotlar bazasi ulanmagan." });
      }
      const db = getDb();
      const firstName =
        typeof req.body?.firstName === "string" && req.body.firstName.trim()
          ? req.body.firstName.trim().slice(0, 60)
          : "Mehmon";
      const address =
        typeof req.body?.address === "string" && req.body.address.trim()
          ? req.body.address.trim().slice(0, 200)
          : "Toshkent sh., Amir Temur ko'chasi 15-uy";

      const inserted = await db
        .insert(users)
        .values({
          firstName,
          address,
          bonusCoins: 0,
          role: "customer",
        })
        .returning();

      const user = inserted[0];
      const token = createSessionToken({
        userId: user.id,
        telegramId: null,
        role: user.role,
        isMasterAdmin: false,
      });
      setSessionCookie(res, USER_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
      res.json({
        token,
        user: sanitizeUser(user),
        canAccessAdmin: false,
        canAccessMarketing: false,
        isMasterAdmin: false,
      });
    } catch (error) {
      console.error("Guest session creation error:", error);
      res.status(500).json({ error: "Sessiya ochib bo'lmadi." });
    }
  });

  // Telegram Mini App (WebApp) instant HMAC-SHA256 authentication
  app.post("/api/auth/telegram-webapp", authGuestLimiter, enforceAuthIpLockdown("store_auth"), async (req, res) => {
    try {
      const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
      const botToken = getTelegramBotToken();

      if (!botToken) {
        return res.status(503).json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan." });
      }

      const tgUser = verifyTelegramWebAppInitData(initData, botToken);
      if (!tgUser) {
        const strike = await recordFailedAuthAttempt(req, {
          targetSurface: "store_auth",
          targetEndpoint: "/api/auth/telegram-webapp",
          reason: "Soxta yoki noto'g'ri Telegram WebApp imzosi yuborildi",
        });
        if (strike.locked) {
          return res.status(429).json({
            error: "Xavfsizlik himoyasi: 5 marta xato urinish sababli IP bloklandi!",
            securityLockdown: true,
            incident: strike.incident,
          });
        }
        return res.status(401).json({ error: "Telegram WebApp ma'lumoti tasdiqlanmadi." });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon ma'lumotlar bazasi ulanmagan." });
      }

      const user = await upsertTelegramUser(tgUser);
      if (user.isBlocked) {
        clearSessionCookie(res, USER_COOKIE_NAME, req);
        return res.status(403).json({ error: "Hisobingiz bloklangan." });
      }
      clearAuthAttemptCounter(req, "store_auth");
      const flags = getAdminAccessFlags(user);
      const token = createSessionToken({
        userId: user.id,
        telegramId: user.telegramId,
        role: user.role,
        isMasterAdmin: flags.isMasterAdmin,
      });
      setSessionCookie(res, USER_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);

      res.json({
        token,
        user: sanitizeUser(user),
        canAccessAdmin: flags.canAccessAdmin,
        canAccessMarketing: flags.canAccessMarketing,
        isMasterAdmin: flags.isMasterAdmin,
      });
    } catch (error) {
      console.error("Telegram WebApp auth failed:", error);
      res.status(500).json({ error: "Telegram orqali kirishda xatolik yuz berdi." });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    clearSessionCookie(res, USER_COOKIE_NAME, req);
    clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
    const rawHost = String(req.get("x-forwarded-host") || req.get("host") || "")
      .split(",")[0]
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, "");
    if (rawHost === "sweetmarket.uz" || rawHost.endsWith(".sweetmarket.uz")) {
      res.append(
        "Set-Cookie",
        `${USER_COOKIE_NAME}=; Path=/; Domain=.sweetmarket.uz; Max-Age=0; HttpOnly; Secure; SameSite=None`
      );
    }
    res.json({ ok: true });
  });

  // Wentric ID OAuth 2.0 (myad.wentric.uz)
  registerWentricOAuthRoutes(app, { sanitizeUser, getAdminAccessFlags });

  // Create special 6-digit numeric login or account-link code for Telegram Bot Auth
  app.post("/api/auth/telegram-code/create", tgCodeCreateLimiter, enforceAuthIpLockdown("store_auth"), optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await tryAutoSetupWebhook(req);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon ma'lumotlar bazasi hali ulanmagan." });
      }

      const phone =
        typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 32) : null;
      const db = getDb();

      // If the caller is already signed in (e.g. via Wentric ID) without a linked Telegram account,
      // store linkUserId so the bot binds Telegram to this SAME profile instead of creating a duplicate.
      let linkUserId: number | null = null;
      if (req.auth?.userId && req.auth.userId > 0) {
        const callerRows = await db
          .select({ id: users.id, telegramId: users.telegramId, isBlocked: users.isBlocked })
          .from(users)
          .where(eq(users.id, req.auth.userId))
          .limit(1);
        const caller = callerRows[0];
        if (caller && !caller.isBlocked && !caller.telegramId) {
          linkUserId = caller.id;
        }
      }

      // Prune expired sessions so 6-digit codes stay clean and collision-free
      await db
        .delete(telegramAuthSessions)
        .where(lt(telegramAuthSessions.expiresAt, new Date()))
        .catch(() => {});

      let code = generateSpecialNumericCode();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const collision = await db
          .select({ id: telegramAuthSessions.id })
          .from(telegramAuthSessions)
          .where(
            and(
              eq(telegramAuthSessions.code, code),
              eq(telegramAuthSessions.status, "pending")
            )
          )
          .limit(1);
        if (!collision.length) break;
        code = generateSpecialNumericCode();
      }

      const sessionToken = crypto.randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await db.insert(telegramAuthSessions).values({
        code,
        sessionToken,
        linkUserId,
        phone: phone || null,
        status: "pending",
        expiresAt,
      });

      const botUsername = getTelegramBotUsername();
      const purpose = req.body?.purpose === "contact" ? "contact" : "auth";
      const deepLink = botUsername
        ? `https://t.me/${botUsername}?start=${purpose}_${code}`
        : null;

      res.json({
        code,
        sessionToken,
        botUsername: botUsername || null,
        deepLink,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      console.error("Failed to create Telegram code:", error);
      res.status(500).json({ error: "Maxsus kod yaratishda xatolik yuz berdi." });
    }
  });

  // Poll special Telegram code verification status
  app.get("/api/auth/telegram-code/status", tgCodePollLimiter, async (req, res) => {
    try {
      const sessionToken =
        typeof req.query.sessionToken === "string" ? req.query.sessionToken.trim() : "";
      if (!sessionToken) {
        return res.status(400).json({ error: "sessionToken talab qilinadi." });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }

      const db = getDb();
      const found = await db
        .select()
        .from(telegramAuthSessions)
        .where(eq(telegramAuthSessions.sessionToken, sessionToken))
        .limit(1);

      if (!found.length) {
        return res.status(404).json({ status: "expired" });
      }

      const authRow = found[0];
      if (authRow.status === "pending" && new Date(authRow.expiresAt) < new Date()) {
        return res.json({ status: "expired" });
      }

      if (authRow.status === "conflict") {
        return res.json({
          status: "conflict",
          error:
            "Bu Telegram akkaunti allaqachon boshqa SweetMarket hisobiga ulangan. Xavfsizlik uchun avtomatik birlashtirilmadi.",
        });
      }

      if (authRow.status === "verified" && (authRow.linkUserId || authRow.telegramId)) {
        const userRows = authRow.linkUserId
          ? await db
              .select()
              .from(users)
              .where(eq(users.id, authRow.linkUserId))
              .limit(1)
          : await db
              .select()
              .from(users)
              .where(eq(users.telegramId, authRow.telegramId!))
              .limit(1);

        if (userRows.length > 0) {
          const user = userRows[0];
          if (user.isBlocked) {
            return res.status(403).json({ status: "blocked", error: "Hisobingiz bloklangan." });
          }
          const flags = getAdminAccessFlags(user);
          const token = createSessionToken({
            userId: user.id,
            telegramId: user.telegramId,
            role: user.role,
            isMasterAdmin: flags.isMasterAdmin,
          });
          setSessionCookie(res, USER_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);
          return res.json({
            status: "verified",
            linked: Boolean(authRow.linkUserId),
            token,
            user: sanitizeUser(user),
            canAccessAdmin: flags.canAccessAdmin,
            canAccessMarketing: flags.canAccessMarketing,
            isMasterAdmin: flags.isMasterAdmin,
          });
        }
      }

      res.json({ status: authRow.status });
    } catch (error) {
      console.error("Failed to poll Telegram auth status:", error);
      res.status(500).json({ error: "Holatni tekshirishda xatolik yuz berdi." });
    }
  });

  // Telegram Bot Webhook endpoint (strict secret-token verification)
  app.post("/api/telegram/webhook", async (req, res) => {
    try {
      const configuredSecret = getTelegramWebhookSecret();
      if (configuredSecret) {
        const headerSecret = (req.get("x-telegram-bot-api-secret-token") || "").trim();
        if (!headerSecret || !timingSafeStringMatch(headerSecret, configuredSecret)) {
          return res.status(403).json({ ok: false, error: "Webhook secret tasdiqlanmadi." });
        }
      }

      const origin = getOriginFromReq(req);
      await handleTelegramUpdate(req.body, origin);
      res.json({ ok: true });
    } catch (error) {
      console.error("Webhook handling error:", error);
      res.status(200).json({ ok: true });
    }
  });

  // Explicit Telegram Webhook & Mini App Menu Button Setup (Admin-only)
  app.get("/api/telegram/webhook/setup", requireAdmin, webhookSetupLimiter, async (req, res) => {
    try {
      if (!isTelegramConfigured()) {
        return res.status(400).json({
          configured: false,
          error: "TELEGRAM_BOT_TOKEN sozlanmagan.",
        });
      }
      const origin = getOriginFromReq(req);
      if (!origin) {
        return res.status(400).json({
          error: "HTTPS domen aniqlanmadi.",
        });
      }
      const result = await ensureTelegramWebhook(origin, true);
      const webhookInfo = await getTelegramWebhookInfo().catch(() => null);
      res.json({ ...result, webhookInfo });
    } catch (error) {
      console.error("GET webhook setup failed:", error);
      res.status(500).json({ error: "Webhook sozlashda xatolik yuz berdi." });
    }
  });

  app.post("/api/telegram/webhook/setup", webhookSetupLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const configuredSecret = getTelegramWebhookSecret();
      const provided =
        (req.get("x-telegram-bot-api-secret-token") || "").trim() ||
        (typeof req.body?.secret === "string" ? req.body.secret.trim() : "");
      const hasValidSecret = Boolean(
        configuredSecret && provided && timingSafeStringMatch(provided, configuredSecret)
      );

      if (!hasValidSecret) {
        return requireAdmin(req, res, async () => {
          try {
            const origin = getOriginFromReq(req);
            if (!origin) {
              return res.status(400).json({
                error: "HTTPS domen aniqlanmadi. APP_URL yoki Vercel HTTPS manzilini tekshiring.",
              });
            }
            const result = await ensureTelegramWebhook(origin, true);
            const webhookInfo = await getTelegramWebhookInfo().catch(() => null);
            return res.json({ ...result, webhookInfo });
          } catch (innerErr) {
            console.error("Manual webhook setup failed:", innerErr);
            return res.status(500).json({ error: "Webhook sozlashda xatolik yuz berdi." });
          }
        });
      }

      const origin = getOriginFromReq(req);
      if (!origin) {
        return res.status(400).json({
          error: "HTTPS domen aniqlanmadi. APP_URL yoki Vercel HTTPS manzilini tekshiring.",
        });
      }

      const result = await ensureTelegramWebhook(origin, true);
      const webhookInfo = await getTelegramWebhookInfo().catch(() => null);
      res.json({ ...result, webhookInfo });
    } catch (error) {
      console.error("Manual webhook setup failed:", error);
      res.status(500).json({ error: "Webhook sozlashda xatolik yuz berdi." });
    }
  });

  // Vercel Blob Upload endpoint (Avatar, Custom AI Cake reference, Order/Product/Banner files)
  app.post("/api/blob/upload", requireAuth, blobUploadLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const { dataBase64, contentType, originalName, purpose } = req.body || {};
      if (typeof dataBase64 !== "string" || typeof contentType !== "string") {
        return res.status(400).json({ error: "Fayl va formati yuborilishi shart." });
      }

      const isAdminActor =
        req.auth?.role === "admin" ||
        req.auth?.role === "manager" ||
        req.auth?.role === "marketer";
      const ownerUserId = req.auth?.userId && req.auth.userId > 0 ? req.auth.userId : null;
      if (!ownerUserId && !isAdminActor) {
        return res.status(401).json({ error: "Fayl yuklash uchun avtorizatsiya talab qilinadi." });
      }

      const uploaded = await uploadImageToBlob({
        dataBase64,
        contentType,
        originalName: typeof originalName === "string" ? originalName : undefined,
        purpose: typeof purpose === "string" ? purpose : "general",
      });

      let savedMedia = null;
      if (isDatabaseConfigured()) {
        const dbReady = await ensureDatabaseReady();
        if (dbReady) {
          const db = getDb();
          const inserted = await db
            .insert(mediaFiles)
            .values({
              userId: ownerUserId,
              fileName: uploaded.safeOriginalName,
              contentType: uploaded.contentType,
              sizeBytes: uploaded.sizeBytes,
              blobUrl: uploaded.url,
              blobPathname: uploaded.pathname,
              purpose: uploaded.purpose,
            })
            .returning();
          savedMedia = inserted[0];

          if (uploaded.purpose === "avatar" && ownerUserId && uploaded.contentType.startsWith("image/")) {
            await db
              .update(users)
              .set({ photoUrl: uploaded.url, updatedAt: new Date() })
              .where(eq(users.id, ownerUserId));
          }
        }
      }

      res.json({
        url: uploaded.url,
        pathname: uploaded.pathname,
        sizeBytes: uploaded.sizeBytes,
        purpose: uploaded.purpose,
        media: savedMedia,
      });
    } catch (error: any) {
      console.error("Blob upload failed:", error);
      res.status(400).json({ error: "Faylni yuklab bo'lmadi. Format va hajmni (maks. 8 MB) tekshiring." });
    }
  });

  // List strictly the authenticated user's own uploaded media files
  app.get("/api/blob/list", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady || !req.auth?.userId || req.auth.userId <= 0) {
        return res.json({ files: [] });
      }
      const db = getDb();
      const files = await db
        .select()
        .from(mediaFiles)
        .where(and(eq(mediaFiles.userId, req.auth.userId), eq(mediaFiles.deletedByUser, false)))
        .orderBy(desc(mediaFiles.createdAt))
        .limit(30);
      res.json({ files });
    } catch (error) {
      console.error("Blob list error:", error);
      res.status(500).json({ error: "Fayllar ro'yxatini olib bo'lmadi." });
    }
  });

  // Delete an uploaded file owned by the authenticated user
  app.delete("/api/blob/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const mediaId = Number(req.params.id);
      const userId = req.auth!.userId;
      if (!Number.isInteger(mediaId) || mediaId <= 0 || !userId || userId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz fayl ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const rows = await db
        .select()
        .from(mediaFiles)
        .where(
          and(
            eq(mediaFiles.id, mediaId),
            eq(mediaFiles.userId, userId),
            eq(mediaFiles.deletedByUser, false)
          )
        )
        .limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "Fayl topilmadi yoki sizga tegishli emas." });
      }
      const row = rows[0];

      // Preserve attachment for Admin & Partner Restaurant if referenced inside an existing order or submitted quote
      const [userOrders, userCakes] = await Promise.all([
        db
          .select({ id: orders.id, itemsJson: orders.itemsJson, attachmentsJson: orders.attachmentsJson })
          .from(orders)
          .where(eq(orders.userId, userId)),
        db
          .select({
            id: aiCakes.id,
            quoteStatus: aiCakes.quoteStatus,
            imageUrl: aiCakes.imageUrl,
            referenceImageUrl: aiCakes.referenceImageUrl,
          })
          .from(aiCakes)
          .where(eq(aiCakes.userId, userId)),
      ]);

      const usedInOrder = userOrders.some((o) => {
        const items = Array.isArray(o.itemsJson) ? o.itemsJson : [];
        const atts = Array.isArray(o.attachmentsJson) ? o.attachmentsJson : [];
        return (
          items.some((it) => it.image === row.blobUrl) ||
          atts.some((a) => a.url === row.blobUrl || a.mediaId === row.id)
        );
      });
      const usedInSubmittedQuote = userCakes.some(
        (c) =>
          ["pending_quote", "quoted", "ordered"].includes(c.quoteStatus) &&
          (c.imageUrl === row.blobUrl || c.referenceImageUrl === row.blobUrl)
      );

      if (usedInOrder || usedInSubmittedQuote) {
        await db
          .update(mediaFiles)
          .set({ deletedByUser: true })
          .where(eq(mediaFiles.id, row.id));
      } else {
        await deleteBlobByUrl(row.blobUrl);
        await db.delete(mediaFiles).where(eq(mediaFiles.id, row.id));
        await db
          .update(aiCakes)
          .set({ referenceImageUrl: null })
          .where(and(eq(aiCakes.userId, userId), eq(aiCakes.referenceImageUrl, row.blobUrl)));
      }

      // Clear profile avatar if user deleted their avatar photo
      await db
        .update(users)
        .set({ photoUrl: null, updatedAt: new Date() })
        .where(and(eq(users.id, userId), eq(users.photoUrl, row.blobUrl)));

      res.json({ deleted: true, preservedForOrder: usedInOrder || usedInSubmittedQuote });
    } catch (error) {
      console.error("User blob delete error:", error);
      res.status(500).json({ error: "Faylni o'chirib bo'lmadi." });
    }
  });

  // Toggle favorite in Neon
  app.post("/api/favorites/toggle", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const productId = Number(req.body?.productId);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const existing = await db
        .select()
        .from(favorites)
        .where(and(eq(favorites.userId, userId), eq(favorites.productId, productId)))
        .limit(1);

      if (existing.length > 0) {
        await db.delete(favorites).where(eq(favorites.id, existing[0].id));
        return res.json({ favorited: false });
      }

      const prodExists = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, productId), eq(products.isActive, true)))
        .limit(1);
      if (!prodExists.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi yoki faol emas." });
      }

      const occasionTag =
        typeof req.body?.occasionTag === "string" && req.body.occasionTag.trim()
          ? req.body.occasionTag.trim().slice(0, 40)
          : "Tantana";

      await db.insert(favorites).values({ userId, productId, occasionTag });
      res.json({ favorited: true, occasionTag });
    } catch (error) {
      console.error("Favorite toggle error:", error);
      res.status(500).json({ error: "Sevimlilarni yangilab bo'lmadi." });
    }
  });

  // Update occasion tag on a favorite in Neon
  app.patch("/api/favorites/occasion", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const productId = Number(req.body?.productId);
      const occasionTag = String(req.body?.occasionTag || "Tantana").trim().slice(0, 40);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const updatedFav = await db
        .update(favorites)
        .set({ occasionTag })
        .where(and(eq(favorites.userId, userId), eq(favorites.productId, productId)))
        .returning({ id: favorites.id });

      if (!updatedFav.length) {
        return res.status(404).json({ error: "Sevimli mahsulot topilmadi." });
      }

      res.json({ ok: true, occasionTag });
    } catch (error) {
      console.error("Favorite occasion error:", error);
      res.status(500).json({ error: "Sababni saqlab bo'lmadi." });
    }
  });

  // Add item to Neon cart (strict live server-side pricing & stock validation from DB)
  app.post("/api/cart/add", requireAuth, cartLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const productId = req.body?.productId ? Number(req.body.productId) : null;
      const aiCakeId = req.body?.aiCakeId ? Number(req.body.aiCakeId) : null;
      const reorderOrderId = req.body?.reorderOrderId ? Number(req.body.reorderOrderId) : null;
      const requestedName =
        typeof req.body?.customTitle === "string"
          ? req.body.customTitle.trim().slice(0, 120)
          : null;
      const rawQty = Number(req.body?.quantity);
      const requestedQty = Number.isFinite(rawQty)
        ? Math.max(1, Math.min(20, Math.floor(rawQty)))
        : 1;

      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      let resolvedPrice = 0;
      let resolvedTitle: string | null = null;
      let resolvedImage: string | null = null;
      let resolvedProductId: number | null = null;
      let resolvedAiCakeId: number | null = null;
      let availableStock = 50;

      if (productId && Number.isInteger(productId) && productId > 0) {
        const prodRows = await db
          .select()
          .from(products)
          .where(and(eq(products.id, productId), eq(products.isActive, true)))
          .limit(1);
        if (!prodRows.length) {
          return res.status(404).json({ error: "Mahsulot topilmadi yoki sotuvda emas." });
        }
        if (Number(prodRows[0].stock) <= 0) {
          return res.status(409).json({ error: `"${prodRows[0].name}" hozir omborda tugagan.` });
        }
        resolvedProductId = prodRows[0].id;
        resolvedPrice = Number(prodRows[0].price);
        resolvedTitle = prodRows[0].name;
        resolvedImage = prodRows[0].imageUrl;
        availableStock = Number(prodRows[0].stock);
      } else if (aiCakeId && Number.isInteger(aiCakeId) && aiCakeId > 0) {
        const cakeRows = await db
          .select()
          .from(aiCakes)
          .where(eq(aiCakes.id, aiCakeId))
          .limit(1);
        if (!cakeRows.length) {
          return res.status(404).json({ error: "AI tort dizayni topilmadi." });
        }
        const cake = cakeRows[0];
        if (!cake.userId || cake.userId !== userId) {
          return res.status(403).json({ error: "Ushbu AI tort dizayniga ruxsat yo'q." });
        }
        if (cake.deletedByUser) {
          return res.status(400).json({ error: "O'chirilgan AI tortni savatchaga qo'shib bo'lmaydi." });
        }
        if (cake.quoteStatus !== "quoted" || !cake.ownerQuotedPrice || Number(cake.ownerQuotedPrice) < 50000) {
          return res.status(400).json({
            error:
              "AI tortga hali restoran egasi yakuniy narx qo'ymagan. Avval restoranga ariza yuborib narx tasdiqlanishini kuting.",
          });
        }
        resolvedAiCakeId = cake.id;
        resolvedPrice = Number(cake.ownerQuotedPrice);
        resolvedTitle = `AI Tort (Tasdiqlangan): ${cake.flavor} (${cake.size})`;
        resolvedImage = cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg";
        availableStock = 20;
      } else if (reorderOrderId && Number.isInteger(reorderOrderId) && reorderOrderId > 0 && requestedName) {
        const ordRows = await db
          .select()
          .from(orders)
          .where(and(eq(orders.id, reorderOrderId), eq(orders.userId, userId)))
          .limit(1);
        if (!ordRows.length) {
          return res.status(404).json({ error: "Buyurtma topilmadi." });
        }
        const matchItem = (ordRows[0].itemsJson || []).find((it) => it.name === requestedName);
        if (!matchItem) {
          return res.status(400).json({ error: "Buyurtmada bunday mahsulot topilmadi." });
        }

        // Never trust historical order price snapshots blindly; always re-resolve live catalog product price
        let liveProd: typeof products.$inferSelect | undefined;
        if (matchItem.productId && Number.isInteger(matchItem.productId)) {
          const rows = await db
            .select()
            .from(products)
            .where(and(eq(products.id, matchItem.productId), eq(products.isActive, true)))
            .limit(1);
          liveProd = rows[0];
        }
        if (!liveProd) {
          const activeProds = await db.select().from(products).where(eq(products.isActive, true));
          liveProd = activeProds.find(
            (p) => p.name.trim().toLowerCase() === matchItem.name.trim().toLowerCase()
          );
        }

        if (!liveProd) {
          return res.status(400).json({
            error: `"${matchItem.name}" hozir katalogda sotuvda emas (narxi yangilangan yoki o'chirilgan).`,
          });
        }
        if (Number(liveProd.stock) <= 0) {
          return res.status(409).json({ error: `"${liveProd.name}" hozir omborda tugagan.` });
        }

        resolvedProductId = liveProd.id;
        resolvedPrice = Number(liveProd.price);
        resolvedTitle = liveProd.name;
        resolvedImage = liveProd.imageUrl;
        availableStock = Number(liveProd.stock);
      } else {
        return res.status(400).json({ error: "Mahsulot narxini serverda tasdiqlab bo'lmadi." });
      }

      if (!Number.isInteger(resolvedPrice) || resolvedPrice < 1000 || resolvedPrice > MAX_MONEY_UZS) {
        return res.status(400).json({ error: "Mahsulot narxi noto'g'ri." });
      }

      if (resolvedProductId) {
        const existing = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.productId, resolvedProductId)))
          .limit(1);

        if (existing.length > 0) {
          const nextQty = Math.min(50, availableStock, existing[0].quantity + requestedQty);
          const updated = await db
            .update(cartItems)
            .set({ quantity: nextQty, unitPrice: resolvedPrice })
            .where(eq(cartItems.id, existing[0].id))
            .returning();
          return res.json({ item: updated[0] });
        }
      } else if (resolvedAiCakeId) {
        const existingAi = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.aiCakeId, resolvedAiCakeId)))
          .limit(1);

        if (existingAi.length > 0) {
          const updated = await db
            .update(cartItems)
            .set({ quantity: Math.min(20, existingAi[0].quantity + requestedQty), unitPrice: resolvedPrice })
            .where(eq(cartItems.id, existingAi[0].id))
            .returning();
          return res.json({ item: updated[0] });
        }
      }

      const initialQty = resolvedProductId
        ? Math.min(50, availableStock, requestedQty)
        : Math.min(20, requestedQty);
      const inserted = await db
        .insert(cartItems)
        .values({
          userId,
          productId: resolvedProductId,
          aiCakeId: resolvedAiCakeId,
          customTitle: resolvedTitle,
          imageUrl: resolvedImage,
          unitPrice: resolvedPrice,
          quantity: initialQty,
        })
        .returning();
      res.json({ item: inserted[0] });
    } catch (error) {
      console.error("Cart add error:", error);
      res.status(500).json({ error: "Savatchaga qo'shib bo'lmadi." });
    }
  });

  // Update or remove item in Neon cart
  app.post("/api/cart/update", requireAuth, cartLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const productId = req.body?.productId ? Number(req.body.productId) : null;
      const customTitle =
        typeof req.body?.customTitle === "string"
          ? req.body.customTitle.trim().slice(0, 120)
          : null;
      const quantity = Number(req.body?.quantity ?? 0);

      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const condition = productId
        ? and(eq(cartItems.userId, userId), eq(cartItems.productId, productId))
        : customTitle
        ? and(eq(cartItems.userId, userId), eq(cartItems.customTitle, customTitle))
        : null;

      if (!condition) {
        return res.status(400).json({ error: "Mahsulot ko'rsatilmagan." });
      }

      if (!Number.isFinite(quantity) || quantity <= 0) {
        await db.delete(cartItems).where(condition);
        return res.json({ removed: true });
      }

      let maxAllowedQty = 20;
      if (productId && Number.isInteger(productId) && productId > 0) {
        const prodRows = await db
          .select({ stock: products.stock, isActive: products.isActive })
          .from(products)
          .where(eq(products.id, productId))
          .limit(1);
        if (!prodRows.length || !prodRows[0].isActive) {
          await db.delete(cartItems).where(condition);
          return res.json({ removed: true });
        }
        maxAllowedQty = Math.max(1, Math.min(50, Number(prodRows[0].stock || 1)));
      }

      const clampedQty = Math.min(maxAllowedQty, Math.floor(quantity));
      const updated = await db
        .update(cartItems)
        .set({ quantity: clampedQty })
        .where(condition)
        .returning();

      if (!updated.length) {
        return res.status(404).json({ error: "Savatchada bunday mahsulot topilmadi." });
      }

      res.json({ item: updated[0] });
    } catch (error) {
      console.error("Cart update error:", error);
      res.status(500).json({ error: "Savatchani yangilab bo'lmadi." });
    }
  });

  // Server-authoritative Checkout Pricing Preview (all promo rules & fees live exclusively on server)
  app.post("/api/checkout/preview", requireAuth, cartLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await computeCheckoutPreviewForUser({
        userId: req.auth!.userId,
        items: Array.isArray(req.body?.items) ? req.body.items : [],
        deliverySpeed: req.body?.deliverySpeed,
        useBonus: Boolean(req.body?.useBonus),
        promoCode: typeof req.body?.promoCode === "string" ? req.body.promoCode : null,
        promoToken: typeof req.body?.promoToken === "string" ? req.body.promoToken : null,
        birthdayExtras: Array.isArray(req.body?.birthdayExtras) ? req.body.birthdayExtras : [],
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ error: result.error });
      }
      res.json(result.preview);
    } catch (error) {
      console.error("Checkout preview error:", error);
      res.status(500).json({ error: "Buyurtma hisob-kitobini tayyorlab bo'lmadi." });
    }
  });

  // Reverse-geocode GPS coordinates via server (Google Geocoding -> Nominatim -> district fallback)
  const reverseGeoLimiter = createRateLimiter({
    name: "location_reverse",
    windowMs: 60 * 1000,
    maxRequests: 60,
    message: "Juda ko‘p joylashuv so‘rovi. Biroz kuting.",
  });
  app.get("/api/location/reverse", reverseGeoLimiter, async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng ?? req.query.lon);
      if (!isValidLatLng(lat, lng)) {
        res.status(400).json({ error: "Noto‘g‘ri GPS koordinatalari." });
        return;
      }
      const geo = await reverseGeocodeUzbekCoords(lat, lng);
      res.json({
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        formattedAddress: geo.formattedAddress,
        district: geo.district,
        source: geo.source,
      });
    } catch (error) {
      console.error("Reverse geocode error:", error);
      res.status(502).json({ error: "Joylashuv manzilini aniqlab bo‘lmadi." });
    }
  });

  // Create Order in Neon + Strict Server-Side Pricing + Atomic Bonus/Promo + Update Inventory + Notify Telegram
  app.post("/api/orders", requireAuth, checkoutLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await createAuthoritativeOrderForUser({
        userId: req.auth!.userId,
        items: Array.isArray(req.body?.items) ? req.body.items : [],
        deliverySpeed: req.body?.deliverySpeed,
        scheduledDeliveryAt:
          typeof req.body?.scheduledDeliveryAt === "string" ? req.body.scheduledDeliveryAt : null,
        scheduledDate: typeof req.body?.scheduledDate === "string" ? req.body.scheduledDate : null,
        scheduledTimeSlot:
          typeof req.body?.scheduledTimeSlot === "string" ? req.body.scheduledTimeSlot : null,
        useBonus: Boolean(req.body?.useBonus),
        promoCode: typeof req.body?.promoCode === "string" ? req.body.promoCode : null,
        promoToken: typeof req.body?.promoToken === "string" ? req.body.promoToken : null,
        deliveryAddress:
          typeof req.body?.deliveryAddress === "string" ? req.body.deliveryAddress : null,
        deliveryLatitude: isValidLatLng(req.body?.deliveryLatitude, req.body?.deliveryLongitude)
          ? Number(req.body.deliveryLatitude)
          : null,
        deliveryLongitude: isValidLatLng(req.body?.deliveryLatitude, req.body?.deliveryLongitude)
          ? Number(req.body.deliveryLongitude)
          : null,
        phone: typeof req.body?.phone === "string" ? req.body.phone : null,
        paymentMethod:
          typeof req.body?.paymentMethod === "string" ? req.body.paymentMethod : null,
        customerNote:
          typeof req.body?.customerNote === "string" ? req.body.customerNote : null,
        cakeInscription:
          typeof req.body?.cakeInscription === "string" ? req.body.cakeInscription : null,
        birthdayExtras: Array.isArray(req.body?.birthdayExtras) ? req.body.birthdayExtras : [],
        attachmentMediaIds: Array.isArray(req.body?.attachmentMediaIds)
          ? req.body.attachmentMediaIds
          : [],
        attachmentUrls: Array.isArray(req.body?.attachmentUrls) ? req.body.attachmentUrls : [],
        notifyTelegram: true,
        publicOrigin: getOriginFromReq(req),
      });

      const safeOrderForCustomer = result.order
        ? (({ adminNote: _adminNote, attachmentsJson: _atts, ...safe }) => safe)(result.order as any)
        : null;

      res.json({
        order: safeOrderForCustomer,
        orderSaved: Boolean(result.orderSaved),
        requiresPaymentRedirect: Boolean(result.requiresPaymentRedirect),
        pendingOrder: result.pendingSession || null,
        bonusCoins: result.bonusCoins,
        pickupBonusAwarded: result.pickupBonusAwarded,
        earnedCashback: result.earnedCashback,
        rewardsPendingPayment: result.rewardsPendingPayment,
        payUrl: result.payUrl,
        tolovgoConfigured: result.tolovgoConfigured,
        paymentError: result.paymentError,
      });
    } catch (error: any) {
      console.error("Create order error:", error);
      const status = Number(error?.statusCode || 500);
      res
        .status(status)
        .json({ error: error?.message || "Buyurtma yaratishda xatolik yuz berdi." });
    }
  });

  // TolovGo Strict CORS Preflight for Callback & Webhook
  const handleTolovGoWebhookOptions = async (req: express.Request, res: express.Response) => {
    const cfg = await getTolovGoRuntimeConfig();
    const matchedOrigin = setTolovGoCorsHeaders(req, res, cfg.webhookDomain);
    if (!matchedOrigin) {
      return res.status(403).end();
    }
    return res.status(204).end();
  };

  // TolovGo Hybrid-Verified Callback & Webhook (GET or POST from pay.tolovgo.uz / configured domain)
  const handleTolovGoCallback = async (req: express.Request, res: express.Response) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ ok: false, error: "Database unavailable" });
      }
      const db = getDb();
      const cfg = await getTolovGoRuntimeConfig();
      const sec = await verifyTolovGoWebhookSecurity(req, res, cfg);
      if (!sec.ok) {
        await db
          .insert(auditLogs)
          .values({
            actor: "Security",
            action: "tolovgo_webhook_blocked",
            entityType: "payments",
            entityId: "tolovgo",
            details: `${sec.reason} (origin=${req.get("origin") || "-"}, referer=${req.get("referer") || "-"})`,
          })
          .catch(() => {});
        return res.status(sec.status).json({ ok: false, error: sec.reason });
      }

      const rawNote = typeof req.body?.note === "string" ? req.body.note : "";
      const noteOrderMatch = rawNote.match(/#SW-\d{6}/i);
      const rawOrderNum =
        typeof req.query?.order === "string"
          ? req.query.order.trim()
          : typeof req.body?.order === "string"
          ? req.body.order.trim()
          : typeof req.body?.order_number === "string"
          ? req.body.order_number.trim()
          : noteOrderMatch
          ? noteOrderMatch[0]
          : "";
      const rawTolovgoId =
        typeof req.query?.order_id === "string"
          ? req.query.order_id.trim()
          : req.body?.order_id != null
          ? String(req.body.order_id).trim()
          : req.body?.id != null
          ? String(req.body.id).trim()
          : "";

      const result = await verifyAndFinalizeTolovGoPayment({
        orderNumber: rawOrderNum || null,
        tolovgoOrderId: rawTolovgoId || null,
        verificationSource: sec.mode,
        publicOrigin: getOriginFromReq(req),
      });

      if (!result.ok) {
        return res.status(result.statusCode).json({
          ok: false,
          paid: result.paid,
          saved: result.saved,
          error: result.error || "To'lovni tasdiqlab bo'lmadi.",
        });
      }

      return res.json({
        ok: true,
        paid: result.paid,
        saved: result.saved,
        status: result.paymentStatus,
        orderNumber: result.orderNumber,
        verificationMode: sec.mode,
      });
    } catch (error) {
      console.error("TolovGo callback error:", error);
      return res.status(500).json({ ok: false, error: "Callback tekshiruv xatosi." });
    }
  };
  app.options("/api/payments/tolovgo/callback", handleTolovGoWebhookOptions);
  app.get("/api/payments/tolovgo/callback", paymentLimiter, handleTolovGoCallback);
  app.post("/api/payments/tolovgo/callback", paymentLimiter, handleTolovGoCallback);
  app.options("/api/payments/tolovgo/webhook", handleTolovGoWebhookOptions);
  app.get("/api/payments/tolovgo/webhook", paymentLimiter, handleTolovGoCallback);
  app.post("/api/payments/tolovgo/webhook", paymentLimiter, handleTolovGoCallback);

  // Authenticated on-demand TolovGo pay link creation for existing unpaid order
  app.post("/api/payments/tolovgo/create", requireAuth, paymentLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const orderRef = req.body?.orderNumber ?? req.body?.orderId ?? "";
      const result = await createOrRefreshTolovGoLinkForOrder({
        orderIdOrNumber: orderRef,
        userId: req.auth!.userId,
        publicOrigin: getOriginFromReq(req),
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({
          error: result.error,
          tolovgoConfigured: Boolean(result.tolovgoConfigured),
        });
      }
      res.json(result);
    } catch (error) {
      console.error("TolovGo create link error:", error);
      res.status(500).json({ error: "TolovGo to'lov havolasini yaratib bo'lmadi." });
    }
  });

  // Authenticated client-facing check for TolovGo payment status (commits paid session to orders atomically)
  app.get("/api/payments/tolovgo/status/:orderNumber", requireAuth, paymentLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const rawParam = decodeURIComponent(String(req.params.orderNumber || "")).trim();
      const result = await verifyAndFinalizeTolovGoPayment({
        orderNumber: rawParam,
        userId: req.auth!.userId,
        verificationSource: "browser_return_poll",
        publicOrigin: getOriginFromReq(req),
      });

      if (!result.ok && result.statusCode === 404) {
        return res.status(404).json({ error: result.error || "Buyurtma topilmadi." });
      }
      if (!result.ok && result.statusCode >= 400) {
        return res.status(result.statusCode).json({
          ok: false,
          paid: result.paid,
          saved: result.saved,
          orderNumber: result.orderNumber,
          paymentStatus: result.paymentStatus,
          payUrl: result.payUrl || null,
          tolovgoConfigured: result.tolovgoConfigured,
          bonusCoins: result.bonusCoins,
          error: result.error || "To'lov holatini tekshirib bo'lmadi.",
        });
      }

      const safeOrder = result.order
        ? (({ adminNote: _adminNote, attachmentsJson: _atts, ...safe }) => safe)(result.order as any)
        : null;

      res.json({
        ok: true,
        paid: result.paid,
        saved: result.saved,
        orderNumber: result.orderNumber,
        paymentStatus: result.paymentStatus,
        payUrl: result.payUrl || null,
        tolovgoConfigured: result.tolovgoConfigured,
        bonusCoins: result.bonusCoins,
        order: safeOrder,
      });
    } catch (error) {
      console.error("TolovGo status check error:", error);
      res.status(500).json({ error: "To'lov holatini tekshirib bo'lmadi." });
    }
  });

  // Update Profile in Neon (all profile fields persisted)
  app.patch("/api/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
        const forbiddenAlways = [
          "role",
          "isMasterAdmin",
          "isBlocked",
          "bonusCoins",
          "balance",
          "welcomeBonusClaimed",
          "staffUsername",
          "staffPasswordHash",
          "totpSecret",
          "isTotpEnabled",
          "notes",
          "telegramId",
          "wentricId",
          "wentricCode",
        ];
        const attemptedFields = forbiddenAlways.filter((key) =>
          Object.prototype.hasOwnProperty.call(req.body, key)
        );
        if (
          Object.prototype.hasOwnProperty.call(req.body, "userId") &&
          Number(req.body.userId) !== userId
        ) {
          attemptedFields.push("userId");
        }
        if (
          Object.prototype.hasOwnProperty.call(req.body, "id") &&
          Number(req.body.id) !== userId
        ) {
          attemptedFields.push("id");
        }
        if (attemptedFields.length > 0) {
          void reportTamperingAttempt(req, {
            userId,
            targetEndpoint: "/api/profile",
            attemptedFields,
            reason: "Profil yangilash so'rovida taqiqlangan (huquq/balans/IDOR) maydonlar yuborildi",
          }).catch(() => {});
        }
      }

      const patchData: Record<string, unknown> = { updatedAt: new Date() };
      if (isValidLatLng(req.body?.latitude, req.body?.longitude)) {
        patchData.latitude = Number(req.body.latitude);
        patchData.longitude = Number(req.body.longitude);
        patchData.locationUpdatedAt = new Date();
      }
      if (typeof req.body?.address === "string") {
        const cleanAddr = req.body.address.trim().slice(0, 200);
        if (cleanAddr.length > 0) {
          patchData.address = cleanAddr;
          if (!isValidLatLng(req.body?.latitude, req.body?.longitude)) {
            const extracted = extractCoordsFromAddress(cleanAddr);
            if (extracted) {
              patchData.latitude = extracted.latitude;
              patchData.longitude = extracted.longitude;
              patchData.locationUpdatedAt = new Date();
            }
          }
        }
      }
      if (typeof req.body?.phone === "string") {
        const rawPhone = req.body.phone.trim().slice(0, 32);
        if (rawPhone) {
          const digitsCount = rawPhone.replace(/\D/g, "").length;
          if (digitsCount < 7 || digitsCount > 15) {
            return res.status(400).json({
              error: "Telefon raqami kamida 7 ta raqamdan iborat bo'lishi kerak (masalan: +998 90 123 45 67).",
            });
          }
          patchData.phone = rawPhone;
        } else {
          patchData.phone = null;
        }
      }
      if (typeof req.body?.firstName === "string") {
        const cleanName = req.body.firstName.trim().slice(0, 80);
        if (!cleanName) {
          return res.status(400).json({ error: "Ism bo'sh bo'lishi mumkin emas." });
        }
        patchData.firstName = cleanName;
      }
      if (typeof req.body?.birthDate === "string") {
        patchData.birthDate = req.body.birthDate.trim().slice(0, 40) || null;
      }
      if (typeof req.body?.favoriteFlavor === "string") {
        patchData.favoriteFlavor = req.body.favoriteFlavor.trim().slice(0, 100) || null;
      }
      if (typeof req.body?.preferredPayment === "string" && req.body.preferredPayment.trim()) {
        patchData.preferredPayment = normalizeOnlinePaymentMethod(req.body.preferredPayment);
      }
      if (typeof req.body?.notifyOrders === "boolean") {
        patchData.notifyOrders = req.body.notifyOrders;
      }
      if (typeof req.body?.notifyPromos === "boolean") {
        patchData.notifyPromos = req.body.notifyPromos;
      }
      if (typeof req.body?.onboardingCompleted === "boolean") {
        patchData.onboardingCompleted = req.body.onboardingCompleted;
      }

      if (Object.keys(patchData).length === 1) {
        const current = await db.select().from(users).where(eq(users.id, userId)).limit(1);
        if (!current.length) {
          return res.status(404).json({ error: "Foydalanuvchi profili topilmadi." });
        }
        return res.json({ user: sanitizeUser(current[0]) });
      }

      const updated = await db
        .update(users)
        .set(patchData)
        .where(eq(users.id, userId))
        .returning();

      if (!updated.length) {
        return res.status(404).json({ error: "Foydalanuvchi profili topilmadi." });
      }

      res.json({ user: sanitizeUser(updated[0]) });
    } catch (error) {
      console.error("Profile update error:", error);
      res.status(500).json({ error: "Profilni yangilab bo'lmadi." });
    }
  });

  // AI Cake Drafts CRUD (user-scoped saved studio drafts)
  app.get("/api/ai-cake-drafts", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(aiCakeDrafts)
        .where(eq(aiCakeDrafts.userId, req.auth!.userId))
        .orderBy(desc(aiCakeDrafts.updatedAt))
        .limit(20);
      res.json({ drafts: rows });
    } catch (error) {
      console.error("Load drafts error:", error);
      res.status(500).json({ error: "Qoralamalarni yuklab bo'lmadi." });
    }
  });

  app.post("/api/ai-cake-drafts", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;
      const rawId = Number(req.body?.id);
      const draftId = Number.isInteger(rawId) && rawId > 0 ? rawId : null;
      const stepIndex = Math.max(0, Math.min(3, Math.floor(Number(req.body?.stepIndex ?? 0) || 0)));
      const rawPayload = req.body?.payloadJson && typeof req.body.payloadJson === "object"
        ? req.body.payloadJson
        : {};
      const payload: AiCakeDraftPayload = {
        cakeCategory: String(rawPayload.cakeCategory || "Tortlar").slice(0, 40),
        cakeShape: String(rawPayload.cakeShape || "Dumaloq").slice(0, 30),
        cakeSizeMode: rawPayload.cakeSizeMode === "preset" ? "preset" : "custom",
        cakeHeightCm: Math.max(5, Math.min(22, Number(rawPayload.cakeHeightCm || 10))),
        cakeWidthCm: Math.max(16, Math.min(65, Number(rawPayload.cakeWidthCm || 30))),
        cakeSize: String(rawPayload.cakeSize || "1.5 kg").slice(0, 40),
        cakeFlavor: String(rawPayload.cakeFlavor || "Shokoladli").slice(0, 60),
        cakeFilling: String(rawPayload.cakeFilling || "Klassik biskvit va qaymoq").slice(0, 80),
        cakeTopping: String(rawPayload.cakeTopping || "Mevali va Oltin").slice(0, 80),
        cakeSweetness: String(rawPayload.cakeSweetness || "Me'yoriy").slice(0, 40),
        cakeOccasion: String(rawPayload.cakeOccasion || "Tug'ilgan kun").slice(0, 60),
        targetGender: normalizeTargetGender(rawPayload.targetGender),
        targetRecipient: normalizeSingleRecipient(rawPayload.targetRecipient),
        cakeInscription: String(rawPayload.cakeInscription || "").slice(0, 40),
        inscriptionColor: String(rawPayload.inscriptionColor || "Oq krem").slice(0, 40),
        birthdayExtras: Array.isArray(rawPayload.birthdayExtras)
          ? rawPayload.birthdayExtras.slice(0, 8).map((x: unknown) => String(x).slice(0, 32))
          : [],
        customCakePrompt: String(rawPayload.customCakePrompt || "").slice(0, 300),
        selectedAiModel:
          rawPayload.selectedAiModel === "black-forest-labs/FLUX.1-dev" ||
          rawPayload.selectedAiModel === "gpt-image-2.5-flare"
            ? rawPayload.selectedAiModel
            : "black-forest-labs/FLUX.1-schnell",
        customCakeImageUrl:
          typeof rawPayload.customCakeImageUrl === "string" &&
          rawPayload.customCakeImageUrl.startsWith("https://")
            ? rawPayload.customCakeImageUrl.slice(0, 500)
            : null,
      };
      const defaultTitle = `${payload.cakeOccasion} · ${payload.cakeFlavor}${
        payload.cakeSizeMode === "custom" ? ` (${payload.cakeHeightCm}×${payload.cakeWidthCm} sm)` : ` (${payload.cakeSize})`
      }`;
      const title = String(req.body?.title || defaultTitle).trim().slice(0, 100) || defaultTitle;

      if (draftId) {
        const updated = await db
          .update(aiCakeDrafts)
          .set({ title, stepIndex, payloadJson: payload, updatedAt: new Date() })
          .where(and(eq(aiCakeDrafts.id, draftId), eq(aiCakeDrafts.userId, userId)))
          .returning();
        if (updated.length > 0) {
          return res.json({ draft: updated[0] });
        }
      }

      const existingCount = await db
        .select({ id: aiCakeDrafts.id })
        .from(aiCakeDrafts)
        .where(eq(aiCakeDrafts.userId, userId))
        .orderBy(desc(aiCakeDrafts.updatedAt));
      if (existingCount.length >= 20) {
        const oldestIds = existingCount.slice(19).map((r) => r.id);
        for (const oldId of oldestIds) {
          await db.delete(aiCakeDrafts).where(and(eq(aiCakeDrafts.id, oldId), eq(aiCakeDrafts.userId, userId)));
        }
      }

      const inserted = await db
        .insert(aiCakeDrafts)
        .values({
          userId,
          title,
          stepIndex,
          payloadJson: payload,
        })
        .returning();

      res.json({ draft: inserted[0] });
    } catch (error) {
      console.error("Save AI cake draft error:", error);
      res.status(500).json({ error: "Qoralamani saqlab bo'lmadi." });
    }
  });

  app.delete("/api/ai-cake-drafts/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const draftId = Number(req.params.id);
      if (!Number.isInteger(draftId) || draftId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz qoralama ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const deleted = await db
        .delete(aiCakeDrafts)
        .where(and(eq(aiCakeDrafts.id, draftId), eq(aiCakeDrafts.userId, req.auth!.userId)))
        .returning({ id: aiCakeDrafts.id });
      if (!deleted.length) {
        return res.status(404).json({ error: "Qoralama topilmadi." });
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete draft error:", error);
      res.status(500).json({ error: "Qoralamani o'chirib bo'lmadi." });
    }
  });

  // Birthday Reminders CRUD (user's friends/family birthday reminders)
  app.get("/api/birthday-reminders", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(birthdayReminders)
        .where(eq(birthdayReminders.userId, req.auth!.userId))
        .orderBy(birthdayReminders.birthMonth, birthdayReminders.birthDay)
        .limit(50);
      res.json({ reminders: rows });
    } catch (error) {
      console.error("Load birthday reminders error:", error);
      res.status(500).json({ error: "Tug'ilgan kun eslatmalarini yuklab bo'lmadi." });
    }
  });

  app.post("/api/birthday-reminders", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;
      const friendName = String(req.body?.friendName || "").trim().slice(0, 60);
      if (friendName.length < 2) {
        return res.status(400).json({ error: "Do'stingiz yoki yaqiningiz ismini kiriting." });
      }
      const relation = String(req.body?.relation || "Do'st").trim().slice(0, 30) || "Do'st";
      const rawDate = String(req.body?.birthDate || "").trim();
      const fullMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
      const shortMatch = /^(\d{2})-(\d{2})$/.exec(rawDate);
      let birthMonth = 0;
      let birthDay = 0;
      if (fullMatch) {
        birthMonth = Number(fullMatch[2]);
        birthDay = Number(fullMatch[3]);
      } else if (shortMatch) {
        birthMonth = Number(shortMatch[1]);
        birthDay = Number(shortMatch[2]);
      } else {
        const m = Number(req.body?.birthMonth);
        const d = Number(req.body?.birthDay);
        birthMonth = Number.isInteger(m) ? m : 0;
        birthDay = Number.isInteger(d) ? d : 0;
      }
      if (birthMonth < 1 || birthMonth > 12 || birthDay < 1 || birthDay > 31) {
        return res.status(400).json({ error: "To'g'ri tug'ilgan kun sanasini tanlang." });
      }
      const normalizedDate = fullMatch
        ? rawDate
        : `${String(birthMonth).padStart(2, "0")}-${String(birthDay).padStart(2, "0")}`;

      const rawNotify = Number(req.body?.notifyDaysBefore ?? 3);
      const notifyDaysBefore = [0, 1, 3, 7].includes(rawNotify) ? rawNotify : 3;
      const notes =
        typeof req.body?.notes === "string" && req.body.notes.trim()
          ? req.body.notes.trim().slice(0, 120)
          : null;

      const existing = await db
        .select({ id: birthdayReminders.id })
        .from(birthdayReminders)
        .where(eq(birthdayReminders.userId, userId));
      if (existing.length >= 50) {
        return res.status(400).json({ error: "Maksimal 50 ta eslatma saqlash mumkin." });
      }

      const inserted = await db
        .insert(birthdayReminders)
        .values({
          userId,
          friendName,
          relation,
          birthDate: normalizedDate,
          birthMonth,
          birthDay,
          notifyDaysBefore,
          notes,
        })
        .returning();

      res.json({ reminder: inserted[0] });
    } catch (error) {
      console.error("Create birthday reminder error:", error);
      res.status(500).json({ error: "Tug'ilgan kun eslatmasini saqlab bo'lmadi." });
    }
  });

  app.delete("/api/birthday-reminders/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const reminderId = Number(req.params.id);
      if (!Number.isInteger(reminderId) || reminderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz eslatma ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const deleted = await db
        .delete(birthdayReminders)
        .where(and(eq(birthdayReminders.id, reminderId), eq(birthdayReminders.userId, req.auth!.userId)))
        .returning({ id: birthdayReminders.id });
      if (!deleted.length) {
        return res.status(404).json({ error: "Eslatma topilmadi." });
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete birthday reminder error:", error);
      res.status(500).json({ error: "Eslatmani o'chirib bo'lmadi." });
    }
  });

  // Apply Banner Promotion server-side without revealing promo codes to client
  app.post("/api/banners/:id/apply", requireAuth, promoLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const bannerId = Number(req.params.id);
      if (!Number.isInteger(bannerId) || bannerId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz aksiya ID." });
      }
      const result = await applyBannerPromoForUser({
        userId: req.auth!.userId,
        bannerId,
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ error: result.error });
      }
      res.json({
        user: sanitizeUser(result.user),
        promoApplied: result.promoApplied,
        addedBonus: result.addedBonus,
        message: result.message,
      });
    } catch (error) {
      console.error("Banner promo apply error:", error);
      res.status(500).json({ error: "Aksiya taklifini faollashtirib bo'lmadi." });
    }
  });

  // Redeem Promo Code against real Neon promo_codes table (atomic duplicate-safe & rate-limited, no promo rules leaked)
  app.post("/api/profile/promo", requireAuth, promoLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await redeemPromoCodeForUser({
        userId: req.auth!.userId,
        rawCode: req.body?.code,
        sourceLabel: "web",
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ error: result.error });
      }
      res.json({
        user: sanitizeUser(result.user),
        promoApplied: result.promoApplied,
        addedBonus: result.addedBonus,
        message: result.message,
      });
    } catch (error) {
      console.error("Promo redeem error:", error);
      res.status(500).json({ error: "Promokodni faollashtirib bo'lmadi." });
    }
  });

  // Real Non-Gemini AI Cake Image Generation + Vercel Blob + Neon (strictly owned by authenticated user)
  app.post("/api/ai-cakes/generate", requireAuth, aiGenLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const ownerUserId = req.auth!.userId;
      if (!ownerUserId || ownerUserId <= 0) {
        return res.status(401).json({ error: "AI tort yaratish uchun tizimga kiring." });
      }
      const rawRefUrl =
        typeof req.body?.referenceImageUrl === "string" &&
        req.body.referenceImageUrl.trim().startsWith("https://")
          ? req.body.referenceImageUrl.trim().slice(0, 600)
          : null;

      const result = await generateAiCakeAndSave({
        flavor: String(req.body?.flavor || "Shokoladli"),
        size: String(req.body?.size || "1.5 kg"),
        topping: String(req.body?.topping || "Mevali va Oltin"),
        occasion: String(req.body?.occasion || "Bayramona tantana"),
        cakeCategory: typeof req.body?.cakeCategory === "string" ? req.body.cakeCategory : "Tortlar",
        targetGender: typeof req.body?.targetGender === "string" ? req.body.targetGender : undefined,
        targetRecipient:
          typeof req.body?.targetRecipient === "string" ? req.body.targetRecipient : undefined,
        heightCm: req.body?.heightCm ? Number(req.body.heightCm) : null,
        widthCm: req.body?.widthCm ? Number(req.body.widthCm) : null,
        cakeShape: typeof req.body?.cakeShape === "string" ? req.body.cakeShape : null,
        filling: typeof req.body?.filling === "string" ? req.body.filling : null,
        sweetnessLevel: typeof req.body?.sweetnessLevel === "string" ? req.body.sweetnessLevel : null,
        customPrompt: String(req.body?.prompt || ""),
        inscriptionText:
          typeof req.body?.inscriptionText === "string" ? req.body.inscriptionText : "",
        inscriptionColor:
          typeof req.body?.inscriptionColor === "string" ? req.body.inscriptionColor : null,
        birthdayExtras: Array.isArray(req.body?.birthdayExtras) ? req.body.birthdayExtras : [],
        model: typeof req.body?.model === "string" ? req.body.model : undefined,
        userId: ownerUserId,
        referenceImageUrl: rawRefUrl,
        preferredRestaurantId: req.body?.preferredRestaurantId ? Number(req.body.preferredRestaurantId) : null,
      });

      res.json({
        cake: result.cake,
        matchedRestaurant: result.matchedRestaurant,
        imageUrl: result.imageUrl,
        modelUsed: result.modelUsed,
        providerUsed: result.providerUsed,
        storedInBlob: result.storedInBlob,
      });
    } catch (error: any) {
      if (error instanceof ImageProviderMissingError) {
        return res.status(400).json({
          errorCode: error.code,
          error: "AI rasm yaratish xizmati hozircha sozlanmagan. Keyinroq qayta urinib ko'ring.",
        });
      }
      if (error instanceof InvalidCakePromptError) {
        return res.status(400).json({
          errorCode: error.code,
          error: error.message,
        });
      }
      console.error("AI cake image generation error:", error);
      res.status(500).json({
        error: "AI tort rasmini yaratishda xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring.",
      });
    }
  });

  // Delete an AI cake created by the authenticated user
  app.delete("/api/ai-cakes/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cakeId = Number(req.params.id);
      const userId = req.auth!.userId;
      if (!Number.isInteger(cakeId) || cakeId <= 0 || !userId || userId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz AI tort ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const rows = await db
        .select()
        .from(aiCakes)
        .where(
          and(
            eq(aiCakes.id, cakeId),
            eq(aiCakes.userId, userId),
            eq(aiCakes.deletedByUser, false)
          )
        )
        .limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "AI tort topilmadi yoki sizga tegishli emas." });
      }
      const cake = rows[0];

      await db
        .delete(cartItems)
        .where(and(eq(cartItems.userId, userId), eq(cartItems.aiCakeId, cakeId)));

      const userOrders = await db
        .select({ id: orders.id, itemsJson: orders.itemsJson, attachmentsJson: orders.attachmentsJson })
        .from(orders)
        .where(eq(orders.userId, userId));
      const usedInOrder =
        cake.quoteStatus === "ordered" ||
        (cake.imageUrl
          ? userOrders.some((o) => {
              const items = Array.isArray(o.itemsJson) ? o.itemsJson : [];
              const atts = Array.isArray(o.attachmentsJson) ? o.attachmentsJson : [];
              return (
                items.some((it) => it.image === cake.imageUrl) ||
                atts.some((a) => a.url === cake.imageUrl)
              );
            })
          : false);

      if (usedInOrder) {
        await db
          .update(aiCakes)
          .set({ deletedByUser: true })
          .where(eq(aiCakes.id, cakeId));
        if (cake.imageUrl) {
          await db
            .update(mediaFiles)
            .set({ deletedByUser: true })
            .where(and(eq(mediaFiles.userId, userId), eq(mediaFiles.blobUrl, cake.imageUrl)));
        }
      } else {
        await db.delete(aiCakes).where(eq(aiCakes.id, cakeId));
        if (cake.imageUrl && cake.imageUrl.startsWith("https://")) {
          const mediaRows = await db
            .select()
            .from(mediaFiles)
            .where(and(eq(mediaFiles.userId, userId), eq(mediaFiles.blobUrl, cake.imageUrl)))
            .limit(1);
          if (mediaRows.length > 0) {
            await db.delete(mediaFiles).where(eq(mediaFiles.id, mediaRows[0].id));
          }
          await deleteBlobByUrl(cake.imageUrl);
        }
      }

      res.json({ deleted: true, preservedForOrder: usedInOrder });
    } catch (error) {
      console.error("Delete AI cake error:", error);
      res.status(500).json({ error: "AI tortni o'chirib bo'lmadi." });
    }
  });

  // Submit AI Cake as an Application (Ariza) to the AI-matched or user-selected Restaurant Owner
  app.post("/api/ai-cakes/:id/submit-quote", requireAuth, quoteSubmitLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const cakeId = Number(req.params.id);
      if (!Number.isInteger(cakeId) || cakeId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz AI tort ID." });
      }
      const result = await submitAiCakeQuoteApplication({
        cakeId,
        userId: req.auth!.userId,
        restaurantId: req.body?.restaurantId ? Number(req.body.restaurantId) : null,
        note: typeof req.body?.note === "string" ? req.body.note : null,
        publicOrigin: getOriginFromReq(req),
      });

      res.json(result);
    } catch (error: any) {
      console.error("Submit AI cake quote error:", error);
      const status = Number(error?.statusCode || 500);
      res.status(status).json({ error: error?.message || "Restoranga ariza yuborib bo'lmadi." });
    }
  });

  // Ready-made Cake Customization & Delivery Request ("Tayyor tortni tahrirlashga ariza berish")
  app.post("/api/ready-cake-requests", requireAuth, quoteSubmitLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const productId = Number(req.body?.productId);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: "Mahsulot ID noto'g'ri." });
      }

      const recipientFor = String(req.body?.recipientFor || "").trim().slice(0, 80);
      if (recipientFor.length < 2) {
        return res.status(400).json({ error: "Tort kimga yasatilishini kiriting." });
      }

      const changesRequested = String(req.body?.changesRequested || "").trim().slice(0, 800);
      if (changesRequested.length < 4) {
        return res.status(400).json({ error: "Qanday tahrir yoki bezak kerakligini batafsil yozing." });
      }

      const customInscription =
        typeof req.body?.customInscription === "string" && req.body.customInscription.trim()
          ? req.body.customInscription.trim().slice(0, 80)
          : null;
      if (customInscription) {
        const inscCheck = validateConfectioneryPrompt({ inscriptionText: customInscription });
        if (!inscCheck.ok) {
          return res.status(400).json({ error: inscCheck.error });
        }
      }

      const flavorNote =
        typeof req.body?.flavorNote === "string" && req.body.flavorNote.trim()
          ? req.body.flavorNote.trim().slice(0, 120)
          : null;
      const sizeWeightNote =
        typeof req.body?.sizeWeightNote === "string" && req.body.sizeWeightNote.trim()
          ? req.body.sizeWeightNote.trim().slice(0, 80)
          : null;

      const deliveryRequested = req.body?.deliveryRequested !== false;
      const deliveryAddress =
        typeof req.body?.deliveryAddress === "string" && req.body.deliveryAddress.trim()
          ? req.body.deliveryAddress.trim().slice(0, 260)
          : null;
      const deliveryPhone =
        typeof req.body?.deliveryPhone === "string" && req.body.deliveryPhone.trim()
          ? req.body.deliveryPhone.trim().slice(0, 40)
          : null;

      if (deliveryRequested && (!deliveryAddress || deliveryAddress.length < 4)) {
        return res.status(400).json({ error: "Yetkazish manzilini to'liq kiriting." });
      }
      if (deliveryRequested && (!deliveryPhone || deliveryPhone.replace(/\D/g, "").length < 7)) {
        return res.status(400).json({ error: "Aloqa telefon raqamini kiriting." });
      }

      const rawLat = req.body?.latitude;
      const rawLng = req.body?.longitude;
      const latitude =
        rawLat !== undefined && rawLat !== null && rawLat !== "" && Number.isFinite(Number(rawLat))
          ? Math.max(-90, Math.min(90, Number(rawLat)))
          : null;
      const longitude =
        rawLng !== undefined && rawLng !== null && rawLng !== "" && Number.isFinite(Number(rawLng))
          ? Math.max(-180, Math.min(180, Number(rawLng)))
          : null;

      const prodRows = await db
        .select()
        .from(products)
        .where(and(eq(products.id, productId), eq(products.isActive, true), eq(products.isDraft, false)))
        .limit(1);
      if (!prodRows.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi yoki sotuvda emas." });
      }
      const product = prodRows[0];

      let restRow: typeof restaurants.$inferSelect | null = null;
      if (product.restaurantId) {
        const rRows = await db.select().from(restaurants).where(eq(restaurants.id, product.restaurantId)).limit(1);
        restRow = rRows[0] || null;
      } else if (product.seller) {
        const rRows = await db
          .select()
          .from(restaurants)
          .where(sql`lower(${restaurants.name}) = ${product.seller.trim().toLowerCase()}`)
          .limit(1);
        restRow = rRows[0] || null;
      }

      const inserted = await db
        .insert(readyCakeEditRequests)
        .values({
          userId,
          productId: product.id,
          restaurantId: restRow?.id ?? product.restaurantId ?? null,
          recipientFor,
          customInscription,
          flavorNote,
          sizeWeightNote,
          changesRequested,
          deliveryRequested,
          deliveryAddress,
          deliveryPhone,
          latitude,
          longitude,
          status: "pending",
        })
        .returning();

      const created = inserted[0];
      await db.insert(auditLogs).values({
        actor: `User #${userId}`,
        action: "ready_cake_edit_requested",
        entityType: "ready_cake_edit_requests",
        entityId: String(created.id),
        details: `${product.name} → Kimga: ${recipientFor}${deliveryRequested ? " (Yetkazish so'raldi)" : ""}`,
      });

      if (isTelegramConfigured()) {
        const origin = getOriginFromReq(req);
        const targetIds = new Set<string>(getEnvAdminTelegramIds());
        if (restRow?.ownerTelegramId) {
          targetIds.add(restRow.ownerTelegramId.trim());
        }
        const msg =
          `🎂 <b>Tayyor Tortni Tahrirlash Arizasi #${created.id}</b>\n\n` +
          `🍰 Mahsulot: <b>${escapeTelegramHtml(product.name)}</b>\n` +
          `🎯 Kimga yasatiladi: <b>${escapeTelegramHtml(recipientFor)}</b>\n` +
          (customInscription ? `✍️ Yozuv: <i>${escapeTelegramHtml(customInscription)}</i>\n` : "") +
          (flavorNote ? `🍓 Ta'm / Tarkib: ${escapeTelegramHtml(flavorNote)}\n` : "") +
          (sizeWeightNote ? `📏 Hajm / Vazn: ${escapeTelegramHtml(sizeWeightNote)}\n` : "") +
          `🛠 Tahrir talablari: ${escapeTelegramHtml(changesRequested)}\n` +
          (deliveryRequested
            ? `🚚 Yetkazish: <b>${escapeTelegramHtml(deliveryAddress || "-")}</b> (${escapeTelegramHtml(deliveryPhone || "-")})`
            : `🏪 Olib ketish (Samoviyvoz)`) +
          (origin ? `\n\n🔗 Hamkor kabineti: ${origin}/partner-portal` : "");

        for (const tgId of targetIds) {
          if (!tgId) continue;
          await sendTelegramMessage(tgId, msg).catch(() => {});
        }
      }

      res.json({
        request: {
          ...created,
          productName: product.name,
          productImage: product.imageUrl,
          productBasePrice: product.price,
          restaurantName: restRow?.name || product.seller || null,
        },
      });
    } catch (error) {
      console.error("Ready cake edit request error:", error);
      res.status(500).json({ error: "Tahrirlash arizasini yuborib bo'lmadi." });
    }
  });

  app.get("/api/ready-cake-requests", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;
      const rows = await db
        .select()
        .from(readyCakeEditRequests)
        .where(eq(readyCakeEditRequests.userId, userId))
        .orderBy(desc(readyCakeEditRequests.createdAt))
        .limit(50);

      const prodIds = Array.from(new Set(rows.map((r) => r.productId)));
      const restIds = Array.from(
        new Set(rows.map((r) => r.restaurantId).filter((id): id is number => typeof id === "number" && id > 0))
      );

      const [prodRows, restRows] = await Promise.all([
        prodIds.length > 0 ? db.select().from(products).where(inArray(products.id, prodIds)) : Promise.resolve([]),
        restIds.length > 0
          ? db.select({ id: restaurants.id, name: restaurants.name }).from(restaurants).where(inArray(restaurants.id, restIds))
          : Promise.resolve([]),
      ]);

      const prodMap = new Map(prodRows.map((p) => [p.id, p]));
      const restMap = new Map(restRows.map((r) => [r.id, r.name]));

      res.json({
        requests: rows.map((r) => {
          const p = prodMap.get(r.productId);
          return {
            ...r,
            productName: p?.name || `Mahsulot #${r.productId}`,
            productImage: p?.imageUrl || null,
            productBasePrice: p?.price ?? null,
            restaurantName: r.restaurantId ? restMap.get(r.restaurantId) || null : null,
          };
        }),
      });
    } catch (error) {
      console.error("Load ready cake requests error:", error);
      res.status(500).json({ error: "Tahrirlash arizalarini yuklab bo'lmadi." });
    }
  });

  app.post(
    "/api/ready-cake-requests/:id/confirm-delivery",
    requireAuth,
    checkoutLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const reqId = Number(req.params.id);
        if (!Number.isInteger(reqId) || reqId <= 0) {
          return res.status(400).json({ error: "Noto'g'ri ariza ID." });
        }
        await ensureDatabaseReady();
        const db = getDb();
        const userId = req.auth!.userId;

        const rows = await db
          .select()
          .from(readyCakeEditRequests)
          .where(and(eq(readyCakeEditRequests.id, reqId), eq(readyCakeEditRequests.userId, userId)))
          .limit(1);
        if (!rows.length) {
          return res.status(404).json({ error: "Ariza topilmadi." });
        }
        const editReq = rows[0];
        if (editReq.orderId) {
          return res.status(409).json({ error: "Ushbu ariza bo'yicha buyurtma allaqachon rasmiylashtirilgan." });
        }
        if (editReq.status === "rejected") {
          return res.status(400).json({ error: "Rad etilgan arizani buyurtmaga aylantirib bo'lmaydi." });
        }

        const [prodRows, userRows, settings] = await Promise.all([
          db.select().from(products).where(eq(products.id, editReq.productId)).limit(1),
          db.select().from(users).where(eq(users.id, userId)).limit(1),
          getCanonicalStoreSettings(db),
        ]);
        const prod = prodRows[0];
        const user = userRows[0];
        if (!prod || !user) {
          return res.status(404).json({ error: "Mahsulot yoki foydalanuvchi topilmadi." });
        }

        const basePrice = Math.max(1000, Math.min(MAX_MONEY_UZS, Number(editReq.quotedPrice || prod.price)));
        const deliverySpeed = editReq.deliveryRequested ? "medium" : "pickup";
        const { deliveryFee, serviceFee } = computeAuthoritativeOrderCharges({
          subtotalAmount: basePrice,
          deliverySpeed,
          freeDeliveryThreshold: Number(settings?.freeDeliveryThreshold ?? 200000),
          expressDeliveryFee: Number(settings?.expressDeliveryFee ?? 35000),
          standardDeliveryFee: Number(settings?.standardDeliveryFee ?? settings?.deliveryFee ?? 15000),
          slowDeliveryFee: Number(settings?.slowDeliveryFee ?? 8000),
          scheduledDeliveryFee: Number(settings?.scheduledDeliveryFee ?? 12000),
          serviceFeePercent: Number(settings?.serviceFeePercent ?? 5),
          serviceFeeMax: Number(settings?.serviceFeeMax ?? 35000),
        });

        const totalAmount = basePrice + deliveryFee + serviceFee;
        const orderNumber = `SW-${Math.floor(100000 + crypto.randomInt(900000))}`;
        const deliveryAddress =
          (typeof req.body?.deliveryAddress === "string" && req.body.deliveryAddress.trim()) ||
          editReq.deliveryAddress ||
          user.address ||
          "Toshkent sh.";
        const phone =
          (typeof req.body?.phone === "string" && req.body.phone.trim()) ||
          editReq.deliveryPhone ||
          user.phone ||
          null;

        const insertedOrder = await db
          .insert(orders)
          .values({
            orderNumber,
            userId,
            restaurantId: editReq.restaurantId ?? prod.restaurantId ?? null,
            itemsJson: [
              {
                productId: prod.id,
                name: `${prod.name} (Tahrir: ${editReq.recipientFor})`,
                quantity: 1,
                unitPrice: basePrice,
                image: prod.imageUrl,
              },
            ],
            subtotalAmount: basePrice,
            deliverySpeed,
            deliveryFee,
            serviceFee,
            totalAmount,
            status: "pending",
            paymentMethod: "Naqd / Kuryer",
            paymentStatus: "pending",
            cakeInscription: editReq.customInscription || null,
            deliveryAddress: deliveryAddress.slice(0, 260),
            phone: phone ? phone.slice(0, 40) : null,
            customerNote: `Tayyor tort tahriri #${editReq.id}: ${editReq.changesRequested}`,
          })
          .returning();

        const createdOrder = insertedOrder[0];
        const updatedReq = await db
          .update(readyCakeEditRequests)
          .set({
            status: "accepted",
            orderId: createdOrder.id,
            updatedAt: new Date(),
          })
          .where(eq(readyCakeEditRequests.id, editReq.id))
          .returning();

        if (isTelegramConfigured() && editReq.restaurantId) {
          const restRows = await db.select().from(restaurants).where(eq(restaurants.id, editReq.restaurantId)).limit(1);
          const rest = restRows[0];
          if (rest?.ownerTelegramId) {
            await sendTelegramMessage(
              rest.ownerTelegramId,
              `✅ <b>Mijoz Yetkazishni Tasdiqladi!</b>\n\n` +
                `🧾 Buyurtma: <b>${escapeTelegramHtml(orderNumber)}</b>\n` +
                `🎂 Tort: <b>${escapeTelegramHtml(prod.name)}</b>\n` +
                `🎯 Kimga: <b>${escapeTelegramHtml(editReq.recipientFor)}</b>\n` +
                `💰 Jami: <b>${totalAmount.toLocaleString()} so'm</b>\n` +
                `📍 Manzil: ${escapeTelegramHtml(deliveryAddress)}\n` +
                `📞 Tel: ${escapeTelegramHtml(phone || "-")}`
            ).catch(() => {});
          }
        }

        const safeOrder = (({ adminNote: _a, attachmentsJson: _atts, ...safe }) => safe)(createdOrder as any);
        res.json({ order: safeOrder, request: updatedReq[0] });
      } catch (error) {
        console.error("Confirm ready cake delivery error:", error);
        res.status(500).json({ error: "Yetkazish buyurtmasini tasdiqlab bo'lmadi." });
      }
    }
  );

  // Partner Restaurant Owner Portal (authenticated user who owns a restaurant in DB)
  app.get("/api/partner/quotes", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;
      const uRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      const user = uRows[0];
      if (!user || user.isBlocked) {
        return res.status(403).json({ error: "Ruxsat yo'q." });
      }

      const allRestaurants = await db.select().from(restaurants);
      const owned = allRestaurants.filter(
        (r) =>
          (r.ownerUserId && r.ownerUserId === userId) ||
          (r.ownerTelegramId && user.telegramId && r.ownerTelegramId.trim() === user.telegramId)
      );

      if (!owned.length && user.role !== "admin" && user.role !== "manager") {
        return res.status(403).json({ error: "Sizga biriktirilgan restoran topilmadi." });
      }

      const ownedIds = new Set(owned.map((r) => r.id));
      const allCakes = await db
        .select()
        .from(aiCakes)
        .where(ne(aiCakes.quoteStatus, "generated"))
        .orderBy(desc(aiCakes.createdAt));
      const relevantCakes =
        user.role === "admin" || user.role === "manager"
          ? allCakes
          : allCakes.filter((c) => c.matchedRestaurantId && ownedIds.has(c.matchedRestaurantId));

      const restMap = new Map(allRestaurants.map((r) => [r.id, r.name]));
      const creatorIds = Array.from(
        new Set(relevantCakes.map((c) => c.userId).filter((id): id is number => typeof id === "number" && id > 0))
      );
      const creatorUsers =
        creatorIds.length > 0
          ? await db
              .select({ id: users.id, firstName: users.firstName })
              .from(users)
              .where(inArray(users.id, creatorIds))
          : [];
      const userMap = new Map(creatorUsers.map((u) => [u.id, u]));

      res.json({
        restaurants: owned,
        quotes: relevantCakes.map((c) => ({
          ...c,
          matchedRestaurantName: c.matchedRestaurantId ? restMap.get(c.matchedRestaurantId) || null : null,
          creatorName: c.userId ? userMap.get(c.userId)?.firstName || "Mijoz" : "Mehmon",
        })),
      });
    } catch (error) {
      console.error("Partner quotes fetch error:", error);
      res.status(500).json({ error: "Arizalarni yuklab bo'lmadi." });
    }
  });

  app.post("/api/partner/quotes/:id/quote", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cakeId = Number(req.params.id);
      if (!Number.isInteger(cakeId) || cakeId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz ariza ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;
      const uRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      const actor = uRows[0];
      if (!actor || actor.isBlocked) {
        return res.status(403).json({ error: "Ruxsat yo'q." });
      }

      const cakeRows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
      if (!cakeRows.length) {
        return res.status(404).json({ error: "Ariza topilmadi." });
      }
      const cake = cakeRows[0];

      const isAdminActor = actor.role === "admin" || actor.role === "manager" || isEnvAdminTelegramId(actor.telegramId);
      let isRestOwner = false;
      if (cake.matchedRestaurantId) {
        const rRows = await db.select().from(restaurants).where(eq(restaurants.id, cake.matchedRestaurantId)).limit(1);
        if (rRows.length > 0) {
          isRestOwner = Boolean(
            (rRows[0].ownerUserId && rRows[0].ownerUserId === actor.id) ||
              (rRows[0].ownerTelegramId && actor.telegramId && rRows[0].ownerTelegramId.trim() === actor.telegramId)
          );
        }
      }

      if (!isAdminActor && !isRestOwner) {
        return res.status(403).json({ error: "Bu arizaga faqat tayinlangan restoran egasi narx qo'ya oladi." });
      }

      if (cake.quoteStatus === "ordered") {
        return res.status(409).json({
          error: "Bu AI tort allaqachon buyurtma qilingan — narxini o'zgartirib bo'lmaydi.",
        });
      }

      const action = req.body?.action === "reject" ? "reject" : "quote";
      if (action === "reject") {
        const ownerNote = typeof req.body?.ownerNote === "string" ? req.body.ownerNote.trim().slice(0, 260) : "Hozircha buyurtma qabul qila olmaymiz.";
        const updated = await db
          .update(aiCakes)
          .set({ quoteStatus: "rejected", status: "rejected", ownerNote })
          .where(eq(aiCakes.id, cakeId))
          .returning();
        return res.json({ quote: updated[0] });
      }

      const parsedPrice = parseStrictInt(req.body?.quotedPrice, {
        min: 50000,
        max: MAX_MONEY_UZS,
        fieldLabel: "Yakuniy narx",
      });
      if (!parsedPrice.ok) {
        return res.status(400).json({ error: parsedPrice.error });
      }
      const quotedPrice = parsedPrice.value;
      const ownerPrepTime =
        typeof req.body?.ownerPrepTime === "string" && req.body.ownerPrepTime.trim()
          ? req.body.ownerPrepTime.trim().slice(0, 60)
          : "2–3 soat";
      const ownerNote =
        typeof req.body?.ownerNote === "string" ? req.body.ownerNote.trim().slice(0, 260) : null;

      const updated = await db
        .update(aiCakes)
        .set({
          ownerQuotedPrice: quotedPrice,
          price: quotedPrice,
          ownerPrepTime,
          ownerNote,
          quoteStatus: "quoted",
          status: "quoted",
          quotedAt: new Date(),
        })
        .where(eq(aiCakes.id, cakeId))
        .returning();

      await db.insert(auditLogs).values({
        actor: actor.firstName || `User #${actor.id}`,
        action: "partner_ai_cake_quoted",
        entityType: "ai_cakes",
        entityId: String(cakeId),
        details: `${quotedPrice.toLocaleString()} so'm`,
      });

      let matchedRestName: string | null = null;
      if (cake.matchedRestaurantId) {
        const rRows = await db
          .select({ name: restaurants.name })
          .from(restaurants)
          .where(eq(restaurants.id, cake.matchedRestaurantId))
          .limit(1);
        matchedRestName = rRows[0]?.name || null;
      }

      await notifyCustomerAiCakeQuoted({
        cake,
        quotedPrice,
        ownerPrepTime,
        ownerNote,
        restaurantName: matchedRestName,
        publicOrigin: getOriginFromReq(req),
      });

      res.json({ quote: updated[0] });
    } catch (error) {
      console.error("Partner quote error:", error);
      res.status(500).json({ error: "Narxni saqlab bo'lmadi." });
    }
  });

  // Save custom AI Cake manually into Neon (advisory only, strictly user-owned)
  app.post("/api/ai-cakes", requireAuth, quoteSubmitLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const ownerUserId = req.auth!.userId;
      if (!ownerUserId || ownerUserId <= 0) {
        return res.status(401).json({ error: "AI tort saqlash uchun tizimga kiring." });
      }
      const flavor = String(req.body?.flavor || "Shokoladli").slice(0, 80);
      const topping = String(req.body?.topping || "Mevali va Oltin").slice(0, 120);
      const validation = validateConfectioneryPrompt({
        category: typeof req.body?.cakeCategory === "string" ? req.body.cakeCategory : "Tortlar",
        size: String(req.body?.size || "1.5 kg"),
        customPrompt: typeof req.body?.prompt === "string" ? req.body.prompt : "",
        inscriptionText: typeof req.body?.inscriptionText === "string" ? req.body.inscriptionText : "",
        heightCm: req.body?.heightCm ? Number(req.body.heightCm) : null,
        widthCm: req.body?.widthCm ? Number(req.body.widthCm) : null,
        cakeShape: typeof req.body?.cakeShape === "string" ? req.body.cakeShape : null,
      });
      if (!validation.ok) {
        return res.status(400).json({ error: validation.error });
      }
      const size = validation.cleanSize;
      const imageUrl =
        typeof req.body?.imageUrl === "string" && req.body.imageUrl.startsWith("https://")
          ? req.body.imageUrl.slice(0, 500)
          : null;

      if (!isDatabaseConfigured()) {
        return res.json({
          saved: false,
          cake: { flavor, size, topping, imageUrl, price: 0, quoteStatus: "generated" },
        });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const activeRestaurants = await db.select().from(restaurants).where(eq(restaurants.isActive, true));
      const advisory = await estimateAdvisoryCakePriceAndMatchRestaurant(
        {
          flavor,
          size,
          topping,
          occasion: "Tantana",
          heightCm: validation.heightCm,
          widthCm: validation.widthCm,
          cakeShape: validation.cakeShape,
        },
        activeRestaurants
      );

      const inserted = await db
        .insert(aiCakes)
        .values({
          userId: ownerUserId,
          flavor,
          size,
          heightCm: validation.heightCm ?? 10,
          widthCm: validation.widthCm ?? 28,
          cakeShape: validation.cakeShape,
          topping,
          inscriptionText: validation.cleanInscription || null,
          imageUrl,
          price: 0,
          estimatedMinPrice: advisory.estimatedMinPrice,
          estimatedMaxPrice: advisory.estimatedMaxPrice,
          matchedRestaurantId: advisory.matchedRestaurantId,
          aiMatchReason: advisory.aiMatchReason,
          quoteStatus: "generated",
          status: "generated",
        })
        .returning();

      res.json({ saved: true, cake: inserted[0] });
    } catch (error) {
      console.error("Save AI cake error:", error);
      res.status(500).json({ error: "AI tortni saqlab bo'lmadi." });
    }
  });

  // Gemini AI sweet and gift text recommendations (authenticated + rate-limited)
  app.post("/api/gemini/recommend", requireAuth, aiRecommendLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const { prompt, occasion, budget } = req.body;
      const validation = validateConfectioneryPrompt({
        customPrompt: typeof prompt === "string" ? prompt : "",
      });
      if (!validation.ok) {
        return res.status(400).json({ error: validation.error });
      }
      const ai = getAiClient();

      const systemInstruction = `Siz SweetMarket onlayn bozorining sun'iy intellekt shirinliklar va qandolat maslahatchisisiz.
Siz faqat o'zbek tilida (lotin yozuvida) samimiy, professional va xushmuomala tarzda javob berasiz.
MUHIM QOIDALAR:
1. Faqat tortlar (faqat 1 qatli), shirinliklar, savat shirinliklari va qandolat mahsulotlari haqida tavsiya bering.
2. Hech qachon 2 qatli yoki ko'p qatli tortlarni tavsiya qilmang.
3. Qandolat mavzusidan tashqari yoki bemani savollarga muloyim rad javobini bering.`;

      const userPrompt = `Bayram yoki vaziyat: ${occasion || "Umumiy shirinlik tanlash"}. Byudjet: ${budget || "Farqi yo'q"}. Qo'shimcha tilak/xohish: ${prompt || "Mazali tort yoki shirinlik tavsiya qiling"}.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: userPrompt,
        config: {
          systemInstruction,
        },
      });

      res.json({
        recommendation:
          response.text || "Kechirasiz, hozircha tavsiya hosil qilib bo'lmadi.",
      });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({
        error: "Sun'iy intellekt bilan bog'lanishda xatolik yuz berdi.",
      });
    }
  });

  // Conversational AI Gift Shopping Assistant (budget + categories + real catalog search + ordering)
  app.post("/api/ai/gift-assistant", optionalAuth, aiRecommendLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";
      if (rawMessage.length < 2 || rawMessage.length > 500) {
        return res.status(400).json({
          error: "Iltimos, sovg'a haqida 2 tadan 500 tagacha belgidan iborat so'rov yozing.",
        });
      }

      const hasSpamUrl = /(https?:\/\/|www\.|t\.me\/|@[a-z0-9_]{4,})/i.test(rawMessage);
      if (hasSpamUrl) {
        return res.status(400).json({
          error: "Iltimos, havola yoki reklama yubormang — sovg'a haqida qisqa yozing.",
        });
      }

      // Still reject abusive/NSFW words, while letting multi-tier questions receive a polite 1-tier suggestion
      const validation = validateConfectioneryPrompt({ customPrompt: rawMessage.slice(0, 280) });
      if (!validation.ok && !/qatli|qavat/i.test(validation.error)) {
        return res.status(400).json({ error: validation.error });
      }

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const cleanHistory = rawHistory
        .filter((h: any) => h && (h.role === "user" || h.role === "assistant") && typeof h.text === "string")
        .slice(-6)
        .map((h: any) => ({
          role: h.role as "user" | "assistant",
          text: String(h.text).trim().slice(0, 300),
        }));

      const result = await runGiftAssistantSearch({
        message: rawMessage,
        history: cleanHistory,
      });

      res.json(result);
    } catch (error: any) {
      if (error instanceof GiftDatabaseUnavailableError) {
        return res.status(503).json({
          error: error.message,
        });
      }
      console.error("AI Gift Assistant Error:", error);
      const status = Number(error?.status) || Number(error?.code);
      if (status === 429) {
        return res.status(429).json({
          error: "AI so'rovlar limiti vaqtincha to'ldi. Birozdan so'ng qayta urinib ko'ring.",
        });
      }
      if (status === 401 || status === 403) {
        return res.status(503).json({
          error: "GEMINI_API_KEY ruxsati tekshirilmadi. Settings > Secrets bo'limini tekshiring.",
        });
      }
      res.status(500).json({
        error: "AI sovg'a maslahatchisi bilan bog'lanishda xatolik yuz berdi.",
      });
    }
  });

  // Customer Official Fiscal PDF Receipt Data
  app.get("/api/orders/:id/receipt", requireAuth, async (req: AuthenticatedRequest, res) => {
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
      const isAdmin = req.auth!.role === "admin" || req.auth!.role === "manager";
      if (ord.userId !== req.auth!.userId && !isAdmin) {
        return res.status(403).json({ error: "Bu buyurtma chekini ko'rishga ruxsat yo'q." });
      }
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
      console.error("Customer receipt error:", error);
      res.status(500).json({ error: "Chek ma'lumotlarini olib bo'lmadi." });
    }
  });

  // Customer Self-Service Order Cancellation (atomic, owner-verified, only unpaid pending orders)
  app.post("/api/orders/:id/cancel", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const userId = req.auth!.userId;
      const result = await cancelUnpaidOrderForUser({
        orderId,
        userId,
        actorLabel: `Mijoz #${userId}`,
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ error: result.error });
      }
      const { adminNote: _adminNote, attachmentsJson: _atts, ...safeOrder } = result.order;
      res.json({ order: safeOrder, bonusCoins: result.bonusCoins });
    } catch (error) {
      console.error("Customer cancel order error:", error);
      res.status(500).json({ error: "Buyurtmani bekor qilib bo'lmadi." });
    }
  });

  // Verified Customer Reviews & Ratings
  app.get("/api/reviews", async (req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.json({ reviews: [] });
      }
      const db = getDb();
      const productId = req.query.productId ? Number(req.query.productId) : null;
      const restaurantId = req.query.restaurantId ? Number(req.query.restaurantId) : null;

      const [allReviews, allUsers] = await Promise.all([
        db.select().from(reviews).orderBy(desc(reviews.createdAt)).limit(100),
        db.select({ id: users.id, firstName: users.firstName }).from(users),
      ]);
      const userMap = new Map(allUsers.map((u) => [u.id, u.firstName]));
      const filtered = allReviews
        .filter((r) => {
          if (productId && r.productId !== productId) return false;
          if (restaurantId && r.restaurantId !== restaurantId) return false;
          return true;
        })
        .map((r) => ({
          ...r,
          authorName: userMap.get(r.userId) || "Xaridor",
        }));

      res.json({ reviews: filtered });
    } catch (error) {
      console.error("Load reviews error:", error);
      res.status(500).json({ error: "Sharhlarni yuklab bo'lmadi." });
    }
  });

  app.post("/api/reviews", requireAuth, reviewLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.auth!.userId;
      const orderId = req.body?.orderId ? Number(req.body.orderId) : null;
      const productId = req.body?.productId ? Number(req.body.productId) : null;
      const rating = Math.round(Number(req.body?.rating || 0));
      const comment =
        typeof req.body?.comment === "string" ? req.body.comment.trim().slice(0, 500) : "";

      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ error: "Baho 1 dan 5 gacha bo'lishi kerak." });
      }
      if (!orderId && !productId) {
        return res.status(400).json({ error: "Buyurtma yoki mahsulot tanlanishi kerak." });
      }
      if (orderId !== null && (!Number.isInteger(orderId) || orderId <= 0)) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      if (productId !== null && (!Number.isInteger(productId) || productId <= 0)) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const userOrders = await db
        .select()
        .from(orders)
        .where(eq(orders.userId, userId));

      const completedOrPaidOrders = userOrders.filter(
        (o) => o.status !== "cancelled" && (o.status === "completed" || o.paymentStatus === "paid")
      );

      let matchedOrder = orderId
        ? completedOrPaidOrders.find((o) => o.id === orderId)
        : completedOrPaidOrders.find((o) =>
            (Array.isArray(o.itemsJson) ? o.itemsJson : []).some((it) => it.productId === productId)
          );

      if (!matchedOrder) {
        return res.status(403).json({
          error: "Faqat yetkazib berilgan yoki to'langan buyurtmalar uchun baho qoldirish mumkin.",
        });
      }

      // Prevent cross-product rating manipulation: when productId is specified, verify it belongs to matchedOrder
      if (productId) {
        const orderItems = Array.isArray(matchedOrder.itemsJson) ? matchedOrder.itemsJson : [];
        const productInOrder = orderItems.some((it) => it.productId === productId);
        if (!productInOrder) {
          return res.status(403).json({
            error: "Tanlangan mahsulot ushbu buyurtma tarkibiga kirmaydi.",
          });
        }
      }

      let authoritativeProductRestId: number | null = null;
      if (productId) {
        const prodRows = await db
          .select({ restaurantId: products.restaurantId })
          .from(products)
          .where(eq(products.id, productId))
          .limit(1);
        authoritativeProductRestId = prodRows[0]?.restaurantId ?? null;
      }

      // Derive restaurantId strictly from matchedOrder / product DB record (never trust req.body.restaurantId)
      const resolvedRestId = matchedOrder.restaurantId || authoritativeProductRestId || null;
      const existingReviews = await db
        .select()
        .from(reviews)
        .where(eq(reviews.userId, userId));

      const duplicate = existingReviews.find(
        (r) =>
          (orderId && r.orderId === orderId && (!productId || r.productId === productId)) ||
          (!orderId && productId && r.productId === productId && r.orderId === matchedOrder!.id)
      );
      if (duplicate) {
        return res.status(409).json({ error: "Siz ushbu buyurtma uchun allaqachon baho bergansiz." });
      }

      const inserted = await db
        .insert(reviews)
        .values({
          orderId: matchedOrder.id,
          productId: productId || null,
          restaurantId: resolvedRestId,
          userId,
          rating,
          comment: comment || null,
        })
        .returning();

      // Recalculate Product Rating
      if (productId) {
        const pRevs = await db.select().from(reviews).where(eq(reviews.productId, productId));
        if (pRevs.length > 0) {
          const avg = (pRevs.reduce((s, r) => s + Number(r.rating), 0) / pRevs.length).toFixed(1);
          await db.update(products).set({ rating: avg }).where(eq(products.id, productId));
        }
      }
      // Recalculate Restaurant Rating
      if (resolvedRestId) {
        const rRevs = await db.select().from(reviews).where(eq(reviews.restaurantId, resolvedRestId));
        if (rRevs.length > 0) {
          const avg = (rRevs.reduce((s, r) => s + Number(r.rating), 0) / rRevs.length).toFixed(1);
          await db.update(restaurants).set({ rating: avg }).where(eq(restaurants.id, resolvedRestId));
        }
      }

      res.json({ review: inserted[0] });
    } catch (error) {
      console.error("Create review error:", error);
      res.status(500).json({ error: "Bahoni saqlab bo'lmadi." });
    }
  });

  // Public Partner Onboarding Application ("Hamkor bo'ling") with Verified Telegram Auth + Maps Coordinates + AES-256 Encryption
  app.post("/api/partner-applications", partnerApplyLimiter, optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      setNoStoreHeaders(res);
      if (req.authSource === "cookie" && !verifyCookieOrigin(req)) {
        return res.status(403).json({ error: "Xavfsizlik tekshiruvi: so'rov manbasi tasdiqlanmadi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi hali ulanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      // Require verified Telegram login session (never trust forged client telegramId)
      let verifiedTelegramId: string | null = req.auth?.telegramId ? String(req.auth.telegramId).trim() : null;
      let verifiedTelegramUsername: string | null = null;
      if (req.auth?.userId) {
        const authUserRows = await db
          .select({
            id: users.id,
            telegramId: users.telegramId,
            telegramUsername: users.telegramUsername,
            isBlocked: users.isBlocked,
          })
          .from(users)
          .where(eq(users.id, req.auth.userId))
          .limit(1);
        if (authUserRows[0]?.isBlocked) {
          return res.status(403).json({ error: "Hisobingiz bloklangan." });
        }
        if (authUserRows[0]?.telegramId) {
          verifiedTelegramId = authUserRows[0].telegramId;
          verifiedTelegramUsername = authUserRows[0].telegramUsername
            ? authUserRows[0].telegramUsername.replace(/^@+/, "").slice(0, 64)
            : null;
        }
      }

      if (!verifiedTelegramId) {
        return res.status(401).json({
          error: "Ariza topshirishdan avval Telegram orqali tizimga kiring.",
          requiresTelegramAuth: true,
        });
      }

      const partnerCategory = ["Pishiriqchi", "Restoran", "Sexchi"].includes(req.body?.partnerCategory)
        ? String(req.body.partnerCategory)
        : "Pishiriqchi";
      const entityType = ["YaTT", "MChJ", "Oilaviy"].includes(req.body?.entityType)
        ? String(req.body.entityType)
        : "YaTT";
      const businessName = String(req.body?.businessName || "").trim().slice(0, 120);
      const legalName = String(req.body?.legalName || "").trim().slice(0, 180);
      const stirInn = String(req.body?.stirInn || "").replace(/\D/g, "").slice(0, 14);
      const mfo = String(req.body?.mfo || "").replace(/\D/g, "").slice(0, 5);
      const bankAccount = String(req.body?.bankAccount || "").replace(/\s+/g, "").slice(0, 34);
      const ownerName = String(req.body?.ownerName || "").trim().slice(0, 120);
      const phone = String(req.body?.phone || "").trim().slice(0, 40);
      const manualTelegramUsername =
        typeof req.body?.telegramUsername === "string"
          ? req.body.telegramUsername.trim().replace(/^@+/, "").slice(0, 64) || null
          : null;
      const telegramUsername = verifiedTelegramUsername || manualTelegramUsername;
      const cityAddress = String(req.body?.cityAddress || "").trim().slice(0, 200);
      const rawLat = Number(req.body?.latitude);
      const rawLng = Number(req.body?.longitude);
      const hasValidCoords =
        req.body?.latitude !== null &&
        req.body?.latitude !== undefined &&
        req.body?.latitude !== "" &&
        req.body?.longitude !== null &&
        req.body?.longitude !== undefined &&
        req.body?.longitude !== "" &&
        Number.isFinite(rawLat) &&
        Number.isFinite(rawLng) &&
        rawLat >= -90 &&
        rawLat <= 90 &&
        rawLng >= -180 &&
        rawLng <= 180;
      const latitude = hasValidCoords ? Number(rawLat.toFixed(6)) : null;
      const longitude = hasValidCoords ? Number(rawLng.toFixed(6)) : null;
      const description =
        typeof req.body?.description === "string" && req.body.description.trim()
          ? req.body.description.trim().slice(0, 400)
          : null;
      const specialties = Array.isArray(req.body?.specialties)
        ? req.body.specialties.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 10)
        : ["Tortlar"];

      if (businessName.length < 2) {
        return res.status(400).json({ error: "Brend yoki qandolatxona nomini kiriting." });
      }
      if (legalName.length < 3) {
        return res.status(400).json({ error: "Yuridik nomni (YaTT / MChJ) kiriting." });
      }
      if (stirInn.length !== 9 && stirInn.length !== 14) {
        return res.status(400).json({
          error: "STIR (INN) 9 ta raqamdan yoki JSHSHIR 14 ta raqamdan iborat bo'lishi kerak.",
        });
      }
      if (mfo && mfo.length !== 5) {
        return res.status(400).json({ error: "Bank MFO kodi 5 ta raqamdan iborat bo'lishi kerak." });
      }
      if (ownerName.length < 2) {
        return res.status(400).json({ error: "Mas'ul shaxs ism-familiyasini kiriting." });
      }
      if (phone.replace(/\D/g, "").length < 7) {
        return res.status(400).json({ error: "Aloqa telefon raqamini to'liq kiriting." });
      }
      if (cityAddress.length < 4) {
        return res.status(400).json({ error: "Shahar va manzilni kiriting." });
      }
      if (latitude === null || longitude === null) {
        return res.status(400).json({
          error: "Xaritadan do'kon yoki ustaxonaning aniq joylashuvini (lokatsiyasini) belgilang.",
        });
      }

      const applicationCode = `HMK-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      await db.insert(partnerApplications).values({
        applicationCode,
        partnerCategory,
        businessType: entityType,
        businessName,
        legalName: encryptField(legalName) ?? legalName,
        stirInn: encryptField(stirInn) ?? stirInn,
        mfo: mfo ? encryptField(mfo) : null,
        bankAccount: bankAccount ? encryptField(bankAccount) : null,
        ownerName,
        phone: encryptField(phone) ?? phone,
        telegramUsername,
        telegramId: verifiedTelegramId,
        cityAddress,
        latitude,
        longitude,
        specialties,
        description,
        status: "pending",
      });

      await db.insert(auditLogs).values({
        actor: `Ariza: ${businessName}`,
        action: "partner_application_submitted",
        entityType: "partner_applications",
        entityId: applicationCode,
        details: `${partnerCategory} · ${entityType} | ${cityAddress} (${latitude}, ${longitude}) | TG:${verifiedTelegramId}`,
      });

      const googleMapsUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
      const yandexMapsUrl = `https://yandex.uz/maps/?pt=${longitude},${latitude}&z=16&l=map`;

      if (isTelegramConfigured()) {
        const adminIds = getEnvAdminTelegramIds();
        const origin = getOriginFromReq(req);
        const msg =
          `🤝 <b>Yangi Hamkorlik Arizasi! (${escapeTelegramHtml(applicationCode)})</b>\n\n` +
          `🏷 Yo'nalish: <b>${escapeTelegramHtml(partnerCategory)}</b> (${escapeTelegramHtml(entityType)})\n` +
          `🏪 Brend: <b>${escapeTelegramHtml(businessName)}</b>\n` +
          `👤 Mas'ul: <b>${escapeTelegramHtml(ownerName)}</b>${
            telegramUsername ? ` (@${escapeTelegramHtml(telegramUsername)})` : ""
          }\n` +
          `✅ Telegram ID: <code>${escapeTelegramHtml(verifiedTelegramId)}</code>\n` +
          `📍 Manzil: <b>${escapeTelegramHtml(cityAddress)}</b>\n` +
          `🗺 Koordinata: <code>${latitude}, ${longitude}</code>\n` +
          `<a href="${googleMapsUrl}">Google Maps</a> · <a href="${yandexMapsUrl}">Yandex Xarita</a>\n\n` +
          `🔐 YaTT/MChJ, STIR va aloqa raqami bazada <b>AES-256</b> shifri bilan himoyalangan.\n` +
          `Admin paneldagi <b>Restoranlar &rarr; Arizalar</b> bo'limidan tasdiqlang.` +
          (origin ? `\n🔗 ${origin}/admin` : "");

        for (const aid of adminIds) {
          await sendTelegramMessage(aid, msg, {
            ...(origin
              ? {
                  reply_markup: {
                    inline_keyboard: [
                      [{ text: "📍 Google Mapsda ochish", url: googleMapsUrl }],
                      [{ text: "📋 Admin Panelda Ko'rish", web_app: { url: `${origin}/admin` } }],
                    ],
                  },
                }
              : {}),
          }).catch(() => {});
        }

        // Send immediate receipt confirmation to the applicant's verified Telegram bot chat
        const applicantMsg =
          `📩 <b>Hamkorlik arizangiz qabul qilindi!</b>\n\n` +
          `🆔 Ariza kodi: <code>${escapeTelegramHtml(applicationCode)}</code>\n` +
          `🏪 Brend: <b>${escapeTelegramHtml(businessName)}</b> (${escapeTelegramHtml(partnerCategory)})\n` +
          `📍 Manzil: ${escapeTelegramHtml(cityAddress)}\n` +
          `📊 Holat: <b>Ko'rib chiqilmoqda ⏳</b>\n` +
          `⏱ Tekshiruv muddati: odatda <b>24 soat ichida</b> (zarur hollarda qo'shimcha tekshiruv bilan <b>7 ish kunigacha</b>).\n\n` +
          `Administrator arizangizni tekshirgach, <b>tasdiqlanganlik holati va kabinet ma'lumotlari</b> aynan shu Telegram botga yuboriladi!`;
        await sendTelegramMessage(verifiedTelegramId, applicantMsg, {
          reply_markup: {
            inline_keyboard: [[{ text: "📍 Belgilangan manzil", url: googleMapsUrl }]],
          },
        }).catch(() => {});
      }

      res.json({
        ok: true,
        applicationCode,
        businessName,
        partnerCategory,
        entityType,
        latitude,
        longitude,
        telegramNotified: isTelegramConfigured(),
        status: "pending",
      });
    } catch (error) {
      console.error("Partner application submit error:", error);
      res.status(500).json({ error: "Hamkorlik arizasini yuborib bo'lmadi." });
    }
  });

  app.get("/api/partner-applications/status/:code", partnerApplyLimiter, async (req, res) => {
    try {
      const code = String(req.params.code || "").trim().toUpperCase().slice(0, 24);
      if (!/^HMK-[A-Z0-9]{4,12}$/.test(code)) {
        return res.status(400).json({ error: "Ariza kodi noto'g'ri formatda (Masalan: HMK-A1B2C3)." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi hali ulanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select({
          applicationCode: partnerApplications.applicationCode,
          businessName: partnerApplications.businessName,
          partnerCategory: partnerApplications.partnerCategory,
          entityType: partnerApplications.businessType,
          status: partnerApplications.status,
          createdAt: partnerApplications.createdAt,
          reviewedAt: partnerApplications.reviewedAt,
        })
        .from(partnerApplications)
        .where(eq(partnerApplications.applicationCode, code))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ error: "Bunday kodli ariza topilmadi." });
      }
      res.json({ application: rows[0] });
    } catch (error) {
      console.error("Partner application status error:", error);
      res.status(500).json({ error: "Ariza holatini tekshirib bo'lmadi." });
    }
  });

  // Optional SSR SEO HTML renderer for serverless deployments (Vercel)
  if (options.enableSsrHtml) {
    let cachedTemplate: string | null = null;

    const loadHtmlTemplate = async (origin: string): Promise<string> => {
      if (cachedTemplate) return cachedTemplate;
      const candidates = [
        path.join(process.cwd(), "dist", "index.html"),
        path.join(process.cwd(), "index.html"),
      ];
      for (const filePath of candidates) {
        try {
          if (fs.existsSync(filePath)) {
            const content = fs.readFileSync(filePath, "utf-8");
            if (content.includes("id=\"root\"") || content.includes("id='root'")) {
              cachedTemplate = content;
              return content;
            }
          }
        } catch {
          // continue
        }
      }
      // Fallback: fetch static CDN index.html (excluded from rewrite) once per warm instance
      try {
        const resp = await fetch(`${origin}/index.html`, {
          headers: { "X-Internal-SSR-Fetch": "1" },
          signal: AbortSignal.timeout(4000),
        });
        if (resp.ok) {
          const text = await resp.text();
          if (text.includes("id=\"root\"") || text.includes("id='root'")) {
            cachedTemplate = text;
            return text;
          }
        }
      } catch (err) {
        console.warn("SSR template CDN fetch fallback failed:", err);
      }
      return `<!doctype html><html lang="uz"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div></body></html>`;
    };

    app.get("*", async (req, res, next) => {
      const lowerPath = (req.path || "/").toLowerCase();
      if (
        lowerPath.startsWith("/api/") ||
        lowerPath.startsWith("/assets/") ||
        lowerPath.startsWith("/src/") ||
        lowerPath.startsWith("/.well-known/") ||
        lowerPath.startsWith("/oauth/") ||
        lowerPath === "/mcp" ||
        lowerPath.startsWith("/mcp/") ||
        lowerPath === "/store-mcp" ||
        lowerPath.startsWith("/store-mcp/") ||
        lowerPath === "/index.html" ||
        req.get("x-internal-ssr-fetch") === "1"
      ) {
        return next();
      }
      if (/\.[a-z0-9]{1,8}$/i.test(lowerPath) && !lowerPath.endsWith(".html")) {
        return next();
      }
      try {
        const origin = resolveOriginFromSeoRequest(req);
        const [template, seo] = await Promise.all([
          loadHtmlTemplate(origin),
          resolveRouteSeoMetadata(req, origin),
        ]);
        const html = injectSeoMetadataIntoHtml(template, seo);
        res
          .status(200)
          .setHeader("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=3600")
          .setHeader("X-Robots-Tag", seo.robots)
          .type("text/html; charset=utf-8")
          .send(html);
      } catch (err) {
        console.error("Vercel SSR SEO render error:", err);
        next();
      }
    });
  }

  // Safe error handlers so malformed JSON payloads or unexpected errors never leak stack traces
  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && (err.type === "entity.parse.failed" || err instanceof SyntaxError)) {
      return res.status(400).json({ error: "Noto'g'ri JSON ma'lumot yuborildi." });
    }
    if (err && err.type === "entity.too.large") {
      return res.status(413).json({ error: "Yuborilgan fayl hajmi ruxsat etilgan chegaradan katta." });
    }
    if (err) {
      console.error("Unhandled Express middleware error:", err);
      return res.status(500).json({ error: "Kutilmagan server xatoligi yuz berdi." });
    }
    next();
  });

  return app;
}
