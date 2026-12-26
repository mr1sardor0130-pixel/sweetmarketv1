import crypto from "crypto";
import express from "express";
import { and, desc, eq, lt, ne, sql } from "drizzle-orm";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakes,
  apiKeys,
  auditLogs,
  banners,
  birthdayReminders,
  cartItems,
  categories,
  favorites,
  orders,
  products,
  promoCodes,
  promoRedemptions,
  restaurants,
  reviews,
  storeSettings,
  telegramAuthSessions,
  users,
} from "../db/schema.ts";
import {
  AuthenticatedRequest,
  createSessionToken,
  optionalAuth,
  requireAuth,
  timingSafeStringMatch,
} from "../lib/auth.ts";
import { buildAndroidApiDocx } from "../lib/apiDocsDocx.ts";
import {
  detectImageProvider,
  generateAiCakeAndSave,
  ImageProviderMissingError,
  InvalidCakePromptError,
  submitAiCakeQuoteApplication,
} from "../lib/aiCakeService.ts";
import { resolveLegalDocuments } from "../lib/legalDocuments.ts";
import {
  matchesGiftAudience,
  normalizeOnlinePaymentMethod,
  TOLOVGO_GATEWAY_PROVIDERS,
  UNIFIED_PAYMENT_METHOD,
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
import { buildOfficialReceiptData } from "../lib/receiptBuilder.ts";
import { getClientIp, MAX_MONEY_UZS, setNoStoreHeaders } from "../lib/security.ts";
import {
  checkTolovGoPaymentStatus,
  isTolovGoConfiguredAsync,
  sanitizeStoreSettingsForClient,
} from "../lib/tolovgo.ts";
import {
  ensureTelegramWebhook,
  getTelegramBotUsername,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
} from "../lib/telegram.ts";

export type ApiScope = "catalog" | "auth" | "orders" | "ai_cake" | "profile" | "reminders" | "legal";

const perKeyBuckets = new Map<string, { count: number; resetAt: number }>();

function getOriginFromReq(req: express.Request): string | null {
  const host = req.get("x-forwarded-host") || req.get("host");
  const proto = req.get("x-forwarded-proto") || req.protocol;
  return resolvePublicHttpsOrigin(host, proto);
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

function generateNumericCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function normalizeCert(val?: string | null): string {
  return String(val || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-F0-9]/g, "");
}

function checkRateLimit(keyId: number, limitPerMin: number): { allowed: boolean; remaining: number; retryAfter: number } {
  const now = Date.now();
  if (perKeyBuckets.size > 2000) {
    for (const [k, b] of perKeyBuckets.entries()) {
      if (b.resetAt <= now) perKeyBuckets.delete(k);
    }
  }
  const bucketKey = `apikey:${keyId}`;
  const existing = perKeyBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    perKeyBuckets.set(bucketKey, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, remaining: Math.max(0, limitPerMin - 1), retryAfter: 60 };
  }
  if (existing.count >= limitPerMin) {
    const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, remaining: 0, retryAfter };
  }
  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limitPerMin - existing.count),
    retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function createV1ApiRouter() {
  const router = express.Router();

  // Public Documentation Downloads (no API key required so developers can download easily)
  router.get("/docs/docx", async (req, res) => {
    try {
      const origin = getOriginFromReq(req) || "https://sweetmarket.uz";
      let sampleApiKey = "sm_live_android_dev_key_2026";
      let sampleBundleId = "uz.sweetmarket.app";
      let minVersionCode = 1;

      if (isDatabaseConfigured()) {
        const dbReady = await ensureDatabaseReady().catch(() => false);
        if (dbReady) {
          const db = getDb();
          const [keys, canonicalSettings] = await Promise.all([
            db.select().from(apiKeys).where(eq(apiKeys.isActive, true)).limit(1),
            getCanonicalStoreSettings(db),
          ]);
          if (keys[0]) {
            sampleApiKey = keys[0].key;
            sampleBundleId = keys[0].bundleId;
            minVersionCode = Math.max(1, Number(keys[0].minAppVersionCode || 1));
          }
          if (canonicalSettings?.androidMinVersionCode) {
            minVersionCode = Math.max(minVersionCode, Number(canonicalSettings.androidMinVersionCode));
          }
        }
      }

      const buffer = await buildAndroidApiDocx({
        baseUrl: origin,
        sampleApiKey,
        sampleBundleId,
        minVersionCode,
      });

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="SweetMarket_Kotlin_Android_API_Guide.docx"'
      );
      res.send(buffer);
    } catch (err) {
      console.error("V1 docs docx generation error:", err);
      res.status(500).json({ ok: false, error: "DOCX hujjatni yaratib bo'lmadi." });
    }
  });

  router.get("/docs/download", async (req, res) => {
    const format = String(req.query.format || "docx").toLowerCase();
    if (format === "md" || format === "markdown") {
      const origin = getOriginFromReq(req) || "https://sweetmarket.uz";
      const guideContent = `# SweetMarket Kotlin Android Native API Specification (v1)\n\nBase URL: \`${origin}/api/v1/\`\nHeader: \`X-API-Key: sm_live_android_dev_key_2026\`\n\nTo'liq Word (.docx) qo'llanmani yuklab olish: \`${origin}/api/v1/docs/docx\`\n`;
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="SweetMarket_Kotlin_Android_API_Guide.md"');
      return res.send(guideContent);
    }
    return res.redirect(302, "/api/v1/docs/docx");
  });

  // Security & Policy Enforcement Middleware for all /api/v1/* endpoints
  function requireApiKey(requiredScope?: ApiScope) {
    return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const apiKeyHeader = (req.get("x-api-key") || (req.query.api_key as string) || "").trim();
      if (!apiKeyHeader) {
        return res.status(401).json({
          ok: false,
          errorCode: "API_KEY_MISSING",
          error: "X-API-Key header talab qilinadi. Admin panelidan Android API kalitingizni oling.",
        });
      }

      try {
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) {
          return res.status(503).json({
            ok: false,
            errorCode: "DB_UNAVAILABLE",
            error: "Ma'lumotlar bazasi vaqtinchalik mavjud emas.",
          });
        }
        const db = getDb();
        const [keyRows, globalSettings] = await Promise.all([
          db.select().from(apiKeys).where(eq(apiKeys.key, apiKeyHeader)).limit(1),
          getCanonicalStoreSettings(db),
        ]);
        if (globalSettings && globalSettings.platformPaused) {
          return res.status(503).json({
            ok: false,
            errorCode: "PLATFORM_PAUSED",
            error:
              globalSettings.platformPauseMessage ||
              "Platforma faoliyati vaqtincha to'xtatilgan. Tez orada qaytamiz!",
          });
        }
        if (globalSettings && globalSettings.androidApiEnabled === false) {
          return res.status(503).json({
            ok: false,
            errorCode: "ANDROID_API_DISABLED",
            error:
              globalSettings.androidMaintenanceMessage ||
              "Android API tizimi administrator tomonidan vaqtincha to'xtatilgan.",
          });
        }

        const keyRecord = keyRows[0];
        if (!keyRecord) {
          return res.status(403).json({
            ok: false,
            errorCode: "API_KEY_INVALID",
            error: "API kaliti noto'g'ri.",
          });
        }

        if (!keyRecord.isActive) {
          return res.status(403).json({
            ok: false,
            errorCode: "API_KEY_DISABLED",
            error: "Ushbu API kaliti faolsizlantirilgan.",
          });
        }

        // 1. Scope Filter Check
        const scopes = Array.isArray(keyRecord.allowedScopes)
          ? keyRecord.allowedScopes
          : ["catalog", "auth", "orders", "ai_cake", "profile", "reminders", "legal"];
        if (requiredScope && !scopes.includes(requiredScope)) {
          return res.status(403).json({
            ok: false,
            errorCode: "SCOPE_FORBIDDEN",
            error: `Bu kalitda '${requiredScope}' moduli uchun ruxsat o'chirilgan.`,
          });
        }

        // 2. IP Allowlist Filter
        if (keyRecord.allowedIps && keyRecord.allowedIps.trim()) {
          const clientIp = getClientIp(req);
          const allowedList = keyRecord.allowedIps
            .split(/[\s,;]+/)
            .map((ip) => ip.trim())
            .filter(Boolean);
          if (allowedList.length > 0 && !allowedList.includes(clientIp)) {
            return res.status(403).json({
              ok: false,
              errorCode: "IP_NOT_ALLOWED",
              error: `Sizning IP manzilingiz (${clientIp}) ushbu API kalit filtrida ruxsat etilmagan.`,
            });
          }
        }

        // 3. Android Package / Bundle ID Enforcement
        if (keyRecord.enforceBundleId) {
          const reqPkg = (req.get("x-app-package") || "").trim();
          if (!reqPkg || reqPkg !== keyRecord.bundleId) {
            return res.status(403).json({
              ok: false,
              errorCode: "PACKAGE_MISMATCH",
              error: "X-App-Package (Android applicationId) kalitga biriktirilgan paketga mos kelmadi.",
            });
          }
        }

        // 4. Optional APK Signing Certificate SHA-256 Check
        if (keyRecord.sha256Cert && keyRecord.sha256Cert.trim()) {
          const reqCert = normalizeCert(req.get("x-app-cert"));
          const expectedCert = normalizeCert(keyRecord.sha256Cert);
          if (!reqCert || !timingSafeStringMatch(reqCert, expectedCert)) {
            return res.status(403).json({
              ok: false,
              errorCode: "APP_CERT_MISMATCH",
              error: "X-App-Cert SHA-256 ilova imzosi tasdiqlanmadi.",
            });
          }
        }

        // 5. Minimum Android Version Code Check
        const requiredMinVer = Math.max(
          Number(globalSettings?.androidMinVersionCode || 1),
          Number(keyRecord.minAppVersionCode || 1)
        );
        if (requiredMinVer > 1) {
          const appVerRaw = req.get("x-app-version");
          const appVer = appVerRaw ? Number(appVerRaw) : 0;
          if (!Number.isFinite(appVer) || appVer < requiredMinVer) {
            return res.status(426).json({
              ok: false,
              errorCode: "UPDATE_REQUIRED",
              minVersionCode: requiredMinVer,
              error: `Ilova versiyasi eskirgan. Davom etish uchun kamida ${requiredMinVer}-versiyaga yangilang.`,
            });
          }
        }

        // 6. Optional HMAC-SHA256 Request Signature Verification
        if (keyRecord.requireSignature) {
          if (!keyRecord.signingSecret) {
            return res.status(403).json({
              ok: false,
              errorCode: "HMAC_SECRET_NOT_CONFIGURED",
              error: "Kalit uchun HMAC maxfiy kaliti sozlanmagan.",
            });
          }
          const tsHeader = (req.get("x-timestamp") || "").trim();
          const sigHeader = (req.get("x-signature") || "").trim().toLowerCase();
          const tsNum = Number(tsHeader);
          const nowSec = Math.floor(Date.now() / 1000);
          if (!tsHeader || !Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > 300) {
            return res.status(401).json({
              ok: false,
              errorCode: "TIMESTAMP_EXPIRED",
              error: "X-Timestamp noto'g'ri yoki 5 daqiqadan eskirgan.",
            });
          }
          const signPath = req.originalUrl.split("?")[0];
          const payload = `${req.method.toUpperCase()}:${signPath}:${tsHeader}`;
          const expectedSig = crypto
            .createHmac("sha256", keyRecord.signingSecret)
            .update(payload)
            .digest("hex")
            .toLowerCase();
          if (!sigHeader || !timingSafeStringMatch(sigHeader, expectedSig)) {
            return res.status(403).json({
              ok: false,
              errorCode: "INVALID_HMAC_SIGNATURE",
              error: "X-Signature HMAC-SHA256 imzosi tasdiqlanmadi.",
            });
          }
        }

        // 7. Per-Key Sliding Rate Limiter
        const limit = Math.max(10, Number(keyRecord.rateLimitPerMinute || 120));
        const rl = checkRateLimit(keyRecord.id, limit);
        res.setHeader("X-RateLimit-Limit", String(limit));
        res.setHeader("X-RateLimit-Remaining", String(rl.remaining));
        if (!rl.allowed) {
          res.setHeader("Retry-After", String(rl.retryAfter));
          return res.status(429).json({
            ok: false,
            errorCode: "RATE_LIMIT_EXCEEDED",
            retryAfterSeconds: rl.retryAfter,
            error: `So'rovlar limiti (${limit}/min) tugadi. ${rl.retryAfter} soniyadan keyin urinib ko'ring.`,
          });
        }

        // Update usage telemetry non-blockingly
        db.update(apiKeys)
          .set({
            requestCount: sql`${apiKeys.requestCount} + 1`,
            lastUsedAt: new Date(),
          })
          .where(eq(apiKeys.id, keyRecord.id))
          .catch(() => {});

        (req as any).apiKeyRecord = keyRecord;
        next();
      } catch (err) {
        console.error("V1 API key middleware error:", err);
        return res.status(500).json({ ok: false, error: "API himoya tekshiruvida xatolik." });
      }
    };
  }

  // ==================== 1. BOOTSTRAP & CATALOG ====================

  router.get("/bootstrap", requireApiKey("catalog"), optionalAuth, async (req: AuthenticatedRequest, res) => {
    setNoStoreHeaders(res);
    try {
      const db = getDb();
      const [catalog, activeCategories, activeBanners, activeRestaurants, canonicalStoreSettings] =
        await Promise.all([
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
              isActive: restaurants.isActive,
            })
            .from(restaurants)
            .where(eq(restaurants.isActive, true))
            .orderBy(restaurants.id),
          getCanonicalStoreSettings(db),
        ]);

      const restByIdMap = new Map(activeRestaurants.map((r) => [r.id, r]));
      const restByNameMap = new Map(activeRestaurants.map((r) => [r.name.toLowerCase(), r]));

      let currentUser = null;
      let favoriteIds: number[] = [];
      let userCart: any[] = [];
      let userOrders: any[] = [];

      if (req.auth?.userId && req.auth.userId > 0) {
        const uRows = await db.select().from(users).where(eq(users.id, req.auth.userId)).limit(1);
        if (uRows[0] && !uRows[0].isBlocked) {
          currentUser = sanitizeUser(uRows[0]);
          const [favRows, cartRows, ordRows] = await Promise.all([
            db.select().from(favorites).where(eq(favorites.userId, currentUser.id)),
            db.select().from(cartItems).where(eq(cartItems.userId, currentUser.id)).orderBy(desc(cartItems.createdAt)),
            db.select().from(orders).where(eq(orders.userId, currentUser.id)).orderBy(desc(orders.createdAt)).limit(20),
          ]);
          favoriteIds = favRows.map((f) => f.productId);
          userCart = cartRows;
          userOrders = ordRows.map(({ adminNote: _a, ...safe }) => safe);
        }
      }

      const enrichedProducts = catalog.map((p) => {
        const matchedRest =
          (p.restaurantId ? restByIdMap.get(p.restaurantId) : undefined) ||
          restByNameMap.get(String(p.seller || "").toLowerCase());
        const {
          partnerPrice: _pp,
          markupType: _mt,
          markupValue: _mv,
          pricingStatus: _ps,
          isDraft: _draft,
          ...safeProd
        } = p;
        return {
          ...safeProd,
          galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
          sellerVerified: Boolean(matchedRest?.isVerified),
          sellerLogoUrl: matchedRest?.logoUrl || null,
          sellerSlug: matchedRest?.slug || null,
        };
      });

      const tolovgoReady = await isTolovGoConfiguredAsync();

      res.json({
        ok: true,
        imageAiConfigured: Boolean(detectImageProvider()),
        tolovgoConfigured: tolovgoReady,
        paymentGateway: {
          method: UNIFIED_PAYMENT_METHOD,
          displayName: "TolovGo (Payme · Click · Uzum Bank · Uzcard · Humo)",
          providersInside: [...TOLOVGO_GATEWAY_PROVIDERS],
          configured: tolovgoReady,
        },
        botUsername: getTelegramBotUsername() || null,
        categories: activeCategories,
        banners: activeBanners.map(sanitizeBannerForClient),
        restaurants: activeRestaurants,
        products: enrichedProducts,
        storeSettings: sanitizeStoreSettingsForClient(canonicalStoreSettings),
        user: currentUser,
        favoriteProductIds: favoriteIds,
        cartItems: userCart,
        orders: userOrders,
      });
    } catch (err) {
      console.error("V1 bootstrap error:", err);
      res.status(500).json({ ok: false, error: "Boshlang'ich ma'lumotlarni yuklab bo'lmadi." });
    }
  });

  router.get("/categories", requireApiKey("catalog"), async (_req, res) => {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(categories)
        .where(eq(categories.isActive, true))
        .orderBy(categories.sortOrder, categories.id);
      res.json({ ok: true, categories: rows });
    } catch (err) {
      console.error("V1 categories error:", err);
      res.status(500).json({ ok: false, error: "Kategoriyalarni yuklab bo'lmadi." });
    }
  });

  router.get("/banners", requireApiKey("catalog"), async (_req, res) => {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(banners)
        .where(eq(banners.isActive, true))
        .orderBy(banners.sortOrder, banners.id);
      res.json({ ok: true, banners: rows.map(sanitizeBannerForClient) });
    } catch (err) {
      console.error("V1 banners error:", err);
      res.status(500).json({ ok: false, error: "Bannerlarni yuklab bo'lmadi." });
    }
  });

  router.get("/products", requireApiKey("catalog"), async (req, res) => {
    try {
      const db = getDb();
      const category = (req.query.category as string)?.trim();
      const search = (req.query.search as string)?.trim().toLowerCase();
      const minPrice = req.query.minPrice ? Number(req.query.minPrice) : null;
      const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;
      const minRating = Number(req.query.minRating || 0);
      const restaurantId = req.query.restaurantId ? Number(req.query.restaurantId) : null;
      const targetGender = typeof req.query.targetGender === "string" ? req.query.targetGender : "all";
      const targetRecipient =
        typeof req.query.targetRecipient === "string" ? req.query.targetRecipient : "all";
      const specialOfferOnly = req.query.specialOffer === "true";
      const inStockOnly = req.query.inStock === "true";
      const sortBy = (req.query.sortBy as string) || "newest";
      const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
      const offset = Math.max(0, Number(req.query.offset || 0));

      const conditions = [eq(products.isActive, true), eq(products.isDraft, false)];
      if (category && category.toLowerCase() !== "barchasi" && category.toLowerCase() !== "all") {
        conditions.push(eq(products.category, category));
      }
      if (restaurantId != null && Number.isInteger(restaurantId) && restaurantId > 0) {
        conditions.push(eq(products.restaurantId, restaurantId));
      }
      if (specialOfferOnly) {
        conditions.push(eq(products.isSpecialOffer, true));
      }

      let rows = await db.select().from(products).where(and(...conditions));

      if (targetGender !== "all" || targetRecipient !== "all") {
        rows = rows.filter((p) => matchesGiftAudience(p, targetGender, targetRecipient));
      }
      if (search) {
        rows = rows.filter(
          (p) =>
            p.name.toLowerCase().includes(search) ||
            p.seller.toLowerCase().includes(search) ||
            (p.description && p.description.toLowerCase().includes(search))
        );
      }
      if (minPrice != null && Number.isFinite(minPrice) && minPrice > 0) {
        rows = rows.filter((p) => p.price >= minPrice);
      }
      if (maxPrice != null && Number.isFinite(maxPrice) && maxPrice > 0) {
        rows = rows.filter((p) => p.price <= maxPrice);
      }
      if (minRating > 0) {
        rows = rows.filter((p) => Number(p.rating || 4.9) >= minRating);
      }
      if (inStockOnly) {
        rows = rows.filter((p) => Number(p.stock) > 0);
      }

      if (sortBy === "price_asc") {
        rows.sort((a, b) => a.price - b.price);
      } else if (sortBy === "price_desc") {
        rows.sort((a, b) => b.price - a.price);
      } else if (sortBy === "rating") {
        rows.sort((a, b) => Number(b.rating || 4.9) - Number(a.rating || 4.9));
      } else if (sortBy === "popular") {
        rows.sort((a, b) => Number(b.salesCount || 0) - Number(a.salesCount || 0));
      } else {
        rows.sort((a, b) => b.id - a.id);
      }

      const paginated = rows.slice(offset, offset + limit).map((p) => {
        const {
          partnerPrice: _pp,
          markupType: _mt,
          markupValue: _mv,
          pricingStatus: _ps,
          isDraft: _draft,
          ...safeProd
        } = p;
        return {
          ...safeProd,
          galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
        };
      });
      res.json({
        ok: true,
        total: rows.length,
        limit,
        offset,
        products: paginated,
      });
    } catch (err) {
      console.error("V1 products error:", err);
      res.status(500).json({ ok: false, error: "Mahsulotlarni olishda xatolik." });
    }
  });

  router.get("/products/:id", requireApiKey("catalog"), async (req, res) => {
    try {
      const prodId = Number(req.params.id);
      if (!Number.isInteger(prodId) || prodId <= 0) {
        return res.status(400).json({ ok: false, error: "Noto'g'ri mahsulot ID." });
      }
      const db = getDb();
      const rows = await db
        .select()
        .from(products)
        .where(and(eq(products.id, prodId), eq(products.isActive, true), eq(products.isDraft, false)))
        .limit(1);
      if (!rows.length) {
        return res.status(404).json({ ok: false, error: "Mahsulot topilmadi." });
      }
      const {
        partnerPrice: _pp,
        markupType: _mt,
        markupValue: _mv,
        pricingStatus: _ps,
        isDraft: _draft,
        ...safeProd
      } = rows[0];
      const prod = {
        ...safeProd,
        galleryImages: Array.isArray(rows[0].galleryImages) ? rows[0].galleryImages : [],
      };
      const [restRows, prodReviews] = await Promise.all([
        prod.restaurantId
          ? db
              .select({
                id: restaurants.id,
                name: restaurants.name,
                slug: restaurants.slug,
                logoUrl: restaurants.logoUrl,
                isVerified: restaurants.isVerified,
                workingHours: restaurants.workingHours,
                address: restaurants.address,
                pickupAddressNote: restaurants.pickupAddressNote,
                latitude: restaurants.latitude,
                longitude: restaurants.longitude,
              })
              .from(restaurants)
              .where(eq(restaurants.id, prod.restaurantId))
              .limit(1)
          : Promise.resolve([]),
        db
          .select()
          .from(reviews)
          .where(eq(reviews.productId, prodId))
          .orderBy(desc(reviews.createdAt))
          .limit(30),
      ]);
      res.json({
        ok: true,
        product: prod,
        restaurant: restRows[0] || null,
        reviews: prodReviews,
      });
    } catch (err) {
      console.error("V1 product detail error:", err);
      res.status(500).json({ ok: false, error: "Mahsulot ma'lumotini yuklab bo'lmadi." });
    }
  });

  router.get("/restaurants", requireApiKey("catalog"), async (req, res) => {
    try {
      const db = getDb();
      const category = (req.query.category as string)?.trim();
      const search = (req.query.search as string)?.trim().toLowerCase();
      const activeOnly = req.query.active !== "false";
      const acceptsAiOnly = req.query.acceptsCustomAiCakes === "true";
      const verifiedOnly = req.query.verifiedOnly === "true";

      const conditions = [];
      if (activeOnly) {
        conditions.push(eq(restaurants.isActive, true));
      }
      if (category) {
        conditions.push(eq(restaurants.partnerCategory, category));
      }
      if (acceptsAiOnly) {
        conditions.push(eq(restaurants.acceptsCustomAiCakes, true));
      }
      if (verifiedOnly) {
        conditions.push(eq(restaurants.isVerified, true));
      }

      let rows = await db
        .select({
          id: restaurants.id,
          slug: restaurants.slug,
          name: restaurants.name,
          partnerCategory: restaurants.partnerCategory,
          description: restaurants.description,
          address: restaurants.address,
          phone: restaurants.phone,
          specialties: restaurants.specialties,
          logoUrl: restaurants.logoUrl,
          pickupAddressNote: restaurants.pickupAddressNote,
          latitude: restaurants.latitude,
          longitude: restaurants.longitude,
          locationUpdatedAt: restaurants.locationUpdatedAt,
          isVerified: restaurants.isVerified,
          workingHours: restaurants.workingHours,
          isAcceptingOrders: restaurants.isAcceptingOrders,
          minOrderAmount: restaurants.minOrderAmount,
          selfDeliveryEnabled: restaurants.selfDeliveryEnabled,
          customDeliveryHoursMin: restaurants.customDeliveryHoursMin,
          acceptsCustomAiCakes: restaurants.acceptsCustomAiCakes,
          rating: restaurants.rating,
          isActive: restaurants.isActive,
        })
        .from(restaurants)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      if (search) {
        rows = rows.filter(
          (r) =>
            r.name.toLowerCase().includes(search) ||
            (r.description && r.description.toLowerCase().includes(search))
        );
      }

      res.json({
        ok: true,
        total: rows.length,
        restaurants: rows,
      });
    } catch (err) {
      console.error("V1 restaurants error:", err);
      res.status(500).json({ ok: false, error: "Hamkorlarni olishda xatolik." });
    }
  });

  router.get("/legal", requireApiKey("legal"), async (_req, res) => {
    setNoStoreHeaders(res);
    try {
      const db = getDb();
      const canonicalSettings = await getCanonicalStoreSettings(db);
      const legal = resolveLegalDocuments(canonicalSettings);
      res.json({ ok: true, legal });
    } catch (err) {
      console.error("V1 legal error:", err);
      res.status(500).json({ ok: false, error: "Huquqiy hujjatlarni yuklab bo'lmadi." });
    }
  });

  // ==================== 2. AUTH & PROFILE ====================

  router.post("/auth/guest", requireApiKey("auth"), async (req, res) => {
    try {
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
      res.json({
        ok: true,
        token,
        user: sanitizeUser(user),
      });
    } catch (err) {
      console.error("V1 guest auth error:", err);
      res.status(500).json({ ok: false, error: "Mehmon sessiyasi ochib bo'lmadi." });
    }
  });

  router.post("/auth/telegram-code/create", requireApiKey("auth"), async (req, res) => {
    try {
      const origin = getOriginFromReq(req);
      if (isTelegramConfigured() && origin) {
        await ensureTelegramWebhook(origin).catch(() => {});
      }
      const db = getDb();
      const phone = typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 32) : null;

      await db
        .delete(telegramAuthSessions)
        .where(lt(telegramAuthSessions.expiresAt, new Date()))
        .catch(() => {});

      let code = generateNumericCode();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const col = await db
          .select({ id: telegramAuthSessions.id })
          .from(telegramAuthSessions)
          .where(and(eq(telegramAuthSessions.code, code), eq(telegramAuthSessions.status, "pending")))
          .limit(1);
        if (!col.length) break;
        code = generateNumericCode();
      }

      const sessionToken = crypto.randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await db.insert(telegramAuthSessions).values({
        code,
        sessionToken,
        phone: phone || null,
        status: "pending",
        expiresAt,
      });

      const botUsername = getTelegramBotUsername();
      const purpose = req.body?.purpose === "contact" ? "contact" : "auth";
      const deepLink = botUsername ? `https://t.me/${botUsername}?start=${purpose}_${code}` : null;

      res.json({
        ok: true,
        code,
        sessionToken,
        botUsername: botUsername || null,
        deepLink,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (err) {
      console.error("V1 telegram code create error:", err);
      res.status(500).json({ ok: false, error: "Tasdiqlash kodi yaratishda xatolik." });
    }
  });

  router.get("/auth/telegram-code/status", requireApiKey("auth"), async (req, res) => {
    try {
      const sessionToken = typeof req.query.sessionToken === "string" ? req.query.sessionToken.trim() : "";
      if (!sessionToken) {
        return res.status(400).json({ ok: false, error: "sessionToken talab qilinadi." });
      }
      const db = getDb();
      const found = await db
        .select()
        .from(telegramAuthSessions)
        .where(eq(telegramAuthSessions.sessionToken, sessionToken))
        .limit(1);

      if (!found.length) {
        return res.status(404).json({ ok: false, status: "expired" });
      }
      const authRow = found[0];
      if (authRow.status === "pending" && new Date(authRow.expiresAt) < new Date()) {
        return res.json({ ok: true, status: "expired" });
      }

      if (authRow.status === "verified" && authRow.telegramId) {
        const userRows = await db
          .select()
          .from(users)
          .where(eq(users.telegramId, authRow.telegramId))
          .limit(1);
        if (userRows[0]) {
          const user = userRows[0];
          if (user.isBlocked) {
            return res.status(403).json({ ok: false, status: "blocked", error: "Hisobingiz bloklangan." });
          }
          const token = createSessionToken({
            userId: user.id,
            telegramId: user.telegramId,
            role: user.role,
            isMasterAdmin: Boolean(user.isMasterAdmin),
          });
          return res.json({
            ok: true,
            status: "verified",
            token,
            user: sanitizeUser(user),
          });
        }
      }

      res.json({ ok: true, status: authRow.status });
    } catch (err) {
      console.error("V1 telegram code status error:", err);
      res.status(500).json({ ok: false, error: "Telegram holatini tekshirib bo'lmadi." });
    }
  });

  router.get("/me", requireApiKey("profile"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const rows = await db.select().from(users).where(eq(users.id, req.auth!.userId)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ ok: false, error: "Foydalanuvchi topilmadi." });
      }
      res.json({ ok: true, user: sanitizeUser(rows[0]) });
    } catch (err) {
      console.error("V1 me error:", err);
      res.status(500).json({ ok: false, error: "Profilni yuklab bo'lmadi." });
    }
  });

  router.patch("/me", requireApiKey("profile"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const patch: Record<string, any> = { updatedAt: new Date() };
      if (typeof req.body?.firstName === "string" && req.body.firstName.trim()) {
        patch.firstName = req.body.firstName.trim().slice(0, 60);
      }
      if (typeof req.body?.lastName === "string") {
        patch.lastName = req.body.lastName.trim().slice(0, 60) || null;
      }
      if (typeof req.body?.phone === "string") {
        patch.phone = req.body.phone.trim().slice(0, 32) || null;
      }
      if (typeof req.body?.address === "string" && req.body.address.trim()) {
        patch.address = req.body.address.trim().slice(0, 200);
      }
      if (typeof req.body?.birthDate === "string") {
        patch.birthDate = req.body.birthDate.trim().slice(0, 32) || null;
      }
      if (typeof req.body?.favoriteFlavor === "string") {
        patch.favoriteFlavor = req.body.favoriteFlavor.trim().slice(0, 60) || null;
      }
      if (typeof req.body?.preferredPayment === "string" && req.body.preferredPayment.trim()) {
        patch.preferredPayment = normalizeOnlinePaymentMethod(req.body.preferredPayment);
      }
      if (typeof req.body?.notifyOrders === "boolean") {
        patch.notifyOrders = req.body.notifyOrders;
      }
      if (typeof req.body?.notifyPromos === "boolean") {
        patch.notifyPromos = req.body.notifyPromos;
      }
      if (typeof req.body?.onboardingCompleted === "boolean") {
        patch.onboardingCompleted = req.body.onboardingCompleted;
      }

      const updated = await db
        .update(users)
        .set(patch)
        .where(eq(users.id, req.auth!.userId))
        .returning();
      res.json({ ok: true, user: sanitizeUser(updated[0]) });
    } catch (err) {
      console.error("V1 patch me error:", err);
      res.status(500).json({ ok: false, error: "Profilni saqlab bo'lmadi." });
    }
  });

  // ==================== 3. FAVORITES, CART & ORDERS ====================

  router.get("/favorites", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(favorites)
        .where(eq(favorites.userId, req.auth!.userId));
      res.json({ ok: true, favorites: rows });
    } catch (err) {
      console.error("V1 favorites error:", err);
      res.status(500).json({ ok: false, error: "Sevimlilarni yuklab bo'lmadi." });
    }
  });

  router.post("/favorites/toggle", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const productId = Number(req.body?.productId);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ ok: false, error: "Yaroqsiz mahsulot ID." });
      }
      const db = getDb();
      const userId = req.auth!.userId;
      const existing = await db
        .select()
        .from(favorites)
        .where(and(eq(favorites.userId, userId), eq(favorites.productId, productId)))
        .limit(1);

      if (existing.length > 0) {
        await db.delete(favorites).where(eq(favorites.id, existing[0].id));
        return res.json({ ok: true, favorited: false });
      }

      const occasionTag =
        typeof req.body?.occasionTag === "string" && req.body.occasionTag.trim()
          ? req.body.occasionTag.trim().slice(0, 40)
          : "Tantana";

      await db.insert(favorites).values({ userId, productId, occasionTag });
      res.json({ ok: true, favorited: true, occasionTag });
    } catch (err) {
      console.error("V1 favorite toggle error:", err);
      res.status(500).json({ ok: false, error: "Sevimlilarni yangilab bo'lmadi." });
    }
  });

  router.get("/cart", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(cartItems)
        .where(eq(cartItems.userId, req.auth!.userId))
        .orderBy(desc(cartItems.createdAt));
      res.json({ ok: true, cartItems: rows });
    } catch (err) {
      console.error("V1 cart list error:", err);
      res.status(500).json({ ok: false, error: "Savatchani yuklab bo'lmadi." });
    }
  });

  router.post("/cart/add", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const productId = req.body?.productId ? Number(req.body.productId) : null;
      const aiCakeId = req.body?.aiCakeId ? Number(req.body.aiCakeId) : null;
      const requestedQty = Math.max(1, Math.min(20, Number(req.body?.quantity || 1)));
      const db = getDb();
      const userId = req.auth!.userId;

      if (productId && Number.isInteger(productId) && productId > 0) {
        const prodRows = await db
          .select()
          .from(products)
          .where(and(eq(products.id, productId), eq(products.isActive, true)))
          .limit(1);
        if (!prodRows.length) {
          return res.status(404).json({ ok: false, error: "Mahsulot topilmadi." });
        }
        const prod = prodRows[0];
        if (Number(prod.stock) <= 0) {
          return res.status(409).json({ ok: false, error: `"${prod.name}" hozir omborda tugagan.` });
        }
        const existing = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.productId, prod.id)))
          .limit(1);
        if (existing[0]) {
          const nextQty = Math.min(50, Number(prod.stock), existing[0].quantity + requestedQty);
          const updated = await db
            .update(cartItems)
            .set({ quantity: nextQty, unitPrice: prod.price })
            .where(eq(cartItems.id, existing[0].id))
            .returning();
          return res.json({ ok: true, item: updated[0] });
        }
        const inserted = await db
          .insert(cartItems)
          .values({
            userId,
            productId: prod.id,
            customTitle: prod.name,
            imageUrl: prod.imageUrl,
            unitPrice: prod.price,
            quantity: Math.min(Number(prod.stock), requestedQty),
          })
          .returning();
        return res.json({ ok: true, item: inserted[0] });
      }

      if (aiCakeId && Number.isInteger(aiCakeId) && aiCakeId > 0) {
        const cakeRows = await db.select().from(aiCakes).where(eq(aiCakes.id, aiCakeId)).limit(1);
        if (!cakeRows.length || cakeRows[0].userId !== userId || cakeRows[0].deletedByUser) {
          return res.status(404).json({ ok: false, error: "AI tort topilmadi." });
        }
        const cake = cakeRows[0];
        if (
          cake.quoteStatus !== "quoted" ||
          !cake.ownerQuotedPrice ||
          Number(cake.ownerQuotedPrice) < 50000 ||
          Number(cake.ownerQuotedPrice) > MAX_MONEY_UZS
        ) {
          return res.status(400).json({
            ok: false,
            error: "AI tortga hali restoran egasi yakuniy narx belgilamagan.",
          });
        }
        const existingAi = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.aiCakeId, cake.id)))
          .limit(1);
        if (existingAi[0]) {
          const updated = await db
            .update(cartItems)
            .set({
              quantity: Math.min(20, existingAi[0].quantity + requestedQty),
              unitPrice: Number(cake.ownerQuotedPrice),
            })
            .where(eq(cartItems.id, existingAi[0].id))
            .returning();
          return res.json({ ok: true, item: updated[0] });
        }
        const inserted = await db
          .insert(cartItems)
          .values({
            userId,
            aiCakeId: cake.id,
            customTitle: `AI Tort: ${cake.flavor} (${cake.size})`,
            imageUrl: cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
            unitPrice: Number(cake.ownerQuotedPrice),
            quantity: requestedQty,
          })
          .returning();
        return res.json({ ok: true, item: inserted[0] });
      }

      return res.status(400).json({ ok: false, error: "productId yoki aiCakeId ko'rsatilishi kerak." });
    } catch (err) {
      console.error("V1 cart add error:", err);
      res.status(500).json({ ok: false, error: "Savatchaga qo'shib bo'lmadi." });
    }
  });

  router.post("/cart/update", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cartItemId = Number(req.body?.cartItemId);
      const quantity = Number(req.body?.quantity ?? 1);
      if (!Number.isInteger(cartItemId) || cartItemId <= 0) {
        return res.status(400).json({ ok: false, error: "Noto'g'ri cartItemId." });
      }
      const db = getDb();
      const cond = and(eq(cartItems.id, cartItemId), eq(cartItems.userId, req.auth!.userId));
      const existingRows = await db.select().from(cartItems).where(cond).limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ ok: false, error: "Savatchada bunday mahsulot topilmadi." });
      }

      if (!Number.isFinite(quantity) || quantity <= 0) {
        await db.delete(cartItems).where(cond);
        return res.json({ ok: true, removed: true });
      }

      const item = existingRows[0];
      let maxAllowedQty = 20;
      if (item.productId) {
        const prodRows = await db
          .select({ stock: products.stock, isActive: products.isActive })
          .from(products)
          .where(eq(products.id, item.productId))
          .limit(1);
        if (!prodRows.length || !prodRows[0].isActive || Number(prodRows[0].stock) <= 0) {
          await db.delete(cartItems).where(cond);
          return res.json({ ok: true, removed: true });
        }
        maxAllowedQty = Math.max(1, Math.min(50, Number(prodRows[0].stock || 1)));
      }

      const clamped = Math.min(maxAllowedQty, Math.floor(quantity));
      const updated = await db
        .update(cartItems)
        .set({ quantity: clamped })
        .where(cond)
        .returning();
      res.json({ ok: true, item: updated[0] });
    } catch (err) {
      console.error("V1 cart update error:", err);
      res.status(500).json({ ok: false, error: "Savatchani yangilab bo'lmadi." });
    }
  });

  router.post("/checkout/preview", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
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
        return res.status(result.statusCode).json({ ok: false, error: result.error });
      }
      res.json({ ok: true, preview: result.preview });
    } catch (err) {
      console.error("V1 checkout preview error:", err);
      res.status(500).json({ ok: false, error: "Buyurtma hisobini tayyorlab bo'lmadi." });
    }
  });

  router.post("/banners/:id/apply", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const bannerId = Number(req.params.id);
      if (!Number.isInteger(bannerId) || bannerId <= 0) {
        return res.status(400).json({ ok: false, error: "Noto'g'ri aksiya ID." });
      }
      const result = await applyBannerPromoForUser({
        userId: req.auth!.userId,
        bannerId,
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ ok: false, error: result.error });
      }
      res.json({
        ok: true,
        kind: result.kind,
        promoApplied: result.promoApplied,
        addedBonus: result.addedBonus,
        bonusCoins: result.bonusCoins,
        message: result.message,
      });
    } catch (err) {
      console.error("V1 banner apply error:", err);
      res.status(500).json({ ok: false, error: "Aksiyani faollashtirib bo'lmadi." });
    }
  });

  router.post("/promo/redeem", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await redeemPromoCodeForUser({
        userId: req.auth!.userId,
        rawCode: req.body?.code,
        sourceLabel: "android_v1",
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ ok: false, error: result.error });
      }
      res.json({
        ok: true,
        kind: result.kind,
        promoApplied: result.promoApplied,
        addedBonus: result.addedBonus,
        bonusCoins: result.bonusCoins,
        message: result.message,
      });
    } catch (err) {
      console.error("V1 promo error:", err);
      res.status(500).json({ ok: false, error: "Promokodni tekshirib bo'lmadi." });
    }
  });

  router.get("/orders", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(orders)
        .where(eq(orders.userId, req.auth!.userId))
        .orderBy(desc(orders.createdAt))
        .limit(50);
      res.json({
        ok: true,
        orders: rows.map(({ adminNote: _adminNote, ...safe }) => safe),
      });
    } catch (err) {
      console.error("V1 orders list error:", err);
      res.status(500).json({ ok: false, error: "Buyurtmalarni yuklab bo'lmadi." });
    }
  });

  router.post("/orders", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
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

      const safeOrder = result.order
        ? (({ adminNote: _adminNote, attachmentsJson: _atts, ...safe }) => safe)(result.order as any)
        : null;
      res.json({
        ok: true,
        order: safeOrder,
        orderSaved: Boolean(result.orderSaved),
        requiresPaymentRedirect: Boolean(result.requiresPaymentRedirect),
        pendingOrder: result.pendingSession || null,
        orderNumber: result.order?.orderNumber || result.pendingSession?.orderNumber || null,
        totalAmount: result.order?.totalAmount ?? result.pendingSession?.totalAmount ?? 0,
        deliveryFee: result.order?.deliveryFee ?? result.pendingSession?.deliveryFee ?? 0,
        serviceFee: result.order?.serviceFee ?? result.pendingSession?.serviceFee ?? 0,
        bonusCoins: result.bonusCoins,
        pickupBonusAwarded: result.pickupBonusAwarded,
        payUrl: result.payUrl,
        tolovgoPayUrl: result.payUrl,
        tolovgoOrderId:
          result.order?.tolovgoOrderId || result.pendingSession?.tolovgoOrderId || null,
        tolovgoConfigured: Boolean(result.tolovgoConfigured),
        paymentMethod: UNIFIED_PAYMENT_METHOD,
        paymentProviders: [...TOLOVGO_GATEWAY_PROVIDERS],
        paymentError: result.paymentError || null,
      });
    } catch (error: any) {
      const status = Number(error?.statusCode || 500);
      res.status(status).json({
        ok: false,
        error: error?.message || "Buyurtma rasmiylashtirib bo'lmadi.",
      });
    }
  });

  // Create or return TolovGo unified checkout URL for an unpaid order
  router.post("/payments/tolovgo/create", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderRef = req.body?.orderNumber ?? req.body?.orderId;
      if (orderRef === undefined || orderRef === null || String(orderRef).trim() === "") {
        return res.status(400).json({ ok: false, error: "orderNumber yoki orderId majburiy." });
      }
      const result = await createOrRefreshTolovGoLinkForOrder({
        orderIdOrNumber: orderRef,
        userId: req.auth!.userId,
        publicOrigin: getOriginFromReq(req),
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({
          ok: false,
          error: result.error || "TolovGo havolasini yaratib bo'lmadi.",
          tolovgoConfigured: Boolean(result.tolovgoConfigured),
        });
      }
      res.json({
        ok: true,
        orderNumber: result.orderNumber,
        tolovgoOrderId: result.tolovgoOrderId || null,
        payUrl: result.payUrl,
        tolovgoPayUrl: result.payUrl,
        tolovgoConfigured: Boolean(result.tolovgoConfigured),
        paymentMethod: UNIFIED_PAYMENT_METHOD,
        paymentProviders: [...TOLOVGO_GATEWAY_PROVIDERS],
      });
    } catch (err) {
      console.error("V1 TolovGo create error:", err);
      res.status(500).json({ ok: false, error: "TolovGo havolasini yaratib bo'lmadi." });
    }
  });

  // Server-verified TolovGo payment status check for Android polling after Custom Tab checkout
  router.get("/payments/tolovgo/status/:orderNumber", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rawParam = decodeURIComponent(String(req.params.orderNumber || "")).trim();
      const result = await verifyAndFinalizeTolovGoPayment({
        orderNumber: rawParam,
        userId: req.auth!.userId,
        verificationSource: "android_v1_poll",
        publicOrigin: getOriginFromReq(req),
      });

      if (!result.ok && result.statusCode >= 400) {
        return res.status(result.statusCode).json({
          ok: false,
          paid: result.paid,
          saved: result.saved,
          orderNumber: result.orderNumber,
          paymentStatus: result.paymentStatus,
          payUrl: result.payUrl || null,
          tolovgoPayUrl: result.payUrl || null,
          tolovgoConfigured: result.tolovgoConfigured,
          bonusCoins: result.bonusCoins,
          error: result.error || "TolovGo to'lov holatini tekshirib bo'lmadi.",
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
        paymentMethod: UNIFIED_PAYMENT_METHOD,
        payUrl: result.payUrl || null,
        tolovgoPayUrl: result.payUrl || null,
        tolovgoConfigured: result.tolovgoConfigured,
        bonusCoins: result.bonusCoins,
        order: safeOrder,
      });
    } catch (err) {
      console.error("V1 TolovGo status error:", err);
      res.status(500).json({ ok: false, error: "TolovGo to'lov holatini tekshirib bo'lmadi." });
    }
  });

  router.get("/orders/:id/receipt", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ ok: false, error: "Noto'g'ri buyurtma ID." });
      }
      const db = getDb();
      const oRows = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.userId, req.auth!.userId)))
        .limit(1);
      if (!oRows.length) {
        return res.status(404).json({ ok: false, error: "Buyurtma topilmadi." });
      }
      const ord = oRows[0];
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
      res.json({ ok: true, receipt });
    } catch (err) {
      console.error("V1 receipt error:", err);
      res.status(500).json({ ok: false, error: "Chekni yuklab bo'lmadi." });
    }
  });

  router.post("/orders/:id/cancel", requireApiKey("orders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const userId = req.auth!.userId;
      const result = await cancelUnpaidOrderForUser({
        orderId,
        userId,
        actorLabel: `V1 Mijoz #${userId}`,
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ ok: false, error: result.error });
      }
      const { adminNote: _adminNote, attachmentsJson: _atts, ...safeOrder } = result.order;
      res.json({ ok: true, order: safeOrder, bonusCoins: result.bonusCoins });
    } catch (err) {
      console.error("V1 cancel order error:", err);
      res.status(500).json({ ok: false, error: "Buyurtmani bekor qilib bo'lmadi." });
    }
  });

  // ==================== 4. AI CAKE STUDIO & REMINDERS ====================

  router.get("/ai-cakes", requireApiKey("ai_cake"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(aiCakes)
        .where(and(eq(aiCakes.userId, req.auth!.userId), eq(aiCakes.deletedByUser, false)))
        .orderBy(desc(aiCakes.createdAt))
        .limit(30);
      res.json({ ok: true, aiCakes: rows });
    } catch (err) {
      console.error("V1 ai-cakes list error:", err);
      res.status(500).json({ ok: false, error: "AI tortlarni yuklab bo'lmadi." });
    }
  });

  router.post("/ai-cakes/generate", requireApiKey("ai_cake"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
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
        inscriptionText: typeof req.body?.inscriptionText === "string" ? req.body.inscriptionText : "",
        inscriptionColor: typeof req.body?.inscriptionColor === "string" ? req.body.inscriptionColor : null,
        birthdayExtras: Array.isArray(req.body?.birthdayExtras) ? req.body.birthdayExtras : [],
        model: typeof req.body?.model === "string" ? req.body.model : undefined,
        userId: req.auth!.userId,
        preferredRestaurantId: req.body?.preferredRestaurantId ? Number(req.body.preferredRestaurantId) : null,
      });

      res.json({
        ok: true,
        cake: result.cake,
        matchedRestaurant: result.matchedRestaurant,
        imageUrl: result.imageUrl,
      });
    } catch (error: any) {
      if (error instanceof ImageProviderMissingError || error instanceof InvalidCakePromptError) {
        return res.status(400).json({ ok: false, error: error.message });
      }
      console.error("V1 AI cake generate error:", error);
      res.status(500).json({ ok: false, error: "AI tort rasmini yaratishda xatolik." });
    }
  });

  router.post("/ai-cakes/:id/submit-quote", requireApiKey("ai_cake"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cakeId = Number(req.params.id);
      if (!Number.isInteger(cakeId) || cakeId <= 0) {
        return res.status(400).json({ ok: false, error: "Yaroqsiz AI tort ID." });
      }
      const result = await submitAiCakeQuoteApplication({
        cakeId,
        userId: req.auth!.userId,
        restaurantId: req.body?.restaurantId ? Number(req.body.restaurantId) : null,
        note: typeof req.body?.note === "string" ? req.body.note : null,
        publicOrigin: getOriginFromReq(req),
      });
      res.json({ ok: true, ...result });
    } catch (error: any) {
      res.status(Number(error?.statusCode || 500)).json({
        ok: false,
        error: error?.message || "Restoranga ariza yuborib bo'lmadi.",
      });
    }
  });

  router.get("/reminders", requireApiKey("reminders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(birthdayReminders)
        .where(eq(birthdayReminders.userId, req.auth!.userId))
        .orderBy(birthdayReminders.birthMonth, birthdayReminders.birthDay);
      res.json({ ok: true, reminders: rows });
    } catch (err) {
      console.error("V1 reminders error:", err);
      res.status(500).json({ ok: false, error: "Eslatmalarni yuklab bo'lmadi." });
    }
  });

  router.post("/reminders", requireApiKey("reminders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const friendName = String(req.body?.friendName || "").trim().slice(0, 60);
      const relation = String(req.body?.relation || "Do'st").trim().slice(0, 30);
      const birthDate = String(req.body?.birthDate || "").trim().slice(0, 20);
      const notifyDaysBefore = Math.max(0, Math.min(30, Number(req.body?.notifyDaysBefore ?? 3)));
      const parts = birthDate.split("-");
      const birthMonth = parts.length === 3 ? Number(parts[1]) : Number(parts[0]);
      const birthDay = parts.length === 3 ? Number(parts[2]) : Number(parts[1]);

      if (!friendName || !birthMonth || !birthDay) {
        return res.status(400).json({ ok: false, error: "Ism va tug'ilgan sana (YYYY-MM-DD) majburiy." });
      }
      const db = getDb();
      const inserted = await db
        .insert(birthdayReminders)
        .values({
          userId: req.auth!.userId,
          friendName,
          relation,
          birthDate,
          birthMonth,
          birthDay,
          notifyDaysBefore,
          notes: typeof req.body?.notes === "string" ? req.body.notes.trim().slice(0, 160) : null,
        })
        .returning();
      res.json({ ok: true, reminder: inserted[0] });
    } catch (err) {
      console.error("V1 add reminder error:", err);
      res.status(500).json({ ok: false, error: "Eslatma qo'shib bo'lmadi." });
    }
  });

  router.delete("/reminders/:id", requireApiKey("reminders"), requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const reminderId = Number(req.params.id);
      if (!Number.isInteger(reminderId) || reminderId <= 0) {
        return res.status(400).json({ ok: false, error: "Noto'g'ri eslatma ID." });
      }
      const db = getDb();
      const deleted = await db
        .delete(birthdayReminders)
        .where(and(eq(birthdayReminders.id, reminderId), eq(birthdayReminders.userId, req.auth!.userId)))
        .returning({ id: birthdayReminders.id });
      if (!deleted.length) {
        return res.status(404).json({ ok: false, error: "Eslatma topilmadi." });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error("V1 delete reminder error:", err);
      res.status(500).json({ ok: false, error: "Eslatmani o'chirib bo'lmadi." });
    }
  });

  return router;
}
