import crypto from "crypto";
import express from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  banners,
  cartItems,
  categories,
  favorites,
  mediaFiles,
  orders,
  products,
  promoCodes,
  promoRedemptions,
  restaurants,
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
  requireAuth,
  setSessionCookie,
} from "../lib/auth.ts";
import { isBlobConfigured, uploadImageToBlob } from "../lib/blob.ts";
import {
  computeAuthoritativeOrderCharges,
  estimateAdvisoryCakePriceAndMatchRestaurant,
  normalizeDeliverySpeed,
} from "../lib/aiCakeMatcher.ts";
import {
  ensureTelegramWebhook,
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

function detectImageProvider(): string | null {
  if ((process.env.STABILITY_API_KEY || "").trim()) {
    return "Stability AI (Stable Image Core)";
  }
  if ((process.env.HF_TOKEN || "").trim()) {
    return "Hugging Face (FLUX.1)";
  }
  if ((process.env.FAL_KEY || "").trim()) {
    return "fal.ai (FLUX.1)";
  }
  if ((process.env.OPENAI_API_KEY || "").trim()) {
    return "OpenAI (GPT Image)";
  }
  return null;
}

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
  app.use(express.json({ limit: "10mb" }));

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
            description: restaurants.description,
            address: restaurants.address,
            phone: restaurants.phone,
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

      let currentUser = null;
      let favoriteIds: number[] = [];
      const favoriteOccasions: Record<string, string> = {};
      let userCart: any[] = [];
      let userOrders: any[] = [];
      let userAiCakes: any[] = [];
      let isRestaurantPartner = false;

      if (req.auth?.userId && req.auth.userId > 0) {
        const foundUsers = await db
          .select()
          .from(users)
          .where(eq(users.id, req.auth.userId))
          .limit(1);

        if (foundUsers.length > 0) {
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
          const [favRows, cartRows, orderRows, cakeRows, allRestaurants] = await Promise.all([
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
              .where(eq(aiCakes.userId, currentUser.id))
              .orderBy(desc(aiCakes.createdAt))
              .limit(15),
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
          userOrders = orderRows;
          userAiCakes = cakeRows.map((c) => ({
            ...c,
            matchedRestaurantName: c.matchedRestaurantId ? restNameMap.get(c.matchedRestaurantId) || null : null,
          }));
        }
      }

      const recentMedia = await db
        .select()
        .from(mediaFiles)
        .orderBy(desc(mediaFiles.createdAt))
        .limit(12);

      const adminFlags = getAdminAccessFlags(currentUser);

      res.json({
        dbConnected: true,
        blobConfigured: isBlobConfigured(),
        telegramConfigured: isTelegramConfigured(),
        imageAiConfigured: Boolean(imageProvider),
        imageProvider,
        botUsername: getTelegramBotUsername() || null,
        products: catalog,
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
        mediaFiles: recentMedia,
      });
    } catch (error: any) {
      console.error("Bootstrap failed:", error);
      res.status(500).json({ error: "Ma'lumotlarni yuklashda xatolik yuz berdi." });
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
  app.post("/api/auth/guest", async (req, res) => {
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
  app.post("/api/auth/telegram-webapp", async (req, res) => {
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
  app.post("/api/auth/telegram-code/create", async (req, res) => {
    try {
      await tryAutoSetupWebhook(req);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon ma'lumotlar bazasi hali ulanmagan." });
      }

      const phone =
        typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 32) : null;
      const db = getDb();
      const code = generateSpecialNumericCode();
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
      const deepLink = botUsername
        ? `https://t.me/${botUsername}?start=auth_${code}`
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
  app.get("/api/auth/telegram-code/status", async (req, res) => {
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

  // Telegram Bot Webhook endpoint
  app.post("/api/telegram/webhook", async (req, res) => {
    try {
      const configuredSecret = getTelegramWebhookSecret();
      if (configuredSecret) {
        const headerSecret = req.get("x-telegram-bot-api-secret-token") || "";
        if (headerSecret && headerSecret !== configuredSecret) {
          console.warn("Webhook secret mismatch warning, proceeding with update");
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

  // Explicit Telegram Webhook & Mini App Menu Button Setup (GET & POST)
  app.get("/api/telegram/webhook/setup", async (req, res) => {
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
      const result = await ensureTelegramWebhook(origin);
      const webhookInfo = await getTelegramWebhookInfo().catch(() => null);
      res.json({ ...result, webhookInfo });
    } catch (error: any) {
      console.error("GET webhook setup failed:", error);
      res.status(500).json({ error: error.message || "Webhook sozlashda xatolik." });
    }
  });

  app.post("/api/telegram/webhook/setup", async (req, res) => {
    try {
      const configuredSecret = getTelegramWebhookSecret();
      if (configuredSecret) {
        const provided =
          req.get("x-telegram-bot-api-secret-token") ||
          (typeof req.body?.secret === "string" ? req.body.secret : "");
        const sameOrigin = req.get("origin") && getOriginFromReq(req) === req.get("origin");
        if (!sameOrigin && provided !== configuredSecret) {
          return res.status(403).json({ error: "Ruxsat berilmadi." });
        }
      }

      const origin = getOriginFromReq(req);
      if (!origin) {
        return res.status(400).json({
          error: "HTTPS domen aniqlanmadi. APP_URL yoki Vercel HTTPS manzilini tekshiring.",
        });
      }

      const result = await ensureTelegramWebhook(origin);
      const webhookInfo = await getTelegramWebhookInfo().catch(() => null);
      res.json({ ...result, webhookInfo });
    } catch (error: any) {
      console.error("Manual webhook setup failed:", error);
      res.status(500).json({ error: error.message || "Webhook sozlashda xatolik." });
    }
  });

  // Vercel Blob Upload endpoint (Avatar, Custom AI Cake reference, Product/Banner photos)
  app.post("/api/blob/upload", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { dataBase64, contentType, originalName, purpose } = req.body || {};
      if (typeof dataBase64 !== "string" || typeof contentType !== "string") {
        return res.status(400).json({ error: "Rasm fayli va formati yuborilishi shart." });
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
              userId: req.auth?.userId && req.auth.userId > 0 ? req.auth.userId : null,
              fileName: uploaded.safeOriginalName,
              contentType: uploaded.contentType,
              sizeBytes: uploaded.sizeBytes,
              blobUrl: uploaded.url,
              blobPathname: uploaded.pathname,
              purpose: uploaded.purpose,
            })
            .returning();
          savedMedia = inserted[0];

          if (uploaded.purpose === "avatar" && req.auth?.userId && req.auth.userId > 0) {
            await db
              .update(users)
              .set({ photoUrl: uploaded.url, updatedAt: new Date() })
              .where(eq(users.id, req.auth.userId));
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

  // List recent uploaded media from Neon
  app.get("/api/blob/list", async (_req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.json({ files: [] });
      }
      const db = getDb();
      const files = await db
        .select()
        .from(mediaFiles)
        .orderBy(desc(mediaFiles.createdAt))
        .limit(20);
      res.json({ files });
    } catch (error) {
      console.error("Blob list error:", error);
      res.status(500).json({ error: "Fayllar ro'yxatini olib bo'lmadi." });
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

  // Add item to Neon cart (strict server-side pricing from DB)
  app.post("/api/cart/add", requireAuth, async (req: AuthenticatedRequest, res) => {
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

      if (productId && Number.isInteger(productId) && productId > 0) {
        const prodRows = await db
          .select()
          .from(products)
          .where(and(eq(products.id, productId), eq(products.isActive, true)))
          .limit(1);
        if (!prodRows.length) {
          return res.status(404).json({ error: "Mahsulot topilmadi yoki sotuvda emas." });
        }
        resolvedProductId = prodRows[0].id;
        resolvedPrice = Number(prodRows[0].price);
        resolvedTitle = prodRows[0].name;
        resolvedImage = prodRows[0].imageUrl;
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
        if (cake.userId && cake.userId !== userId) {
          return res.status(403).json({ error: "Ushbu AI tort dizayniga ruxsat yo'q." });
        }
        if (cake.quoteStatus !== "quoted" || !cake.ownerQuotedPrice || Number(cake.ownerQuotedPrice) <= 0) {
          return res.status(400).json({
            error:
              "AI tortga hali restoran egasi yakuniy narx qo'ymagan. Avval restoranga ariza yuborib narx tasdiqlanishini kuting.",
          });
        }
        resolvedAiCakeId = cake.id;
        resolvedPrice = Number(cake.ownerQuotedPrice);
        resolvedTitle = `AI Tort (Tasdiqlangan): ${cake.flavor} (${cake.size})`;
        resolvedImage = cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg";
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
        resolvedPrice = Number(matchItem.unitPrice);
        resolvedTitle = matchItem.name;
        resolvedImage = matchItem.image || "/src/assets/images/product_cake_birthday_1796101392891.jpg";
      } else {
        return res.status(400).json({ error: "Mahsulot narxini serverda tasdiqlab bo'lmadi." });
      }

      if (!Number.isInteger(resolvedPrice) || resolvedPrice <= 0) {
        return res.status(400).json({ error: "Mahsulot narxi noto'g'ri." });
      }

      if (resolvedProductId) {
        const existing = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.productId, resolvedProductId)))
          .limit(1);

        if (existing.length > 0) {
          const updated = await db
            .update(cartItems)
            .set({ quantity: Math.min(50, existing[0].quantity + 1), unitPrice: resolvedPrice })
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
            .set({ quantity: Math.min(50, existingAi[0].quantity + 1), unitPrice: resolvedPrice })
            .where(eq(cartItems.id, existingAi[0].id))
            .returning();
          return res.json({ item: updated[0] });
        }
      } else if (resolvedTitle) {
        const existingCustom = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.customTitle, resolvedTitle)))
          .limit(1);

        if (existingCustom.length > 0) {
          const updated = await db
            .update(cartItems)
            .set({ quantity: Math.min(50, existingCustom[0].quantity + 1), unitPrice: resolvedPrice })
            .where(eq(cartItems.id, existingCustom[0].id))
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
  app.post("/api/cart/update", requireAuth, async (req: AuthenticatedRequest, res) => {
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

      const clampedQty = Math.min(50, Math.floor(quantity));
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
  app.post("/api/orders", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!userRows.length) {
        return res.status(404).json({ error: "Foydalanuvchi topilmadi." });
      }
      const user = userRows[0];
      if (user.isBlocked) {
        return res.status(403).json({ error: "Hisobingiz bloklangan. Administratorga murojaat qiling." });
      }

      const itemsInput = Array.isArray(req.body?.items) ? req.body.items : [];
      const [allDbProducts, userCartRows, userAiCakeRows] = await Promise.all([
        db.select().from(products).where(eq(products.isActive, true)),
        db.select().from(cartItems).where(eq(cartItems.userId, userId)),
        db.select().from(aiCakes).where(eq(aiCakes.userId, userId)),
      ]);
      const productMap = new Map(allDbProducts.map((p) => [p.id, p]));
      const aiCakeMap = new Map(userAiCakeRows.map((c) => [c.id, c]));
      const cartByTitleMap = new Map(
        userCartRows
          .filter((c) => c.customTitle)
          .map((c) => [String(c.customTitle), c])
      );

      const sanitizedItems: {
        productId: number | null;
        aiCakeId: number | null;
        restaurantId: number | null;
        name: string;
        quantity: number;
        unitPrice: number;
        image?: string;
      }[] = [];

      for (const it of itemsInput.slice(0, 30)) {
        const prodId = it?.productId ? Number(it.productId) : null;
        const aiCakeId = it?.aiCakeId ? Number(it.aiCakeId) : null;
        const qty = Math.max(1, Math.min(50, Math.floor(Number(it?.quantity || 1))));
        const reqName = String(it?.name || "").trim().slice(0, 120);

        if (prodId && productMap.has(prodId)) {
          const officialProd = productMap.get(prodId)!;
          sanitizedItems.push({
            productId: officialProd.id,
            aiCakeId: null,
            restaurantId: null,
            name: officialProd.name,
            quantity: qty,
            unitPrice: Number(officialProd.price),
            image: officialProd.imageUrl,
          });
        } else if (aiCakeId && aiCakeMap.has(aiCakeId)) {
          const cake = aiCakeMap.get(aiCakeId)!;
          if (cake.quoteStatus !== "quoted" || !cake.ownerQuotedPrice || Number(cake.ownerQuotedPrice) <= 0) {
            return res.status(400).json({
              error: `AI tort (#${cake.id}) uchun restoran egasi narxi hali tasdiqlanmagan.`,
            });
          }
          sanitizedItems.push({
            productId: null,
            aiCakeId: cake.id,
            restaurantId: cake.matchedRestaurantId || null,
            name: `AI Tort: ${cake.flavor} (${cake.size})`,
            quantity: qty,
            unitPrice: Number(cake.ownerQuotedPrice),
            image: cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
          });
        } else if (reqName && cartByTitleMap.has(reqName)) {
          const verifiedCartRow = cartByTitleMap.get(reqName)!;
          if (verifiedCartRow.aiCakeId && aiCakeMap.has(verifiedCartRow.aiCakeId)) {
            const linkedCake = aiCakeMap.get(verifiedCartRow.aiCakeId)!;
            if (linkedCake.quoteStatus !== "quoted" || !linkedCake.ownerQuotedPrice || Number(linkedCake.ownerQuotedPrice) <= 0) {
              return res.status(400).json({
                error: "AI tort narxi hali restoran egasi tomonidan tasdiqlanmagan.",
              });
            }
            sanitizedItems.push({
              productId: null,
              aiCakeId: linkedCake.id,
              restaurantId: linkedCake.matchedRestaurantId || null,
              name: verifiedCartRow.customTitle || reqName,
              quantity: qty,
              unitPrice: Number(linkedCake.ownerQuotedPrice),
              image: verifiedCartRow.imageUrl || undefined,
            });
          } else {
            sanitizedItems.push({
              productId: verifiedCartRow.productId,
              aiCakeId: null,
              restaurantId: null,
              name: verifiedCartRow.customTitle || reqName,
              quantity: qty,
              unitPrice: Number(verifiedCartRow.unitPrice),
              image: verifiedCartRow.imageUrl || undefined,
            });
          }
        }
      }

      if (!sanitizedItems.length) {
        return res.status(400).json({ error: "Savatchadagi mahsulotlar narxi tasdiqlanmadi yoki savatcha bo'sh." });
      }

      const settingsRows = await db.select().from(storeSettings).limit(1);
      const settings = settingsRows[0];
      const freeThreshold = settings?.freeDeliveryThreshold ?? 200000;
      const cashbackPct = settings?.cashbackPercent ?? 5;
      const deliverySpeed = normalizeDeliverySpeed(req.body?.deliverySpeed);

      const subtotalAmount = sanitizedItems.reduce(
        (sum, item) => sum + item.quantity * item.unitPrice,
        0
      );

      const { deliveryFee, serviceFee } = computeAuthoritativeOrderCharges({
        subtotalAmount,
        deliverySpeed,
        freeDeliveryThreshold: freeThreshold,
        expressDeliveryFee: settings?.expressDeliveryFee ?? 35000,
        standardDeliveryFee: settings?.standardDeliveryFee ?? settings?.deliveryFee ?? 15000,
        slowDeliveryFee: settings?.slowDeliveryFee ?? 8000,
        serviceFeePercent: settings?.serviceFeePercent ?? 5,
        serviceFeeMax: settings?.serviceFeeMax ?? 35000,
      });

      const useBonus = Boolean(req.body?.useBonus);
      const bonusUsed = useBonus
        ? Math.min(Math.max(0, user.bonusCoins), Math.floor(subtotalAmount * 0.5))
        : 0;

      // Optional order-level percent/fixed promo code (discounts ONLY subtotalAmount, never delivery/service fees)
      let promoCodeApplied: string | null = null;
      let promoDiscount = 0;
      const promoInput =
        typeof req.body?.promoCode === "string" ? req.body.promoCode.trim().toUpperCase() : "";
      if (promoInput) {
        const promoRows = await db
          .select()
          .from(promoCodes)
          .where(and(eq(promoCodes.code, promoInput), eq(promoCodes.isActive, true)))
          .limit(1);
        if (promoRows.length > 0) {
          const p = promoRows[0];
          const notExpired = !p.expiresAt || new Date(p.expiresAt) > new Date();
          const alreadyRedeemed = await db
            .select()
            .from(promoRedemptions)
            .where(and(eq(promoRedemptions.promoId, p.id), eq(promoRedemptions.userId, userId)))
            .limit(1);

          if (
            notExpired &&
            alreadyRedeemed.length === 0 &&
            p.usedCount < p.maxUses &&
            subtotalAmount >= p.minOrderAmount &&
            (p.discountType === "percent" || p.discountType === "fixed")
          ) {
            const incremented = await db
              .update(promoCodes)
              .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
              .where(
                and(
                  eq(promoCodes.id, p.id),
                  eq(promoCodes.isActive, true),
                  sql`${promoCodes.usedCount} < ${promoCodes.maxUses}`
                )
              )
              .returning();

            if (incremented.length > 0) {
              promoCodeApplied = p.code;
              promoDiscount =
                p.discountType === "percent"
                  ? Math.round((subtotalAmount * p.value) / 100)
                  : Math.min(subtotalAmount, p.value);
              await db.insert(promoRedemptions).values({ promoId: p.id, userId });
            }
          }
        }
      }

      const discountedSubtotal = Math.max(0, subtotalAmount - bonusUsed - promoDiscount);
      const totalAmount = discountedSubtotal + deliveryFee + serviceFee;

      // Single atomic deduction of spent bonusCoins BEFORE inserting order (prevents race/double deduction)
      let authoritativeBonus = user.bonusCoins;
      if (bonusUsed > 0) {
        const deductedUser = await db
          .update(users)
          .set({
            bonusCoins: sql`${users.bonusCoins} - ${bonusUsed}`,
            updatedAt: new Date(),
          })
          .where(and(eq(users.id, user.id), sql`${users.bonusCoins} >= ${bonusUsed}`))
          .returning({ bonusCoins: users.bonusCoins });

        if (!deductedUser.length) {
          return res.status(409).json({ error: "Bonus balansingiz yetarli emas." });
        }
        authoritativeBonus = deductedUser[0].bonusCoins;
      }

      const deliveryAddress =
        typeof req.body?.deliveryAddress === "string" && req.body.deliveryAddress.trim()
          ? req.body.deliveryAddress.trim().slice(0, 200)
          : user.address;
      const phone =
        typeof req.body?.phone === "string" && req.body.phone.trim()
          ? req.body.phone.trim().slice(0, 32)
          : user.phone;
      const paymentMethod = String(req.body?.paymentMethod || user.preferredPayment || "Payme").slice(
        0,
        40
      );
      const customerNote =
        typeof req.body?.customerNote === "string"
          ? req.body.customerNote.trim().slice(0, 300)
          : null;
      const orderNumber = `#SW-${crypto.randomInt(10000, 99999)}`;

      const speedLabels: Record<string, string> = {
        fast: "Tez (Ekspress)",
        medium: "O'rtacha (Standart)",
        slow: "Loob (Rejali)",
      };

      let telegramNotified = false;
      if (user.telegramId && isTelegramConfigured()) {
        const lines = sanitizedItems.map(
          (i) =>
            `• ${i.name} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString()} so'm`
        );
        const sent = await sendTelegramMessage(
          user.telegramId,
          `🎉 <b>Yangi buyurtma qabul qilindi: ${orderNumber}</b>\n\n${lines.join("\n")}\n\n🚚 <b>Yetkazish (${speedLabels[deliverySpeed]}):</b> ${deliveryFee === 0 ? "Bepul" : deliveryFee.toLocaleString() + " so'm"}\n🛡 <b>Xizmat haqi:</b> ${serviceFee.toLocaleString()} so'm\n💳 <b>To'lov:</b> ${paymentMethod}\n💰 <b>Jami:</b> ${totalAmount.toLocaleString()} so'm\n📍 <b>Manzil:</b> ${deliveryAddress}`
        );
        telegramNotified = Boolean(sent);
      }

      const snapshotItems = sanitizedItems.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        image: i.image,
      }));
      const primaryRestaurantId = sanitizedItems.find((i) => i.restaurantId)?.restaurantId || null;

      const created = await db
        .insert(orders)
        .values({
          orderNumber,
          userId,
          restaurantId: primaryRestaurantId,
          itemsJson: snapshotItems,
          subtotalAmount,
          deliverySpeed,
          deliveryFee,
          serviceFee,
          bonusUsed,
          promoCode: promoCodeApplied,
          promoDiscount,
          totalAmount,
          status: "pending",
          paymentMethod,
          paymentStatus: "pending",
          deliveryAddress,
          phone,
          customerNote,
          telegramNotified,
        })
        .returning();

      // Deduct stock, mark quoted AI cakes as ordered & increment salesCount
      for (const item of sanitizedItems) {
        if (item.productId && Number.isInteger(item.productId)) {
          await db
            .update(products)
            .set({
              salesCount: sql`${products.salesCount} + ${item.quantity}`,
              stock: sql`GREATEST(0, ${products.stock} - ${item.quantity})`,
            })
            .where(eq(products.id, item.productId));
        }
        if (item.aiCakeId && Number.isInteger(item.aiCakeId)) {
          await db
            .update(aiCakes)
            .set({ quoteStatus: "ordered", status: "ordered" })
            .where(eq(aiCakes.id, item.aiCakeId));
        }
      }

      // Award cashback if no bonus was used, and persist latest phone/address
      const earnedCashback = bonusUsed > 0 ? 0 : Math.round((totalAmount * cashbackPct) / 100);
      const updatedUserRows = await db
        .update(users)
        .set({
          bonusCoins: sql`${users.bonusCoins} + ${earnedCashback}`,
          phone: phone || user.phone,
          address: deliveryAddress,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning({ bonusCoins: users.bonusCoins });
      const nextBonus = updatedUserRows[0]?.bonusCoins ?? authoritativeBonus + earnedCashback;

      await db.delete(cartItems).where(eq(cartItems.userId, userId));
      await db.insert(auditLogs).values({
        actor: user.firstName || "Mijoz",
        action: "order_created",
        entityType: "orders",
        entityId: String(created[0].id),
        details: `${orderNumber} (${totalAmount.toLocaleString()} so'm)`,
      });

      res.json({ order: created[0], bonusCoins: nextBonus });
    } catch (error) {
      console.error("Create order error:", error);
      res.status(500).json({ error: "Buyurtma yaratishda xatolik yuz berdi." });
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
        patchData.preferredPayment = req.body.preferredPayment.trim().slice(0, 40);
      }
      if (typeof req.body?.notifyOrders === "boolean") {
        patchData.notifyOrders = req.body.notifyOrders;
      }
      if (typeof req.body?.notifyPromos === "boolean") {
        patchData.notifyPromos = req.body.notifyPromos;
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

  // Redeem Promo Code against real Neon promo_codes table
  app.post("/api/profile/promo", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const code =
        typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";
      if (!code || code.length < 3) {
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
          return res.status(400).json({ error: "Promokoddan foydalanish limiti tugagan." });
        }

        await db.insert(promoRedemptions).values({ promoId: promo.id, userId });

        const updated = await db
          .update(users)
          .set({
            bonusCoins: sql`${users.bonusCoins} + ${promo.value}`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning();

        return res.json({
          user: sanitizeUser(updated[0]),
          promo: incremented[0],
          addedBonus: promo.value,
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

  // Real Non-Gemini AI Cake Image Generation (FLUX.1 Schnell / Dev via HF Router or fal.ai, or OpenAI GPT Image 2.5) + Vercel Blob + Neon
  app.post("/api/ai-cakes/generate", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const flavor = String(req.body?.flavor || "Shokoladli").trim().slice(0, 80);
      const size = String(req.body?.size || "1.5 kg").trim().slice(0, 40);
      const topping = String(req.body?.topping || "Mevali va Oltin").trim().slice(0, 120);
      const occasion = String(req.body?.occasion || "Bayramona tantana").trim().slice(0, 100);
      const customPrompt = String(req.body?.prompt || "").trim().slice(0, 300);

      const allowedModels = [
        "black-forest-labs/FLUX.1-schnell",
        "black-forest-labs/FLUX.1-dev",
        "gpt-image-2.5-flare",
      ] as const;
      const requestedModel = allowedModels.includes(req.body?.model)
        ? (req.body.model as (typeof allowedModels)[number])
        : "black-forest-labs/FLUX.1-schnell";

      const stabilityKey = (process.env.STABILITY_API_KEY || "").trim();
      const hfToken = (process.env.HF_TOKEN || "").trim();
      const falKey = (process.env.FAL_KEY || "").trim();
      const openAiKey = (process.env.OPENAI_API_KEY || "").trim();

      if (!stabilityKey && !hfToken && !falKey && !openAiKey) {
        return res.status(400).json({
          errorCode: "IMAGE_PROVIDER_KEY_REQUIRED",
          error:
            "Rasm yaratish modeli ulanmagan. STABILITY_API_KEY, HF_TOKEN, FAL_KEY yoki OPENAI_API_KEY ni .env da sozlang.",
        });
      }

      const promptText = [
        `Luxury commercial patisserie food photography of a bespoke custom celebration cake.`,
        `Flavor profile: ${flavor}.`,
        `Size / structure: ${size}.`,
        `Decoration & topping style: ${topping}.`,
        `Occasion theme: ${occasion}.`,
        customPrompt ? `Special visual details: ${customPrompt}.` : "",
        `Served on a refined ceramic cake stand over warm dark walnut or cream marble table, soft directional bakery studio lighting, sharp edible textures, glossy chocolate drip or delicate buttercream swirls, photorealistic, ultra detailed, no text or watermarks.`,
      ]
        .filter(Boolean)
        .join(" ");

      let generatedBase64: string | null = null;
      let generatedMime = "image/png";
      let modelUsed: string = requestedModel;
      let providerUsed = "";

      if (stabilityKey) {
        modelUsed = "stability-ai/stable-image-core";
        providerUsed = "Stability AI";

        const formData = new FormData();
        formData.append("prompt", promptText);
        formData.append("output_format", "jpeg");
        formData.append("aspect_ratio", "1:1");

        const stabRes = await fetch("https://api.stability.ai/v2beta/stable-image/generate/core", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stabilityKey}`,
            Accept: "application/json",
          },
          body: formData,
        });
        const stabJson: any = await stabRes.json().catch(() => ({}));
        if (!stabRes.ok || !stabJson?.image) {
          throw new Error(
            stabJson?.message || stabJson?.errors?.[0] || `Stability AI error (HTTP ${stabRes.status})`
          );
        }
        generatedBase64 = stabJson.image;
        generatedMime = "image/jpeg";
      } else if (hfToken) {
        const hfModel =
          requestedModel === "black-forest-labs/FLUX.1-dev"
            ? "black-forest-labs/FLUX.1-dev"
            : "black-forest-labs/FLUX.1-schnell";
        modelUsed = hfModel;
        providerUsed = "Hugging Face";

        const hfRes = await fetch(`https://router.huggingface.co/hf-inference/models/${hfModel}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hfToken}`,
            "Content-Type": "application/json",
            Accept: "image/png",
          },
          body: JSON.stringify({ inputs: promptText }),
        });
        if (!hfRes.ok) {
          const errText = await hfRes.text().catch(() => "");
          throw new Error(`Hugging Face xatosi (${hfRes.status}): ${errText.slice(0, 140)}`);
        }
        const arrayBuf = await hfRes.arrayBuffer();
        generatedBase64 = Buffer.from(arrayBuf).toString("base64");
        generatedMime = hfRes.headers.get("content-type") || "image/png";
      } else if (falKey) {
        modelUsed = "fal-ai/flux/schnell";
        providerUsed = "fal.ai";
        const falRes = await fetch("https://fal.run/fal-ai/flux/schnell", {
          method: "POST",
          headers: {
            Authorization: `Key ${falKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt: promptText, image_size: "square_hd" }),
        });
        const falJson: any = await falRes.json().catch(() => ({}));
        const imgUrl = falJson?.images?.[0]?.url;
        if (!falRes.ok || !imgUrl) {
          throw new Error(falJson?.detail || `fal.ai error (HTTP ${falRes.status})`);
        }
        const imgFetch = await fetch(imgUrl);
        const buf = await imgFetch.arrayBuffer();
        generatedBase64 = Buffer.from(buf).toString("base64");
        generatedMime = imgFetch.headers.get("content-type") || "image/png";
      } else if (openAiKey) {
        modelUsed = "gpt-image-1";
        providerUsed = "OpenAI";
        const oaRes = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ model: "gpt-image-1", prompt: promptText, size: "1024x1024" }),
        });
        const oaJson: any = await oaRes.json().catch(() => ({}));
        const b64 = oaJson?.data?.[0]?.b64_json;
        if (!oaRes.ok || !b64) {
          throw new Error(oaJson?.error?.message || `OpenAI image error (HTTP ${oaRes.status})`);
        }
        generatedBase64 = b64;
        generatedMime = "image/png";
      }

      if (!generatedBase64) {
        return res.status(502).json({
          error:
            "Rasm generatori javob qaytarmadi. Iltimos, boshqa tavsif bilan qayta urinib ko'ring.",
        });
      }

      let finalImageUrl = `data:${generatedMime};base64,${generatedBase64}`;
      let savedBlobInfo: { url: string; pathname: string; sizeBytes: number } | null = null;

      if (isBlobConfigured()) {
        const ext = generatedMime.includes("jpeg") ? "jpg" : "png";
        const uploaded = await uploadImageToBlob({
          dataBase64: generatedBase64,
          contentType: generatedMime,
          originalName: `ai-cake-${Date.now()}.${ext}`,
          purpose: "custom_cake",
        });
        finalImageUrl = uploaded.url;
        savedBlobInfo = {
          url: uploaded.url,
          pathname: uploaded.pathname,
          sizeBytes: uploaded.sizeBytes,
        };
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      const db = dbReady ? getDb() : null;
      const allRestaurants = db
        ? await db.select().from(restaurants).where(eq(restaurants.isActive, true)).orderBy(restaurants.id)
        : [];

      const advisory = await estimateAdvisoryCakePriceAndMatchRestaurant(
        { flavor, size, topping, occasion, customPrompt },
        allRestaurants
      );
      const matchedRestaurant = allRestaurants.find((r) => r.id === advisory.matchedRestaurantId) || null;

      const aiTextNote = `${providerUsed} (${modelUsed}): ${flavor}, ${size}, ${topping}`;
      let savedCake: any = {
        flavor,
        size,
        topping,
        prompt: customPrompt || promptText,
        occasion,
        aiModel: modelUsed,
        aiDescription: aiTextNote,
        imageUrl: finalImageUrl,
        price: 0,
        estimatedMinPrice: advisory.estimatedMinPrice,
        estimatedMaxPrice: advisory.estimatedMaxPrice,
        matchedRestaurantId: matchedRestaurant?.id ?? null,
        matchedRestaurantName: matchedRestaurant?.name ?? null,
        aiMatchReason: advisory.aiMatchReason,
        ownerQuotedPrice: null,
        quoteStatus: "generated",
        status: "generated",
      };

      if (dbReady && db) {
        const userId =
          req.auth?.userId && req.auth.userId > 0 ? req.auth.userId : null;

        if (savedBlobInfo) {
          await db.insert(mediaFiles).values({
            userId,
            fileName: `ai-cake-${Date.now()}.png`,
            contentType: generatedMime,
            sizeBytes: savedBlobInfo.sizeBytes,
            blobUrl: savedBlobInfo.url,
            blobPathname: savedBlobInfo.pathname,
            purpose: "custom_cake",
          });
        }

        const inserted = await db
          .insert(aiCakes)
          .values({
            userId,
            flavor,
            size,
            topping,
            prompt: customPrompt || null,
            occasion,
            aiModel: modelUsed,
            aiDescription: aiTextNote,
            imageUrl: savedBlobInfo ? savedBlobInfo.url : null,
            price: 0,
            estimatedMinPrice: advisory.estimatedMinPrice,
            estimatedMaxPrice: advisory.estimatedMaxPrice,
            matchedRestaurantId: matchedRestaurant?.id ?? null,
            aiMatchReason: advisory.aiMatchReason,
            quoteStatus: "generated",
            status: "generated",
          })
          .returning();

        savedCake = {
          ...inserted[0],
          matchedRestaurantName: matchedRestaurant?.name ?? null,
          imageUrl: finalImageUrl,
        };

        await db.insert(auditLogs).values({
          actor: providerUsed || "AI Studio",
          action: "ai_cake_generated",
          entityType: "ai_cakes",
          entityId: String(inserted[0].id),
          details: `${modelUsed}: ${flavor}, ${size} -> Restoran: ${matchedRestaurant?.name || "Tanlanmadi"}`,
        });
      }

      res.json({
        cake: savedCake,
        matchedRestaurant: matchedRestaurant
          ? {
              id: matchedRestaurant.id,
              name: matchedRestaurant.name,
              address: matchedRestaurant.address,
              rating: matchedRestaurant.rating,
              specialties: matchedRestaurant.specialties,
            }
          : null,
        imageUrl: finalImageUrl,
        modelUsed,
        providerUsed,
        storedInBlob: Boolean(savedBlobInfo),
      });
    } catch (error: any) {
      console.error("AI cake image generation error:", error);
      res.status(500).json({
        error: error?.message || "AI tort rasmini yaratishda xatolik yuz berdi.",
      });
    }
  });

  // Submit AI Cake as an Application (Ariza) to the AI-matched or user-selected Restaurant Owner
  app.post("/api/ai-cakes/:id/submit-quote", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cakeId = Number(req.params.id);
      if (!Number.isInteger(cakeId) || cakeId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz AI tort ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      const cakeRows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
      if (!cakeRows.length) {
        return res.status(404).json({ error: "AI tort topilmadi." });
      }
      const cake = cakeRows[0];
      if (cake.userId && cake.userId !== userId) {
        return res.status(403).json({ error: "Bu tort dizayni boshqa foydalanuvchiga tegishli." });
      }

      const requestedRestId = req.body?.restaurantId ? Number(req.body.restaurantId) : cake.matchedRestaurantId;
      const customerRequestNote =
        typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 260) : null;

      let chosenRest: any = null;
      if (requestedRestId && Number.isInteger(requestedRestId)) {
        const rRows = await db
          .select()
          .from(restaurants)
          .where(and(eq(restaurants.id, requestedRestId), eq(restaurants.isActive, true)))
          .limit(1);
        chosenRest = rRows[0] || null;
      }
      if (!chosenRest) {
        const firstActive = await db
          .select()
          .from(restaurants)
          .where(eq(restaurants.isActive, true))
          .limit(1);
        chosenRest = firstActive[0] || null;
      }

      const nextPrompt = customerRequestNote
        ? [cake.prompt, `Mijoz ilovasi: ${customerRequestNote}`].filter(Boolean).join(" | ").slice(0, 500)
        : cake.prompt;

      const updated = await db
        .update(aiCakes)
        .set({
          userId: cake.userId || userId,
          matchedRestaurantId: chosenRest?.id ?? cake.matchedRestaurantId,
          prompt: nextPrompt,
          quoteStatus: "pending_quote",
          status: "pending_quote",
        })
        .where(eq(aiCakes.id, cakeId))
        .returning();

      const custRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      const customer = custRows[0];

      // Notify Restaurant Owner & Master Admin via Telegram Bot with interactive quote instructions
      const notifyTargets = new Set<string>();
      if (chosenRest?.ownerTelegramId) notifyTargets.add(String(chosenRest.ownerTelegramId).trim());
      const masterIds = getEnvAdminTelegramIds();
      if (masterIds[0]) notifyTargets.add(masterIds[0]);

      let ownerNotified = false;
      if (isTelegramConfigured() && notifyTargets.size > 0) {
        const caption = [
          `📩 <b>YANGI AI TORT ARIZASI (#${cake.id})</b>`,
          chosenRest ? `🏪 <b>Restoran:</b> ${chosenRest.name}` : "",
          `👤 <b>Mijoz:</b> ${customer?.firstName || "Mijoz"} ${customer?.phone ? "(" + customer.phone + ")" : ""}`,
          `🎂 <b>Ta'm & Vazn:</b> ${cake.flavor} · ${cake.size}`,
          `✨ <b>Bezak:</b> ${cake.topping}`,
          cake.occasion ? `🎉 <b>Tadbir:</b> ${cake.occasion}` : "",
          nextPrompt ? `📝 <b>Izoh:</b> ${nextPrompt}` : "",
          `💡 <b>AI Taxminiy baho:</b> ~${cake.estimatedMinPrice.toLocaleString()} – ${cake.estimatedMaxPrice.toLocaleString()} so'm`,
          ``,
          `💰 <b>Narx qo'yish uchun yozing:</b>\n<code>/narx ${cake.id} 320000 3 soat</code>`,
        ]
          .filter(Boolean)
          .join("\n");

        const markup = {
          inline_keyboard: [
            [
              { text: "💰 Narx Qo'yish Yo'riqnomasi", callback_data: `quote_prompt:${cake.id}` },
              { text: "❌ Rad Etish", callback_data: `quote_reject:${cake.id}` },
            ],
          ],
        };

        for (const tgTarget of notifyTargets) {
          const sent = await sendTelegramPhoto(tgTarget, cake.imageUrl, caption, {
            reply_markup: markup,
          });
          if (sent) ownerNotified = true;
        }
      }

      await db.insert(auditLogs).values({
        actor: customer?.firstName || "Mijoz",
        action: "ai_cake_quote_requested",
        entityType: "ai_cakes",
        entityId: String(cakeId),
        details: `${chosenRest?.name || "Restoran"} ga ariza yuborildi`,
      });

      res.json({
        cake: {
          ...updated[0],
          matchedRestaurantName: chosenRest?.name ?? null,
        },
        ownerNotified,
      });
    } catch (error) {
      console.error("Submit AI cake quote error:", error);
      res.status(500).json({ error: "Restoranga ariza yuborib bo'lmadi." });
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
      const allCakes = await db.select().from(aiCakes).orderBy(desc(aiCakes.createdAt));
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

      const quotedPrice = Math.round(Number(req.body?.quotedPrice || 0));
      if (!Number.isFinite(quotedPrice) || quotedPrice < 50000 || quotedPrice > 50000000) {
        return res.status(400).json({ error: "Yakuniy narx kamida 50,000 so'm bo'lishi kerak." });
      }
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

      if (cake.userId) {
        const custRows = await db.select().from(users).where(eq(users.id, cake.userId)).limit(1);
        if (custRows[0]?.telegramId && isTelegramConfigured()) {
          await sendTelegramMessage(
            custRows[0].telegramId,
            `🎂 <b>Restoran AI Tortingizga Narx Qo'ydi!</b>\n\n• <b>Tort:</b> ${cake.flavor} (${cake.size})\n• <b>Tasdiqlangan narx:</b> <b>${quotedPrice.toLocaleString()} so'm</b>\n• <b>Tayyorlash vaqti:</b> ${ownerPrepTime}${ownerNote ? `\n• <b>Izoh:</b> ${ownerNote}` : ""}\n\nIlovani ochib savatga qo'shishingiz mumkin!`
          );
        }
      }

      res.json({ quote: updated[0] });
    } catch (error) {
      console.error("Partner quote error:", error);
      res.status(500).json({ error: "Narxni saqlab bo'lmadi." });
    }
  });

  // Save custom AI Cake manually into Neon (advisory only, never directly purchasable without quote)
  app.post("/api/ai-cakes", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const flavor = String(req.body?.flavor || "Shokoladli").slice(0, 80);
      const size = String(req.body?.size || "1.5 kg").slice(0, 40);
      const topping = String(req.body?.topping || "Mevali va Oltin").slice(0, 120);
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
        { flavor, size, topping, occasion: "Tantana" },
        activeRestaurants
      );

      const inserted = await db
        .insert(aiCakes)
        .values({
          userId: req.auth?.userId && req.auth.userId > 0 ? req.auth.userId : null,
          flavor,
          size,
          topping,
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

  // Gemini AI sweet and gift text recommendations (gemini-4-hydrogen)
  app.post("/api/gemini/recommend", async (req, res) => {
    try {
      const { prompt, occasion, budget } = req.body;
      const ai = getAiClient();

      const systemInstruction = `Siz SweetMarket onlayn bozorining sun'iy intellekt shirinliklar va sovg'alar bo'yicha maslahatchisisiz. 
Siz faqat o'zbek tilida (lotin yozuvida) samimiy, professional va xushmuomala tarzda javob berasiz.
Foydalanuvchining bayrami yoki xohishiga qarab SweetMarket katalogidagi eng mos shirinliklar, tortlar, shokoladlar yoki sovg'alarni tavsiya qilasiz.
Javobingiz aniq, ishtaha ochar va foydali maslahatlarga boy bo'lsin.`;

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
        error:
          error?.message || "Sun'iy intellekt bilan bog'lanishda xatolik yuz berdi.",
      });
    }
  });

  return app;
}
