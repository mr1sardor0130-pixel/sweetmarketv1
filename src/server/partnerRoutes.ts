import { Router } from "express";
import { and, desc, eq, ne } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  cartItems,
  categories,
  mediaFiles,
  orders,
  products,
  restaurants,
  storeSettings,
  users,
} from "../db/schema.ts";
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createSessionToken,
  getEnvAdminTelegramIds,
  PARTNER_COOKIE_NAME,
  requirePartnerAuth,
  setSessionCookie,
  verifyPassword,
} from "../lib/auth.ts";
import { isBlobConfigured, isValidBinarySignature, uploadImageToBlob } from "../lib/blob.ts";
import { notifyCustomerAiCakeQuoted } from "../lib/aiCakeService.ts";
import {
  createRateLimiter,
  MAX_MONEY_UZS,
  MAX_STORE_FEE_UZS,
  parseStrictInt,
} from "../lib/security.ts";
import {
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
} from "../lib/telegram.ts";
import { escapeTelegramHtml } from "../lib/telegramHelpers.ts";

function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .replace(/['"`’‘]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function sanitizeRestaurant(rest: any) {
  if (!rest) return null;
  const { loginPasswordHash: _hash, ...safe } = rest;
  return {
    ...safe,
    hasLoginCredentials: Boolean(rest.loginUsername && rest.loginPasswordHash),
  };
}

function isSafeImageRef(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("https://")) return true;
  if (trimmed.startsWith("/src/assets/") || trimmed.startsWith("/assets/")) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return true;
  return false;
}

export function createPartnerRouter(): Router {
  const router = Router();
  const partnerLoginLimiter = createRateLimiter({
    name: "partner_login",
    windowMs: 10 * 60 * 1000,
    maxRequests: 15,
    message: "Juda ko'p kirish urinishi. 10 daqiqadan so'ng qayta urinib ko'ring.",
  });
  const partnerUploadLimiter = createRateLimiter({
    name: "partner_upload",
    windowMs: 10 * 60 * 1000,
    maxRequests: 30,
    message: "Rasm yuklash limiti to'ldi. Birozdan so'ng qayta urinib ko'ring.",
  });

  // Public info for restaurant slug landing/login page (no sensitive fields)
  router.get("/public/:slug", async (req, res) => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase().slice(0, 80);
      if (!slug || !/^[a-z0-9][a-z0-9_-]{1,78}$/.test(slug)) {
        return res.status(404).json({ error: "Restoran sahifasi topilmadi." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }
      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.slug, slug))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ error: "Bunday restoran havolasi topilmadi." });
      }
      const r = rows[0];
      res.json({
        restaurant: {
          id: r.id,
          slug: r.slug,
          name: r.name,
          description: r.description,
          address: r.address,
          logoUrl: r.logoUrl,
          bannerImageUrl: r.bannerImageUrl || null,
          pickupAddressNote: r.pickupAddressNote || null,
          selfDeliveryEnabled: r.selfDeliveryEnabled ?? true,
          customDeliveryHoursMin: r.customDeliveryHoursMin ?? 3,
          isVerified: r.isVerified,
          workingHours: r.workingHours,
          isAcceptingOrders: r.isAcceptingOrders,
          rating: r.rating,
          isActive: r.isActive,
          hasLoginConfigured: Boolean(r.loginUsername && r.loginPasswordHash),
        },
      });
    } catch (error) {
      console.error("Partner public info error:", error);
      res.status(500).json({ error: "Restoran ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Partner Restaurant Login (sets HttpOnly sw_partner_session cookie + returns memory token)
  router.post("/login", partnerLoginLimiter, async (req, res) => {
    try {
      const slug = String(req.body?.slug || "").trim().toLowerCase();
      const login = String(req.body?.login || "").trim().toLowerCase();
      const password = String(req.body?.password || "");

      if (!slug || !login || !password) {
        return res.status(400).json({ error: "Login va parolni kiriting." });
      }
      if (!isDatabaseConfigured()) {
        return res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      }

      await ensureDatabaseReady();
      const db = getDb();
      const rows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.slug, slug))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rows[0];
      if (!rest.isActive) {
        return res.status(403).json({ error: "Ushbu restoran kabineti vaqtincha faol emas." });
      }
      if (!rest.loginUsername || !rest.loginPasswordHash) {
        return res.status(403).json({
          error: "Bu restoran uchun hali admin tomonidan login va parol yaratilmagan.",
        });
      }

      if (rest.loginUsername.trim().toLowerCase() !== login || !verifyPassword(password, rest.loginPasswordHash)) {
        return res.status(401).json({ error: "Login yoki parol noto'g'ri." });
      }

      const now = new Date();
      const updatedRows = await db
        .update(restaurants)
        .set({ lastLoginAt: now, updatedAt: now })
        .where(eq(restaurants.id, rest.id))
        .returning();
      const freshRest = updatedRows[0] || rest;

      const token = createSessionToken({
        userId: freshRest.ownerUserId || 0,
        telegramId: freshRest.ownerTelegramId || null,
        role: "partner",
        restaurantId: freshRest.id,
        restaurantSlug: freshRest.slug,
      });

      setSessionCookie(res, PARTNER_COOKIE_NAME, token, 60 * 60 * 24 * 14, req);

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${freshRest.name}`,
        action: "partner_login",
        entityType: "restaurants",
        entityId: String(freshRest.id),
        details: `/${freshRest.slug} kabinetiga kirdi`,
      });

      res.json({
        token,
        restaurant: sanitizeRestaurant(freshRest),
      });
    } catch (error) {
      console.error("Partner login error:", error);
      res.status(500).json({ error: "Kabinetga kirishda xatolik yuz berdi." });
    }
  });

  router.post("/logout", (req, res) => {
    clearSessionCookie(res, PARTNER_COOKIE_NAME, req);
    res.json({ ok: true });
  });

  // Load authenticated partner dashboard workspace data
  router.get("/me", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      const restaurantId = req.auth!.restaurantId!;

      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);

      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];

      const [allProducts, allCategories, allQuotes, allOrders, allUsers, settingsRows] = await Promise.all([
        db.select().from(products).orderBy(desc(products.id)),
        db.select().from(categories).where(eq(categories.isActive, true)).orderBy(categories.sortOrder, categories.id),
        db
          .select()
          .from(aiCakes)
          .where(and(eq(aiCakes.matchedRestaurantId, rest.id), ne(aiCakes.quoteStatus, "generated")))
          .orderBy(desc(aiCakes.createdAt)),
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(100),
        db.select().from(users),
        db.select().from(storeSettings).limit(1),
      ]);

      const restProducts = allProducts.filter(
        (p) => p.restaurantId === rest.id || (!p.restaurantId && p.seller === rest.name)
      );
      const restProductNames = new Set(restProducts.map((p) => p.name));

      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const restOrders = allOrders
        .filter((o) => {
          if (o.restaurantId === rest.id) return true;
          if (o.restaurantId != null && o.restaurantId !== rest.id) return false;
          const items = Array.isArray(o.itemsJson) ? o.itemsJson : [];
          return items.some((it) => restProductNames.has(it.name));
        })
        .map((o) => {
          const cust = userMap.get(o.userId);
          const { adminNote: _adminNote, ...safeOrder } = o;
          return {
            ...safeOrder,
            customerName: cust ? `${cust.firstName}${cust.lastName ? " " + cust.lastName : ""}` : "Mijoz",
            customerPhone: o.phone || cust?.phone || null,
          };
        });

      const enrichedQuotes = allQuotes.map((q) => {
        const cust = q.userId ? userMap.get(q.userId) : undefined;
        return {
          ...q,
          creatorName: cust?.firstName || "Mijoz",
          creatorPhone: cust?.phone || null,
        };
      });

      const totalRevenue = restOrders
        .filter((o) => o.status !== "cancelled")
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

      const st = settingsRows[0];

      res.json({
        restaurant: sanitizeRestaurant(rest),
        products: restProducts,
        categories: allCategories,
        quotes: enrichedQuotes,
        orders: restOrders,
        adminDeliveryStandard: {
          pickupBonusAmount: Number(st?.pickupBonusAmount ?? 3400),
          scheduledDeliveryFee: Number(st?.scheduledDeliveryFee ?? 12000),
          readyCakeMinMinutes: Number(st?.readyCakeMinMinutes ?? 45),
          selfDeliveryMinHours: Number(st?.selfDeliveryMinHours ?? 3),
          selfDeliveryStandardHoursMax: Number(st?.selfDeliveryStandardHoursMax ?? 24),
          selfDeliveryMaxDays: Number(st?.selfDeliveryMaxDays ?? 10),
          selfDeliveryTimeSlots: Array.isArray(st?.selfDeliveryTimeSlots)
            ? st.selfDeliveryTimeSlots
            : ["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00", "18:00 – 21:00", "21:00 – 23:00"],
        },
        stats: {
          totalProducts: restProducts.length,
          activeProducts: restProducts.filter((p) => p.isActive).length,
          pendingQuotes: enrichedQuotes.filter((q) => q.quoteStatus === "pending_quote").length,
          activeOrders: restOrders.filter((o) => !["completed", "cancelled"].includes(o.status)).length,
          totalOrders: restOrders.length,
          totalRevenue,
        },
      });
    } catch (error) {
      console.error("Partner /me error:", error);
      res.status(500).json({ error: "Hamkor ma'lumotlarini yuklab bo'lmadi." });
    }
  });

  // Upload image (logo, banner, or product) under partner session
  router.post("/upload-image", requirePartnerAuth, partnerUploadLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const { dataBase64, contentType, originalName, purpose } = req.body || {};
      if (typeof dataBase64 !== "string" || typeof contentType !== "string") {
        return res.status(400).json({ error: "Rasm fayli va formati talab qilinadi." });
      }
      const normalizedType = contentType.toLowerCase().trim();
      if (!["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(normalizedType)) {
        return res.status(400).json({ error: "Faqat JPG, PNG, WEBP yoki GIF rasm yuklash mumkin." });
      }

      const safePurpose =
        purpose === "logo" ? "logo" : purpose === "banner" ? "banner" : "product";

      if (isBlobConfigured()) {
        const uploaded = await uploadImageToBlob({
          dataBase64,
          contentType: normalizedType,
          originalName: typeof originalName === "string" ? originalName : undefined,
          purpose: safePurpose,
        });

        await ensureDatabaseReady();
        const db = getDb();
        await db.insert(mediaFiles).values({
          userId: null,
          fileName: uploaded.safeOriginalName,
          contentType: uploaded.contentType,
          sizeBytes: uploaded.sizeBytes,
          blobUrl: uploaded.url,
          blobPathname: uploaded.pathname,
          purpose: uploaded.purpose,
        });

        return res.json({ url: uploaded.url, storedInBlob: true });
      }

      // Preview fallback when BLOB_READ_WRITE_TOKEN is unset
      const rawBase64 = dataBase64.includes(",") ? dataBase64.split(",")[1] || "" : dataBase64;
      const buf = Buffer.from(rawBase64, "base64");
      if (!buf.length || buf.length > 1.5 * 1024 * 1024) {
        return res.status(400).json({
          error: "Rasm hajmi 1.5 MB dan oshmasligi kerak (yoki BLOB_READ_WRITE_TOKEN sozlang).",
        });
      }
      if (!isValidBinarySignature(buf, normalizedType)) {
        return res.status(400).json({ error: "Yuklangan fayl haqiqiy rasm formatiga mos kelmadi." });
      }
      const safeDataUrl = `data:${normalizedType};base64,${buf.toString("base64")}`;
      res.json({ url: safeDataUrl, storedInBlob: false });
    } catch (error: any) {
      console.error("Partner image upload error:", error);
      res.status(400).json({ error: "Rasmni yuklab bo'lmadi." });
    }
  });

  // Submit Brand Name & Logo verification application to Admin
  router.post("/brand", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      const brandName = String(req.body?.brandName || "").trim().slice(0, 100);
      const logoUrl = String(req.body?.logoUrl || "").trim();
      const description =
        typeof req.body?.description === "string"
          ? req.body.description.trim().slice(0, 300) || null
          : null;
      const phone =
        typeof req.body?.phone === "string" ? req.body.phone.trim().slice(0, 40) || null : null;
      const address =
        typeof req.body?.address === "string" && req.body.address.trim()
          ? req.body.address.trim().slice(0, 200)
          : null;
      const bannerImageUrl =
        typeof req.body?.bannerImageUrl === "string" && isSafeImageRef(req.body.bannerImageUrl)
          ? req.body.bannerImageUrl.trim()
          : null;

      if (brandName.length < 2) {
        return res.status(400).json({ error: "Brend nomi kamida 2 ta belgidan iborat bo'lishi kerak." });
      }
      if (!isSafeImageRef(logoUrl)) {
        return res.status(400).json({ error: "Iltimos, yaroqli restoran logotipi rasmini yuklang." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const existingRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!existingRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      const now = new Date();
      const patch: Record<string, unknown> = {
        pendingBrandName: brandName,
        pendingLogoUrl: logoUrl,
        pendingDescription: description,
        brandStatus: "pending",
        brandSubmittedAt: now,
        brandReviewNote: null,
        updatedAt: now,
      };
      if (phone !== null) patch.phone = phone;
      if (address !== null) patch.address = address;
      if (bannerImageUrl !== null) patch.bannerImageUrl = bannerImageUrl;

      const updated = await db
        .update(restaurants)
        .set(patch)
        .where(eq(restaurants.id, restaurantId))
        .returning();

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${existingRows[0].name}`,
        action: "partner_brand_submitted",
        entityType: "restaurants",
        entityId: String(restaurantId),
        details: `Yangi brend: ${brandName}`,
      });

      // Notify Admins on Telegram if configured
      if (isTelegramConfigured()) {
        const adminIds = getEnvAdminTelegramIds();
        const host = req.get("x-forwarded-host") || req.get("host");
        const proto = req.get("x-forwarded-proto") || req.protocol;
        const origin = resolvePublicHttpsOrigin(host, proto);
        const timeText = now.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
        const msg =
          `🏷️ <b>Yangi Brend va Logotip Arizasi!</b>\n\n` +
          `🏪 Restoran: <b>${escapeTelegramHtml(existingRows[0].name)}</b> (/${escapeTelegramHtml(existingRows[0].slug)})\n` +
          `✨ Taklif etilgan brend: <b>${escapeTelegramHtml(brandName)}</b>\n` +
          `🕒 Yuborilgan vaqt: <b>${escapeTelegramHtml(timeText)}</b>\n\n` +
          `Admin panelda <b>Hamkor Restoranlar</b> bo'limidan bir tugma bilan tasdiqlashingiz mumkin.` +
          (origin ? `\n🔗 ${origin}/admin` : "");

        for (const aid of adminIds) {
          await sendTelegramMessage(aid, msg).catch(() => {});
        }
      }

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner brand submit error:", error);
      res.status(500).json({ error: "Brend arizasini yuborib bo'lmadi." });
    }
  });

  // Partner creates or picks a category
  router.post("/categories", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const name = String(req.body?.name || "").trim().slice(0, 60);
      if (name.length < 2) {
        return res.status(400).json({ error: "Kategoriya nomini kiriting." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const existing = await db.select().from(categories);
      const duplicate = existing.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
      if (duplicate) {
        return res.json({ category: duplicate, existed: true });
      }

      const inserted = await db
        .insert(categories)
        .values({
          slug: `${slugifyText(name) || "cat"}-${Date.now().toString().slice(-4)}`,
          name,
          description:
            typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 200) : null,
          sortOrder: existing.length + 1,
          isActive: true,
        })
        .returning();

      res.json({ category: inserted[0], existed: false });
    } catch (error) {
      console.error("Partner category create error:", error);
      res.status(500).json({ error: "Kategoriya yaratib bo'lmadi." });
    }
  });

  // Partner adds product for their restaurant
  router.post("/products", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();

      const rRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);
      if (!rRows.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }
      const rest = rRows[0];

      const name = String(req.body?.name || "").trim().slice(0, 120);
      const category = String(req.body?.category || "Tortlar").trim().slice(0, 60);
      const parsedPrice = parseStrictInt(req.body?.price, {
        min: 1000,
        max: MAX_MONEY_UZS,
        fieldLabel: "Mahsulot narxi",
      });
      if (!parsedPrice.ok) {
        return res.status(400).json({ error: parsedPrice.error });
      }
      const price = parsedPrice.value;
      const weight = String(req.body?.weight || "1.0 kg").trim().slice(0, 40);
      const prepTime = String(req.body?.prepTime || "40 daqiqa").trim().slice(0, 40);
      const parsedStock =
        req.body?.stock != null
          ? parseStrictInt(req.body.stock, { min: 0, max: 100000, fieldLabel: "Qoldiq" })
          : ({ ok: true, value: 20 } as const);
      if (!parsedStock.ok) {
        return res.status(400).json({ error: parsedStock.error });
      }
      const stock = parsedStock.value;
      const description =
        typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 500) : "";
      const rawImageUrl = String(
        req.body?.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg"
      ).trim();
      const imageUrl = isSafeImageRef(rawImageUrl)
        ? rawImageUrl
        : "/src/assets/images/product_cake_birthday_1796101392891.jpg";
      const isSpecialOffer = Boolean(req.body?.isSpecialOffer);
      const isActive = req.body?.isActive !== false;
      const tags = Array.isArray(req.body?.tags)
        ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
        : ["Halol", "Yangi pishirilgan"];

      if (name.length < 2) {
        return res.status(400).json({ error: "Mahsulot nomini kiriting." });
      }

      const slug = `${slugifyText(name) || "product"}-${rest.id}-${Date.now().toString().slice(-4)}`;
      const inserted = await db
        .insert(products)
        .values({
          slug,
          name,
          category,
          price,
          rating: rest.rating || "4.9",
          imageUrl,
          seller: rest.name,
          restaurantId: rest.id,
          description: description || null,
          weight,
          prepTime,
          tags,
          stock,
          isActive,
          isSpecialOffer,
        })
        .returning();

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: "partner_product_created",
        entityType: "products",
        entityId: String(inserted[0].id),
        details: `${name} (${price.toLocaleString()} so'm)`,
      });

      res.json({ product: inserted[0] });
    } catch (error) {
      console.error("Partner product create error:", error);
      res.status(500).json({ error: "Mahsulot qo'shib bo'lmadi." });
    }
  });

  // Partner updates own product (price, stock, active status, etc.)
  router.patch("/products/:id", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, pRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(products).where(eq(products.id, id)).limit(1),
      ]);
      if (!rRows.length || !pRows.length) {
        return res.status(404).json({ error: "Mahsulot yoki restoran topilmadi." });
      }
      const rest = rRows[0];
      const existing = pRows[0];

      if (existing.restaurantId !== rest.id && !(!existing.restaurantId && existing.seller === rest.name)) {
        return res.status(403).json({ error: "Bu mahsulot sizning restoraningizga tegishli emas." });
      }

      const patch: Record<string, unknown> = { restaurantId: rest.id, seller: rest.name };
      if (typeof req.body?.name === "string" && req.body.name.trim()) {
        patch.name = req.body.name.trim().slice(0, 120);
      }
      if (typeof req.body?.category === "string" && req.body.category.trim()) {
        patch.category = req.body.category.trim().slice(0, 60);
      }
      if (req.body?.price != null) {
        const parsedPrice = parseStrictInt(req.body.price, {
          min: 1000,
          max: MAX_MONEY_UZS,
          fieldLabel: "Mahsulot narxi",
        });
        if (!parsedPrice.ok) {
          return res.status(400).json({ error: parsedPrice.error });
        }
        patch.price = parsedPrice.value;
      }
      if (typeof req.body?.weight === "string" && req.body.weight.trim()) {
        patch.weight = req.body.weight.trim().slice(0, 40);
      }
      if (typeof req.body?.prepTime === "string" && req.body.prepTime.trim()) {
        patch.prepTime = req.body.prepTime.trim().slice(0, 40);
      }
      if (req.body?.stock != null) {
        const parsedStock = parseStrictInt(req.body.stock, {
          min: 0,
          max: 100000,
          fieldLabel: "Qoldiq",
        });
        if (!parsedStock.ok) {
          return res.status(400).json({ error: parsedStock.error });
        }
        patch.stock = parsedStock.value;
      }
      if (typeof req.body?.description === "string") {
        patch.description = req.body.description.trim().slice(0, 500) || null;
      }
      if (typeof req.body?.imageUrl === "string" && isSafeImageRef(req.body.imageUrl)) {
        patch.imageUrl = req.body.imageUrl.trim();
      }
      if (typeof req.body?.isActive === "boolean") {
        patch.isActive = req.body.isActive;
      }
      if (typeof req.body?.isSpecialOffer === "boolean") {
        patch.isSpecialOffer = req.body.isSpecialOffer;
      }

      const updated = await db
        .update(products)
        .set(patch)
        .where(eq(products.id, id))
        .returning();

      if (patch.price != null && Number(patch.price) !== Number(existing.price)) {
        await db.insert(auditLogs).values({
          actor: `Hamkor: ${rest.name}`,
          action: "partner_product_price_updated",
          entityType: "products",
          entityId: String(id),
          details: `${updated[0].name}: ${Number(existing.price).toLocaleString()} -> ${Number(
            updated[0].price
          ).toLocaleString()} so'm`,
        });
      }

      res.json({ product: updated[0] });
    } catch (error) {
      console.error("Partner update product error:", error);
      res.status(500).json({ error: "Mahsulotni yangilab bo'lmadi." });
    }
  });

  // Partner deletes own product
  router.delete("/products/:id", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Yaroqsiz mahsulot ID." });
      }
      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, pRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(products).where(eq(products.id, id)).limit(1),
      ]);
      if (!rRows.length || !pRows.length) {
        return res.status(404).json({ error: "Mahsulot topilmadi." });
      }
      const rest = rRows[0];
      const existing = pRows[0];

      if (existing.restaurantId !== rest.id && !(!existing.restaurantId && existing.seller === rest.name)) {
        return res.status(403).json({ error: "Bu mahsulotni o'chirishga ruxsat yo'q." });
      }

      await db.delete(cartItems).where(eq(cartItems.productId, id));
      await db.delete(products).where(eq(products.id, id));
      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: "partner_product_deleted",
        entityType: "products",
        entityId: String(id),
        details: existing.name,
      });

      res.json({ deleted: true });
    } catch (error) {
      console.error("Partner delete product error:", error);
      res.status(500).json({ error: "Mahsulotni o'chirib bo'lmadi." });
    }
  });

  // Partner quotes or rejects AI Cake application assigned to this restaurant
  router.post("/quotes/:id/quote", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const cakeId = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(cakeId) || cakeId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz ariza ID." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, cakeRows] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1),
      ]);
      if (!rRows.length || !cakeRows.length) {
        return res.status(404).json({ error: "Ariza topilmadi." });
      }
      const rest = rRows[0];
      const cake = cakeRows[0];

      if (cake.matchedRestaurantId !== rest.id) {
        return res.status(403).json({ error: "Bu ariza sizning restoraningizga biriktirilmagan." });
      }
      if (cake.quoteStatus === "ordered") {
        return res.status(409).json({
          error: "Bu AI tort allaqachon buyurtma qilingan — narxini o'zgartirib bo'lmaydi.",
        });
      }

      const action = req.body?.action === "reject" ? "reject" : "quote";
      if (action === "reject") {
        const ownerNote =
          typeof req.body?.ownerNote === "string" && req.body.ownerNote.trim()
            ? req.body.ownerNote.trim().slice(0, 260)
            : "Hozircha bu dizaynni qabul qila olmaymiz.";
        const updated = await db
          .update(aiCakes)
          .set({ quoteStatus: "rejected", status: "rejected", ownerNote })
          .where(eq(aiCakes.id, cakeId))
          .returning();
        return res.json({ quote: updated[0] });
      }

      const parsedQuote = parseStrictInt(req.body?.quotedPrice, {
        min: 50000,
        max: MAX_MONEY_UZS,
        fieldLabel: "Yakuniy narx",
      });
      if (!parsedQuote.ok) {
        return res.status(400).json({ error: parsedQuote.error });
      }
      const quotedPrice = parsedQuote.value;
      const ownerPrepTime =
        typeof req.body?.ownerPrepTime === "string" && req.body.ownerPrepTime.trim()
          ? req.body.ownerPrepTime.trim().slice(0, 60)
          : "2–3 soat";
      const ownerNote =
        typeof req.body?.ownerNote === "string" ? req.body.ownerNote.trim().slice(0, 260) || null : null;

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

      const host = req.get("x-forwarded-host") || req.get("host");
      const proto = req.get("x-forwarded-proto") || req.protocol;
      await notifyCustomerAiCakeQuoted({
        cake,
        quotedPrice,
        ownerPrepTime,
        ownerNote,
        restaurantName: rest.name,
        publicOrigin: resolvePublicHttpsOrigin(host, proto),
      });

      await db.insert(auditLogs).values({
        actor: `Hamkor: ${rest.name}`,
        action: "partner_ai_cake_quoted",
        entityType: "ai_cakes",
        entityId: String(cakeId),
        details: `${quotedPrice.toLocaleString()} so'm`,
      });

      res.json({ quote: updated[0] });
    } catch (error) {
      console.error("Partner quote update error:", error);
      res.status(500).json({ error: "Narxni saqlab bo'lmadi." });
    }
  });

  // Partner updates order status
  router.patch("/orders/:id/status", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const restaurantId = req.auth!.restaurantId!;
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma ID." });
      }
      const nextStatus = String(req.body?.status || "").trim();
      if (!["pending", "preparing", "delivering", "completed", "cancelled"].includes(nextStatus)) {
        return res.status(400).json({ error: "Yaroqsiz buyurtma holati." });
      }

      await ensureDatabaseReady();
      const db = getDb();

      const [rRows, oRows, restProducts] = await Promise.all([
        db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1),
        db.select().from(orders).where(eq(orders.id, orderId)).limit(1),
        db.select().from(products).where(eq(products.restaurantId, restaurantId)),
      ]);
      if (!rRows.length || !oRows.length) {
        return res.status(404).json({ error: "Buyurtma topilmadi." });
      }
      const rest = rRows[0];
      const ord = oRows[0];
      const productIdSet = new Set(restProducts.map((p) => p.id));
      const productNameSet = new Set(restProducts.map((p) => p.name));
      const itemsMatch =
        ord.restaurantId == null &&
        (Array.isArray(ord.itemsJson) ? ord.itemsJson : []).some(
          (it) => (it.productId && productIdSet.has(it.productId)) || productNameSet.has(it.name)
        );

      if (ord.restaurantId !== rest.id && !itemsMatch) {
        return res.status(403).json({ error: "Bu buyurtmani boshqarishga ruxsat yo'q." });
      }

      const updatedRows = await db
        .update(orders)
        .set({
          status: nextStatus,
          courierName:
            typeof req.body?.courierName === "string"
              ? req.body.courierName.trim().slice(0, 100) || ord.courierName
              : ord.courierName,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId))
        .returning();

      const updated = updatedRows[0];
      if (nextStatus !== ord.status && isTelegramConfigured()) {
        const custRows = await db.select().from(users).where(eq(users.id, ord.userId)).limit(1);
        const cust = custRows[0];
        if (cust?.telegramId && cust.notifyOrders) {
          const labels: Record<string, string> = {
            pending: "⏳ Qabul qilindi",
            preparing: "👨‍🍳 Tayyorlanmoqda",
            delivering: "🚚 Kuryer yo'lga chiqdi",
            completed: "✅ Yetkazildi",
            cancelled: "❌ Bekor qilindi",
          };
          await sendTelegramMessage(
            cust.telegramId,
            `📦 <b>Buyurtma holati yangilandi: ${escapeTelegramHtml(updated.orderNumber)}</b>\n\n🏪 ${escapeTelegramHtml(rest.name)}\nHolat: <b>${labels[nextStatus] || nextStatus}</b>`
          ).catch(() => {});
        }
      }

      const { adminNote: _adminNote, ...safeOrder } = updated;
      res.json({ order: safeOrder });
    } catch (error) {
      console.error("Partner order status error:", error);
      res.status(500).json({ error: "Buyurtma holatini yangilab bo'lmadi." });
    }
  });

  // Partner operational settings ("Tizimlar")
  router.patch("/systems", requirePartnerAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const restaurantId = req.auth!.restaurantId!;
      await ensureDatabaseReady();
      const db = getDb();

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.workingHours === "string" && req.body.workingHours.trim()) {
        patch.workingHours = req.body.workingHours.trim().slice(0, 80);
      }
      if (typeof req.body?.isAcceptingOrders === "boolean") {
        patch.isAcceptingOrders = req.body.isAcceptingOrders;
      }
      if (req.body?.minOrderAmount != null) {
        const parsedMin = parseStrictInt(req.body.minOrderAmount, {
          min: 0,
          max: MAX_STORE_FEE_UZS,
          fieldLabel: "Minimal buyurtma summasi",
        });
        if (!parsedMin.ok) return res.status(400).json({ error: parsedMin.error });
        patch.minOrderAmount = parsedMin.value;
      }
      if (req.body?.prepCapacity != null) {
        const parsedCap = parseStrictInt(req.body.prepCapacity, {
          min: 1,
          max: 200,
          fieldLabel: "Kunlik sig'im",
        });
        if (!parsedCap.ok) return res.status(400).json({ error: parsedCap.error });
        patch.prepCapacity = parsedCap.value;
      }
      if (typeof req.body?.phone === "string") {
        patch.phone = req.body.phone.trim().slice(0, 40) || null;
      }
      if (typeof req.body?.address === "string" && req.body.address.trim()) {
        patch.address = req.body.address.trim().slice(0, 200);
      }
      if (Array.isArray(req.body?.specialties)) {
        patch.specialties = req.body.specialties
          .map((s: unknown) => String(s).trim())
          .filter(Boolean)
          .slice(0, 15);
      }
      if (typeof req.body?.pickupAddressNote === "string") {
        patch.pickupAddressNote = req.body.pickupAddressNote.trim().slice(0, 200) || null;
      }
      if (typeof req.body?.selfDeliveryEnabled === "boolean") {
        patch.selfDeliveryEnabled = req.body.selfDeliveryEnabled;
      }
      if (typeof req.body?.bannerImageUrl === "string" && isSafeImageRef(req.body.bannerImageUrl)) {
        patch.bannerImageUrl = req.body.bannerImageUrl.trim();
      }
      if (req.body?.customDeliveryHoursMin != null) {
        const settingsRows = await db.select().from(storeSettings).limit(1);
        const minStd = Number(settingsRows[0]?.selfDeliveryMinHours ?? 3);
        const maxDays = Number(settingsRows[0]?.selfDeliveryMaxDays ?? 10);
        const maxAllowedHours = Math.max(24, maxDays * 24);
        const parsedHours = parseStrictInt(req.body.customDeliveryHoursMin, {
          min: minStd,
          max: maxAllowedHours,
          fieldLabel: "Minimal yetkazib berish soati",
        });
        if (!parsedHours.ok) return res.status(400).json({ error: parsedHours.error });
        patch.customDeliveryHoursMin = parsedHours.value;
      }

      const updated = await db
        .update(restaurants)
        .set(patch)
        .where(eq(restaurants.id, restaurantId))
        .returning();
      if (!updated.length) {
        return res.status(404).json({ error: "Restoran topilmadi." });
      }

      res.json({ restaurant: sanitizeRestaurant(updated[0]) });
    } catch (error) {
      console.error("Partner systems update error:", error);
      res.status(500).json({ error: "Tizim sozlamalarini saqlab bo'lmadi." });
    }
  });

  return router;
}
