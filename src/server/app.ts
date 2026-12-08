import crypto from "crypto";
import express from "express";
import { and, desc, eq, lt, ne, sql } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakeDrafts,
  AiCakeDraftPayload,
  aiCakes,
  apiKeys,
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
  restaurants,
  reviews,
  storeSettings,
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
} from "../lib/auth.ts";
import { deleteBlobByUrl, isBlobConfigured, uploadImageToBlob } from "../lib/blob.ts";
import { encryptField } from "../lib/cryptoField.ts";
import { buildOfficialReceiptData } from "../lib/receiptBuilder.ts";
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
import {
  normalizeOnlinePaymentMethod,
  validateConfectioneryPrompt,
} from "../lib/cakeRules.ts";
import {
  awardOrderCompletionRewards,
  createAuthoritativeOrderForUser,
} from "../lib/orderService.ts";
import {
  applySecurityHeaders,
  createRateLimiter,
  MAX_MONEY_UZS,
  parseStrictInt,
} from "../lib/security.ts";
import { resolveLegalDocuments } from "../lib/legalDocuments.ts";
import { checkTolovGoPaymentStatus, isTolovGoConfigured } from "../lib/tolovgo.ts";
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
import { createAdminRouter } from "./adminRoutes.ts";
import { createPartnerRouter } from "./partnerRoutes.ts";

function getAdminAccessFlags(user: any): { canAccessAdmin: boolean; isMasterAdmin: boolean } {
  if (!user || user.isBlocked) {
    return { canAccessAdmin: false, isMasterAdmin: false };
  }
  const envIds = getEnvAdminTelegramIds();
  const matchesEnvId = isEnvAdminTelegramId(user.telegramId);
  const isMasterAdmin = Boolean(user.isMasterAdmin || matchesEnvId);
  const isDbAdmin = user.role === "admin" || user.role === "manager";
  const canAccessAdmin = envIds.length > 0 ? matchesEnvId || isDbAdmin : isDbAdmin;
  return { canAccessAdmin, isMasterAdmin };
}

function sanitizeUser(user: any) {
  if (!user) return null;
  const { totpSecret: _totpSecret, authCode: _authCode, ...safe } = user;
  return safe;
}

export function createApiApp() {
  const app = express();
  app.set("trust proxy", true);
  app.use(applySecurityHeaders);
  app.use(express.json({ limit: "10mb" }));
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

  // Mount Dedicated Partner Restaurant Portal API router (cookie-authenticated)
  app.use("/api/partner/portal", createPartnerRouter());

  // Native Android & Partner Secure API v1 endpoints (API Key auth, advanced filters, Docx/Markdown API Guide download)
  const v1Router = express.Router();

  async function requireApiKey(req: express.Request, res: express.Response, next: express.NextFunction) {
    const apiKeyHeader = req.get("x-api-key") || (req.query.api_key as string);
    if (!apiKeyHeader || typeof apiKeyHeader !== "string") {
      return res.status(401).json({
        ok: false,
        error: "X-API-Key header yoki api_key query parametri talab qilinadi. Iltimos, admin panelidan API kalitingizni kiriting.",
      });
    }

    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ ok: false, error: "Ma'lumotlar bazasi vaqtinchalik mavjud emas." });
      }
      const db = getDb();
      const rows = await db
        .select()
        .from(apiKeys)
        .where(and(eq(apiKeys.key, apiKeyHeader.trim()), eq(apiKeys.isActive, true)))
        .limit(1);

      if (!rows.length) {
        return res.status(403).json({ ok: false, error: "Yaroqsiz yoki faol bo'lmagan API kaliti." });
      }
      (req as any).apiKeyRecord = rows[0];
      next();
    } catch (err) {
      console.error("API Key validation error:", err);
      return res.status(500).json({ ok: false, error: "API kalitini tekshirishda xatolik." });
    }
  }

  v1Router.get("/docs/download", (_req, res) => {
    const guideContent = `# SweetMarket Kotlin Android Native API Specification & Integration Guide

## 1. Authentication (API Key & Security)
Barcha API so'rovlari quyidagi header orqali yuborilishi shart:
- **X-API-Key**: \`sm_live_android_dev_key_2026\` (yoki admin panelidan yaratilgan shaxsiy kalit)
- **Content-Type**: \`application/json\`

---

## 2. Endpoints & Advanced Filters

### A. Mahsulotlar ro'yxati va filterlash
- **URL**: \`GET /api/v1/products\`
- **Query Parametrlar (Filterlar)**:
  - \`category\`: Kategoriya slug (masalan: \`tortlar\`, \`shokolad\`)
  - \`search\`: Mahsulot nomi bo'yicha qidiruv
  - \`minPrice\`: Minimal narx (UZS)
  - \`maxPrice\`: Maksimal narx (UZS)
  - \`minRating\`: Minimal reyting (masalan: \`4.5\`)
  - \`restaurantId\`: Restoran yoki qandolat sexi ID raqami
  - \`sortBy\`: Saralash (\`price_asc\` | \`price_desc\` | \`rating\` | \`newest\`)
  - \`limit\`: Qaytuvchi elementlar soni (standart: 50)
  - \`offset\`: Sahifalash uchun siljish (standart: 0)

### B. Hamkor Restoranlar va Qandolat Sexlari
- **URL**: \`GET /api/v1/restaurants\`
- **Query Parametrlar**:
  - \`category\`: Hamkor turi (\`Pishiriqchi\` | \`Restoran\` | \`Sexchi\`)
  - \`search\`: Nomi bo'yicha qidiruv
  - \`active\`: Faolligi (\`true\` | \`false\`)

---

## 3. Kotlin Retrofit Client Example

\`\`\`kotlin
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.Query
import retrofit2.Response

data class Product(
    val id: Int,
    val name: String,
    val category: String,
    val price: Int,
    val rating: String,
    val imageUrl: String,
    val seller: String,
    val weight: String,
    val prepTime: String
)

data class ProductResponse(
    val ok: Boolean,
    val products: List<Product>
)

interface SweetMarketApi {
    @GET("api/v1/products")
    suspend fun getProducts(
        @Header("X-API-Key") apiKey: String,
        @Query("category") category: String? = null,
        @Query("search") search: String? = null,
        @Query("minPrice") minPrice: Int? = null,
        @Query("maxPrice") maxPrice: Int? = null,
        @Query("sortBy") sortBy: String? = null
    ): Response<ProductResponse>
}
\`\`\`
`;
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="SweetMarket_Kotlin_Android_API_Guide.md"');
    res.send(guideContent);
  });

  v1Router.get("/products", requireApiKey, async (req, res) => {
    try {
      const db = getDb();
      const category = (req.query.category as string)?.trim();
      const search = (req.query.search as string)?.trim().toLowerCase();
      const minPrice = req.query.minPrice ? Number(req.query.minPrice) : null;
      const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;
      const minRating = Number(req.query.minRating || 0);
      const restaurantId = req.query.restaurantId ? Number(req.query.restaurantId) : null;
      const sortBy = (req.query.sortBy as string) || "newest";
      const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
      const offset = Math.max(0, Number(req.query.offset || 0));

      const conditions = [eq(products.isActive, true)];
      if (category) {
        conditions.push(eq(products.category, category));
      }
      if (restaurantId != null && restaurantId > 0) {
        conditions.push(eq(products.restaurantId, restaurantId));
      }

      let rows = await db.select().from(products).where(and(...conditions));

      if (search) {
        rows = rows.filter((p) => p.name.toLowerCase().includes(search) || (p.description && p.description.toLowerCase().includes(search)));
      }
      if (minPrice != null && minPrice > 0) {
        rows = rows.filter((p) => p.price >= minPrice);
      }
      if (maxPrice != null && maxPrice > 0) {
        rows = rows.filter((p) => p.price <= maxPrice);
      }
      if (minRating > 0) {
        rows = rows.filter((p) => Number(p.rating || 4.9) >= minRating);
      }

      if (sortBy === "price_asc") {
        rows.sort((a, b) => a.price - b.price);
      } else if (sortBy === "price_desc") {
        rows.sort((a, b) => b.price - a.price);
      } else if (sortBy === "rating") {
        rows.sort((a, b) => Number(b.rating || 4.9) - Number(a.rating || 4.9));
      } else {
        rows.sort((a, b) => b.id - a.id);
      }

      const paginated = rows.slice(offset, offset + limit);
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

  v1Router.get("/restaurants", requireApiKey, async (req, res) => {
    try {
      const db = getDb();
      const category = (req.query.category as string)?.trim();
      const search = (req.query.search as string)?.trim().toLowerCase();
      const activeOnly = req.query.active !== "false";

      const conditions = [];
      if (activeOnly) {
        conditions.push(eq(restaurants.isActive, true));
      }
      if (category) {
        conditions.push(eq(restaurants.partnerCategory, category));
      }

      let rows = conditions.length > 0 ? await db.select().from(restaurants).where(and(...conditions)) : await db.select().from(restaurants);

      if (search) {
        rows = rows.filter((r) => r.name.toLowerCase().includes(search) || (r.description && r.description.toLowerCase().includes(search)));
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

  app.use("/api/v1", v1Router);

  // Google Search Console verification + SEO Robots & Dynamic Sitemap
  app.get("/google5053840b9156b3d0.html", (_req, res) => {
    res.type("text/html; charset=utf-8").send("google-site-verification: google5053840b9156b3d0.html");
  });

  const sendRobotsTxt = (req: express.Request, res: express.Response) => {
    const origin = getOriginFromReq(req) || "https://sweetmarket.uz";
    res.type("text/plain; charset=utf-8").send(
      [
        "User-agent: *",
        "Allow: /",
        "Allow: /hamkor-bolish",
        "Allow: /become-partner",
        "Allow: /privacy",
        "Allow: /offer",
        "Disallow: /admin",
        "Disallow: /partner",
        "Disallow: /api/",
        `Sitemap: ${origin}/sitemap.xml`,
      ].join("\n")
    );
  };

  app.get("/robots.txt", sendRobotsTxt);
  app.get("/robot.txt", sendRobotsTxt);

  app.get("/sitemap.xml", async (req, res) => {
    const origin = getOriginFromReq(req) || "https://sweetmarket.uz";
    const todayIso = new Date().toISOString().slice(0, 10);
    const urls: Array<{ loc: string; changefreq: string; priority: string }> = [
      { loc: `${origin}/`, changefreq: "daily", priority: "1.0" },
      { loc: `${origin}/hamkor-bolish`, changefreq: "weekly", priority: "0.9" },
      { loc: `${origin}/become-partner`, changefreq: "weekly", priority: "0.7" },
      { loc: `${origin}/privacy`, changefreq: "monthly", priority: "0.6" },
      { loc: `${origin}/offer`, changefreq: "monthly", priority: "0.6" },
    ];

    try {
      const dbPromise = (async () => {
        const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
        if (!dbReady) return;
        const db = getDb();
        const [activeProds, activeRests] = await Promise.all([
          db.select({ id: products.id }).from(products).where(eq(products.isActive, true)),
          db.select({ id: restaurants.id, slug: restaurants.slug }).from(restaurants).where(eq(restaurants.isActive, true)),
        ]);
        for (const p of activeProds) {
          urls.push({
            loc: `${origin}/product/${p.id}`,
            changefreq: "weekly",
            priority: "0.8",
          });
        }
        for (const r of activeRests) {
          const restIdentifier = r.slug || r.id;
          urls.push({
            loc: `${origin}/partner-store/${restIdentifier}`,
            changefreq: "weekly",
            priority: "0.8",
          });
        }
      })();

      const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 2500));
      await Promise.race([dbPromise, timeoutPromise]);
    } catch (err) {
      console.error("Sitemap dynamic database fetch error:", err);
    }

    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls
        .map(
          (u) =>
            `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
        )
        .join("\n") +
      `\n</urlset>`;
    res.type("application/xml").send(xml);
  });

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

  // Bootstrap state (real catalog, categories, banners, store settings, session user, favorites, cart, orders, AI cakes)
  app.get("/api/bootstrap", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await tryAutoSetupWebhook(req);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const imageProvider = detectImageProvider();

      if (!dbReady) {
        return res.json({
          dbConnected: false,
          blobConfigured: isBlobConfigured(),
          telegramConfigured: isTelegramConfigured(),
          imageAiConfigured: Boolean(imageProvider),
          imageProvider,
          botUsername: getTelegramBotUsername() || null,
          products: [],
          categories: [],
          banners: [],
          restaurants: [],
          storeSettings: null,
          user: null,
          canAccessAdmin: false,
          isMasterAdmin: false,
          isRestaurantPartner: false,
          favoriteProductIds: [],
          favoriteOccasions: {},
          cartItems: [],
          orders: [],
          aiCakes: [],
          mediaFiles: [],
        });
      }

      const db = getDb();
      const [catalog, activeCategories, activeBanners, activeRestaurants, settingsRows] = await Promise.all([
        db.select().from(products).where(eq(products.isActive, true)).orderBy(products.id),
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
        db.select().from(storeSettings).limit(1),
      ]);

      const restNameMap = new Map(activeRestaurants.map((r) => [r.id, r.name]));
      const restByIdMap = new Map(activeRestaurants.map((r) => [r.id, r]));
      const restByNameMap = new Map(activeRestaurants.map((r) => [r.name.toLowerCase(), r]));

      let currentUser = null;
      let favoriteIds: number[] = [];
      const favoriteOccasions: Record<string, string> = {};
      let userCart: any[] = [];
      let userOrders: any[] = [];
      let userAiCakes: any[] = [];
      let userDrafts: any[] = [];
      let userBirthdayReminders: any[] = [];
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
          const [favRows, cartRows, orderRows, cakeRows, draftRows, reminderRows, mediaRows, allRestaurants] = await Promise.all([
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
          recentMedia = mediaRows;
        }
      }

      const adminFlags = getAdminAccessFlags(currentUser);

      const enrichedProducts = catalog.map((p) => {
        const matchedRest =
          (p.restaurantId ? restByIdMap.get(p.restaurantId) : undefined) ||
          restByNameMap.get(String(p.seller || "").toLowerCase());
        return {
          ...p,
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

      res.json({
        dbConnected: true,
        blobConfigured: isBlobConfigured(),
        telegramConfigured: isTelegramConfigured(),
        tolovgoConfigured: isTolovGoConfigured(),
        imageAiConfigured: Boolean(imageProvider),
        imageProvider,
        botUsername: getTelegramBotUsername() || null,
        products: enrichedProducts,
        categories: activeCategories,
        banners: activeBanners,
        restaurants: activeRestaurants,
        storeSettings: settingsRows[0] || null,
        user: sanitizeUser(currentUser),
        canAccessAdmin: adminFlags.canAccessAdmin,
        isMasterAdmin: adminFlags.isMasterAdmin,
        isRestaurantPartner,
        favoriteProductIds: favoriteIds,
        favoriteOccasions,
        cartItems: userCart,
        orders: userOrders,
        aiCakes: userAiCakes,
        aiCakeDrafts: userDrafts,
        birthdayReminders: userBirthdayReminders,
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
          syncedAt: new Date().toISOString(),
        });
      }

      const db = getDb();
      const [catalog, activeRestaurants, settingsRows] = await Promise.all([
        db.select().from(products).where(eq(products.isActive, true)).orderBy(products.id),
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
        db.select().from(storeSettings).limit(1),
      ]);

      const restNameMap = new Map(activeRestaurants.map((r) => [r.id, r.name]));
      const restByIdMap = new Map(activeRestaurants.map((r) => [r.id, r]));
      const restByNameMap = new Map(activeRestaurants.map((r) => [r.name.toLowerCase(), r]));

      const enrichedProducts = catalog.map((p) => {
        const matchedRest =
          (p.restaurantId ? restByIdMap.get(p.restaurantId) : undefined) ||
          restByNameMap.get(String(p.seller || "").toLowerCase());
        return {
          ...p,
          sellerVerified: Boolean(matchedRest?.isVerified),
          sellerLogoUrl: matchedRest?.logoUrl || null,
          sellerSlug: matchedRest?.slug || null,
        };
      });

      let userCart: any[] = [];
      let userOrders: any[] = [];
      let userAiCakes: any[] = [];

      if (req.auth?.userId && req.auth.userId > 0) {
        const [cartRows, orderRows, cakeRows] = await Promise.all([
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
        ]);
        userCart = cartRows;
        userOrders = orderRows.map(({ adminNote: _adminNote, attachmentsJson: _atts, ...safeOrd }) => safeOrd);
        userAiCakes = cakeRows.map((c) => ({
          ...c,
          matchedRestaurantName: c.matchedRestaurantId ? restNameMap.get(c.matchedRestaurantId) || null : null,
        }));
      }

      res.json({
        dbConnected: true,
        products: enrichedProducts,
        restaurants: activeRestaurants,
        storeSettings: settingsRows[0] || null,
        cartItems: userCart,
        orders: userOrders,
        aiCakes: userAiCakes,
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Live-sync error:", error);
      res.status(500).json({ error: "Ma'lumotlarni yangilab bo'lmadi." });
    }
  });

  // Public Legal Documents (Maxfiylik siyosati & Ommaviy oferta)
  app.get("/api/legal", async (_req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.json(resolveLegalDocuments(null));
      }
      const db = getDb();
      const rows = await db.select().from(storeSettings).limit(1);
      res.json(resolveLegalDocuments(rows[0] || null));
    } catch (error) {
      console.error("Legal documents load error:", error);
      res.json(resolveLegalDocuments(null));
    }
  });

  // Public products list
  app.get("/api/products", async (_req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.json({ products: [], dbConnected: false });
      }
      const db = getDb();
      const rows = await db
        .select()
        .from(products)
        .where(eq(products.isActive, true))
        .orderBy(products.id);
      res.json({ products: rows, dbConnected: true });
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
        isMasterAdmin: false,
      });
    } catch (error) {
      console.error("Guest session creation error:", error);
      res.status(500).json({ error: "Sessiya ochib bo'lmadi." });
    }
  });

  // Telegram Mini App (WebApp) instant HMAC-SHA256 authentication
  app.post("/api/auth/telegram-webapp", authGuestLimiter, async (req, res) => {
    try {
      const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
      const botToken = getTelegramBotToken();

      if (!botToken) {
        return res.status(503).json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan." });
      }

      const tgUser = verifyTelegramWebAppInitData(initData, botToken);
      if (!tgUser) {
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
    res.json({ ok: true });
  });

  // Create special 6-digit numeric login code for Telegram Bot Auth
  app.post("/api/auth/telegram-code/create", tgCodeCreateLimiter, async (req, res) => {
    try {
      await tryAutoSetupWebhook(req);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon ma'lumotlar bazasi hali ulanmagan." });
      }

      const phone =
        typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 32) : null;
      const db = getDb();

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

      if (authRow.status === "verified" && authRow.telegramId) {
        const userRows = await db
          .select()
          .from(users)
          .where(eq(users.telegramId, authRow.telegramId))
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
            token,
            user: sanitizeUser(user),
            canAccessAdmin: flags.canAccessAdmin,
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

      const isAdminActor = req.auth?.role === "admin" || req.auth?.role === "manager";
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
      res.status(400).json({ error: error.message || "Faylni Blob bazasiga yuklab bo'lmadi." });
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

      await db
        .update(favorites)
        .set({ occasionTag })
        .where(and(eq(favorites.userId, userId), eq(favorites.productId, productId)));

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
          const nextQty = Math.min(50, availableStock, existing[0].quantity + 1);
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
            .set({ quantity: Math.min(20, existingAi[0].quantity + 1), unitPrice: resolvedPrice })
            .where(eq(cartItems.id, existingAi[0].id))
            .returning();
          return res.json({ item: updated[0] });
        }
      }

      const inserted = await db
        .insert(cartItems)
        .values({
          userId,
          productId: resolvedProductId,
          aiCakeId: resolvedAiCakeId,
          customTitle: resolvedTitle,
          imageUrl: resolvedImage,
          unitPrice: resolvedPrice,
          quantity: 1,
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

      let maxAllowedQty = 50;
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

      res.json({ item: updated[0] || null });
    } catch (error) {
      console.error("Cart update error:", error);
      res.status(500).json({ error: "Savatchani yangilab bo'lmadi." });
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

      const { adminNote: _adminNote, attachmentsJson: _atts, ...safeOrderForCustomer } =
        result.order as any;

      res.json({
        order: safeOrderForCustomer,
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

  // TolovGo Server-Verified Callback (GET or POST from pay.tolovgo.uz)
  const handleTolovGoCallback = async (req: express.Request, res: express.Response) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ ok: false, error: "Database unavailable" });
      }
      const db = getDb();
      const rawOrderNum =
        typeof req.query?.order === "string"
          ? req.query.order.trim()
          : typeof req.body?.order === "string"
          ? req.body.order.trim()
          : "";
      const rawTolovgoId =
        typeof req.query?.order_id === "string"
          ? req.query.order_id.trim()
          : req.body?.order_id != null
          ? String(req.body.order_id).trim()
          : req.body?.id != null
          ? String(req.body.id).trim()
          : "";

      let orderRow: any = null;
      if (rawTolovgoId) {
        const rows = await db
          .select()
          .from(orders)
          .where(eq(orders.tolovgoOrderId, rawTolovgoId))
          .limit(1);
        orderRow = rows[0] || null;
      }
      if (!orderRow && rawOrderNum) {
        const normalizedNum = rawOrderNum.startsWith("#") ? rawOrderNum : `#${rawOrderNum}`;
        const rows = await db
          .select()
          .from(orders)
          .where(eq(orders.orderNumber, normalizedNum))
          .limit(1);
        orderRow = rows[0] || null;
      }

      if (!orderRow) {
        return res.status(404).json({ ok: false, error: "Buyurtma topilmadi." });
      }

      if (orderRow.status === "cancelled" || orderRow.paymentStatus === "refunded") {
        return res.status(400).json({ ok: false, paid: false, error: "Buyurtma bekor qilingan." });
      }

      if (orderRow.paymentStatus === "paid") {
        await awardOrderCompletionRewards(orderRow.id);
        return res.json({ ok: true, paid: true, orderNumber: orderRow.orderNumber });
      }

      // Strictly bind callback verification ONLY to server-issued orderRow.tolovgoOrderId
      if (!orderRow.tolovgoOrderId) {
        return res.status(400).json({ ok: false, paid: false, error: "TolovGo invoice ID biriktirilmagan." });
      }
      if (rawTolovgoId && rawTolovgoId !== String(orderRow.tolovgoOrderId)) {
        await db.insert(auditLogs).values({
          actor: "Security",
          action: "payment_id_mismatch",
          entityType: "orders",
          entityId: String(orderRow.id),
          details: `${orderRow.orderNumber}: kelgan order_id (${rawTolovgoId}) kutilgan (${orderRow.tolovgoOrderId}) bilan mos emas`,
        });
        return res.status(403).json({ ok: false, paid: false, error: "To'lov invoice ID mos kelmadi." });
      }

      const verifyId = String(orderRow.tolovgoOrderId);
      const verified = await checkTolovGoPaymentStatus(verifyId);
      if (verified.ok && verified.paid) {
        const expectedAmount = Math.round(Number(orderRow.totalAmount || 0));
        const verifiedAmount = verified.amount != null ? Math.round(Number(verified.amount)) : null;

        if (verifiedAmount === null || !Number.isFinite(verifiedAmount) || verifiedAmount < expectedAmount) {
          await db.insert(auditLogs).values({
            actor: "Security",
            action: "payment_amount_mismatch",
            entityType: "orders",
            entityId: String(orderRow.id),
            details: `${orderRow.orderNumber}: TolovGo summasi (${verifiedAmount ?? "null"} so'm) buyurtma summasidan (${expectedAmount} so'm) kam!`,
          });
          return res.status(400).json({
            ok: false,
            paid: false,
            error: "To'lov summasi buyurtma summasiga mos kelmadi.",
          });
        }

        // Atomic transition prevents concurrent duplicate notifications / reward crediting
        const transitioned = await db
          .update(orders)
          .set({ paymentStatus: "paid", updatedAt: new Date() })
          .where(and(eq(orders.id, orderRow.id), ne(orders.paymentStatus, "paid")))
          .returning();

        if (transitioned.length > 0) {
          const rewardRes = await awardOrderCompletionRewards(orderRow.id);

          await db.insert(auditLogs).values({
            actor: "TolovGo",
            action: "payment_verified",
            entityType: "orders",
            entityId: String(orderRow.id),
            details: `${orderRow.orderNumber} to'lovi TolovGo orqali tasdiqlandi (${verifiedAmount.toLocaleString()} so'm)`,
          });

          const custRows = await db.select().from(users).where(eq(users.id, orderRow.userId)).limit(1);
          if (custRows[0]?.telegramId && isTelegramConfigured()) {
            const rewardNote =
              rewardRes.credited && rewardRes.amount > 0
                ? `\n🎁 <b>Bonus & Keshbek:</b> +${rewardRes.amount.toLocaleString()} so'm hisobingizga qo'shildi!`
                : "";
            await sendTelegramMessage(
              custRows[0].telegramId,
              `✅ <b>To'lov tasdiqlandi!</b>\nBuyurtma: <b>${escapeTelegramHtml(orderRow.orderNumber)}</b>\nSumma: <b>${expectedAmount.toLocaleString()} so'm</b> (TolovGo onlayn)${rewardNote}\n\nBuyurtmangiz tez orada tayyorlanadi!`
            );
          }
        }

        return res.json({ ok: true, paid: true, orderNumber: orderRow.orderNumber });
      }

      return res.json({
        ok: true,
        paid: false,
        status: verified.status || orderRow.paymentStatus,
        orderNumber: orderRow.orderNumber,
      });
    } catch (error) {
      console.error("TolovGo callback error:", error);
      return res.status(500).json({ ok: false, error: "Callback tekshiruv xatosi." });
    }
  };
  app.get("/api/payments/tolovgo/callback", paymentLimiter, handleTolovGoCallback);
  app.post("/api/payments/tolovgo/callback", paymentLimiter, handleTolovGoCallback);

  // Authenticated client-facing check for TolovGo payment status
  app.get("/api/payments/tolovgo/status/:orderNumber", requireAuth, paymentLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rawParam = decodeURIComponent(String(req.params.orderNumber || "")).trim();
      const normalized = rawParam.startsWith("#") ? rawParam : `#${rawParam}`;
      const rows = await db
        .select()
        .from(orders)
        .where(and(eq(orders.orderNumber, normalized), eq(orders.userId, req.auth!.userId)))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      let ord = rows[0];
      let latestBonusCoins: number | null = null;

      if (
        ord.paymentStatus !== "paid" &&
        ord.status !== "cancelled" &&
        ord.tolovgoOrderId &&
        isTolovGoConfigured()
      ) {
        const verified = await checkTolovGoPaymentStatus(ord.tolovgoOrderId);
        const expectedAmount = Math.round(Number(ord.totalAmount || 0));
        const verifiedAmount = verified.amount != null ? Math.round(Number(verified.amount)) : null;

        if (verified.ok && verified.paid) {
          if (verifiedAmount !== null && Number.isFinite(verifiedAmount) && verifiedAmount >= expectedAmount) {
            const updated = await db
              .update(orders)
              .set({ paymentStatus: "paid", updatedAt: new Date() })
              .where(and(eq(orders.id, ord.id), ne(orders.paymentStatus, "paid")))
              .returning();
            if (updated[0]) {
              ord = updated[0];
              await db.insert(auditLogs).values({
                actor: "TolovGo",
                action: "payment_verified",
                entityType: "orders",
                entityId: String(ord.id),
                details: `${ord.orderNumber} to'lovi tekshiruv orqali tasdiqlandi (${verifiedAmount.toLocaleString()} so'm)`,
              });
            }
          } else {
            await db.insert(auditLogs).values({
              actor: "Security",
              action: "payment_amount_mismatch",
              entityType: "orders",
              entityId: String(ord.id),
              details: `${ord.orderNumber}: status tekshiruvi summasi (${verifiedAmount ?? "null"}) < (${expectedAmount})`,
            });
          }
        }
      }

      if (ord.paymentStatus === "paid") {
        const rewardRes = await awardOrderCompletionRewards(ord.id);
        if (rewardRes.bonusCoins !== null) {
          latestBonusCoins = rewardRes.bonusCoins;
        }
      }
      if (latestBonusCoins === null) {
        const uRows = await db
          .select({ bonusCoins: users.bonusCoins })
          .from(users)
          .where(eq(users.id, req.auth!.userId))
          .limit(1);
        latestBonusCoins = uRows[0]?.bonusCoins ?? null;
      }

      res.json({
        orderNumber: ord.orderNumber,
        paymentStatus: ord.paymentStatus,
        payUrl: ord.tolovgoPayUrl,
        tolovgoConfigured: isTolovGoConfigured(),
        bonusCoins: latestBonusCoins,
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

      const patchData: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.address === "string" && req.body.address.trim()) {
        patchData.address = req.body.address.trim().slice(0, 200);
      }
      if (typeof req.body?.phone === "string" && req.body.phone.trim()) {
        patchData.phone = req.body.phone.trim().slice(0, 32);
      }
      if (typeof req.body?.firstName === "string" && req.body.firstName.trim()) {
        patchData.firstName = req.body.firstName.trim().slice(0, 80);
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

      const updated = await db
        .update(users)
        .set(patchData)
        .where(eq(users.id, userId))
        .returning();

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
      await db
        .delete(aiCakeDrafts)
        .where(and(eq(aiCakeDrafts.id, draftId), eq(aiCakeDrafts.userId, req.auth!.userId)));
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
      await db
        .delete(birthdayReminders)
        .where(and(eq(birthdayReminders.id, reminderId), eq(birthdayReminders.userId, req.auth!.userId)));
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete birthday reminder error:", error);
      res.status(500).json({ error: "Eslatmani o'chirib bo'lmadi." });
    }
  });

  // Redeem Promo Code against real Neon promo_codes table (atomic duplicate-safe & rate-limited)
  app.post("/api/profile/promo", requireAuth, promoLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const code =
        typeof req.body?.code === "string"
          ? req.body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "")
          : "";
      if (!code || code.length < 3 || code.length > 32) {
        return res.status(400).json({ error: "Yaroqli promokod kiriting." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const promoRows = await db
        .select()
        .from(promoCodes)
        .where(eq(promoCodes.code, code))
        .limit(1);

      if (!promoRows.length) {
        return res.status(404).json({ error: "Bunday promokod topilmadi." });
      }

      const promo = promoRows[0];
      if (!promo.isActive) {
        return res.status(400).json({ error: "Bu promokod hozirda faol emas." });
      }
      if (promo.expiresAt && new Date(promo.expiresAt) < new Date()) {
        return res.status(400).json({ error: "Promokod muddati tugagan." });
      }
      if (promo.usedCount >= promo.maxUses) {
        return res.status(400).json({ error: "Promokoddan foydalanish limiti tugagan." });
      }

      const alreadyUsed = await db
        .select()
        .from(promoRedemptions)
        .where(and(eq(promoRedemptions.promoId, promo.id), eq(promoRedemptions.userId, userId)))
        .limit(1);

      if (alreadyUsed.length > 0) {
        return res.status(409).json({ error: "Siz bu promokoddan allaqachon foydalangansiz." });
      }

      const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!userRows.length) {
        return res.status(404).json({ error: "Foydalanuvchi topilmadi." });
      }
      if (userRows[0].isBlocked) {
        return res.status(403).json({ error: "Hisobingiz bloklangan." });
      }

      if (promo.discountType === "bonus_coins") {
        const safeBonusVal = Math.max(0, Math.min(1_000_000, Math.round(Number(promo.value || 0))));
        if (safeBonusVal <= 0) {
          return res.status(400).json({ error: "Promokod qiymati yaroqsiz." });
        }

        // Insert redemption record FIRST with ON CONFLICT DO NOTHING so concurrent requests cannot race
        const claimed = await db
          .insert(promoRedemptions)
          .values({ promoId: promo.id, userId })
          .onConflictDoNothing()
          .returning({ id: promoRedemptions.id });

        if (!claimed.length) {
          return res.status(409).json({ error: "Siz bu promokoddan allaqachon foydalangansiz." });
        }

        const incremented = await db
          .update(promoCodes)
          .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
          .where(
            and(
              eq(promoCodes.id, promo.id),
              eq(promoCodes.isActive, true),
              sql`${promoCodes.usedCount} < ${promoCodes.maxUses}`
            )
          )
          .returning();

        if (!incremented.length) {
          await db.delete(promoRedemptions).where(eq(promoRedemptions.id, claimed[0].id));
          return res.status(400).json({ error: "Promokoddan foydalanish limiti tugagan." });
        }

        const updated = await db
          .update(users)
          .set({
            bonusCoins: sql`${users.bonusCoins} + ${safeBonusVal}`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning();

        await db.insert(auditLogs).values({
          actor: userRows[0].firstName || `User #${userId}`,
          action: "promo_bonus_redeemed",
          entityType: "promo_codes",
          entityId: String(promo.id),
          details: `${promo.code}: +${safeBonusVal.toLocaleString()} so'm bonus`,
        });

        return res.json({
          user: sanitizeUser(updated[0]),
          promo: incremented[0],
          addedBonus: safeBonusVal,
        });
      }

      // Percent/fixed promo validated for checkout
      res.json({
        user: sanitizeUser(userRows[0]),
        promo,
        addedBonus: 0,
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
      const allUsers = await db.select().from(users);
      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      res.json({
        restaurants: owned,
        quotes: relevantCakes.map((c) => ({
          ...c,
          matchedRestaurantName: c.matchedRestaurantId ? restMap.get(c.matchedRestaurantId) || null : null,
          creatorName: c.userId ? userMap.get(c.userId)?.firstName || "Mijoz" : "Mehmon",
          creatorPhone: c.userId ? userMap.get(c.userId)?.phone || null : null,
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

  // Customer Self-Service Order Cancellation (only unpaid pending orders)
  app.post("/api/orders/:id/cancel", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const oRows = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
        .limit(1);
      if (!oRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const ord = oRows[0];
      if (ord.status !== "pending") {
        return res.status(409).json({
          error: "Buyurtma allaqachon tayyorlanishga o'tgan yoki yakunlangan. Bekor qilish uchun admin bilan bog'laning.",
        });
      }
      if (ord.paymentStatus === "paid") {
        return res.status(409).json({
          error: "Onlayn to'langan buyurtmani bekor qilish va qaytarish uchun operatorga murojaat qiling.",
        });
      }

      const updatedRows = await db
        .update(orders)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), eq(orders.status, "pending")))
        .returning();

      if (!updatedRows.length) {
        return res.status(409).json({ error: "Buyurtma holati o'zgarib ulgurgan." });
      }
      const updated = updatedRows[0];

      // Refund bonus coins if bonus was applied
      let newBonusCoins: number | null = null;
      const refundBonus = Math.max(0, Number(ord.bonusUsed || 0));
      if (refundBonus > 0) {
        const uUpdated = await db
          .update(users)
          .set({
            bonusCoins: sql`${users.bonusCoins} + ${refundBonus}`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning({ bonusCoins: users.bonusCoins });
        newBonusCoins = uUpdated[0]?.bonusCoins ?? null;
      } else {
        const uRows = await db
          .select({ bonusCoins: users.bonusCoins })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        newBonusCoins = uRows[0]?.bonusCoins ?? null;
      }

      // Restore stock for catalog items
      const items = Array.isArray(ord.itemsJson) ? ord.itemsJson : [];
      for (const it of items) {
        if (it.productId && Number(it.quantity || 0) > 0) {
          const qty = Math.max(1, Math.round(Number(it.quantity || 1)));
          await db
            .update(products)
            .set({ stock: sql`${products.stock} + ${qty}` })
            .where(eq(products.id, it.productId))
            .catch(() => {});
        }
      }

      await db.insert(auditLogs).values({
        actor: `Mijoz #${userId}`,
        action: "customer_order_cancelled",
        entityType: "orders",
        entityId: String(orderId),
        details: `${ord.orderNumber} bekor qilindi${refundBonus > 0 ? ` (+${refundBonus} so'm bonus qaytarildi)` : ""}`,
      });

      if (isTelegramConfigured()) {
        const adminIds = getEnvAdminTelegramIds();
        const msg = `❌ <b>Mijoz buyurtmani bekor qildi</b>\n\n🧾 Buyurtma: <b>${escapeTelegramHtml(ord.orderNumber)}</b>\n💰 Summa: <b>${Number(ord.totalAmount || 0).toLocaleString()} so'm</b>`;
        for (const aid of adminIds) {
          await sendTelegramMessage(aid, msg).catch(() => {});
        }
        if (ord.restaurantId) {
          const rRows = await db
            .select({ ownerTelegramId: restaurants.ownerTelegramId })
            .from(restaurants)
            .where(eq(restaurants.id, ord.restaurantId))
            .limit(1);
          if (rRows[0]?.ownerTelegramId) {
            await sendTelegramMessage(rRows[0].ownerTelegramId, msg).catch(() => {});
          }
        }
      }

      const { adminNote: _adminNote, attachmentsJson: _atts, ...safeOrder } = updated;
      res.json({ order: safeOrder, bonusCoins: newBonusCoins });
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
      const restaurantId = req.body?.restaurantId ? Number(req.body.restaurantId) : null;
      const rating = Math.round(Number(req.body?.rating || 0));
      const comment =
        typeof req.body?.comment === "string" ? req.body.comment.trim().slice(0, 500) : "";

      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ error: "Baho 1 dan 5 gacha bo'lishi kerak." });
      }
      if (!orderId && !productId) {
        return res.status(400).json({ error: "Buyurtma yoki mahsulot tanlanishi kerak." });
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

      const resolvedRestId = restaurantId || matchedOrder.restaurantId || null;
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

  // Public Partner Onboarding Application ("Hamkor bo'ling") with AES-256 Encryption + Telegram Admin Alert
  app.post("/api/partner-applications", partnerApplyLimiter, async (req, res) => {
    try {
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
      const telegramUsername =
        typeof req.body?.telegramUsername === "string"
          ? req.body.telegramUsername.trim().replace(/^@+/, "").slice(0, 64) || null
          : null;
      const telegramId =
        typeof req.body?.telegramId === "string"
          ? req.body.telegramId.trim().replace(/[^0-9-]/g, "").slice(0, 32) || null
          : null;
      const cityAddress = String(req.body?.cityAddress || "").trim().slice(0, 200);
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

      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi hali ulanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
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
        telegramId,
        cityAddress,
        specialties,
        description,
        status: "pending",
      });

      await db.insert(auditLogs).values({
        actor: `Ariza: ${businessName}`,
        action: "partner_application_submitted",
        entityType: "partner_applications",
        entityId: applicationCode,
        details: `${partnerCategory} · ${entityType} | ${cityAddress} (YaTT/MChJ ma'lumotlari AES-256 shifrlandi)`,
      });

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
          `📍 Manzil: <b>${escapeTelegramHtml(cityAddress)}</b>\n` +
          `🔐 YaTT/MChJ, STIR va aloqa raqami bazada <b>AES-256</b> shifri bilan himoyalangan.\n\n` +
          `Admin paneldagi <b>Restoranlar &rarr; Arizalar</b> bo'limidan tasdiqlang.` +
          (origin ? `\n🔗 ${origin}/admin` : "");

        for (const aid of adminIds) {
          await sendTelegramMessage(aid, msg, {
            ...(origin
              ? {
                  reply_markup: {
                    inline_keyboard: [[{ text: "📋 Admin Panelda Ko'rish", web_app: { url: `${origin}/admin` } }]],
                  },
                }
              : {}),
          }).catch(() => {});
        }
      }

      res.json({
        ok: true,
        applicationCode,
        businessName,
        partnerCategory,
        entityType,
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
