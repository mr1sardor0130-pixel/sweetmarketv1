import crypto from "crypto";
import express from "express";
import { and, desc, eq } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakes,
  cartItems,
  favorites,
  mediaFiles,
  orders,
  products,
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

export function createApiApp() {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json({ limit: "8mb" }));

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "dummy-key",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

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
    res.json({
      ok: true,
      services: {
        database: dbReady,
        blob: isBlobConfigured(),
        telegram: isTelegramConfigured(),
        botUsername: getTelegramBotUsername() || null,
        webhookConfigured: Boolean(webhookStatus?.configured),
      },
    });
  });

  // Bootstrap state (catalog, session user, favorites, cart, orders)
  app.get("/api/bootstrap", optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await tryAutoSetupWebhook(req);
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;

      if (!dbReady) {
        return res.json({
          dbConnected: false,
          blobConfigured: isBlobConfigured(),
          telegramConfigured: isTelegramConfigured(),
          botUsername: getTelegramBotUsername() || null,
          products: [],
          user: null,
          favoriteProductIds: [],
          cartItems: [],
          orders: [],
          mediaFiles: [],
        });
      }

      const db = getDb();
      const catalog = await db.select().from(products).orderBy(products.id);

      let currentUser = null;
      let favoriteIds: number[] = [];
      let userCart: any[] = [];
      let userOrders: any[] = [];

      if (req.auth?.userId) {
        const foundUsers = await db
          .select()
          .from(users)
          .where(eq(users.id, req.auth.userId))
          .limit(1);

        if (foundUsers.length > 0) {
          currentUser = foundUsers[0];
          const favRows = await db
            .select()
            .from(favorites)
            .where(eq(favorites.userId, currentUser.id));
          favoriteIds = favRows.map((f) => f.productId);

          userCart = await db
            .select()
            .from(cartItems)
            .where(eq(cartItems.userId, currentUser.id))
            .orderBy(desc(cartItems.createdAt));

          userOrders = await db
            .select()
            .from(orders)
            .where(eq(orders.userId, currentUser.id))
            .orderBy(desc(orders.createdAt))
            .limit(15);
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
        botUsername: getTelegramBotUsername() || null,
        products: catalog,
        user: currentUser,
        favoriteProductIds: favoriteIds,
        cartItems: userCart,
        orders: userOrders,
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
      const rows = await db.select().from(products).orderBy(products.id);
      res.json({ products: rows, dbConnected: true });
    } catch (error) {
      console.error("Products query error:", error);
      res.status(500).json({ error: "Mahsulotlarni yuklab bo'lmadi." });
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

  // Vercel Blob Upload endpoint (Avatar, Custom AI Cake reference, Product photos)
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
              userId: req.auth?.userId ?? null,
              fileName: uploaded.safeOriginalName,
              contentType: uploaded.contentType,
              sizeBytes: uploaded.sizeBytes,
              blobUrl: uploaded.url,
              blobPathname: uploaded.pathname,
              purpose: uploaded.purpose,
            })
            .returning();
          savedMedia = inserted[0];

          if (uploaded.purpose === "avatar" && req.auth?.userId) {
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

      await db.insert(favorites).values({ userId, productId });
      res.json({ favorited: true });
    } catch (error) {
      console.error("Favorite toggle error:", error);
      res.status(500).json({ error: "Sevimlilarni yangilab bo'lmadi." });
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
      }

      const inserted = await db
        .insert(cartItems)
        .values({
          userId,
          productId,
          customTitle,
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

  // Create Order in Neon + Notify Telegram User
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
          name: String(it?.name || "Shirinlik").slice(0, 120),
          quantity: Math.max(1, Math.min(50, Number(it?.quantity || 1))),
          unitPrice: Math.max(0, Number(it?.unitPrice || 0)),
        }))
        .filter((it: any) => it.unitPrice > 0);

      if (!sanitizedItems.length) {
        return res.status(400).json({ error: "Savatcha bo'sh." });
      }

      const totalAmount = sanitizedItems.reduce(
        (sum: number, item: any) => sum + item.quantity * item.unitPrice,
        0
      );
      const deliveryAddress =
        typeof req.body?.deliveryAddress === "string" && req.body.deliveryAddress.trim()
          ? req.body.deliveryAddress.trim().slice(0, 200)
          : user.address;
      const orderNumber = `#SW-${crypto.randomInt(10000, 99999)}`;

      let telegramNotified = false;
      if (user.telegramId && isTelegramConfigured()) {
        const lines = sanitizedItems.map(
          (i: any) => `• ${i.name} × ${i.quantity} — ${(i.unitPrice * i.quantity).toLocaleString()} so'm`
        );
        const sent = await sendTelegramMessage(
          user.telegramId,
          `🎉 <b>Yangi buyurtma qabul qilindi: ${orderNumber}</b>\n\n${lines.join("\n")}\n\n💰 <b>Jami:</b> ${totalAmount.toLocaleString()} so'm\n📍 <b>Manzil:</b> ${deliveryAddress}`
        );
        telegramNotified = Boolean(sent);
      }

      const created = await db
        .insert(orders)
        .values({
          orderNumber,
          userId,
          itemsJson: sanitizedItems,
          totalAmount,
          status: "delivering",
          deliveryAddress,
          phone: user.phone,
          telegramNotified,
        })
        .returning();

      await db.delete(cartItems).where(eq(cartItems.userId, userId));
      res.json({ order: created[0] });
    } catch (error) {
      console.error("Create order error:", error);
      res.status(500).json({ error: "Buyurtma yaratishda xatolik yuz berdi." });
    }
  });

  // Update Profile (address, phone, name) in Neon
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

  // Redeem Promo Code in Neon
  app.post("/api/profile/promo", requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const code =
        typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";
      if (!code || code.length < 4) {
        return res.status(400).json({ error: "Yaroqli promokod kiriting." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const userId = req.auth!.userId;
      const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!userRows.length) {
        return res.status(404).json({ error: "Foydalanuvchi topilmadi." });
      }

      const nextBonus = userRows[0].bonusCoins + 20000;
      const updated = await db
        .update(users)
        .set({ bonusCoins: nextBonus, updatedAt: new Date() })
        .where(eq(users.id, userId))
        .returning();

      res.json({ user: updated[0], addedBonus: 20000 });
    } catch (error) {
      console.error("Promo redeem error:", error);
      res.status(500).json({ error: "Promokodni faollashtirib bo'lmadi." });
    }
  });

  // Save custom AI Cake (optionally with Blob imageUrl) into Neon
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
          cake: { flavor, size, topping, imageUrl, price: 210000 },
        });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(aiCakes)
        .values({
          userId: req.auth?.userId ?? null,
          flavor,
          size,
          topping,
          imageUrl,
          price: 210000,
        })
        .returning();

      res.json({ saved: true, cake: inserted[0] });
    } catch (error) {
      console.error("Save AI cake error:", error);
      res.status(500).json({ error: "AI tortni saqlab bo'lmadi." });
    }
  });

  // Existing Gemini AI sweet and gift recommendations
  app.post("/api/gemini/recommend", async (req, res) => {
    try {
      const { prompt, occasion, budget } = req.body;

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
        error: "Sun'iy intellekt bilan bog'lanishda xatolik yuz berdi.",
      });
    }
  });

  return app;
}
