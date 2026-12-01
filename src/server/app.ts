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
  storeSettings,
  telegramAuthSessions,
  users,
} from "../db/schema.ts";
import {
  AuthenticatedRequest,
  createSessionToken,
  optionalAuth,
  requireAuth,
} from "../lib/auth.ts";
import { isBlobConfigured, uploadImageToBlob } from "../lib/blob.ts";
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
  upsertTelegramUser,
  verifyTelegramWebAppInitData,
} from "../lib/telegram.ts";
import { createAdminRouter } from "./adminRoutes.ts";

const CAKE_SIZE_PRICES: Record<string, number> = {
  "1 kg": 160000,
  "1.5 kg": 210000,
  "2.5 kg": 320000,
  "3 Qavatli VIP": 550000,
};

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
    const imageProvider = (process.env.HF_TOKEN || "").trim()
      ? "Hugging Face (FLUX.1)"
      : (process.env.FAL_KEY || "").trim()
      ? "fal.ai (FLUX.1)"
      : (process.env.OPENAI_API_KEY || "").trim()
      ? "OpenAI (GPT Image)"
      : null;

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
      const imageProvider = (process.env.HF_TOKEN || "").trim()
        ? "Hugging Face (FLUX.1)"
        : (process.env.FAL_KEY || "").trim()
        ? "fal.ai (FLUX.1)"
        : (process.env.OPENAI_API_KEY || "").trim()
        ? "OpenAI (GPT Image)"
        : null;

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
          storeSettings: null,
          user: null,
          favoriteProductIds: [],
          favoriteOccasions: {},
          cartItems: [],
          orders: [],
          aiCakes: [],
          mediaFiles: [],
        });
      }

      const db = getDb();
      const [catalog, activeCategories, activeBanners, settingsRows] = await Promise.all([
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
        db.select().from(storeSettings).limit(1),
      ]);

      let currentUser = null;
      let favoriteIds: number[] = [];
      const favoriteOccasions: Record<string, string> = {};
      let userCart: any[] = [];
      let userOrders: any[] = [];
      let userAiCakes: any[] = [];

      if (req.auth?.userId && req.auth.userId > 0) {
        const foundUsers = await db
          .select()
          .from(users)
          .where(eq(users.id, req.auth.userId))
          .limit(1);

        if (foundUsers.length > 0) {
          currentUser = foundUsers[0];
          const [favRows, cartRows, orderRows, cakeRows] = await Promise.all([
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
              .limit(10),
          ]);

          favoriteIds = favRows.map((f) => f.productId);
          favRows.forEach((f) => {
            favoriteOccasions[String(f.productId)] = f.occasionTag || "Tantana";
          });
          userCart = cartRows;
          userOrders = orderRows;
          userAiCakes = cakeRows;
        }
      }

      const recentMedia = await db
        .select()
        .from(mediaFiles)
        .orderBy(desc(mediaFiles.createdAt))
        .limit(12);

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
        storeSettings: settingsRows[0] || null,
        user: currentUser,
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
      });
      res.json({ token, user });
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
      const token = createSessionToken({
        userId: user.id,
        telegramId: user.telegramId,
        role: user.role,
      });

      res.json({ token, user });
    } catch (error) {
      console.error("Telegram WebApp auth failed:", error);
      res.status(500).json({ error: "Telegram orqali kirishda xatolik yuz berdi." });
    }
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
          const token = createSessionToken({
            userId: user.id,
            telegramId: user.telegramId,
            role: user.role,
          });
          return res.json({ status: "verified", token, user });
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
        const hBuf = Buffer.from(headerSecret);
        const cBuf = Buffer.from(configuredSecret);
        if (hBuf.length !== cBuf.length || !crypto.timingSafeEqual(hBuf, cBuf)) {
          return res.status(403).json({ error: "Forbidden" });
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

  // Add item to Neon cart
  app.post("/api/cart/add", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const productId = req.body?.productId ? Number(req.body.productId) : null;
      const customTitle =
        typeof req.body?.customTitle === "string"
          ? req.body.customTitle.trim().slice(0, 120)
          : null;
      const imageUrl =
        typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim().slice(0, 600) : null;
      const unitPrice = Number(req.body?.unitPrice);

      if (!Number.isInteger(unitPrice) || unitPrice <= 0) {
        return res.status(400).json({ error: "Narx noto'g'ri." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;

      if (productId) {
        const existing = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.productId, productId)))
          .limit(1);

        if (existing.length > 0) {
          const updated = await db
            .update(cartItems)
            .set({ quantity: existing[0].quantity + 1 })
            .where(eq(cartItems.id, existing[0].id))
            .returning();
          return res.json({ item: updated[0] });
        }
      } else if (customTitle) {
        const existingCustom = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, userId), eq(cartItems.customTitle, customTitle)))
          .limit(1);

        if (existingCustom.length > 0) {
          const updated = await db
            .update(cartItems)
            .set({ quantity: existingCustom[0].quantity + 1 })
            .where(eq(cartItems.id, existingCustom[0].id))
            .returning();
          return res.json({ item: updated[0] });
        }
      }

      const inserted = await db
        .insert(cartItems)
        .values({
          userId,
          productId,
          customTitle,
          imageUrl,
          unitPrice,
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

  // Create Order in Neon + Calculate Real Delivery/Promo/Bonus + Update Inventory + Notify Telegram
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

      const itemsInput = Array.isArray(req.body?.items) ? req.body.items : [];
      const sanitizedItems = itemsInput
        .slice(0, 30)
        .map((it: any) => ({
          productId: it?.productId ? Number(it.productId) : null,
          name: String(it?.name || "Shirinlik").slice(0, 120),
          quantity: Math.max(1, Math.min(50, Number(it?.quantity || 1))),
          unitPrice: Math.max(0, Number(it?.unitPrice || 0)),
          image: typeof it?.image === "string" ? it.image.slice(0, 500) : undefined,
        }))
        .filter((it: any) => it.unitPrice > 0);

      if (!sanitizedItems.length) {
        return res.status(400).json({ error: "Savatcha bo'sh." });
      }

      const settingsRows = await db.select().from(storeSettings).limit(1);
      const settings = settingsRows[0];
      const freeThreshold = settings?.freeDeliveryThreshold ?? 200000;
      const baseDeliveryFee = settings?.deliveryFee ?? 15000;
      const cashbackPct = settings?.cashbackPercent ?? 5;

      const subtotalAmount = sanitizedItems.reduce(
        (sum: number, item: any) => sum + item.quantity * item.unitPrice,
        0
      );
      const deliveryFee = subtotalAmount >= freeThreshold ? 0 : baseDeliveryFee;

      const useBonus = Boolean(req.body?.useBonus);
      const bonusUsed = useBonus
        ? Math.min(user.bonusCoins, Math.floor(subtotalAmount * 0.5))
        : 0;

      // Optional order-level percent/fixed promo code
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
          if (
            notExpired &&
            p.usedCount < p.maxUses &&
            subtotalAmount >= p.minOrderAmount &&
            (p.discountType === "percent" || p.discountType === "fixed")
          ) {
            promoCodeApplied = p.code;
            promoDiscount =
              p.discountType === "percent"
                ? Math.round((subtotalAmount * p.value) / 100)
                : Math.min(subtotalAmount, p.value);
            await db
              .update(promoCodes)
              .set({ usedCount: p.usedCount + 1 })
              .where(eq(promoCodes.id, p.id));
          }
        }
      }

      const totalAmount = Math.max(0, subtotalAmount + deliveryFee - bonusUsed - promoDiscount);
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

      let telegramNotified = false;
      if (user.telegramId && isTelegramConfigured()) {
        const lines = sanitizedItems.map(
          (i: any) =>
            `• ${i.name} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString()} so'm`
        );
        const sent = await sendTelegramMessage(
          user.telegramId,
          `🎉 <b>Yangi buyurtma qabul qilindi: ${orderNumber}</b>\n\n${lines.join("\n")}\n\n💳 <b>To'lov:</b> ${paymentMethod}\n💰 <b>Jami:</b> ${totalAmount.toLocaleString()} so'm\n📍 <b>Manzil:</b> ${deliveryAddress}`
        );
        telegramNotified = Boolean(sent);
      }

      const snapshotItems = sanitizedItems.map((i: any) => ({
        name: i.name,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        image: i.image,
      }));

      const created = await db
        .insert(orders)
        .values({
          orderNumber,
          userId,
          itemsJson: snapshotItems,
          subtotalAmount,
          deliveryFee,
          bonusUsed,
          promoCode: promoCodeApplied,
          promoDiscount,
          totalAmount,
          status: "pending",
          paymentMethod,
          paymentStatus: paymentMethod === "Naqd pul" ? "pending" : "pending",
          deliveryAddress,
          phone,
          customerNote,
          telegramNotified,
        })
        .returning();

      // Deduct stock & increment salesCount for catalog products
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
      }

      // Update user bonus coins (deduct spent bonus OR award cashback)
      const earnedCashback = bonusUsed > 0 ? 0 : Math.round((totalAmount * cashbackPct) / 100);
      const nextBonus = Math.max(0, user.bonusCoins - bonusUsed + earnedCashback);
      await db
        .update(users)
        .set({
          bonusCoins: nextBonus,
          phone: phone || user.phone,
          address: deliveryAddress,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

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

      res.json({ user: updated[0] || null });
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

      if (promo.discountType === "bonus_coins") {
        const nextBonus = userRows[0].bonusCoins + promo.value;
        await db.insert(promoRedemptions).values({ promoId: promo.id, userId });
        await db
          .update(promoCodes)
          .set({ usedCount: promo.usedCount + 1 })
          .where(eq(promoCodes.id, promo.id));

        const updated = await db
          .update(users)
          .set({ bonusCoins: nextBonus, updatedAt: new Date() })
          .where(eq(users.id, userId))
          .returning();

        return res.json({
          user: updated[0],
          promo,
          addedBonus: promo.value,
        });
      }

      // Percent/fixed promo validated for checkout
      res.json({
        user: userRows[0],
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

      const hfToken = (process.env.HF_TOKEN || "").trim();
      const falKey = (process.env.FAL_KEY || "").trim();
      const openAiKey = (process.env.OPENAI_API_KEY || "").trim();

      if (!hfToken && !falKey && !openAiKey) {
        return res.status(400).json({
          errorCode: "IMAGE_PROVIDER_KEY_REQUIRED",
          error:
            "Rasm yaratish modeli ulanmagan. Vercel yoki Secrets bo'limiga HF_TOKEN (FLUX.1), FAL_KEY yoki OPENAI_API_KEY qo'shing.",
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

      const useOpenAi =
        (requestedModel === "gpt-image-2.5-flare" && Boolean(openAiKey)) ||
        (!hfToken && !falKey && Boolean(openAiKey));

      if (useOpenAi) {
        modelUsed = "gpt-image-2.5-flare";
        providerUsed = "OpenAI";
        const oaRes = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-image-2.5-flare",
            prompt: promptText,
            n: 1,
            size: "1024x1024",
            response_format: "b64_json",
          }),
        });
        const oaJson: any = await oaRes.json().catch(() => ({}));
        if (!oaRes.ok) {
          throw new Error(
            oaJson?.error?.message || `OpenAI image error (HTTP ${oaRes.status})`
          );
        }
        const b64 = oaJson?.data?.[0]?.b64_json;
        if (!b64) {
          throw new Error("OpenAI rasm ma'lumotini qaytarmadi.");
        }
        generatedBase64 = b64;
        generatedMime = "image/png";
      } else if (hfToken) {
        const hfModelId =
          requestedModel === "black-forest-labs/FLUX.1-dev"
            ? "black-forest-labs/FLUX.1-dev"
            : "black-forest-labs/FLUX.1-schnell";
        modelUsed = hfModelId;
        providerUsed = "Hugging Face FLUX";

        const hfRes = await fetch(
          `https://router.huggingface.co/hf-inference/models/${hfModelId}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${hfToken}`,
              "Content-Type": "application/json",
              Accept: "image/png",
            },
            body: JSON.stringify({
              inputs: promptText,
              parameters: {
                num_inference_steps:
                  hfModelId === "black-forest-labs/FLUX.1-dev" ? 24 : 4,
              },
            }),
          }
        );

        if (!hfRes.ok) {
          const errText = await hfRes.text().catch(() => "");
          throw new Error(
            `Hugging Face FLUX xatosi (HTTP ${hfRes.status}): ${errText.slice(0, 180)}`
          );
        }

        const contentType = hfRes.headers.get("content-type") || "image/png";
        generatedMime = contentType.startsWith("image/") ? contentType : "image/png";
        const buf = Buffer.from(await hfRes.arrayBuffer());
        generatedBase64 = buf.toString("base64");
      } else if (falKey) {
        const isDev = requestedModel === "black-forest-labs/FLUX.1-dev";
        modelUsed = isDev ? "black-forest-labs/FLUX.1-dev" : "black-forest-labs/FLUX.1-schnell";
        providerUsed = "fal.ai FLUX";

        const falEndpoint = isDev
          ? "https://fal.run/fal-ai/flux/dev"
          : "https://fal.run/fal-ai/flux/schnell";

        const falRes = await fetch(falEndpoint, {
          method: "POST",
          headers: {
            Authorization: `Key ${falKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: promptText,
            image_size: "square_hd",
            num_images: 1,
            sync_mode: true,
          }),
        });
        const falJson: any = await falRes.json().catch(() => ({}));
        if (!falRes.ok) {
          throw new Error(
            falJson?.detail || falJson?.message || `fal.ai xatosi (HTTP ${falRes.status})`
          );
        }
        const imgEntry = falJson?.images?.[0]?.url;
        if (typeof imgEntry === "string" && imgEntry.startsWith("data:image/")) {
          const [meta, b64] = imgEntry.split(",");
          const mimeMatch = meta.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64$/);
          generatedMime = mimeMatch?.[1] || "image/jpeg";
          generatedBase64 = b64 || null;
        } else if (typeof imgEntry === "string") {
          const parsedUrl = new URL(imgEntry);
          if (
            parsedUrl.protocol === "https:" &&
            (parsedUrl.hostname === "fal.media" ||
              parsedUrl.hostname.endsWith(".fal.media"))
          ) {
            const imgResp = await fetch(parsedUrl.toString());
            if (!imgResp.ok) throw new Error("fal.ai rasm faylini yuklab bo'lmadi.");
            generatedMime = imgResp.headers.get("content-type") || "image/jpeg";
            generatedBase64 = Buffer.from(await imgResp.arrayBuffer()).toString("base64");
          }
        }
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

      const cakePrice = CAKE_SIZE_PRICES[size] ?? 210000;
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
        price: cakePrice,
      };

      if (isDatabaseConfigured() && (await ensureDatabaseReady())) {
        const db = getDb();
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
            price: cakePrice,
            status: "generated",
          })
          .returning();

        savedCake = {
          ...inserted[0],
          imageUrl: finalImageUrl,
        };

        await db.insert(auditLogs).values({
          actor: providerUsed || "AI Studio",
          action: "ai_cake_generated",
          entityType: "ai_cakes",
          entityId: String(inserted[0].id),
          details: `${modelUsed}: ${flavor}, ${size}, ${topping}`,
        });
      }

      res.json({
        cake: savedCake,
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

  // Save custom AI Cake manually into Neon
  app.post("/api/ai-cakes", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const flavor = String(req.body?.flavor || "Shokoladli").slice(0, 80);
      const size = String(req.body?.size || "1.5 kg").slice(0, 40);
      const topping = String(req.body?.topping || "Mevali va Oltin").slice(0, 120);
      const imageUrl =
        typeof req.body?.imageUrl === "string" && req.body.imageUrl.startsWith("https://")
          ? req.body.imageUrl.slice(0, 500)
          : null;
      const price = CAKE_SIZE_PRICES[size] ?? 210000;

      if (!isDatabaseConfigured()) {
        return res.json({
          saved: false,
          cake: { flavor, size, topping, imageUrl, price },
        });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(aiCakes)
        .values({
          userId: req.auth?.userId && req.auth.userId > 0 ? req.auth.userId : null,
          flavor,
          size,
          topping,
          imageUrl,
          price,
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
