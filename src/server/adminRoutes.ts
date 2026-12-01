import { Router } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  adminCredentials,
  aiCakes,
  auditLogs,
  banners,
  categories,
  mediaFiles,
  orders,
  products,
  promoCodes,
  storeSettings,
  users,
} from "../db/schema.ts";
import {
  AuthenticatedRequest,
  createSessionToken,
  hashPassword,
  requireAdmin,
  timingSafeStringMatch,
  verifyPassword,
} from "../lib/auth.ts";
import { deleteBlobByUrl, isBlobConfigured } from "../lib/blob.ts";
import {
  getTelegramBotUsername,
  getTelegramWebhookInfo,
  isTelegramConfigured,
  sendTelegramMessage,
} from "../lib/telegram.ts";

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/['’`]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || `item-${Date.now()}`
  );
}

async function logAudit(
  actor: string,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: string
) {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      actor,
      action,
      entityType,
      entityId: entityId != null ? String(entityId) : null,
      details: details || null,
    });
  } catch (err) {
    console.warn("Audit log write skipped:", err);
  }
}

export function createAdminRouter() {
  const router = Router();

  // Check admin auth configuration & first-run claim status
  router.get("/auth/status", async (_req, res) => {
    try {
      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      let hasClaimedCredential = false;

      if (dbReady) {
        const db = getDb();
        const existing = await db.select().from(adminCredentials).limit(1);
        hasClaimedCredential = existing.length > 0;
      }

      res.json({
        dbConnected: dbReady,
        envPasscodeActive: envPasscode.length > 0,
        hasClaimedCredential,
        needsSetup: !envPasscode && !hasClaimedCredential,
      });
    } catch (error) {
      console.error("Admin auth status error:", error);
      res.status(500).json({ error: "Admin holatini tekshirib bo'lmadi." });
    }
  });

  // One-time atomic first-run admin password setup (locked once claimed or if ADMIN_PASSCODE is set)
  router.post("/auth/setup", async (req, res) => {
    try {
      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      if (envPasscode) {
        return res.status(409).json({
          error: "ADMIN_PASSCODE muhit o'zgaruvchisi orqali allaqachon sozlangan.",
        });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon bazasi ulanmagan." });
      }

      const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
      if (password.length < 6 || password.length > 128) {
        return res.status(400).json({ error: "Admin paroli kamida 6 ta belgidan iborat bo'lishi kerak." });
      }

      const db = getDb();
      const existing = await db.select().from(adminCredentials).limit(1);
      if (existing.length > 0) {
        return res.status(409).json({ error: "Admin paroli allaqachon o'rnatilgan. Kirish oynasidan foydalaning." });
      }

      const passwordHash = hashPassword(password);
      await db.insert(adminCredentials).values({
        label: "SweetMarket Admin",
        passwordHash,
      });

      const token = createSessionToken({ userId: 0, role: "admin" });
      await logAudit("Admin", "admin_setup", "admin_credentials", 1, "Birinchi admin paroli yaratildi");

      res.json({ token, role: "admin" });
    } catch (error) {
      console.error("Admin setup error:", error);
      res.status(500).json({ error: "Admin parolini saqlab bo'lmadi." });
    }
  });

  // Admin Login
  router.post("/auth/login", async (req, res) => {
    try {
      const password = typeof req.body?.password === "string" ? req.body.password.trim() : "";
      if (!password) {
        return res.status(400).json({ error: "Parolni kiriting." });
      }

      const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
      if (envPasscode) {
        if (!timingSafeStringMatch(password, envPasscode)) {
          return res.status(401).json({ error: "Parol noto'g'ri." });
        }
        const token = createSessionToken({ userId: 0, role: "admin" });
        if (isDatabaseConfigured() && (await ensureDatabaseReady())) {
          await logAudit("Admin", "admin_login", "session", null, "ADMIN_PASSCODE orqali kirdi");
        }
        return res.json({ token, role: "admin" });
      }

      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }

      const db = getDb();
      const creds = await db.select().from(adminCredentials).limit(1);
      if (!creds.length) {
        return res.status(409).json({
          error: "Admin paroli hali yaratilmagan.",
          needsSetup: true,
        });
      }

      if (creds[0].passwordHash && !verifyPassword(password, creds[0].passwordHash)) {
        return res.status(401).json({ error: "Parol noto'g'ri." });
      }

      const token = createSessionToken({ userId: 0, role: "admin" });
      await logAudit("Admin", "admin_login", "session", null, "Admin panelga kirdi");
      res.json({ token, role: "admin" });
    } catch (error) {
      console.error("Admin login error:", error);
      res.status(500).json({ error: "Kirishda xatolik yuz berdi." });
    }
  });

  // Protect all following routes
  router.use(requireAdmin);

  // Full Dashboard Analytics from real Neon PostgreSQL tables
  router.get("/dashboard", async (_req, res) => {
    try {
      const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
      if (!dbReady) {
        return res.status(503).json({ error: "Neon bazasi ulanmagan." });
      }
      const db = getDb();

      const [
        allOrders,
        allProducts,
        allUsers,
        allAiCakes,
        allMedia,
        allPromos,
        recentLogs,
        settingsRows,
      ] = await Promise.all([
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(products).orderBy(desc(products.salesCount)),
        db.select().from(users).orderBy(desc(users.createdAt)),
        db.select().from(aiCakes).orderBy(desc(aiCakes.createdAt)),
        db.select().from(mediaFiles).orderBy(desc(mediaFiles.createdAt)),
        db.select().from(promoCodes),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(20),
        db.select().from(storeSettings).limit(1),
      ]);

      const nonCancelledOrders = allOrders.filter((o) => o.status !== "cancelled");
      const totalRevenue = nonCancelledOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const totalOrdersCount = allOrders.length;
      const activeOrdersCount = allOrders.filter(
        (o) => o.status === "pending" || o.status === "preparing" || o.status === "delivering"
      ).length;
      const completedOrdersCount = allOrders.filter((o) => o.status === "completed").length;
      const avgOrderValue =
        nonCancelledOrders.length > 0
          ? Math.round(totalRevenue / nonCancelledOrders.length)
          : 0;

      const totalMediaBytes = allMedia.reduce((s, m) => s + Number(m.sizeBytes || 0), 0);
      const telegramUsersCount = allUsers.filter((u) => Boolean(u.telegramId)).length;

      // Build 14-day revenue & order count series
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const dayBuckets = new Map<string, { label: string; revenue: number; orders: number }>();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString("uz-UZ", { day: "2-digit", month: "short" });
        dayBuckets.set(key, { label, revenue: 0, orders: 0 });
      }
      nonCancelledOrders.forEach((o) => {
        if (!o.createdAt) return;
        const key = new Date(o.createdAt).toISOString().slice(0, 10);
        const bucket = dayBuckets.get(key);
        if (bucket) {
          bucket.revenue += Number(o.totalAmount || 0);
          bucket.orders += 1;
        }
      });

      // Status breakdown
      const statusCounts: Record<string, number> = {
        pending: 0,
        preparing: 0,
        delivering: 0,
        completed: 0,
        cancelled: 0,
      };
      allOrders.forEach((o) => {
        statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
      });

      // Category breakdown by products & sales
      const categoryStatsMap = new Map<string, { category: string; count: number; sales: number }>();
      allProducts.forEach((p) => {
        const prev = categoryStatsMap.get(p.category) || {
          category: p.category,
          count: 0,
          sales: 0,
        };
        prev.count += 1;
        prev.sales += Number(p.salesCount || 0) * Number(p.price || 0);
        categoryStatsMap.set(p.category, prev);
      });

      const webhookInfo = isTelegramConfigured()
        ? await getTelegramWebhookInfo().catch(() => null)
        : null;

      res.json({
        kpis: {
          totalRevenue,
          totalOrdersCount,
          activeOrdersCount,
          completedOrdersCount,
          avgOrderValue,
          totalCustomers: allUsers.length,
          telegramCustomers: telegramUsersCount,
          totalProducts: allProducts.length,
          activeProducts: allProducts.filter((p) => p.isActive).length,
          aiCakesCount: allAiCakes.length,
          mediaCount: allMedia.length,
          totalMediaBytes,
          activePromosCount: allPromos.filter((p) => p.isActive).length,
        },
        revenueSeries: Array.from(dayBuckets.entries()).map(([date, val]) => ({
          date,
          ...val,
        })),
        statusCounts,
        categoryStats: Array.from(categoryStatsMap.values()),
        topProducts: allProducts.slice(0, 6),
        recentOrders: allOrders.slice(0, 8),
        recentAiCakes: allAiCakes.slice(0, 6),
        auditLogs: recentLogs,
        settings: settingsRows[0] || null,
        services: {
          database: true,
          blob: isBlobConfigured(),
          telegram: isTelegramConfigured(),
          botUsername: getTelegramBotUsername() || null,
          imageAiConfigured: Boolean(
            (process.env.HF_TOKEN || "").trim() ||
              (process.env.FAL_KEY || "").trim() ||
              (process.env.OPENAI_API_KEY || "").trim()
          ),
          imageProvider: (process.env.HF_TOKEN || "").trim()
            ? "Hugging Face (FLUX.1)"
            : (process.env.FAL_KEY || "").trim()
            ? "fal.ai (FLUX.1)"
            : (process.env.OPENAI_API_KEY || "").trim()
            ? "OpenAI (GPT Image)"
            : null,
          webhookInfo,
        },
      });
    } catch (error) {
      console.error("Admin dashboard error:", error);
      res.status(500).json({ error: "Dashboard ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Orders Management
  router.get("/orders", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const statusFilter =
        typeof req.query.status === "string" ? req.query.status.trim() : "all";

      const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
      const allUsers = await db.select().from(users);
      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const enriched = allOrders
        .filter((o) => statusFilter === "all" || o.status === statusFilter)
        .map((o) => {
          const customer = userMap.get(o.userId);
          return {
            ...o,
            customerName: customer
              ? `${customer.firstName}${customer.lastName ? " " + customer.lastName : ""}`
              : "Mehmon",
            customerTelegram: customer?.telegramUsername || null,
            customerTelegramId: customer?.telegramId || null,
          };
        });

      res.json({ orders: enriched });
    } catch (error) {
      console.error("Admin orders list error:", error);
      res.status(500).json({ error: "Buyurtmalarni yuklab bo'lmadi." });
    }
  });

  router.patch("/orders/:id", async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const existingRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const prevOrder = existingRows[0];

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      const allowedStatuses = new Set(["pending", "preparing", "delivering", "completed", "cancelled"]);
      const allowedPaymentStatuses = new Set(["pending", "paid", "refunded"]);

      if (typeof req.body?.status === "string" && allowedStatuses.has(req.body.status)) {
        patch.status = req.body.status;
      }
      if (
        typeof req.body?.paymentStatus === "string" &&
        allowedPaymentStatuses.has(req.body.paymentStatus)
      ) {
        patch.paymentStatus = req.body.paymentStatus;
      }
      if (typeof req.body?.courierName === "string") {
        patch.courierName = req.body.courierName.trim().slice(0, 100) || null;
      }
      if (typeof req.body?.adminNote === "string") {
        patch.adminNote = req.body.adminNote.trim().slice(0, 400) || null;
      }

      const updatedRows = await db
        .update(orders)
        .set(patch)
        .where(eq(orders.id, orderId))
        .returning();
      const updated = updatedRows[0];

      // Send automatic Telegram notification when status changes
      let notified = false;
      if (patch.status && patch.status !== prevOrder.status && isTelegramConfigured()) {
        const custRows = await db
          .select()
          .from(users)
          .where(eq(users.id, prevOrder.userId))
          .limit(1);
        const customer = custRows[0];
        if (customer?.telegramId && customer.notifyOrders) {
          const statusLabels: Record<string, string> = {
            pending: "⏳ Qabul qilindi (kutilmoqda)",
            preparing: "👨‍🍳 Qandolatchilar tayyorlamoqda",
            delivering: "🚚 Kuryer yo'lga chiqdi",
            completed: "✅ Muvaffaqiyatli yetkazildi",
            cancelled: "❌ Bekor qilindi",
          };
          const statusMsg = statusLabels[updated.status] || updated.status;
          const courierText = updated.courierName
            ? `\n🛵 <b>Kuryer:</b> ${updated.courierName}`
            : "";
          const sent = await sendTelegramMessage(
            customer.telegramId,
            `📦 <b>Buyurtma holati yangilandi: ${updated.orderNumber}</b>\n\nHolat: <b>${statusMsg}</b>${courierText}\n📍 Manzil: ${updated.deliveryAddress}`
          );
          notified = Boolean(sent);
        }
      }

      await logAudit(
        "Admin",
        "order_updated",
        "orders",
        orderId,
        `${updated.orderNumber}: status=${updated.status}, payment=${updated.paymentStatus}${notified ? " (TG yuborildi)" : ""}`
      );

      res.json({ order: updated, telegramNotified: notified });
    } catch (error) {
      console.error("Admin order update error:", error);
      res.status(500).json({ error: "Buyurtmani yangilab bo'lmadi." });
    }
  });

  // Products & Categories CRUD
  router.get("/products", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [allProducts, allCategories] = await Promise.all([
        db.select().from(products).orderBy(products.id),
        db.select().from(categories).orderBy(categories.sortOrder, categories.id),
      ]);
      res.json({ products: allProducts, categories: allCategories });
    } catch (error) {
      console.error("Admin products list error:", error);
      res.status(500).json({ error: "Mahsulotlarni yuklab bo'lmadi." });
    }
  });

  router.post("/products", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();

      const name = String(req.body?.name || "").trim().slice(0, 120);
      const category = String(req.body?.category || "Tortlar").trim().slice(0, 60);
      const price = Math.max(1000, Math.round(Number(req.body?.price || 0)));
      const seller = String(req.body?.seller || "SweetMarket Lab").trim().slice(0, 80);
      const imageUrl = String(
        req.body?.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg"
      )
        .trim()
        .slice(0, 600);
      const description =
        typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 500) : "";
      const weight = String(req.body?.weight || "1.0 kg").trim().slice(0, 40);
      const prepTime = String(req.body?.prepTime || "40 daqiqa").trim().slice(0, 40);
      const rating = String(req.body?.rating || "4.9").trim().slice(0, 10);
      const stock = Math.max(0, Math.round(Number(req.body?.stock ?? 20)));
      const isSpecialOffer = Boolean(req.body?.isSpecialOffer);
      const isActive = req.body?.isActive !== false;
      const tags = Array.isArray(req.body?.tags)
        ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
        : ["Halol", "Yangi pishirilgan"];

      if (!name) {
        return res.status(400).json({ error: "Mahsulot nomini kiriting." });
      }

      const slug = `${slugify(name)}-${Date.now().toString().slice(-4)}`;
      const inserted = await db
        .insert(products)
        .values({
          slug,
          name,
          category,
          price,
          rating,
          imageUrl,
          seller,
          description: description || null,
          weight,
          prepTime,
          tags,
          stock,
          isActive,
          isSpecialOffer,
        })
        .returning();

      await logAudit("Admin", "product_created", "products", inserted[0].id, name);
      res.json({ product: inserted[0] });
    } catch (error) {
      console.error("Admin create product error:", error);
      res.status(500).json({ error: "Mahsulot yaratib bo'lmadi." });
    }
  });

  router.patch("/products/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const patch: Record<string, unknown> = {};
      if (typeof req.body?.name === "string" && req.body.name.trim()) {
        patch.name = req.body.name.trim().slice(0, 120);
      }
      if (typeof req.body?.category === "string" && req.body.category.trim()) {
        patch.category = req.body.category.trim().slice(0, 60);
      }
      if (req.body?.price != null && Number.isFinite(Number(req.body.price))) {
        patch.price = Math.max(1000, Math.round(Number(req.body.price)));
      }
      if (typeof req.body?.seller === "string" && req.body.seller.trim()) {
        patch.seller = req.body.seller.trim().slice(0, 80);
      }
      if (typeof req.body?.imageUrl === "string" && req.body.imageUrl.trim()) {
        patch.imageUrl = req.body.imageUrl.trim().slice(0, 600);
      }
      if (typeof req.body?.description === "string") {
        patch.description = req.body.description.trim().slice(0, 500) || null;
      }
      if (typeof req.body?.weight === "string" && req.body.weight.trim()) {
        patch.weight = req.body.weight.trim().slice(0, 40);
      }
      if (typeof req.body?.prepTime === "string" && req.body.prepTime.trim()) {
        patch.prepTime = req.body.prepTime.trim().slice(0, 40);
      }
      if (typeof req.body?.rating === "string" && req.body.rating.trim()) {
        patch.rating = req.body.rating.trim().slice(0, 10);
      }
      if (req.body?.stock != null && Number.isFinite(Number(req.body.stock))) {
        patch.stock = Math.max(0, Math.round(Number(req.body.stock)));
      }
      if (typeof req.body?.isActive === "boolean") {
        patch.isActive = req.body.isActive;
      }
      if (typeof req.body?.isSpecialOffer === "boolean") {
        patch.isSpecialOffer = req.body.isSpecialOffer;
      }
      if (Array.isArray(req.body?.tags)) {
        patch.tags = req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6);
      }

      const updated = await db.update(products).set(patch).where(eq(products.id, id)).returning();
      if (!updated.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      await logAudit("Admin", "product_updated", "products", id, updated[0].name);
      res.json({ product: updated[0] });
    } catch (error) {
      console.error("Admin update product error:", error);
      res.status(500).json({ error: "Mahsulotni yangilab bo'lmadi." });
    }
  });

  router.delete("/products/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const deleted = await db.delete(products).where(eq(products.id, id)).returning();
      if (!deleted.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      await logAudit("Admin", "product_deleted", "products", id, deleted[0].name);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Admin delete product error:", error);
      res.status(500).json({ error: "Mahsulotni o'chirib bo'lmadi." });
    }
  });

  // Categories CRUD
  router.get("/categories", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(categories).orderBy(categories.sortOrder, categories.id);
      res.json({ categories: rows });
    } catch (error) {
      console.error("Categories fetch error:", error);
      res.status(500).json({ error: "Kategoriyalarni yuklab bo'lmadi." });
    }
  });

  router.post("/categories", async (req, res) => {
    try {
      const name = String(req.body?.name || "").trim().slice(0, 60);
      if (!name) return res.status(400).json({ error: "Kategoriya nomini kiriting." });
      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(categories)
        .values({
          slug: `${slugify(name)}-${Date.now().toString().slice(-3)}`,
          name,
          description: typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 200) : null,
          sortOrder: Number(req.body?.sortOrder || 0),
          isActive: req.body?.isActive !== false,
        })
        .returning();
      await logAudit("Admin", "category_created", "categories", inserted[0].id, name);
      res.json({ category: inserted[0] });
    } catch (error) {
      console.error("Category create error:", error);
      res.status(500).json({ error: "Kategoriya yaratib bo'lmadi." });
    }
  });

  router.delete("/categories/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(categories).where(eq(categories.id, id));
      await logAudit("Admin", "category_deleted", "categories", id);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Category delete error:", error);
      res.status(500).json({ error: "Kategoriyani o'chirib bo'lmadi." });
    }
  });

  // Customers CRM
  router.get("/customers", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [allUsers, allOrders] = await Promise.all([
        db.select().from(users).orderBy(desc(users.createdAt)),
        db.select().from(orders),
      ]);

      const orderStats = new Map<number, { count: number; totalSpent: number }>();
      allOrders.forEach((o) => {
        if (o.status === "cancelled") return;
        const prev = orderStats.get(o.userId) || { count: 0, totalSpent: 0 };
        prev.count += 1;
        prev.totalSpent += Number(o.totalAmount || 0);
        orderStats.set(o.userId, prev);
      });

      const enriched = allUsers.map((u) => {
        const stats = orderStats.get(u.id) || { count: 0, totalSpent: 0 };
        return {
          ...u,
          ordersCount: stats.count,
          totalSpent: stats.totalSpent,
        };
      });

      res.json({ customers: enriched });
    } catch (error) {
      console.error("Admin customers error:", error);
      res.status(500).json({ error: "Mijozlarni yuklab bo'lmadi." });
    }
  });

  router.patch("/customers/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mijoz ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (req.body?.bonusCoins != null && Number.isFinite(Number(req.body.bonusCoins))) {
        patch.bonusCoins = Math.max(0, Math.round(Number(req.body.bonusCoins)));
      }
      if (
        typeof req.body?.role === "string" &&
        ["customer", "admin", "manager", "courier"].includes(req.body.role)
      ) {
        patch.role = req.body.role;
      }
      if (typeof req.body?.isBlocked === "boolean") {
        patch.isBlocked = req.body.isBlocked;
      }
      if (typeof req.body?.notes === "string") {
        patch.notes = req.body.notes.trim().slice(0, 400) || null;
      }

      const updated = await db.update(users).set(patch).where(eq(users.id, id)).returning();
      if (!updated.length) {
        return res.status(404).json({ error: "Mijoz topilmadi." });
      }
      await logAudit("Admin", "customer_updated", "users", id, updated[0].firstName);
      res.json({ customer: updated[0] });
    } catch (error) {
      console.error("Admin customer update error:", error);
      res.status(500).json({ error: "Mijozni yangilab bo'lmadi." });
    }
  });

  // AI Cakes Studio Management
  router.get("/ai-cakes", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const [rows, allUsers] = await Promise.all([
        db.select().from(aiCakes).orderBy(desc(aiCakes.createdAt)),
        db.select().from(users),
      ]);
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const enriched = rows.map((c) => ({
        ...c,
        creatorName: c.userId ? userMap.get(c.userId)?.firstName || "Foydalanuvchi" : "Mehmon",
      }));
      res.json({ aiCakes: enriched });
    } catch (error) {
      console.error("Admin AI cakes error:", error);
      res.status(500).json({ error: "AI tortlarni yuklab bo'lmadi." });
    }
  });

  router.post("/ai-cakes/:id/publish", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz AI tort ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(aiCakes).where(eq(aiCakes.id, id)).limit(1);
      if (!rows.length) {
        return res.status(404).json({ error: "AI tort topilmadi." });
      }
      const cake = rows[0];
      const name = String(req.body?.name || `AI Dizayn: ${cake.flavor} Tort`).slice(0, 120);
      const price = Math.max(50000, Math.round(Number(req.body?.price || cake.price || 210000)));
      const slug = `${slugify(name)}-${cake.id}-${Date.now().toString().slice(-3)}`;

      const created = await db
        .insert(products)
        .values({
          slug,
          name,
          category: "Tortlar",
          price,
          rating: "5.0",
          imageUrl:
            cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
          seller: "SweetMarket AI Studio",
          description:
            cake.aiDescription ||
            `${cake.flavor} ta'mli, ${cake.size} o'lchamli, ${cake.topping} bezakli maxsus AI tort.`,
          weight: cake.size,
          prepTime: "60 daqiqa",
          tags: ["AI Dizayn", "Eksklyuziv", "Buyurtma asosida"],
          stock: 10,
          isActive: true,
          isSpecialOffer: true,
        })
        .returning();

      await db.update(aiCakes).set({ status: "featured" }).where(eq(aiCakes.id, id));
      await logAudit("Admin", "ai_cake_published", "products", created[0].id, name);

      res.json({ product: created[0] });
    } catch (error) {
      console.error("Publish AI cake error:", error);
      res.status(500).json({ error: "AI tortni katalogga chiqarib bo'lmadi." });
    }
  });

  // Promo Codes CRUD
  router.get("/promos", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt));
      res.json({ promos: rows });
    } catch (error) {
      console.error("Admin promos error:", error);
      res.status(500).json({ error: "Promokodlarni yuklab bo'lmadi." });
    }
  });

  router.post("/promos", async (req, res) => {
    try {
      const code = String(req.body?.code || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, "")
        .slice(0, 32);
      const title = String(req.body?.title || "").trim().slice(0, 120);
      const discountType = ["bonus_coins", "percent", "fixed"].includes(req.body?.discountType)
        ? req.body.discountType
        : "bonus_coins";
      const value = Math.max(1, Math.round(Number(req.body?.value || 0)));
      const minOrderAmount = Math.max(0, Math.round(Number(req.body?.minOrderAmount || 0)));
      const maxUses = Math.max(1, Math.round(Number(req.body?.maxUses || 100)));

      if (code.length < 3 || !title) {
        return res.status(400).json({ error: "Kod va tavsifni to'g'ri kiriting." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(promoCodes)
        .values({
          code,
          title,
          discountType,
          value,
          minOrderAmount,
          maxUses,
          isActive: req.body?.isActive !== false,
        })
        .returning();

      await logAudit("Admin", "promo_created", "promo_codes", inserted[0].id, code);
      res.json({ promo: inserted[0] });
    } catch (error: any) {
      console.error("Create promo error:", error);
      if (String(error?.message || "").includes("unique")) {
        return res.status(409).json({ error: "Bunday promokod allaqachon mavjud." });
      }
      res.status(500).json({ error: "Promokod yaratib bo'lmadi." });
    }
  });

  router.patch("/promos/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      const patch: Record<string, unknown> = {};
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (req.body?.value != null) patch.value = Math.max(1, Math.round(Number(req.body.value)));
      if (req.body?.maxUses != null) patch.maxUses = Math.max(1, Math.round(Number(req.body.maxUses)));

      const updated = await db
        .update(promoCodes)
        .set(patch)
        .where(eq(promoCodes.id, id))
        .returning();
      res.json({ promo: updated[0] });
    } catch (error) {
      console.error("Update promo error:", error);
      res.status(500).json({ error: "Promokodni yangilab bo'lmadi." });
    }
  });

  router.delete("/promos/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(promoCodes).where(eq(promoCodes.id, id));
      await logAudit("Admin", "promo_deleted", "promo_codes", id);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete promo error:", error);
      res.status(500).json({ error: "Promokodni o'chirib bo'lmadi." });
    }
  });

  // Banners CRUD
  router.get("/banners", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(banners).orderBy(banners.sortOrder, banners.id);
      res.json({ banners: rows });
    } catch (error) {
      console.error("Admin banners error:", error);
      res.status(500).json({ error: "Bannerlarni yuklab bo'lmadi." });
    }
  });

  router.post("/banners", async (req, res) => {
    try {
      const title = String(req.body?.title || "").trim().slice(0, 120);
      const subtitle = String(req.body?.subtitle || "").trim().slice(0, 200);
      const discountLabel = String(req.body?.discountLabel || "Maxsus Taklif").trim().slice(0, 40);
      const ctaText = String(req.body?.ctaText || "Ko'rish").trim().slice(0, 40);
      const promoCode = typeof req.body?.promoCode === "string" ? req.body.promoCode.trim().toUpperCase() || null : null;
      const imageUrl = String(
        req.body?.imageUrl || "/src/assets/images/product_chocolates_1796101392911.jpg"
      ).trim();

      if (!title || !subtitle) {
        return res.status(400).json({ error: "Sarlavha va matn kiriting." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const inserted = await db
        .insert(banners)
        .values({
          title,
          subtitle,
          discountLabel,
          ctaText,
          promoCode,
          imageUrl,
          sortOrder: Number(req.body?.sortOrder || 0),
          isActive: req.body?.isActive !== false,
        })
        .returning();
      await logAudit("Admin", "banner_created", "banners", inserted[0].id, title);
      res.json({ banner: inserted[0] });
    } catch (error) {
      console.error("Create banner error:", error);
      res.status(500).json({ error: "Banner yaratib bo'lmadi." });
    }
  });

  router.patch("/banners/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      const patch: Record<string, unknown> = {};
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (typeof req.body?.title === "string") patch.title = req.body.title.trim().slice(0, 120);
      if (typeof req.body?.subtitle === "string") patch.subtitle = req.body.subtitle.trim().slice(0, 200);
      if (typeof req.body?.discountLabel === "string") patch.discountLabel = req.body.discountLabel.trim().slice(0, 40);
      if (typeof req.body?.imageUrl === "string") patch.imageUrl = req.body.imageUrl.trim();
      const updated = await db.update(banners).set(patch).where(eq(banners.id, id)).returning();
      res.json({ banner: updated[0] });
    } catch (error) {
      console.error("Update banner error:", error);
      res.status(500).json({ error: "Bannerni yangilab bo'lmadi." });
    }
  });

  router.delete("/banners/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      await db.delete(banners).where(eq(banners.id, id));
      await logAudit("Admin", "banner_deleted", "banners", id);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Delete banner error:", error);
      res.status(500).json({ error: "Bannerni o'chirib bo'lmadi." });
    }
  });

  // Vercel Blob Media Library
  router.get("/media", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const files = await db.select().from(mediaFiles).orderBy(desc(mediaFiles.createdAt)).limit(60);
      res.json({ files });
    } catch (error) {
      console.error("Admin media list error:", error);
      res.status(500).json({ error: "Media kutubxonasini yuklab bo'lmadi." });
    }
  });

  router.delete("/media/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Yaroqsiz ID." });
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
      if (!rows.length) return res.status(404).json({ error: "Fayl topilmadi." });

      await deleteBlobByUrl(rows[0].blobUrl);
      await db.delete(mediaFiles).where(eq(mediaFiles.id, id));
      await logAudit("Admin", "media_deleted", "media_files", id, rows[0].fileName);
      res.json({ deleted: true });
    } catch (error) {
      console.error("Admin media delete error:", error);
      res.status(500).json({ error: "Media faylni o'chirib bo'lmadi." });
    }
  });

  // Store Settings CRUD
  router.get("/settings", async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(storeSettings).limit(1);
      res.json({ settings: rows[0] || null });
    } catch (error) {
      console.error("Admin settings get error:", error);
      res.status(500).json({ error: "Sozlamalarni yuklab bo'lmadi." });
    }
  });

  router.patch("/settings", async (req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db.select().from(storeSettings).limit(1);

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.storeName === "string" && req.body.storeName.trim()) {
        patch.storeName = req.body.storeName.trim().slice(0, 80);
      }
      if (typeof req.body?.tagline === "string" && req.body.tagline.trim()) {
        patch.tagline = req.body.tagline.trim().slice(0, 120);
      }
      if (typeof req.body?.supportPhone === "string" && req.body.supportPhone.trim()) {
        patch.supportPhone = req.body.supportPhone.trim().slice(0, 40);
      }
      if (typeof req.body?.workingHours === "string" && req.body.workingHours.trim()) {
        patch.workingHours = req.body.workingHours.trim().slice(0, 80);
      }
      if (req.body?.freeDeliveryThreshold != null) {
        patch.freeDeliveryThreshold = Math.max(0, Math.round(Number(req.body.freeDeliveryThreshold)));
      }
      if (req.body?.deliveryFee != null) {
        patch.deliveryFee = Math.max(0, Math.round(Number(req.body.deliveryFee)));
      }
      if (req.body?.cashbackPercent != null) {
        patch.cashbackPercent = Math.max(0, Math.min(30, Math.round(Number(req.body.cashbackPercent))));
      }
      if (
        typeof req.body?.aiImageModel === "string" &&
        [
          "black-forest-labs/FLUX.1-schnell",
          "black-forest-labs/FLUX.1-dev",
          "gpt-image-2.5-flare",
        ].includes(req.body.aiImageModel)
      ) {
        patch.aiImageModel = req.body.aiImageModel;
      }

      let updated;
      if (rows.length > 0) {
        updated = await db
          .update(storeSettings)
          .set(patch)
          .where(eq(storeSettings.id, rows[0].id))
          .returning();
      } else {
        updated = await db.insert(storeSettings).values(patch as any).returning();
      }

      await logAudit("Admin", "settings_updated", "store_settings", updated[0].id);
      res.json({ settings: updated[0] });
    } catch (error) {
      console.error("Admin settings update error:", error);
      res.status(500).json({ error: "Sozlamalarni saqlab bo'lmadi." });
    }
  });

  // Telegram Broadcast / Direct Notification
  router.post("/telegram/broadcast", async (req, res) => {
    try {
      if (!isTelegramConfigured()) {
        return res.status(400).json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan." });
      }
      const messageText = String(req.body?.message || "").trim().slice(0, 2000);
      const targetUserId = req.body?.targetUserId ? Number(req.body.targetUserId) : null;
      if (!messageText) {
        return res.status(400).json({ error: "Xabar matnini kiriting." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const recipients = targetUserId
        ? await db
            .select()
            .from(users)
            .where(and(eq(users.id, targetUserId), sql`telegram_id IS NOT NULL`))
        : await db.select().from(users).where(sql`telegram_id IS NOT NULL`);

      let sentCount = 0;
      for (const recipient of recipients) {
        if (!recipient.telegramId) continue;
        const ok = await sendTelegramMessage(recipient.telegramId, messageText);
        if (ok) sentCount += 1;
      }

      await logAudit(
        "Admin",
        "telegram_broadcast",
        "telegram",
        targetUserId,
        `${sentCount} ta foydalanuvchiga yuborildi`
      );

      res.json({ sentCount, totalTargeted: recipients.length });
    } catch (error) {
      console.error("Telegram broadcast error:", error);
      res.status(500).json({ error: "Telegram xabarnoma yuborib bo'lmadi." });
    }
  });

  return router;
}
