import { and, desc, eq, ne, sql } from "drizzle-orm";
import { ensureDatabaseReady, getCanonicalStoreSettings, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  botChatStates,
  cartItems,
  categories,
  favorites,
  mailMessages,
  mailSenderAliases,
  orders,
  products,
  restaurants,
  storeSettings,
  supportMessages,
  supportThreads,
  users,
} from "../db/schema.ts";
import { deliverAdminMailReplyFromTelegram } from "../server/mailRoutes.ts";
import {
  generateAiCakeAndSave,
  ImageProviderMissingError,
  InvalidCakePromptError,
  notifyCustomerAiCakeQuoted,
  submitAiCakeQuoteApplication,
} from "./aiCakeService.ts";
import { normalizeDeliverySpeed } from "./aiCakeMatcher.ts";
import { getEnvAdminTelegramIds, isEnvAdminTelegramId } from "./auth.ts";
import { isBlobConfigured, uploadImageToBlob } from "./blob.ts";
import { normalizeOnlinePaymentMethod } from "./cakeRules.ts";
import {
  buildGoogleMapsUrl,
  buildYandexMapsUrl,
  extractCoordsFromAddress,
  isValidLatLng,
  reverseGeocodeUzbekCoords,
} from "./locationGeo.ts";
import { createAuthoritativeOrderForUser, validatePromoPreview } from "./orderService.ts";
import { computeCustomerPrice, isSafeProductImageRef, sanitizeGalleryImages } from "./pricing.ts";
import {
  analyzeProductPhotoOrCaptionWithAi,
  parseUzbekExplicitPrice,
  parseUzbekProductCaption,
  polishProductPhotoStudio,
} from "./productAiBatchService.ts";
import { MAX_MONEY_UZS } from "./security.ts";
import {
  canTelegramUserAccessRestaurant,
  createPartnerMagicHashLink,
  sendPartnerAccessCardToTelegram,
} from "./partnerBotAuth.ts";
import {
  answerCallbackQuerySafe,
  buildWebAppKeyboard,
  callTelegramBotApi,
  editTelegramMessageCard,
  escapeTelegramHtml,
  getTelegramBotToken,
  isTelegramConfigured,
  resolveTelegramPhotoUrl,
  sendTelegramMessage,
  sendTelegramPhoto,
} from "./telegramHelpers.ts";

const FLAVORS = [
  "Shokoladli",
  "Vanilli & Qulupnay",
  "Pistali & Malina",
  "Red Velvet",
  "Asalli Medovik",
];
const SIZES = ["1 kg", "1.5 kg", "2.5 kg", "3.0 kg"];
const TOPPINGS = [
  "Mevali va Oltin",
  "Shokoladli Glazur",
  "Makaron va Gullar",
  "Velvet Krem",
];
const OCCASIONS = [
  "Tug'ilgan kun",
  "To'y va Marosim",
  "Yubiley / VIP",
  "Bayramona tantana",
];
const PAYMENT_METHODS = ["TolovGo (Click · Payme · Uzum)", "Payme", "Click", "Uzcard / Humo"];

const ORDER_STATUS_UZ: Record<string, string> = {
  pending: "⏳ Qabul qilindi",
  preparing: "👨‍🍳 Tayyorlanmoqda",
  delivering: "🚚 Yo'lda",
  completed: "✅ Yetkazildi",
  cancelled: "❌ Bekor qilindi",
};

const QUOTE_STATUS_UZ: Record<string, string> = {
  generated: "🎨 Tayyor (ariza yuborilmagan)",
  pending_quote: "⏳ Restoran javobi kutilmoqda",
  quoted: "💰 Narx tasdiqlandi",
  rejected: "❌ Rad etildi",
  ordered: "✅ Buyurtma berilgan",
};

export interface TgFromUser {
  id: string;
  firstName: string;
  lastName?: string;
  username?: string;
}

export async function getBotState(telegramId: string): Promise<{
  mode: string;
  draftJson: Record<string, any>;
}> {
  if (!isDatabaseConfigured()) return { mode: "idle", draftJson: {} };
  await ensureDatabaseReady();
  const db = getDb();
  const rows = await db
    .select()
    .from(botChatStates)
    .where(eq(botChatStates.telegramId, telegramId))
    .limit(1);
  if (!rows.length) return { mode: "idle", draftJson: {} };
  return {
    mode: rows[0].mode || "idle",
    draftJson: (rows[0].draftJson as Record<string, any>) || {},
  };
}

export async function setBotState(
  telegramId: string,
  mode: string,
  draftJson: Record<string, any> = {}
) {
  if (!isDatabaseConfigured()) return;
  await ensureDatabaseReady();
  const db = getDb();
  const existing = await db
    .select({ id: botChatStates.id })
    .from(botChatStates)
    .where(eq(botChatStates.telegramId, telegramId))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(botChatStates)
      .set({ mode, draftJson, updatedAt: new Date() })
      .where(eq(botChatStates.telegramId, telegramId));
  } else {
    await db.insert(botChatStates).values({ telegramId, mode, draftJson });
  }
}

export async function clearBotState(telegramId: string) {
  await setBotState(telegramId, "idle", {});
}

async function isTelegramUserAdmin(tgId: string): Promise<boolean> {
  if (isEnvAdminTelegramId(tgId)) return true;
  if (!isDatabaseConfigured()) return false;
  await ensureDatabaseReady();
  const db = getDb();
  const rows = await db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  return Boolean(
    rows[0] && !rows[0].isBlocked && (rows[0].role === "admin" || rows[0].role === "manager")
  );
}

async function getPartnerRestaurantsForTgUser(tgId: string, userId: number) {
  const db = getDb();
  const all = await db.select().from(restaurants).orderBy(restaurants.id);
  const isAdmin = await isTelegramUserAdmin(tgId);
  const owned = all.filter(
    (r) =>
      (r.ownerTelegramId && r.ownerTelegramId.trim() === tgId) ||
      (r.ownerUserId && r.ownerUserId === userId)
  );
  return { isAdmin, owned, all };
}

export async function canTelegramUserQuoteCake(
  tgId: string,
  cake: { matchedRestaurantId: number | null }
): Promise<boolean> {
  if (isEnvAdminTelegramId(tgId)) return true;
  const db = getDb();
  const uRows = await db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  if (
    uRows.length > 0 &&
    (uRows[0].role === "admin" || uRows[0].role === "manager") &&
    !uRows[0].isBlocked
  ) {
    return true;
  }
  if (cake.matchedRestaurantId) {
    const rRows = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cake.matchedRestaurantId))
      .limit(1);
    if (rRows.length > 0) {
      if (rRows[0].ownerTelegramId && rRows[0].ownerTelegramId.trim() === tgId) {
        return true;
      }
      if (uRows.length > 0 && rRows[0].ownerUserId && rRows[0].ownerUserId === uRows[0].id) {
        return true;
      }
    }
  }
  return false;
}

async function logBotAudit(
  actor: string,
  action: string,
  entityType: string,
  entityId: string | number,
  details: string
) {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      actor,
      action,
      entityType,
      entityId: String(entityId),
      details,
    });
  } catch {
    // Non-critical audit skip
  }
}

export async function downloadAndPersistTelegramPhoto(
  fileId: string,
  purpose: "chat" | "product" = "chat"
): Promise<string | null> {
  const token = getTelegramBotToken();
  if (!token || !fileId) return null;

  try {
    const fileInfo = await callTelegramBotApi("getFile", { file_id: fileId });
    const filePath = fileInfo?.file_path;
    if (!filePath || typeof filePath !== "string") {
      return `/api/admin/chats/tg-media/${encodeURIComponent(fileId)}`;
    }

    if (isBlobConfigured()) {
      const dlRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
      if (dlRes.ok) {
        const buf = Buffer.from(await dlRes.arrayBuffer());
        const ext = filePath.toLowerCase().endsWith(".png")
          ? "image/png"
          : filePath.toLowerCase().endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";
        const uploaded = await uploadImageToBlob({
          dataBase64: buf.toString("base64"),
          contentType: ext,
          originalName: `tg-${purpose}-${Date.now()}.jpg`,
          purpose,
        });
        return uploaded.url;
      }
    }

    // Never persist bot token in DB; use authenticated admin media proxy endpoint
    return `/api/admin/chats/tg-media/${encodeURIComponent(fileId)}`;
  } catch (error) {
    console.warn("Telegram photo persist fallback:", error);
    return `/api/admin/chats/tg-media/${encodeURIComponent(fileId)}`;
  }
}

// ---------------------------------------------------------------------------
// 1. HUB / START MENU
// ---------------------------------------------------------------------------
export async function sendMainHub(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  user: any;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, user, publicOrigin } = params;
  const db = getDb();

  const [cartRows, restAccess] = await Promise.all([
    db
      .select({ quantity: cartItems.quantity })
      .from(cartItems)
      .where(eq(cartItems.userId, user.id)),
    getPartnerRestaurantsForTgUser(String(user.telegramId || ""), user.id),
  ]);

  const cartCount = cartRows.reduce((s, c) => s + Number(c.quantity || 0), 0);
  const showPartner = restAccess.isAdmin || restAccess.owned.length > 0;

  const savedCoords = isValidLatLng(user.latitude, user.longitude)
    ? { latitude: Number(user.latitude), longitude: Number(user.longitude) }
    : extractCoordsFromAddress(user.address);

  const caption = [
    `🎂 <b>SweetMarket</b> — Premium Qandolat &amp; AI Tort Studiyasi`,
    ``,
    `Salom, <b>${escapeTelegramHtml(user.firstName)}</b>!`,
    `🪙 <b>Bonus balansingiz:</b> ${Number(user.bonusCoins || 0).toLocaleString()} so'm`,
    `🛒 <b>Savatcha:</b> ${cartCount} ta mahsulot`,
    user.phone ? `📱 <b>Telefon:</b> ${escapeTelegramHtml(user.phone)}` : `📱 Telefon ulash: /phone`,
    `📍 <b>Manzil:</b> ${escapeTelegramHtml(user.address || "Kiritilmagan")}${
      savedCoords ? " ✅ <i>(GPS xarita ulangan)</i>" : ""
    }`,
    ``,
    `💡 Istalgan payt bot chatiga <b>📎 Lokatsiya</b> yuborib manzilingizni va xaritani avtomatik yangilashingiz mumkin.`,
  ].join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [
    [
      { text: "🛍 Katalog", callback_data: "nav:menu" },
      { text: `🛒 Savatcha${cartCount > 0 ? ` (${cartCount})` : ""}`, callback_data: "nav:cart" },
    ],
    [
      { text: "🎂 AI Tort", callback_data: "nav:ai_cake" },
      { text: "📦 Buyurtmalar", callback_data: "nav:orders" },
    ],
    [
      { text: "📍 Manzil / Xarita", callback_data: "nav:address" },
      { text: "💬 Operator Chati", callback_data: "nav:chat" },
    ],
    ...(showPartner ? [[{ text: "🏪 Restoran Kabineti", callback_data: "nav:partner" }]] : []),
    ...(showPartner
      ? [[{ text: "➕ Mahsulot qo'shish (Do'konga)", callback_data: "ptr:add_prod:start" }]]
      : []),
  ];
  if (publicOrigin) {
    keyboard.push([{ text: "🍰 SweetMarket Mini App", web_app: { url: publicOrigin } }]);
  }

  const heroPhoto = resolveTelegramPhotoUrl(
    "/src/assets/images/hero_sweets_market_1796101392976.jpg",
    publicOrigin
  );

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: heroPhoto,
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

function getCoordsFromUserRecord(user: any): { latitude: number; longitude: number } | null {
  if (isValidLatLng(user?.latitude, user?.longitude)) {
    return { latitude: Number(user.latitude), longitude: Number(user.longitude) };
  }
  return extractCoordsFromAddress(user?.address);
}

export async function showCustomerAddressCard(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  user: any;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, user, publicOrigin } = params;
  const db = getDb();
  const [freshUsers, openOrders] = await Promise.all([
    db.select().from(users).where(eq(users.id, user.id)).limit(1),
    db
      .select()
      .from(orders)
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.createdAt))
      .limit(10),
  ]);
  const freshUser = freshUsers[0] || user;
  const coords = getCoordsFromUserRecord(freshUser);
  const activeDeliveryOrder = openOrders.find(
    (o) => ["pending", "preparing", "delivering"].includes(o.status) && o.deliverySpeed !== "pickup"
  );

  const caption = [
    `📍 <b>Mening Yetkazish Manzil va Xaritam</b>`,
    ``,
    `🏠 <b>Saqlangan manzil:</b> ${escapeTelegramHtml(freshUser.address || "Belgilanmagan")}`,
    coords
      ? `🛰 <b>GPS nuqta:</b> <code>${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}</code>\n🗺 <a href="${buildGoogleMapsUrl(coords.latitude, coords.longitude)}">Google Maps da ochish</a> · <a href="${buildYandexMapsUrl(coords.latitude, coords.longitude)}">Yandex Maps da ochish</a>`
      : `⚠️ <i>Aniq GPS xarita nuqtasi hali belgilanmagan.</i>`,
    ``,
    `Bot chatiga <b>📎 Lokatsiya (Location)</b> yuborsangiz, tizim ko'changiz va tumaningizni avtomatik aniqlab xaritaga muhrlaydi.`,
  ].join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [
    [{ text: "📍 Yangi GPS Lokatsiya yuborish", callback_data: "addr:prompt_gps" }],
    [{ text: "✍️ Manzil / Mo'ljalni matn bilan kiritish", callback_data: "addr:prompt_text" }],
  ];
  if (coords) {
    keyboard.push([
      { text: "🗺 Google Maps", url: buildGoogleMapsUrl(coords.latitude, coords.longitude) },
      { text: "📍 Yandex Maps", url: buildYandexMapsUrl(coords.latitude, coords.longitude) },
    ]);
  }
  if (activeDeliveryOrder) {
    keyboard.push([
      {
        text: `📦 Faol buyurtmaga qo'llash (${activeDeliveryOrder.orderNumber})`,
        callback_data: `addr:apply_order:${activeDeliveryOrder.id}`,
      },
    ]);
  }
  keyboard.push([{ text: "🏠 Bosh menyu", callback_data: "hub:home" }]);

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(
      "/src/assets/images/hero_sweets_market_1796101392976.jpg",
      publicOrigin
    ),
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

export async function promptCustomerLocationFromBot(params: {
  chatId: string | number;
  user: any;
  tgId: string;
  applyToOrderId?: number | null;
  publicOrigin?: string | null;
}) {
  const { chatId, tgId, applyToOrderId } = params;
  await setBotState(tgId, "customer_set_location", {
    applyToOrderId: applyToOrderId || null,
  });

  await sendTelegramMessage(
    chatId,
    `📍 <b>Yetkazib berish nuqtasini Telegram orqali yuboring</b>\n\n` +
      `Pastdagi <b>"📍 Lokatsiyani yuborish (GPS)"</b> tugmasini bosing yoki chatdagi <b>📎 (qog'oz qisqich) → Location</b> orqali xaritadan uy/ofisingizni belgilab yuboring.\n\n` +
      `✨ <i>Manzil nomi avtomatik aniqlanadi va kuryer xaritangizga to'g'ridan-to'g'ri keladi!</i>`,
    {
      reply_markup: {
        keyboard: [
          [{ text: "📍 Lokatsiyani yuborish (GPS)", request_location: true }],
          [{ text: "⬅️ Bekor qilish" }],
        ],
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    }
  );
}

async function applyCustomerLocationEverywhere(params: {
  chatId: string | number;
  lat: number;
  lon: number;
  user: any;
  tgUser: TgFromUser;
  applyToOrderId?: number | null;
  publicOrigin: string | null;
}) {
  const { chatId, lat, lon, user, tgUser, applyToOrderId, publicOrigin } = params;
  const db = getDb();
  const geo = await reverseGeocodeUzbekCoords(lat, lon);
  const now = new Date();

  await db
    .update(users)
    .set({
      address: geo.formattedAddress,
      latitude: lat,
      longitude: lon,
      locationUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, user.id));

  user.address = geo.formattedAddress;
  user.latitude = lat;
  user.longitude = lon;

  const googleUrl = buildGoogleMapsUrl(lat, lon);
  const yandexUrl = buildYandexMapsUrl(lat, lon);

  // If location was requested specifically for an active order, update that order & notify staff!
  let updatedOrderNum: string | null = null;
  if (applyToOrderId && applyToOrderId > 0) {
    const oRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, applyToOrderId), eq(orders.userId, user.id)))
      .limit(1);
    const ord = oRows[0];
    if (ord && !["completed", "cancelled"].includes(ord.status) && ord.deliverySpeed !== "pickup") {
      await db
        .update(orders)
        .set({
          deliveryAddress: geo.formattedAddress,
          deliveryLatitude: lat,
          deliveryLongitude: lon,
          updatedAt: now,
        })
        .where(eq(orders.id, ord.id));
      updatedOrderNum = ord.orderNumber;
      await logBotAudit(
        user.firstName || "Mijoz",
        "customer_order_location_updated_telegram",
        "orders",
        ord.id,
        `${ord.orderNumber}: ${geo.formattedAddress}`
      );
      // Notify partner and admins
      const adminIds = getEnvAdminTelegramIds();
      const restRows = ord.restaurantId
        ? await db.select().from(restaurants).where(eq(restaurants.id, ord.restaurantId)).limit(1)
        : [];
      const staffTargets = new Set<string>(
        [restRows[0]?.ownerTelegramId ? String(restRows[0].ownerTelegramId).trim() : null, ...adminIds].filter(
          (x): x is string => Boolean(x)
        )
      );
      for (const staffChat of staffTargets) {
        await sendTelegramMessage(
          staffChat,
          `📍 <b>Buyurtma ${escapeTelegramHtml(ord.orderNumber)} manzili yangilandi!</b>\n👤 Mijoz: ${escapeTelegramHtml(user.firstName)} (${escapeTelegramHtml(ord.phone || user.phone || "-")})\n🏠 Manzil: ${escapeTelegramHtml(geo.formattedAddress)}\n🗺 <a href="${googleUrl}">Google Maps</a> · <a href="${yandexUrl}">Yandex Maps</a>`
        ).catch(() => {});
      }
    }
  }

  // Check if customer has any other pending/active orders they might want to sync
  const userOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.createdAt))
    .limit(8);
  const openDeliveryOrder = !updatedOrderNum
    ? userOrders.find(
        (o) => ["pending", "preparing", "delivering"].includes(o.status) && o.deliverySpeed !== "pickup"
      )
    : null;

  await setBotState(tgUser.id, "customer_set_address_note", {
    latitude: lat,
    longitude: lon,
    baseAddress: geo.formattedAddress,
  });

  await logBotAudit(
    user.firstName || tgUser.firstName,
    "customer_location_updated_telegram",
    "users",
    user.id,
    `${geo.district} (${lat.toFixed(5)}, ${lon.toFixed(5)})`
  );

  const inlineRows: Array<Array<Record<string, unknown>>> = [
    [
      { text: "🗺 Google Maps", url: googleUrl },
      { text: "📍 Yandex Maps", url: yandexUrl },
    ],
  ];
  if (openDeliveryOrder) {
    inlineRows.push([
      {
        text: `📦 Buyurtma ${openDeliveryOrder.orderNumber} ga ham qo'llash`,
        callback_data: `addr:apply_order:${openDeliveryOrder.id}`,
      },
    ]);
  }
  inlineRows.push([
    { text: "🛒 Savatcha / Buyurtma", callback_data: "nav:cart" },
    { text: "⏭ Tayyor (Bosh menyu)", callback_data: "addr:skip_note" },
  ]);

  await sendTelegramMessage(
    chatId,
    `✅ <b>Joylashuv va Xarita muvaffaqiyatli saqlandi!</b>${
      updatedOrderNum
        ? `\n📦 <b>Buyurtma ${escapeTelegramHtml(updatedOrderNum)} manzili ham yangilandi va kuryer/restoranga yuborildi!</b>`
        : ""
    }\n\n📍 <b>Aniqlangan manzil:</b>\n<i>${escapeTelegramHtml(geo.formattedAddress)}</i>\n\n🗺 <a href="${googleUrl}">Google Maps</a> · <a href="${yandexUrl}">Yandex Maps</a>\n\n📝 <i>Xohlasangiz hozir shu yerga qo'shimcha ma'lumot yozing (masalan: "14-uy, 2-pod'ezd, 5-qavat, domofon 18") — saytdagi va botdagi manzilingizga avtomatik qo'shiladi.</i>`,
    {
      reply_markup: { remove_keyboard: true },
    }
  );
  await sendTelegramMessage(chatId, "👇 Xarita havolalari va tezkor amallar:", {
    reply_markup: { inline_keyboard: inlineRows },
  });
}

// ---------------------------------------------------------------------------
// 2. PHOTO-RICH CATALOG & PRODUCT CAROUSEL
// ---------------------------------------------------------------------------
export async function showCategoriesMenu(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, publicOrigin } = params;
  const db = getDb();
  const [cats, activeProds] = await Promise.all([
    db
      .select()
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(categories.sortOrder, categories.id),
    db.select().from(products).where(eq(products.isActive, true)).orderBy(products.id),
  ]);

  const countByCat = new Map<string, number>();
  for (const p of activeProds) {
    countByCat.set(p.category, (countByCat.get(p.category) || 0) + 1);
  }

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  for (let i = 0; i < cats.length; i += 2) {
    const row: Array<Record<string, unknown>> = [];
    for (const c of cats.slice(i, i + 2)) {
      const cnt = countByCat.get(c.name) || 0;
      row.push({
        text: `${c.name} (${cnt})`,
        callback_data: `prod:${c.slug}:0`,
      });
    }
    keyboard.push(row);
  }
  keyboard.push([
    { text: `✨ Barchasi (${activeProds.length})`, callback_data: "prod:all:0" },
    { text: "🛒 Savatcha", callback_data: "nav:cart" },
  ]);
  keyboard.push([{ text: "🏠 Bosh menyu", callback_data: "hub:home" }]);

  const coverPhoto = resolveTelegramPhotoUrl(
    activeProds[0]?.imageUrl || "/src/assets/images/hero_sweets_market_1796101392976.jpg",
    publicOrigin
  );

  const caption = [
    `🛍 <b>SweetMarket Shirinliklar Katalogi</b>`,
    ``,
    `Jami <b>${activeProds.length}</b> ta yangi tayyorlangan mahsulot mavjud.`,
    `Bo'limni tanlang va rasmli kartochkalarda ko'rib chiqing:`,
  ].join("\n");

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: coverPhoto,
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

export async function showProductCard(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  userId: number;
  catSlug: string;
  index: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, userId, catSlug, publicOrigin } = params;
  const db = getDb();

  const [cats, allActive, userCart, userFavs] = await Promise.all([
    db.select().from(categories).where(eq(categories.isActive, true)),
    db.select().from(products).where(eq(products.isActive, true)).orderBy(products.id),
    db.select().from(cartItems).where(eq(cartItems.userId, userId)),
    db.select().from(favorites).where(eq(favorites.userId, userId)),
  ]);

  const catObj = cats.find((c) => c.slug === catSlug);
  const list =
    catSlug === "all" || !catObj
      ? allActive
      : allActive.filter((p) => p.category === catObj.name);

  if (!list.length) {
    await editTelegramMessageCard({
      chatId,
      messageId,
      photoUrl: resolveTelegramPhotoUrl(
        "/src/assets/images/hero_sweets_market_1796101392976.jpg",
        publicOrigin
      ),
      captionOrText: "Bu bo'limda hozircha faol mahsulot topilmadi.",
      replyMarkup: {
        inline_keyboard: [
          [{ text: "📂 Boshqa kategoriyalar", callback_data: "nav:menu" }],
          [{ text: "🏠 Bosh menyu", callback_data: "hub:home" }],
        ],
      },
      hasPhotoInOriginal,
    });
    return;
  }

  const total = list.length;
  const safeIdx = ((params.index % total) + total) % total;
  const prod = list[safeIdx];
  const inCartQty = userCart.find((c) => c.productId === prod.id)?.quantity || 0;
  const isFav = userFavs.some((f) => f.productId === prod.id);

  const prevIdx = (safeIdx - 1 + total) % total;
  const nextIdx = (safeIdx + 1) % total;

  const caption = [
    `🎂 <b>${escapeTelegramHtml(prod.name)}</b>`,
    prod.isSpecialOffer ? `🔥 <i>Maxsus taklif!</i>` : "",
    ``,
    `🏪 <b>Do'kon:</b> ${escapeTelegramHtml(prod.seller)}  ·  ⭐ ${escapeTelegramHtml(prod.rating)}`,
    `💰 <b>Narxi:</b> <b>${Number(prod.price).toLocaleString()} so'm</b>`,
    `⚖️ <b>Og'irligi:</b> ${escapeTelegramHtml(prod.weight)}  ·  ⏱ ${escapeTelegramHtml(prod.prepTime)}`,
    prod.description ? `\n📝 ${escapeTelegramHtml(prod.description)}` : "",
    inCartQty > 0 ? `\n🛒 <b>Savatchangizda:</b> ${inCartQty} dona` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  if (total > 1) {
    keyboard.push([
      { text: "◀️ Oldingi", callback_data: `prod:${catSlug}:${prevIdx}` },
      { text: `${safeIdx + 1} / ${total}`, callback_data: "noop" },
      { text: "Keyingi ▶️", callback_data: `prod:${catSlug}:${nextIdx}` },
    ]);
  }
  keyboard.push([
    {
      text: inCartQty > 0 ? `➕ Yana qo'shish (${inCartQty})` : "➕ Savatga qo'shish",
      callback_data: `cart_add:${prod.id}:${catSlug}:${safeIdx}`,
    },
    {
      text: isFav ? "❤️ Sevimlilarda" : "🔖 Sevimli",
      callback_data: `fav_toggle:${prod.id}:${catSlug}:${safeIdx}`,
    },
  ]);
  keyboard.push([
    { text: "🛒 Savatcha", callback_data: "nav:cart" },
    { text: "📂 Kategoriyalar", callback_data: "nav:menu" },
  ]);
  keyboard.push([{ text: "🏠 Bosh menyu", callback_data: "hub:home" }]);

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(prod.imageUrl, publicOrigin),
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

// ---------------------------------------------------------------------------
// 3. CART & FULL IN-BOT CHECKOUT WIZARD
// ---------------------------------------------------------------------------
export async function showCartCard(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  user: any;
  focusIdx?: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, user, publicOrigin } = params;
  const db = getDb();
  const rows = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.userId, user.id))
    .orderBy(cartItems.id);

  if (!rows.length) {
    await editTelegramMessageCard({
      chatId,
      messageId,
      photoUrl: resolveTelegramPhotoUrl(
        "/src/assets/images/product_gift_basket_1796101393052.jpg",
        publicOrigin
      ),
      captionOrText: `🛒 <b>Savatchangiz bo'sh</b>\n\nKatalogdan shirinliklar tanlang yoki AI Tort studiyasida maxsus tort yarating!`,
      replyMarkup: {
        inline_keyboard: [
          [
            { text: "🛍 Katalog", callback_data: "nav:menu" },
            { text: "🎂 AI Tort", callback_data: "nav:ai_cake" },
          ],
          [{ text: "🏠 Bosh menyu", callback_data: "hub:home" }],
        ],
      },
      hasPhotoInOriginal,
    });
    return;
  }

  const totalItems = rows.length;
  const idx = (((params.focusIdx || 0) % totalItems) + totalItems) % totalItems;
  const focused = rows[idx];
  const subtotal = rows.reduce((s, r) => s + Number(r.unitPrice) * Number(r.quantity), 0);

  const lines = rows.map((r, i) => {
    const marker = i === idx ? "👉 " : "• ";
    const title = r.customTitle || `Mahsulot #${r.id}`;
    return `${marker}<b>${escapeTelegramHtml(title)}</b> × ${r.quantity} = ${(
      Number(r.unitPrice) * Number(r.quantity)
    ).toLocaleString()} so'm`;
  });

  const caption = [
    `🛒 <b>Sizning Savatchangiz</b> (${rows.reduce((s, r) => s + r.quantity, 0)} dona)`,
    ``,
    ...lines,
    ``,
    `💰 <b>Jami mahsulotlar:</b> <b>${subtotal.toLocaleString()} so'm</b>`,
    `🪙 <b>Mavjud bonus:</b> ${Number(user.bonusCoins || 0).toLocaleString()} so'm`,
  ].join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  if (totalItems > 1) {
    keyboard.push([
      { text: "◀️", callback_data: `cart_view:${(idx - 1 + totalItems) % totalItems}` },
      { text: `Tanlangan (${idx + 1}/${totalItems})`, callback_data: "noop" },
      { text: "▶️", callback_data: `cart_view:${(idx + 1) % totalItems}` },
    ]);
  }
  keyboard.push([
    { text: "➖ 1", callback_data: `cart_qty:${focused.id}:-1:${idx}` },
    { text: `${focused.quantity} dona`, callback_data: "noop" },
    { text: "➕ 1", callback_data: `cart_qty:${focused.id}:1:${idx}` },
    { text: "🗑", callback_data: `cart_qty:${focused.id}:-99:${idx}` },
  ]);
  keyboard.push([
    { text: "🛍 Yana qo'shish", callback_data: "nav:menu" },
    { text: "🧹 Tozalash", callback_data: "cart_clear" },
  ]);
  keyboard.push([{ text: "✅ Buyurtma Berish", callback_data: "co:start" }]);
  keyboard.push([{ text: "🏠 Bosh menyu", callback_data: "hub:home" }]);

  const photo = resolveTelegramPhotoUrl(
    focused.imageUrl || "/src/assets/images/product_gift_basket_1796101393052.jpg",
    publicOrigin
  );

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: photo,
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

export async function showCheckoutAddressStep(
  chatId: string | number,
  user: any,
  tgId: string,
  deliveryPhoneOverride?: string | null
) {
  const existingCoords = getCoordsFromUserRecord(user);
  await setBotState(tgId, "checkout_address", {
    address: user.address,
    deliveryLatitude: existingCoords?.latitude ?? null,
    deliveryLongitude: existingCoords?.longitude ?? null,
    phone: deliveryPhoneOverride || user.phone,
    deliverySpeed: "medium",
    useBonus: false,
    promoCode: null,
    paymentMethod: normalizeOnlinePaymentMethod(user.preferredPayment),
  });

  const existingMapLine = existingCoords
    ? `\n🗺 <a href="${buildGoogleMapsUrl(existingCoords.latitude, existingCoords.longitude)}">Saqlangan xarita nuqtasi (Google Maps)</a>`
    : "";

  await sendTelegramMessage(
    chatId,
    `📍 <b>1-qadam: Yetkazib berish manzili</b>\n\nSaqlangan manzil:\n<i>${escapeTelegramHtml(user.address)}</i>${existingMapLine}\n\nShu manzildan foydalanasizmi yoki yangi manzil yuborasizmi? (Lokatsiya tugmasini bosishingiz yoki ko'cha/uy manzilini yozishingiz mumkin)`,
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ Shu manzilga yetkazish", callback_data: "co:addr_keep" }],
          [{ text: "❌ Bekor qilish", callback_data: "co:cancel" }],
        ],
      },
    }
  );
  await sendTelegramMessage(chatId, "📍 Yoki pastdagi tugma orqali GPS lokatsiya yuboring:", {
    reply_markup: {
      keyboard: [
        [{ text: "📍 Lokatsiya yuborish", request_location: true }],
        [{ text: "⬅️ Bekor qilish" }],
      ],
      resize_keyboard: true,
      one_time_keyboard: true,
    },
  });
}

function getTashkentDateStrOffset(daysAhead: number): string {
  const tzNow = new Date(Date.now() + 5 * 3600 * 1000);
  tzNow.setUTCDate(tzNow.getUTCDate() + daysAhead);
  return tzNow.toISOString().slice(0, 10);
}

async function showCheckoutSpeedStep(chatId: string | number, user: any, tgId: string, draft: Record<string, any>) {
  const db = getDb();
  const [cartRows, s] = await Promise.all([
    db.select().from(cartItems).where(eq(cartItems.userId, user.id)),
    getCanonicalStoreSettings(db),
  ]);
  const subtotal = cartRows.reduce((sum, r) => sum + Number(r.unitPrice) * Number(r.quantity), 0);
  const freeThreshold = s?.freeDeliveryThreshold ?? 200000;
  const expressFee = s?.expressDeliveryFee ?? 35000;
  const stdFee = s?.standardDeliveryFee ?? s?.deliveryFee ?? 15000;
  const slowFee = s?.slowDeliveryFee ?? 8000;
  const scheduledFee = s?.scheduledDeliveryFee ?? 12000;
  const pickupBonus = Number(s?.pickupBonusAmount ?? 3400);
  const readyMinMinutes = Number(s?.readyCakeMinMinutes ?? 45);
  const minHours = Number(s?.selfDeliveryMinHours ?? 3);
  const stdHoursMax = Number(s?.selfDeliveryStandardHoursMax ?? 24);
  const maxDays = Number(s?.selfDeliveryMaxDays ?? 10);
  const hasCustomAiCake = cartRows.some((r) => Boolean(r.aiCakeId));
  const minLabel = hasCustomAiCake ? `${minHours} soat` : `${readyMinMinutes} daqiqa`;

  await setBotState(tgId, "checkout_speed", draft);

  await sendTelegramMessage(
    chatId,
    `🚚 <b>2-qadam: Yetkazib berish usulini tanlang</b>\n\n📍 Manzil: <i>${escapeTelegramHtml(draft.address || user.address)}</i>\n💰 Mahsulotlar: ${subtotal.toLocaleString()} so'm\n\n📅 <i>${hasCustomAiCake ? "Maxsus AI tort" : "Tayyor tortlar"} minimal vaqti: <b>${minLabel}dan</b> (${stdHoursMax} soat – ${maxDays} kungacha)</i>` +
      (pickupBonus > 0
        ? `\n🎁 <i>O'zim olib ketaman: 0 so'm + sizga <b>+${pickupBonus.toLocaleString()} so'm</b> bonus sovg'a!</i>`
        : ""),
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: `⚡ Tez (Ekspress) — ${expressFee.toLocaleString()} so'm`,
              callback_data: "co:set_speed:fast",
            },
          ],
          [
            {
              text: `🚚 O'rtacha (Standart) — ${
                subtotal >= freeThreshold ? "Bepul" : `${stdFee.toLocaleString()} so'm`
              }`,
              callback_data: "co:set_speed:medium",
            },
          ],
          [
            {
              text: `🕒 Loob (Rejali) — ${
                subtotal >= freeThreshold ? "Bepul" : `${slowFee.toLocaleString()} so'm`
              }`,
              callback_data: "co:set_speed:slow",
            },
          ],
          [
            {
              text: `📅 O'zimiz yetkazamiz (${minLabel} – ${maxDays} kun) — ${
                subtotal >= freeThreshold ? "Bepul" : `${scheduledFee.toLocaleString()} so'm`
              }`,
              callback_data: "co:set_speed:scheduled",
            },
          ],
          [
            {
              text:
                pickupBonus > 0
                  ? `🎁 O'zim olib ketaman — 0 so'm (+${pickupBonus.toLocaleString()} so'm bonus!)`
                  : `🏪 O'zim olib ketaman — 0 so'm`,
              callback_data: "co:set_speed:pickup",
            },
          ],
          [{ text: "❌ Bekor qilish", callback_data: "co:cancel" }],
        ],
      },
    }
  );
}

async function showCheckoutScheduleStep(
  chatId: string | number,
  user: any,
  tgId: string,
  draft: Record<string, any>
) {
  const db = getDb();
  const [cartRows, s] = await Promise.all([
    db.select().from(cartItems).where(eq(cartItems.userId, user.id)),
    getCanonicalStoreSettings(db),
  ]);
  const readyMinMinutes = Number(s?.readyCakeMinMinutes ?? 45);
  const minHours = Number(s?.selfDeliveryMinHours ?? 3);
  const stdHoursMax = Number(s?.selfDeliveryStandardHoursMax ?? 24);
  const maxDays = Number(s?.selfDeliveryMaxDays ?? 10);
  const hasCustomAiCake = cartRows.some((r) => Boolean(r.aiCakeId));
  const slots = Array.isArray(s?.selfDeliveryTimeSlots) && s.selfDeliveryTimeSlots.length
    ? s.selfDeliveryTimeSlots
    : ["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00", "18:00 – 21:00"];

  const dayPresets = [
    ...(hasCustomAiCake
      ? [{ label: `⚡ Bugun (+${minHours} soatdan so'ng)`, offset: 0, slot: slots[Math.min(2, slots.length - 1)] }]
      : [{ label: `⚡ Bugun · ${readyMinMinutes} daqiqadan so'ng (Tayyor tort)`, offset: 0, slot: `Tezkor (+${readyMinMinutes} daq)` }]),
    { label: `📅 Ertaga (${stdHoursMax} soat ichida)`, offset: 1, slot: slots[0] },
    ...(maxDays >= 3 ? [{ label: `🗓 3 kundan keyin (${getTashkentDateStrOffset(3)})`, offset: 3, slot: slots[1] || slots[0] }] : []),
    ...(maxDays >= 5 ? [{ label: `🗓 5 kundan keyin (${getTashkentDateStrOffset(5)})`, offset: 5, slot: slots[1] || slots[0] }] : []),
    ...(maxDays >= 7 ? [{ label: `🗓 ${maxDays} kundan keyin (${getTashkentDateStrOffset(maxDays)})`, offset: maxDays, slot: slots[0] }] : []),
  ];

  await setBotState(tgId, "checkout_schedule", draft);
  await sendTelegramMessage(
    chatId,
    `📅 <b>Yetkazib berish vaqtini belgilang</b>\n\nStandart: ${hasCustomAiCake ? `Maxsus tort — kamida <b>${minHours} soat</b>` : `Tayyor tort — minimal <b>${readyMinMinutes} daqiqa</b>`}, maksimal <b>${maxDays} kun</b>gacha.\nQuyidagi qulay vaqtlardan birini tanlang yoki aniq sana va soatni yozib yuboring:`,
    {
      reply_markup: {
        inline_keyboard: [
          ...dayPresets.map((p) => [
            {
              text: p.label,
              callback_data: `co:set_schedule:${p.offset}:${p.slot.slice(0, 20)}`,
            },
          ]),
          [{ text: "⬅️ Orqaga", callback_data: "co:addr_keep" }],
          [{ text: "❌ Bekor qilish", callback_data: "co:cancel" }],
        ],
      },
    }
  );
}

async function showCheckoutPerksStep(chatId: string | number, user: any, tgId: string, draft: Record<string, any>) {
  await setBotState(tgId, "checkout_perks", draft);
  const bonusLabel = draft.useBonus
    ? `✅ Bonus ishlatiladi (${Math.min(user.bonusCoins, 99999999).toLocaleString()} gacha)`
    : `🪙 Bonus ishlatish (Balans: ${Number(user.bonusCoins || 0).toLocaleString()} so'm)`;

  await sendTelegramMessage(
    chatId,
    `🎁 <b>3-qadam: Chegirma va Bonuslar</b>\n\n${
      draft.promoCode
        ? `🎟 Faol promokod: <b>${escapeTelegramHtml(draft.promoCode)}</b>`
        : "🎟 Promokod kiritilmagan"
    }\n🪙 Bonus: ${draft.useBonus ? "Yoqilgan (50% gacha chegirma)" : "O'chirilgan"}`,
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: bonusLabel, callback_data: "co:toggle_bonus" }],
          [{ text: "🎟 Promokod Kiritish", callback_data: "co:promo_prompt" }],
          [{ text: "➡️ To'lov Turiga O'tish", callback_data: "co:payment" }],
          [{ text: "❌ Bekor qilish", callback_data: "co:cancel" }],
        ],
      },
    }
  );
}

async function showCheckoutPaymentStep(chatId: string | number, tgId: string, draft: Record<string, any>) {
  await setBotState(tgId, "checkout_payment", draft);
  await sendTelegramMessage(
    chatId,
    `💳 <b>4-qadam: Yagona onlayn to'lov (TolovGo.uz)</b>\n\n<i>Xavfsizlik uchun buyurtmalar faqat TolovGo orqali onlayn qabul qilinadi (Click, Payme, Uzum, Paynet, Xazna).</i>`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "💳 TolovGo (Click · Payme · Uzum)",
              callback_data: "co:set_pay:TolovGo (Click · Payme · Uzum)",
            },
          ],
          [
            { text: "💳 Payme (TolovGo)", callback_data: "co:set_pay:Payme" },
            { text: "💳 Click (TolovGo)", callback_data: "co:set_pay:Click" },
          ],
          [{ text: "💳 Uzcard / Humo (TolovGo)", callback_data: "co:set_pay:Uzcard / Humo" }],
          [{ text: "❌ Bekor qilish", callback_data: "co:cancel" }],
        ],
      },
    }
  );
}

async function showCheckoutReviewStep(chatId: string | number, user: any, tgId: string, draft: Record<string, any>) {
  const db = getDb();
  const [cartRows, s] = await Promise.all([
    db.select().from(cartItems).where(eq(cartItems.userId, user.id)),
    getCanonicalStoreSettings(db),
  ]);
  if (!cartRows.length) {
    await clearBotState(tgId);
    await sendTelegramMessage(chatId, "🛒 Savatchangiz bo'sh.");
    return;
  }
  const subtotal = cartRows.reduce((sum, r) => sum + Number(r.unitPrice) * Number(r.quantity), 0);
  const speed = (draft.deliverySpeed || "medium") as "fast" | "medium" | "slow" | "scheduled" | "pickup";
  const freeThreshold = s?.freeDeliveryThreshold ?? 200000;
  const pickupBonusAwarded = speed === "pickup" ? Number(s?.pickupBonusAmount ?? 3400) : 0;
  const deliveryFee =
    speed === "pickup"
      ? 0
      : speed === "fast"
      ? s?.expressDeliveryFee ?? 35000
      : speed === "scheduled"
      ? subtotal >= freeThreshold
        ? 0
        : s?.scheduledDeliveryFee ?? 12000
      : speed === "slow"
      ? subtotal >= freeThreshold
        ? 0
        : s?.slowDeliveryFee ?? 8000
      : subtotal >= freeThreshold
      ? 0
      : s?.standardDeliveryFee ?? s?.deliveryFee ?? 15000;
  const rawService = Math.round((subtotal * (s?.serviceFeePercent ?? 5)) / 100);
  const serviceFee = Math.min(s?.serviceFeeMax ?? 35000, rawService);
  const bonusUsed = draft.useBonus
    ? Math.min(Math.max(0, user.bonusCoins), Math.floor(subtotal * 0.5))
    : 0;

  let promoDiscount = 0;
  let promoLabel = "";
  if (draft.promoCode) {
    const check = await validatePromoPreview({
      code: String(draft.promoCode),
      userId: user.id,
      subtotalAmount: subtotal,
    });
    if (check.valid) {
      promoDiscount = check.discount;
      promoLabel = check.promo.code;
    }
  }

  const total = Math.max(0, subtotal - bonusUsed - promoDiscount) + deliveryFee + serviceFee;
  const speedText =
    speed === "pickup"
      ? "O'zim olib ketaman"
      : speed === "scheduled"
      ? "O'zimiz yetkazamiz (Vaqt belgilangan)"
      : speed === "fast"
      ? "Tez (Ekspress)"
      : speed === "slow"
      ? "Loob (Rejali)"
      : "O'rtacha (Standart)";

  await setBotState(tgId, "checkout_review", draft);

  const itemLines = cartRows.map(
    (r) => `• ${escapeTelegramHtml(r.customTitle || "Mahsulot")} × ${r.quantity} — ${(r.unitPrice * r.quantity).toLocaleString()} so'm`
  );

  const summary = [
    `🧾 <b>Yakuniy Buyurtma Cheki</b>`,
    ``,
    ...itemLines,
    ``,
    speed === "pickup"
      ? `🏪 <b>Olib ketish:</b> Do'kon punktidan o'zingiz olib ketasiz`
      : `📍 <b>Manzil:</b> ${escapeTelegramHtml(draft.address || user.address)}`,
    draft.scheduledDeliveryAt
      ? `📅 <b>Belgilangan vaqt:</b> ${escapeTelegramHtml(draft.scheduledDeliveryAt)}`
      : "",
    `📱 <b>Telefon:</b> ${escapeTelegramHtml(draft.phone || user.phone || "Kiritilmagan")}`,
    `🚚 <b>Yetkazish (${speedText}):</b> ${deliveryFee === 0 ? "0 so'm (Bepul)" : deliveryFee.toLocaleString() + " so'm"}`,
    `🛡 <b>Xizmat haqi:</b> ${serviceFee.toLocaleString()} so'm`,
    bonusUsed > 0 ? `🪙 <b>Bonus chegirma:</b> -${bonusUsed.toLocaleString()} so'm` : "",
    promoDiscount > 0 ? `🎟 <b>Promokod (${escapeTelegramHtml(promoLabel)}):</b> -${promoDiscount.toLocaleString()} so'm` : "",
    `💳 <b>To'lov:</b> ${escapeTelegramHtml(draft.paymentMethod || "Payme")}`,
    pickupBonusAwarded > 0
      ? `🎁 <b>O'zim olib ketaman bonusi (sizga sovg'a):</b> +${pickupBonusAwarded.toLocaleString()} so'm`
      : "",
    ``,
    `💰 <b>JAMI TO'LOV:</b> <b>${total.toLocaleString()} so'm</b>`,
  ]
    .filter(Boolean)
    .join("\n");

  await sendTelegramMessage(chatId, summary, {
    reply_markup: {
      inline_keyboard: [
        [{ text: "🎉 Buyurtmani Tasdiqlash", callback_data: "co:confirm" }],
        [
          { text: "⬅️ Orqaga", callback_data: "co:payment" },
          { text: "❌ Bekor qilish", callback_data: "co:cancel" },
        ],
      ],
    },
  });
}

// ---------------------------------------------------------------------------
// 4. IN-BOT AI CAKE DESIGNER & QUOTE TRACKER
// ---------------------------------------------------------------------------
export async function showAiCakeHub(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  userId: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, userId, publicOrigin } = params;
  const db = getDb();
  const myCakes = await db
    .select()
    .from(aiCakes)
    .where(and(eq(aiCakes.userId, userId), eq(aiCakes.deletedByUser, false)))
    .orderBy(desc(aiCakes.createdAt));

  const quotedCount = myCakes.filter((c) => c.quoteStatus === "quoted").length;

  const caption = [
    `🎂 <b>AI Tort Dizayneri</b>`,
    ``,
    `O'zingiz istagan ta'm, o'lcham, bezak va tadbirni tanlang — sun'iy intellekt tort suratini chizib, taxminiy narx va eng mos hamkor qandolatxonani aniqlaydi!`,
    ``,
    `🎨 <b>Sizning dizaynlaringiz:</b> ${myCakes.length} ta${
      quotedCount > 0 ? ` (${quotedCount} ta narxi tasdiqlangan)` : ""
    }`,
  ].join("\n");

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(
      myCakes[0]?.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      publicOrigin
    ),
    captionOrText: caption,
    replyMarkup: {
      inline_keyboard: [
        [{ text: "✨ Yangi AI Tort Yaratish", callback_data: "ai:start" }],
        ...(myCakes.length > 0
          ? [[{ text: `🎨 Mening AI Tortlarim (${myCakes.length})`, callback_data: "ai:gallery:0" }]]
          : []),
        [{ text: "🏠 Bosh menyu", callback_data: "hub:home" }],
      ],
    },
    hasPhotoInOriginal,
  });
}

async function generateBotAiCake(params: {
  chatId: string | number;
  tgId: string;
  user: any;
  draft: Record<string, any>;
  publicOrigin: string | null;
}) {
  const { chatId, tgId, user, draft, publicOrigin } = params;
  try {
    await callTelegramBotApi("sendChatAction", { chat_id: chatId, action: "upload_photo" });
  } catch {
    // ignore typing action error
  }
  await sendTelegramMessage(
    chatId,
    "🎨 <b>Sun'iy intellekt tortingizni chizmoqda</b> va eng mos hamkor restoranni qidirmoqda... (5–12 soniya)"
  );

  try {
    const result = await generateAiCakeAndSave({
      flavor: draft.flavor || "Shokoladli",
      size: draft.size || "1.5 kg",
      topping: draft.topping || "Mevali va Oltin",
      occasion: draft.occasion || "Bayramona tantana",
      customPrompt: draft.customPrompt || "",
      userId: user.id,
    });
    await clearBotState(tgId);

    const cake = result.cake;
    const caption = [
      `✨ <b>AI Tort Dizayningiz Tayyor! (#${cake.id})</b>`,
      ``,
      `🎂 <b>Ta'm &amp; Vazn:</b> ${escapeTelegramHtml(cake.flavor)} · ${escapeTelegramHtml(cake.size)}`,
      `✨ <b>Bezak:</b> ${escapeTelegramHtml(cake.topping)}`,
      `🎉 <b>Tadbir:</b> ${escapeTelegramHtml(cake.occasion || "Tantana")}`,
      `💡 <b>Taxminiy bozor bahosi:</b> ~${Number(cake.estimatedMinPrice).toLocaleString()} – ${Number(
        cake.estimatedMaxPrice
      ).toLocaleString()} so'm`,
      result.matchedRestaurant
        ? `🏪 <b>Tavsiya etilgan restoran:</b> ${escapeTelegramHtml(result.matchedRestaurant.name)} (${escapeTelegramHtml(
            result.matchedRestaurant.rating
          )}★)`
        : "",
      cake.aiMatchReason ? `🤖 <i>${escapeTelegramHtml(cake.aiMatchReason)}</i>` : "",
      ``,
      `Yakuniy narxni bilish uchun restoranga 1 tugma bilan ariza yuboring:`,
    ]
      .filter(Boolean)
      .join("\n");

    const photoToSend =
      resolveTelegramPhotoUrl(result.imageUrl, publicOrigin) || result.imageUrl;

    await sendTelegramPhoto(chatId, photoToSend, caption, {
      reply_markup: {
        inline_keyboard: [
          [{ text: "📩 Restoranga Ariza Yuborish", callback_data: `ai:submit_quote:${cake.id}` }],
          [
            { text: "🔄 Yangisini Yaratish", callback_data: "ai:start" },
            { text: "🏠 Bosh menyu", callback_data: "hub:home" },
          ],
        ],
      },
    });
  } catch (err: any) {
    if (err instanceof InvalidCakePromptError) {
      await sendTelegramMessage(chatId, `⚠️ ${escapeTelegramHtml(err.message)}\n\nQaytadan yozib yuboring:`, {
        reply_markup: {
          inline_keyboard: [
            [{ text: "⏭ Tavsifsiz Yaratish", callback_data: "ai:generate_now" }],
            [{ text: "❌ Bekor qilish", callback_data: "hub:home" }],
          ],
        },
      });
      return;
    }
    await clearBotState(tgId);
    const msg =
      err instanceof ImageProviderMissingError
        ? "⚠️ Rasm yaratish AI kaliti (.env da RUNWARE_API_KEY, STABILITY_API_KEY, HF_TOKEN, FAL_KEY yoki OPENAI_API_KEY) hali ulanmagan."
        : `⚠️ Tort yaratishda xatolik: ${escapeTelegramHtml(err?.message || "Noma'lum xato")}`;
    await sendTelegramMessage(chatId, msg, {
      reply_markup: {
        inline_keyboard: [[{ text: "🏠 Bosh menyu", callback_data: "hub:home" }]],
      },
    });
  }
}

async function showAiCakeGallery(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  userId: number;
  index: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, userId, publicOrigin } = params;
  const db = getDb();
  const [cakes, allRests] = await Promise.all([
    db
      .select()
      .from(aiCakes)
      .where(and(eq(aiCakes.userId, userId), eq(aiCakes.deletedByUser, false)))
      .orderBy(desc(aiCakes.createdAt)),
    db.select().from(restaurants),
  ]);

  if (!cakes.length) {
    await showAiCakeHub({ chatId, messageId, hasPhotoInOriginal, userId, publicOrigin });
    return;
  }

  const restMap = new Map(allRests.map((r) => [r.id, r.name]));
  const total = cakes.length;
  const idx = ((params.index % total) + total) % total;
  const cake = cakes[idx];
  const restName = cake.matchedRestaurantId ? restMap.get(cake.matchedRestaurantId) : null;

  const caption = [
    `🎨 <b>AI Tort #${cake.id}</b> (${idx + 1}/${total})`,
    ``,
    `🎂 <b>Ta'm &amp; Vazn:</b> ${escapeTelegramHtml(cake.flavor)} · ${escapeTelegramHtml(cake.size)}`,
    `✨ <b>Bezak:</b> ${escapeTelegramHtml(cake.topping)}`,
    restName ? `🏪 <b>Restoran:</b> ${escapeTelegramHtml(restName)}` : "",
    `📊 <b>Holat:</b> ${QUOTE_STATUS_UZ[cake.quoteStatus] || cake.quoteStatus}`,
    cake.quoteStatus === "quoted" && cake.ownerQuotedPrice
      ? `💰 <b>Tasdiqlangan narx:</b> <b>${Number(cake.ownerQuotedPrice).toLocaleString()} so'm</b> (${escapeTelegramHtml(
          cake.ownerPrepTime || "2–3 soat"
        )})`
      : `💡 <b>AI Taxminiy:</b> ~${Number(cake.estimatedMinPrice).toLocaleString()} – ${Number(
          cake.estimatedMaxPrice
        ).toLocaleString()} so'm`,
    cake.ownerNote ? `💬 <b>Restoran izohi:</b> ${escapeTelegramHtml(cake.ownerNote)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  if (total > 1) {
    keyboard.push([
      { text: "◀️ Oldingi", callback_data: `ai:gallery:${(idx - 1 + total) % total}` },
      { text: `${idx + 1} / ${total}`, callback_data: "noop" },
      { text: "Keyingi ▶️", callback_data: `ai:gallery:${(idx + 1) % total}` },
    ]);
  }
  if (cake.quoteStatus === "generated") {
    keyboard.push([
      { text: "📩 Restoranga Ariza Yuborish", callback_data: `ai:submit_quote:${cake.id}` },
    ]);
  } else if (cake.quoteStatus === "quoted" && cake.ownerQuotedPrice) {
    keyboard.push([
      { text: "🛒 Savatga qo'shish", callback_data: `cart_add_ai:${cake.id}` },
    ]);
  }
  keyboard.push([
    { text: "✨ Yangi Yaratish", callback_data: "ai:start" },
    { text: "🏠 Bosh menyu", callback_data: "hub:home" },
  ]);

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(
      cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      publicOrigin
    ),
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

// ---------------------------------------------------------------------------
// 5. ORDERS HISTORY & REORDER
// ---------------------------------------------------------------------------
export async function showOrdersCard(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  userId: number;
  index: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, userId, publicOrigin } = params;
  const db = getDb();
  const userOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(10);

  if (!userOrders.length) {
    await editTelegramMessageCard({
      chatId,
      messageId,
      photoUrl: resolveTelegramPhotoUrl(
        "/src/assets/images/hero_sweets_market_1796101392976.jpg",
        publicOrigin
      ),
      captionOrText: `📦 <b>Buyurtmalar tarixi bo'sh</b>\n\nKatalogdan mazali shirinliklar tanlab birinchi buyurtmangizni bering!`,
      replyMarkup: {
        inline_keyboard: [
          [{ text: "🛍 Katalogga o'tish", callback_data: "nav:menu" }],
          [{ text: "🏠 Bosh menyu", callback_data: "hub:home" }],
        ],
      },
      hasPhotoInOriginal,
    });
    return;
  }

  const total = userOrders.length;
  const idx = ((params.index % total) + total) % total;
  const ord = userOrders[idx];
  const items = Array.isArray(ord.itemsJson) ? ord.itemsJson : [];
  const itemLines = items.map(
    (it) => `• ${escapeTelegramHtml(it.name)} × ${it.quantity} — ${(it.unitPrice * it.quantity).toLocaleString()} so'm`
  );

  const ordCoords =
    ord.deliverySpeed !== "pickup"
      ? isValidLatLng(ord.deliveryLatitude, ord.deliveryLongitude)
        ? { latitude: Number(ord.deliveryLatitude), longitude: Number(ord.deliveryLongitude) }
        : extractCoordsFromAddress(ord.deliveryAddress)
      : null;

  const caption = [
    `📦 <b>Buyurtma ${escapeTelegramHtml(ord.orderNumber)}</b> (${idx + 1}/${total})`,
    `📊 <b>Holat:</b> ${ORDER_STATUS_UZ[ord.status] || ord.status}`,
    ``,
    ...itemLines,
    ``,
    `💰 <b>Jami:</b> <b>${Number(ord.totalAmount).toLocaleString()} so'm</b>`,
    `💳 <b>To'lov:</b> ${escapeTelegramHtml(ord.paymentMethod)}`,
    `📍 <b>Manzil:</b> ${escapeTelegramHtml(ord.deliveryAddress)}`,
    ordCoords
      ? `🗺 <a href="${buildGoogleMapsUrl(ordCoords.latitude, ordCoords.longitude)}">Google Maps</a> · <a href="${buildYandexMapsUrl(ordCoords.latitude, ordCoords.longitude)}">Yandex Maps</a>`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  if (total > 1) {
    keyboard.push([
      { text: "◀️ Oldingi", callback_data: `ord:view:${(idx - 1 + total) % total}` },
      { text: `${idx + 1} / ${total}`, callback_data: "noop" },
      { text: "Keyingi ▶️", callback_data: `ord:view:${(idx + 1) % total}` },
    ]);
  }
  keyboard.push([
    { text: "🔄 Qayta buyurtma", callback_data: `ord:reorder:${ord.id}` },
    { text: "💬 Operator", callback_data: "nav:chat" },
  ]);
  keyboard.push([{ text: "🏠 Bosh menyu", callback_data: "hub:home" }]);

  const firstImg = items[0]?.image || "/src/assets/images/product_cake_birthday_1796101392891.jpg";
  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(firstImg, publicOrigin),
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

// ---------------------------------------------------------------------------
// 6. PARTNER RESTAURANT OWNER BOT CABINET
// ---------------------------------------------------------------------------
export async function showPartnerCabinet(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  tgId: string;
  user: any;
  publicOrigin: string | null;
  selectedRestaurantId?: number;
}) {
  const {
    chatId,
    messageId,
    hasPhotoInOriginal,
    tgId,
    user,
    publicOrigin,
    selectedRestaurantId,
  } = params;
  const { isAdmin, owned, all } = await getPartnerRestaurantsForTgUser(tgId, user.id);

  if (!isAdmin && !owned.length) {
    await sendTelegramMessage(
      chatId,
      "⛔ Bu bo'lim faqat hamkor restoran egalari va administratorlar uchun."
    );
    return;
  }

  const db = getDb();
  const activeOwned = owned.filter((r) => r.isActive);
  const activeAll = all.filter((r) => r.isActive);
  const accessibleRestaurants =
    activeOwned.length > 0 ? activeOwned : isAdmin ? activeAll : [];

  const primaryRest =
    (selectedRestaurantId
      ? accessibleRestaurants.find((r) => r.id === selectedRestaurantId)
      : null) ||
    accessibleRestaurants[0] ||
    null;

  const ownedIds = new Set((isAdmin ? all : owned).map((r) => r.id));
  const [allCakes, allOrders] = await Promise.all([
    db.select().from(aiCakes).orderBy(desc(aiCakes.createdAt)),
    db.select().from(orders).orderBy(desc(orders.createdAt)),
  ]);

  const pendingQuotes = allCakes.filter(
    (c) =>
      c.quoteStatus === "pending_quote" &&
      (isAdmin || (c.matchedRestaurantId && ownedIds.has(c.matchedRestaurantId)))
  );
  const activeOrders = allOrders.filter(
    (o) =>
      ["pending", "preparing", "delivering"].includes(o.status) &&
      (isAdmin || (o.restaurantId && ownedIds.has(o.restaurantId)))
  );

  const restTitle = primaryRest
    ? escapeTelegramHtml(primaryRest.name)
    : isAdmin
    ? "Barcha Hamkor Restoranlar (Admin)"
    : owned.map((r) => escapeTelegramHtml(r.name)).join(", ");

  let webAppUrl: string | null = null;
  let chromeUrl: string | null = null;
  if (primaryRest && publicOrigin) {
    const linkData = await createPartnerMagicHashLink({
      db,
      restaurant: primaryRest,
      tgId,
      publicOrigin,
    });
    webAppUrl = linkData.webAppUrl;
    chromeUrl = linkData.chromeUrl;
  }

  const hasMapCoords =
    primaryRest &&
    typeof primaryRest.latitude === "number" &&
    Number.isFinite(primaryRest.latitude) &&
    typeof primaryRest.longitude === "number" &&
    Number.isFinite(primaryRest.longitude);

  const caption = [
    `🏪 <b>Restoran Hamkor Kabineti</b>`,
    `📍 <b>Kabinet:</b> ${restTitle}${
      primaryRest ? ` (<code>/partner/${escapeTelegramHtml(primaryRest.slug)}</code>)` : ""
    }`,
    primaryRest?.address ? `🏠 <b>Manzil:</b> ${escapeTelegramHtml(primaryRest.address)}` : "",
    primaryRest?.pickupAddressNote
      ? `📝 <b>Manzil izohi:</b> ${escapeTelegramHtml(primaryRest.pickupAddressNote)}`
      : "",
    primaryRest
      ? hasMapCoords
        ? `🗺️ <b>Xarita:</b> ✅ Ulangan (<a href="https://maps.google.com/?q=${Number(primaryRest.latitude).toFixed(6)},${Number(primaryRest.longitude).toFixed(6)}">Google Mapsda ko'rish</a>)`
        : `🗺️ <b>Xarita:</b> ⚠️ Hali belgilanmagan`
      : "",
    primaryRest
      ? `🤖 <b>AI maxsus tort qabuli:</b> ${primaryRest.acceptsCustomAiCakes ? "✅ Yoqilgan" : "⏸ O'chirilgan"}`
      : "",
    ``,
    `🎂 <b>Kutilayotgan AI tort arizalari:</b> ${pendingQuotes.length} ta`,
    `📦 <b>Faol buyurtmalar:</b> ${activeOrders.length} ta`,
    primaryRest
      ? `\n🔑 <b>Parolsiz kirish:</b> WebApp yoki Chrome orqali login/parolsiz darhol kiring.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const switcherRows =
    accessibleRestaurants.length > 1
      ? accessibleRestaurants.slice(0, 4).map((r) => [
          {
            text: `${r.id === primaryRest?.id ? "✅ " : "🏪 "}${r.name}`,
            callback_data: `ptr:cabinet:${r.id}`,
          },
        ])
      : [];

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(
      "/src/assets/images/hero_sweets_market_1796101392976.jpg",
      publicOrigin
    ),
    captionOrText: caption,
    replyMarkup: {
      inline_keyboard: [
        [
          {
            text: primaryRest
              ? `➕ Mahsulot qo'shish (${primaryRest.name.slice(0, 18)})`
              : "➕ Mahsulot qo'shish",
            callback_data: primaryRest
              ? `ptr:add_prod:rest:${primaryRest.id}`
              : "ptr:add_prod:start",
          },
        ],
        ...(accessibleRestaurants.length > 1
          ? [[{ text: "🏬 Boshqa do'konga mahsulot qo'shish", callback_data: "ptr:add_prod:start" }]]
          : []),
        [{ text: `🎂 AI Tort Arizalari (${pendingQuotes.length})`, callback_data: "ptr:quotes:0" }],
        [{ text: `📦 Faol Buyurtmalar (${activeOrders.length})`, callback_data: "ptr:orders:0" }],
        ...(primaryRest
          ? [
              [
                {
                  text: hasMapCoords
                    ? "📍 Xarita lokatsiyasini yangilash"
                    : "📍 Do'kon lokatsiyasini ulash (Xarita)",
                  callback_data: `ptr:loc:${primaryRest.id}`,
                },
              ],
            ]
          : []),
        ...(primaryRest && webAppUrl
          ? [[{ text: "📱 Kabinetni ochish (WebApp)", web_app: { url: webAppUrl } }]]
          : []),
        ...(primaryRest && chromeUrl
          ? [[{ text: "🌐 Chrome / Brauzerda kirish (Parolsiz)", url: chromeUrl }]]
          : []),
        ...(primaryRest
          ? [
              [
                {
                  text: "🔑 Yangi bir martalik kalit yaratish",
                  callback_data: `ptr:auth_link:${primaryRest.id}`,
                },
              ],
            ]
          : []),
        ...switcherRows,
        [{ text: "🏠 Bosh menyu", callback_data: "hub:home" }],
      ],
    },
    hasPhotoInOriginal,
  });
}

async function showPartnerQuotesCard(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  tgId: string;
  user: any;
  index: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, tgId, user, publicOrigin } = params;
  const { isAdmin, owned, all } = await getPartnerRestaurantsForTgUser(tgId, user.id);
  if (!isAdmin && !owned.length) return;

  const db = getDb();
  const ownedIds = new Set((isAdmin ? all : owned).map((r) => r.id));
  const [allCakes, allUsers] = await Promise.all([
    db.select().from(aiCakes).orderBy(desc(aiCakes.createdAt)),
    db.select().from(users),
  ]);
  const relevant = allCakes.filter(
    (c) =>
      c.quoteStatus === "pending_quote" &&
      (isAdmin || (c.matchedRestaurantId && ownedIds.has(c.matchedRestaurantId)))
  );

  if (!relevant.length) {
    await editTelegramMessageCard({
      chatId,
      messageId,
      photoUrl: resolveTelegramPhotoUrl(
        "/src/assets/images/hero_sweets_market_1796101392976.jpg",
        publicOrigin
      ),
      captionOrText: "🎉 Hozircha narx kutayotgan yangi AI tort arizalari yo'q!",
      replyMarkup: {
        inline_keyboard: [
          [{ text: "⬅️ Kabinetga qaytish", callback_data: "nav:partner" }],
          [{ text: "🏠 Bosh menyu", callback_data: "hub:home" }],
        ],
      },
      hasPhotoInOriginal,
    });
    return;
  }

  const total = relevant.length;
  const idx = ((params.index % total) + total) % total;
  const cake = relevant[idx];
  const cust = cake.userId ? allUsers.find((u) => u.id === cake.userId) : null;
  const rest = cake.matchedRestaurantId ? all.find((r) => r.id === cake.matchedRestaurantId) : null;
  const midPrice =
    Math.round(
      ((Number(cake.estimatedMinPrice || 180000) + Number(cake.estimatedMaxPrice || 240000)) / 2) /
        5000
    ) * 5000;

  const caption = [
    `🎂 <b>AI Tort Arizasi #${cake.id}</b> (${idx + 1}/${total})`,
    rest ? `🏪 <b>Restoran:</b> ${escapeTelegramHtml(rest.name)}` : "",
    cust ? `👤 <b>Mijoz:</b> ${escapeTelegramHtml(cust.firstName)} (${escapeTelegramHtml(cust.phone || "Raqamsiz")})` : "",
    `🍰 <b>Tort:</b> ${escapeTelegramHtml(cake.flavor)} · ${escapeTelegramHtml(cake.size)}`,
    `✨ <b>Bezak:</b> ${escapeTelegramHtml(cake.topping)}`,
    cake.prompt ? `📝 <b>Izoh:</b> ${escapeTelegramHtml(cake.prompt)}` : "",
    `💡 <b>AI Taxminiy:</b> ~${Number(cake.estimatedMinPrice).toLocaleString()} – ${Number(
      cake.estimatedMaxPrice
    ).toLocaleString()} so'm`,
  ]
    .filter(Boolean)
    .join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  if (total > 1) {
    keyboard.push([
      { text: "◀️", callback_data: `ptr:quotes:${(idx - 1 + total) % total}` },
      { text: `${idx + 1} / ${total}`, callback_data: "noop" },
      { text: "▶️", callback_data: `ptr:quotes:${(idx + 1) % total}` },
    ]);
  }
  keyboard.push([
    {
      text: `⚡ ${midPrice.toLocaleString()} so'm (3 soat)`,
      callback_data: `partner_quick_quote:${cake.id}:${midPrice}`,
    },
  ]);
  keyboard.push([
    { text: "✍️ Boshqa Narx Kiritish", callback_data: `quote_prompt:${cake.id}` },
    { text: "❌ Rad Etish", callback_data: `quote_reject:${cake.id}` },
  ]);
  keyboard.push([{ text: "⬅️ Kabinetga qaytish", callback_data: "nav:partner" }]);

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(
      cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      publicOrigin
    ),
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

async function showPartnerOrdersCard(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  tgId: string;
  user: any;
  index: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, tgId, user, publicOrigin } = params;
  const { isAdmin, owned, all } = await getPartnerRestaurantsForTgUser(tgId, user.id);
  if (!isAdmin && !owned.length) return;

  const db = getDb();
  const ownedIds = new Set((isAdmin ? all : owned).map((r) => r.id));
  const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
  const relevant = allOrders.filter(
    (o) =>
      ["pending", "preparing", "delivering"].includes(o.status) &&
      (isAdmin || (o.restaurantId && ownedIds.has(o.restaurantId)))
  );

  if (!relevant.length) {
    await editTelegramMessageCard({
      chatId,
      messageId,
      photoUrl: resolveTelegramPhotoUrl(
        "/src/assets/images/hero_sweets_market_1796101392976.jpg",
        publicOrigin
      ),
      captionOrText: "📦 Hozircha faol buyurtmalar yo'q.",
      replyMarkup: {
        inline_keyboard: [[{ text: "⬅️ Kabinetga qaytish", callback_data: "nav:partner" }]],
      },
      hasPhotoInOriginal,
    });
    return;
  }

  const total = relevant.length;
  const idx = ((params.index % total) + total) % total;
  const ord = relevant[idx];
  const items = Array.isArray(ord.itemsJson) ? ord.itemsJson : [];
  const itemLines = items.map((i) => `• ${escapeTelegramHtml(i.name)} × ${i.quantity}`);

  const ordCoords =
    ord.deliverySpeed !== "pickup"
      ? isValidLatLng(ord.deliveryLatitude, ord.deliveryLongitude)
        ? { latitude: Number(ord.deliveryLatitude), longitude: Number(ord.deliveryLongitude) }
        : extractCoordsFromAddress(ord.deliveryAddress)
      : null;

  const caption = [
    `📦 <b>Buyurtma ${escapeTelegramHtml(ord.orderNumber)}</b> (${idx + 1}/${total})`,
    `📊 <b>Holat:</b> ${ORDER_STATUS_UZ[ord.status] || ord.status}`,
    ``,
    ...itemLines,
    ``,
    `💰 <b>Jami:</b> ${Number(ord.totalAmount).toLocaleString()} so'm`,
    `📱 <b>Mijoz tel:</b> ${escapeTelegramHtml(ord.phone || "Kiritilmagan")}`,
    `📍 <b>Manzil:</b> ${escapeTelegramHtml(ord.deliveryAddress)}`,
    ordCoords
      ? `🗺 <a href="${buildGoogleMapsUrl(ordCoords.latitude, ordCoords.longitude)}">Google Maps</a> · <a href="${buildYandexMapsUrl(ordCoords.latitude, ordCoords.longitude)}">Yandex Maps</a>`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  if (total > 1) {
    keyboard.push([
      { text: "◀️", callback_data: `ptr:orders:${(idx - 1 + total) % total}` },
      { text: `${idx + 1} / ${total}`, callback_data: "noop" },
      { text: "▶️", callback_data: `ptr:orders:${(idx + 1) % total}` },
    ]);
  }
  keyboard.push([
    { text: "👨‍🍳 Tayyorlanmoqda", callback_data: `partner_order_status:${ord.id}:preparing` },
    { text: "🚚 Yo'lda", callback_data: `partner_order_status:${ord.id}:delivering` },
  ]);
  if (ordCoords) {
    keyboard.push([
      { text: "🗺 Google Maps", url: buildGoogleMapsUrl(ordCoords.latitude, ordCoords.longitude) },
      { text: "📍 Yandex Maps", url: buildYandexMapsUrl(ordCoords.latitude, ordCoords.longitude) },
    ]);
  }
  keyboard.push([
    { text: "✅ Yetkazildi", callback_data: `partner_order_status:${ord.id}:completed` },
    { text: "⬅️ Kabinet", callback_data: "nav:partner" },
  ]);

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(
      items[0]?.image || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      publicOrigin
    ),
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

async function applyQuoteAndNotify(params: {
  chatId: string | number;
  tgUser: TgFromUser;
  cakeId: number;
  quotedPrice: number;
  prepTime: string;
  publicOrigin: string | null;
}) {
  const { chatId, tgUser, cakeId, quotedPrice, prepTime, publicOrigin } = params;
  if (!Number.isInteger(quotedPrice) || quotedPrice < 50000 || quotedPrice > MAX_MONEY_UZS) {
    await sendTelegramMessage(
      chatId,
      `❌ Narx 50,000 so'm va ${MAX_MONEY_UZS.toLocaleString()} so'm oralig'ida butun son bo'lishi kerak.`
    );
    return;
  }
  const db = getDb();
  const rows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
  if (!rows.length) {
    await sendTelegramMessage(chatId, `❌ Ariza #${cakeId} topilmadi.`);
    return;
  }
  const cake = rows[0];
  if (!(await canTelegramUserQuoteCake(tgUser.id, cake))) {
    await sendTelegramMessage(chatId, "⛔ Sizda ushbu arizaga narx qo'yish ruxsati yo'q.");
    return;
  }
  if (cake.quoteStatus === "ordered") {
    await sendTelegramMessage(chatId, "⚠️ Bu AI tort allaqachon buyurtma qilingan, narxini o'zgartirib bo'lmaydi.");
    return;
  }

  await db
    .update(aiCakes)
    .set({
      ownerQuotedPrice: quotedPrice,
      price: quotedPrice,
      ownerPrepTime: prepTime,
      quoteStatus: "quoted",
      status: "quoted",
      quotedAt: new Date(),
    })
    .where(eq(aiCakes.id, cakeId));

  await logBotAudit(
    tgUser.firstName,
    "ai_cake_quoted_telegram",
    "ai_cakes",
    cakeId,
    `${quotedPrice.toLocaleString()} so'm`
  );

  let restName: string | null = null;
  if (cake.matchedRestaurantId) {
    const rRows = await db
      .select({ name: restaurants.name })
      .from(restaurants)
      .where(eq(restaurants.id, cake.matchedRestaurantId))
      .limit(1);
    restName = rRows[0]?.name || null;
  }

  await notifyCustomerAiCakeQuoted({
    cake,
    quotedPrice,
    ownerPrepTime: prepTime,
    restaurantName: restName,
    publicOrigin,
  });

  await sendTelegramMessage(
    chatId,
    `✅ <b>Ariza #${cakeId} narxi tasdiqlandi!</b>\n💰 Narx: <b>${quotedPrice.toLocaleString()} so'm</b>\n⏱ Tayyorlash: ${escapeTelegramHtml(prepTime)}\nMijozga rasmli bildirishnoma va savatga qo'shish tugmasi yuborildi.`
  );
}

// ---------------------------------------------------------------------------
// 7. BIDIRECTIONAL CUSTOMER–OPERATOR LIVE CHAT
// ---------------------------------------------------------------------------
async function enterCustomerLiveChat(chatId: string | number, user: any, tgId: string) {
  const db = getDb();
  await setBotState(tgId, "live_chat", {});

  const existing = await db
    .select()
    .from(supportThreads)
    .where(and(eq(supportThreads.telegramId, tgId), ne(supportThreads.status, "closed")))
    .orderBy(desc(supportThreads.lastMessageAt))
    .limit(1);

  if (!existing.length) {
    await db.insert(supportThreads).values({
      userId: user.id,
      telegramId: tgId,
      customerName: [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Mijoz",
      customerUsername: user.telegramUsername || null,
      status: "open",
      unreadAdminCount: 0,
      lastMessagePreview: "Chat ochildi",
    });
  }

  await sendTelegramMessage(
    chatId,
    `💬 <b>Operator bilan jonli chat faollashdi!</b>\n\nSavolingiz, buyurtma raqamingiz yoki tort namunasining rasmini shu yerga yozib yuboring.\nXabaringiz ham <b>Admin CRM</b> ga, ham <b>Telegram operator chatiga</b> darhol yetkaziladi.`,
    {
      reply_markup: {
        inline_keyboard: [[{ text: "🚪 Chatni Yakunlash", callback_data: "chat:exit" }]],
      },
    }
  );
}

async function handleCustomerLiveChatMessage(params: {
  chatId: string | number;
  message: any;
  user: any;
  tgUser: TgFromUser;
  text: string;
}) {
  const { chatId, message, user, tgUser, text } = params;
  const db = getDb();

  let photoUrl: string | null = null;
  let largestFileId: string | null = null;
  if (Array.isArray(message.photo) && message.photo.length > 0) {
    largestFileId = String(message.photo[message.photo.length - 1].file_id || "");
    photoUrl = await downloadAndPersistTelegramPhoto(largestFileId);
  }
  const captionText = typeof message.caption === "string" ? message.caption.trim() : "";

  let sharedLocLat: number | null = null;
  let sharedLocLon: number | null = null;
  let locationMsgLine = "";
  if (
    message.location &&
    isValidLatLng(message.location.latitude, message.location.longitude)
  ) {
    sharedLocLat = Number(message.location.latitude);
    sharedLocLon = Number(message.location.longitude);
    const geo = await reverseGeocodeUzbekCoords(sharedLocLat, sharedLocLon);
    const now = new Date();
    await db
      .update(users)
      .set({
        address: geo.formattedAddress,
        latitude: sharedLocLat,
        longitude: sharedLocLon,
        locationUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));
    user.address = geo.formattedAddress;
    user.latitude = sharedLocLat;
    user.longitude = sharedLocLon;
    locationMsgLine = `📍 Lokatsiya: ${geo.formattedAddress}\nGoogle Maps: ${buildGoogleMapsUrl(
      sharedLocLat,
      sharedLocLon
    )}\nYandex Maps: ${buildYandexMapsUrl(sharedLocLat, sharedLocLon)}`;
  }

  const bodyText = (text || captionText || locationMsgLine).slice(0, 2000);

  if (!bodyText && !photoUrl) {
    await sendTelegramMessage(chatId, "Iltimos, matn, rasm yoki 📎 Lokatsiya yuboring.");
    return;
  }

  const openThreads = await db
    .select()
    .from(supportThreads)
    .where(and(eq(supportThreads.telegramId, tgUser.id), ne(supportThreads.status, "closed")))
    .orderBy(desc(supportThreads.lastMessageAt))
    .limit(1);

  const customerDisplayName =
    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || tgUser.firstName;
  const preview = sharedLocLat != null
    ? "📍 GPS Lokatsiya yuborildi"
    : bodyText
    ? bodyText.slice(0, 120)
    : photoUrl
    ? "📷 Rasm yuborildi"
    : "Yangi xabar";

  let thread = openThreads[0];
  let isFreshThread = false;
  if (!thread) {
    isFreshThread = true;
    const created = await db
      .insert(supportThreads)
      .values({
        userId: user.id,
        telegramId: tgUser.id,
        customerName: customerDisplayName,
        customerUsername: tgUser.username || null,
        status: "open",
        unreadAdminCount: 1,
        lastMessagePreview: preview,
        lastMessageAt: new Date(),
      })
      .returning();
    thread = created[0];
  } else {
    const prevMsgs = await db
      .select({ id: supportMessages.id })
      .from(supportMessages)
      .where(eq(supportMessages.threadId, thread.id))
      .limit(1);
    isFreshThread = prevMsgs.length === 0;

    const updated = await db
      .update(supportThreads)
      .set({
        userId: user.id,
        customerName: customerDisplayName,
        customerUsername: tgUser.username || thread.customerUsername,
        status: "open",
        unreadAdminCount: sql`${supportThreads.unreadAdminCount} + 1`,
        lastMessagePreview: preview,
        lastMessageAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(supportThreads.id, thread.id))
      .returning();
    thread = updated[0] || thread;
  }

  // Relay to all Telegram Admin IDs
  const adminIds = getEnvAdminTelegramIds();
  const relayMeta: Array<{ adminChatId: string; messageId: number }> = [];
  const header = [
    `💬 <b>Mijoz Xabari [#CHAT-${thread.id}]</b>`,
    `👤 <b>Mijoz:</b> ${escapeTelegramHtml(customerDisplayName)}${
      tgUser.username ? ` (@${escapeTelegramHtml(tgUser.username)})` : ""
    }${user.phone ? ` · ${escapeTelegramHtml(user.phone)}` : ""}`,
    bodyText ? `\n${escapeTelegramHtml(bodyText)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const relayMarkup = {
    inline_keyboard: [
      [
        { text: "✍️ Javob Berish", callback_data: `admin_reply:${thread.id}` },
        { text: "✅ Yopish", callback_data: `admin_close:${thread.id}` },
      ],
    ],
  };

  for (const adminTgId of adminIds) {
    if (adminTgId === tgUser.id) continue; // Avoid echoing back to self if admin is testing /chat
    let sent: any = null;
    if (largestFileId) {
      try {
        sent = await callTelegramBotApi("sendPhoto", {
          chat_id: adminTgId,
          photo: largestFileId,
          caption: header.slice(0, 1020),
          parse_mode: "HTML",
          reply_markup: relayMarkup,
        });
      } catch {
        sent = await sendTelegramMessage(adminTgId, header, { reply_markup: relayMarkup });
      }
    } else {
      sent = await sendTelegramMessage(adminTgId, header, { reply_markup: relayMarkup });
      if (sharedLocLat != null && sharedLocLon != null) {
        await callTelegramBotApi("sendLocation", {
          chat_id: adminTgId,
          latitude: sharedLocLat,
          longitude: sharedLocLon,
        }).catch(() => null);
      }
    }
    if (sent?.message_id) {
      relayMeta.push({ adminChatId: adminTgId, messageId: Number(sent.message_id) });
    }
  }

  await db.insert(supportMessages).values({
    threadId: thread.id,
    senderType: "customer",
    senderName: customerDisplayName,
    messageText: bodyText || null,
    photoUrl,
    telegramMessageId: message.message_id ? String(message.message_id) : null,
    adminRelayMessageIdsJson: relayMeta,
  });

  if (sharedLocLat != null && sharedLocLon != null) {
    await sendTelegramMessage(
      chatId,
      `📍 Lokatsiyangiz saqlandi va operatorga (Admin CRM ga) yuborildi:\n<i>${escapeTelegramHtml(user.address)}</i>`
    );
  } else if (isFreshThread) {
    await sendTelegramMessage(
      chatId,
      "✅ Xabaringiz operatorga va Admin CRM tizimiga yetkazildi. Javob shu chatga keladi.",
      {
        reply_markup: {
          inline_keyboard: [[{ text: "🚪 Chatni Yakunlash", callback_data: "chat:exit" }]],
        },
      }
    );
  }
}

export async function deliverAdminChatReplyToCustomer(params: {
  threadId: number;
  adminName: string;
  text: string | null;
  photoUrl?: string | null;
  telegramFileId?: string | null;
  publicOrigin?: string | null;
}) {
  const db = getDb();
  const threadRows = await db
    .select()
    .from(supportThreads)
    .where(eq(supportThreads.id, params.threadId))
    .limit(1);

  if (!threadRows.length) {
    throw Object.assign(new Error("Chat suhbati topilmadi."), { statusCode: 404 });
  }
  const thread = threadRows[0];
  const cleanText = params.text ? params.text.trim().slice(0, 2000) : "";

  const msgBody = cleanText
    ? `👨‍💼 <b>Operator javobi (${escapeTelegramHtml(params.adminName)}):</b>\n\n${escapeTelegramHtml(
        cleanText
      )}`
    : `👨‍💼 <b>Operator (${escapeTelegramHtml(params.adminName)}) rasm yubordi</b>`;

  const replyKeyboard = {
    inline_keyboard: [
      [
        { text: "💬 Javob yozish", callback_data: "nav:chat" },
        { text: "🏠 Bosh menyu", callback_data: "hub:home" },
      ],
    ],
  };

  let sentToTg: any = null;
  if (isTelegramConfigured()) {
    if (params.telegramFileId) {
      sentToTg = await callTelegramBotApi("sendPhoto", {
        chat_id: thread.telegramId,
        photo: params.telegramFileId,
        caption: msgBody.slice(0, 1020),
        parse_mode: "HTML",
        reply_markup: replyKeyboard,
      }).catch(() => null);
    } else if (params.photoUrl) {
      const resolved = resolveTelegramPhotoUrl(params.photoUrl, params.publicOrigin || null);
      sentToTg = await sendTelegramPhoto(thread.telegramId, resolved, msgBody, {
        reply_markup: replyKeyboard,
      });
    } else {
      sentToTg = await sendTelegramMessage(thread.telegramId, msgBody, {
        reply_markup: replyKeyboard,
      });
    }
  }

  const inserted = await db
    .insert(supportMessages)
    .values({
      threadId: thread.id,
      senderType: "admin",
      senderName: params.adminName,
      messageText: cleanText || null,
      photoUrl: params.photoUrl || null,
      telegramMessageId: sentToTg?.message_id ? String(sentToTg.message_id) : null,
      adminRelayMessageIdsJson: [],
    })
    .returning();

  await db
    .update(supportThreads)
    .set({
      status: "open",
      unreadAdminCount: 0,
      lastMessagePreview: cleanText
        ? `Operator: ${cleanText.slice(0, 100)}`
        : "Operator rasm yubordi",
      lastMessageAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(supportThreads.id, thread.id));

  return { message: inserted[0], telegramDelivered: Boolean(sentToTg) };
}

// ---------------------------------------------------------------------------
// 7b. BOT FAST PRODUCT CREATION WIZARD (ADMIN / AUTHORIZED PARTNER)
// ---------------------------------------------------------------------------
function slugifyProductForBot(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/['’`]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 55) || `item-${Date.now()}`
  );
}

function extractTelegramPhotoFileId(message: any): string | null {
  if (Array.isArray(message?.photo) && message.photo.length > 0) {
    return String(message.photo[message.photo.length - 1].file_id || "") || null;
  }
  if (
    message?.document?.file_id &&
    typeof message.document.mime_type === "string" &&
    message.document.mime_type.startsWith("image/")
  ) {
    return String(message.document.file_id);
  }
  return null;
}

async function showBotAddProductShopPicker(params: {
  chatId: string | number;
  messageId?: number;
  hasPhotoInOriginal?: boolean;
  tgId: string;
  user: any;
  page?: number;
  publicOrigin: string | null;
}) {
  const { chatId, messageId, hasPhotoInOriginal, tgId, user, publicOrigin } = params;
  const { isAdmin, owned, all } = await getPartnerRestaurantsForTgUser(tgId, user.id);
  if (!isAdmin && !owned.length) {
    await sendTelegramMessage(
      chatId,
      "⛔ Mahsulot qo'shish faqat administrator va tasdiqlangan hamkorlar uchun."
    );
    return;
  }

  const accessible = (isAdmin ? all : owned).filter((r) => r.isActive);
  if (!accessible.length) {
    await sendTelegramMessage(
      chatId,
      "⚠️ Faol do'kon / restoran topilmadi. Avval Admin paneldan kamida bitta hamkor qo'shing."
    );
    return;
  }

  const perPage = 8;
  const totalPages = Math.max(1, Math.ceil(accessible.length / perPage));
  const page = Math.max(0, Math.min(totalPages - 1, Number(params.page || 0)));
  const slice = accessible.slice(page * perPage, (page + 1) * perPage);

  const keyboard: Array<Array<Record<string, unknown>>> = [];
  for (let i = 0; i < slice.length; i += 2) {
    const row: Array<Record<string, unknown>> = [
      {
        text: `🏪 ${slice[i].name.slice(0, 22)}`,
        callback_data: `ptr:add_prod:rest:${slice[i].id}`,
      },
    ];
    if (slice[i + 1]) {
      row.push({
        text: `🏪 ${slice[i + 1].name.slice(0, 22)}`,
        callback_data: `ptr:add_prod:rest:${slice[i + 1].id}`,
      });
    }
    keyboard.push(row);
  }

  if (totalPages > 1) {
    const navRow: Array<Record<string, unknown>> = [];
    if (page > 0) navRow.push({ text: "◀️ Oldingi", callback_data: `ptr:add_prod:page:${page - 1}` });
    navRow.push({ text: `${page + 1}/${totalPages}`, callback_data: "noop" });
    if (page + 1 < totalPages) {
      navRow.push({ text: "Keyingi ▶️", callback_data: `ptr:add_prod:page:${page + 1}` });
    }
    keyboard.push(navRow);
  }

  keyboard.push([
    { text: "🏪 Kabinet", callback_data: "nav:partner" },
    { text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" },
  ]);

  const caption = [
    `➕ <b>Mahsulot Qo'shish (1/5)</b>`,
    ``,
    `Qaysi <b>Restoran / Pishiriqchi / Sex</b> nomidan mahsulot joylaysiz?`,
    isAdmin
      ? `✅ <i>Admin rejimi: mahsulot kiritilgach darhol avtomatik tasdiqlanib katalogga chiqadi.</i>`
      : `ℹ️ <i>Hamkor rejimi: narx tasdiqlangach katalogda ko'rinadi.</i>`,
  ].join("\n");

  await editTelegramMessageCard({
    chatId,
    messageId,
    photoUrl: resolveTelegramPhotoUrl(
      "/src/assets/images/hero_sweets_market_1796101392976.jpg",
      publicOrigin
    ),
    captionOrText: caption,
    replyMarkup: { inline_keyboard: keyboard },
    hasPhotoInOriginal,
  });
}

async function startBotAddProductForRestaurant(params: {
  chatId: string | number;
  tgId: string;
  user: any;
  restaurantId: number;
}) {
  const { chatId, tgId, user, restaurantId } = params;
  const db = getDb();
  const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  const rest = rRows[0];
  if (!rest || !canTelegramUserAccessRestaurant(rest, tgId, user)) {
    await sendTelegramMessage(chatId, "⛔ Tanlangan do'konga mahsulot qo'shish huquqi yo'q.");
    return;
  }

  await setBotState(tgId, "adm_add_prod_cover", {
    restaurantId: rest.id,
    restaurantName: rest.name,
    galleryImages: [],
  });

  await sendTelegramMessage(
    chatId,
    [
      `📸 <b>${escapeTelegramHtml(rest.name)}</b> — Asosiy Rasm (2/5)`,
      ``,
      `Mahsulotning <b>ASOSIY RASMINI</b> yuboring (foto yoki fayl ko'rinishida).`,
      ``,
      `💡 <i>Agar rasm tagiga narx va izoh yozilgan bo'lsa (masalan: <code>115 ming 19 smlik Banan va snikrs</code>), bot narx, o'lcham va nomni o'zi ajratib oladi!</i>`,
    ].join("\n"),
    {
      reply_markup: {
        inline_keyboard: [[{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }]],
      },
    }
  );
}

async function sendBotAddProductCoverPreview(params: {
  chatId: string | number;
  draft: Record<string, any>;
  publicOrigin: string | null;
  statusNote?: string;
}) {
  const { chatId, draft, publicOrigin, statusNote } = params;
  const galleryCount = Array.isArray(draft.galleryImages) ? draft.galleryImages.length : 0;
  const lines = [
    `✅ <b>Asosiy rasm qabul qilindi!</b> (${escapeTelegramHtml(draft.restaurantName || "Do'kon")})`,
    statusNote ? `✨ <i>${escapeTelegramHtml(statusNote)}</i>` : "",
    draft.captionPrice
      ? `💰 <b>Izohdan aniqlangan tannarx:</b> ${Number(draft.captionPrice).toLocaleString()} so'm`
      : "",
    draft.name ? `🎂 <b>Aniqlangan nom:</b> ${escapeTelegramHtml(draft.name)}` : "",
    draft.weight && draft.weight !== "1.0 kg"
      ? `📏 <b>O'lcham:</b> ${escapeTelegramHtml(draft.weight)}`
      : "",
    galleryCount > 0 ? `🖼 <b>Qo'shimcha rasmlar:</b> ${galleryCount} ta` : "",
    ``,
    `Orqa fon xira yoki uy sharoitida bo'lsa <b>AI Fonni Yaxshilash</b> tugmasini bosing, yoki keyingisiga o'ting:`,
  ]
    .filter(Boolean)
    .join("\n");

  const keyboard: Array<Array<Record<string, unknown>>> = [
    [{ text: "✨ AI Fonni Yaxshilash (Studio)", callback_data: "ptr:add_prod:polish" }],
    [
      {
        text: `➕ Qo'shimcha rasm${galleryCount > 0 ? ` (${galleryCount})` : " (Ixtiyoriy)"}`,
        callback_data: "ptr:add_prod:gallery",
      },
      { text: "➡️ Keyingi: Narx", callback_data: "ptr:add_prod:to_price" },
    ],
    [{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }],
  ];

  await sendTelegramPhoto(
    chatId,
    resolveTelegramPhotoUrl(draft.imageUrl, publicOrigin),
    lines,
    { reply_markup: { inline_keyboard: keyboard } }
  );
}

async function promptBotAddProductPriceStep(params: {
  chatId: string | number;
  tgId: string;
  draft: Record<string, any>;
}) {
  const { chatId, tgId, draft } = params;
  let nextDraft = { ...draft };

  // Auto-analyze photo/caption with Gemini if name or category isn't finalized yet
  if (!nextDraft.aiAnalyzed) {
    try {
      const db = getDb();
      const catRows = await db.select().from(categories).orderBy(categories.sortOrder, categories.id);
      const categoryNames = catRows.map((c) => c.name).filter(Boolean);
      const analysis = await analyzeProductPhotoOrCaptionWithAi({
        imageUrl: nextDraft.imageUrl,
        caption: nextDraft.rawCaption || "",
        categoryNames: categoryNames.length > 0 ? categoryNames : undefined,
      });

      nextDraft = {
        ...nextDraft,
        aiAnalyzed: true,
        name: nextDraft.name || analysis.name,
        category: nextDraft.category || analysis.category,
        weight:
          nextDraft.weight && nextDraft.weight !== "1.0 kg" ? nextDraft.weight : analysis.weight,
        prepTime: analysis.prepTime || "45 daqiqa",
        tags: analysis.tags,
        targetGender: analysis.targetGender,
        targetRecipients: analysis.targetRecipients,
        captionPrice: nextDraft.captionPrice ?? analysis.partnerPrice ?? null,
      };
    } catch {
      // Keep caption-parsed fallback gracefully
    }
  }

  await setBotState(tgId, "adm_add_prod_price", nextDraft);

  const detectedPrice = Number(nextDraft.captionPrice || 0);
  const inlineRows: Array<Array<Record<string, unknown>>> = [];
  if (detectedPrice >= 1000) {
    inlineRows.push([
      {
        text: `✅ Tannarx: ${detectedPrice.toLocaleString()} so'm — Tasdiqlash`,
        callback_data: `ptr:add_prod:use_price:${detectedPrice}`,
      },
    ]);
  }
  inlineRows.push([{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }]);

  await sendTelegramMessage(
    chatId,
    [
      `💰 <b>Narx va Nom (4/5)</b> — ${escapeTelegramHtml(nextDraft.restaurantName || "")}`,
      ``,
      `🎂 <b>Taklif qilingan nom:</b> ${escapeTelegramHtml(nextDraft.name || "Yangi Shirinlik")}`,
      `📏 <b>O'lcham / Vazn:</b> ${escapeTelegramHtml(nextDraft.weight || "1.0 kg")}`,
      `🗂 <b>Kategoriya:</b> ${escapeTelegramHtml(nextDraft.category || "Tortlar")}`,
      detectedPrice >= 1000
        ? `💵 <b>Aniqlangan tannarx:</b> <b>${detectedPrice.toLocaleString()} so'm</b>`
        : ``,
      ``,
      detectedPrice >= 1000
        ? `Yuqoridagi tugma bilan narxni tasdiqlang, yoki boshqa narx/nom kiriting:`
        : `Hamkor <b>tannarxini</b> yozing (masalan: <code>115 ming</code> yoki <code>115000</code>):`,
      `<i>Nom va o'lchamni ham o'zgartirish uchun: <code>115 ming | Malina banan tort | 19 sm</code></i>`,
    ]
      .filter(Boolean)
      .join("\n"),
    { reply_markup: { inline_keyboard: inlineRows } }
  );
}

async function promptBotAddProductMarkupStep(params: {
  chatId: string | number;
  tgId: string;
  draft: Record<string, any>;
  partnerPrice: number;
}) {
  const { chatId, tgId, draft, partnerPrice } = params;
  const nextDraft: Record<string, any> = { ...draft, partnerPrice };
  await setBotState(tgId, "adm_add_prod_markup", nextDraft);

  const p10 = computeCustomerPrice({ partnerPrice, markupType: "percent", markupValue: 10 }).finalPrice;
  const p15 = computeCustomerPrice({ partnerPrice, markupType: "percent", markupValue: 15 }).finalPrice;
  const p20 = computeCustomerPrice({ partnerPrice, markupType: "percent", markupValue: 20 }).finalPrice;
  const p25 = computeCustomerPrice({ partnerPrice, markupType: "percent", markupValue: 25 }).finalPrice;

  await sendTelegramMessage(
    chatId,
    [
      `📈 <b>SweetMarket Ustamasi (5/5)</b>`,
      ``,
      `🏪 <b>Do'kon:</b> ${escapeTelegramHtml(nextDraft.restaurantName || "")}`,
      `🎂 <b>Mahsulot:</b> ${escapeTelegramHtml(nextDraft.name || "Yangi Shirinlik")} (${escapeTelegramHtml(
        nextDraft.weight || "1.0 kg"
      )})`,
      `💵 <b>Hamkor tannarxi:</b> <b>${partnerPrice.toLocaleString()} so'm</b>`,
      ``,
      `Ustama foizini tanlang (yoki raqam yozing, masalan <code>18%</code> yoxud <code>25 ming</code>):`,
    ].join("\n"),
    {
      reply_markup: {
        inline_keyboard: [
          [
            { text: `0% (${partnerPrice.toLocaleString()})`, callback_data: "ptr:add_prod:save:percent:0" },
            { text: `+10% (${p10.toLocaleString()})`, callback_data: "ptr:add_prod:save:percent:10" },
          ],
          [
            { text: `+15% (${p15.toLocaleString()})`, callback_data: "ptr:add_prod:save:percent:15" },
            { text: `+20% (${p20.toLocaleString()})`, callback_data: "ptr:add_prod:save:percent:20" },
          ],
          [
            { text: `+25% (${p25.toLocaleString()})`, callback_data: "ptr:add_prod:save:percent:25" },
            { text: "+25,000 so'm", callback_data: "ptr:add_prod:save:fixed:25000" },
          ],
          [{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }],
        ],
      },
    }
  );
}

async function finalizeBotAddProductSave(params: {
  chatId: string | number;
  tgUser: TgFromUser;
  user: any;
  draft: Record<string, any>;
  markupType: "none" | "percent" | "fixed";
  markupValue: number;
  publicOrigin: string | null;
}) {
  const { chatId, tgUser, user, draft, publicOrigin } = params;
  const db = getDb();
  const restId = Number(draft.restaurantId || 0);
  const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restId)).limit(1);
  const rest = rRows[0];
  if (!rest || !canTelegramUserAccessRestaurant(rest, tgUser.id, user)) {
    await clearBotState(tgUser.id);
    await sendTelegramMessage(chatId, "⛔ Do'kon topilmadi yoki ruxsat yo'q.");
    return;
  }

  const isAdmin = await isTelegramUserAdmin(tgUser.id);
  const partnerPrice = Math.max(1000, Math.min(MAX_MONEY_UZS, Math.round(Number(draft.partnerPrice || 0))));
  const effectiveType = params.markupValue <= 0 ? "none" : params.markupType;
  const pricing = computeCustomerPrice({
    partnerPrice,
    markupType: effectiveType,
    markupValue: Math.max(0, Math.round(params.markupValue)),
  });

  const name = String(draft.name || "Yangi Shirinlik").trim().slice(0, 120);
  const rawImg = String(
    draft.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg"
  ).trim();
  const imageUrl = isSafeProductImageRef(rawImg)
    ? rawImg
    : "/src/assets/images/product_cake_birthday_1796101392891.jpg";
  const galleryImages = sanitizeGalleryImages(draft.galleryImages || [], imageUrl);
  const weight = String(draft.weight || "1.0 kg").trim().slice(0, 40);
  const prepTime = String(draft.prepTime || "45 daqiqa").trim().slice(0, 40);
  const category = String(draft.category || "Tortlar").trim().slice(0, 60);
  const tags =
    Array.isArray(draft.tags) && draft.tags.length > 0
      ? draft.tags.slice(0, 6)
      : ["Halol", "Yangi pishirilgan"];
  const slug = `${slugifyProductForBot(name)}-${rest.id}-${Date.now().toString().slice(-4)}`;

  const autoApprove = isAdmin;

  const inserted = await db
    .insert(products)
    .values({
      slug,
      name,
      category,
      price: pricing.finalPrice,
      partnerPrice: pricing.partnerPrice,
      markupType: pricing.markupType,
      markupValue: pricing.markupValue,
      pricingStatus: autoApprove ? "approved" : "pending_review",
      rating: String(rest.rating || "4.9").slice(0, 10),
      imageUrl,
      galleryImages,
      seller: rest.name,
      restaurantId: rest.id,
      description: draft.notes ? String(draft.notes).slice(0, 400) : null,
      weight,
      prepTime,
      tags,
      targetGender: draft.targetGender || "unisex",
      targetRecipients: Array.isArray(draft.targetRecipients) ? draft.targetRecipients : ["all"],
      stock: 20,
      isActive: autoApprove,
      isDraft: !autoApprove,
      isSpecialOffer: false,
    })
    .returning();

  const created = inserted[0];
  await clearBotState(tgUser.id);
  await logBotAudit(
    tgUser.firstName,
    "telegram_bot_product_created",
    "products",
    created.id,
    `${name} → ${rest.name} (tannarx: ${pricing.partnerPrice}, mijoz: ${pricing.finalPrice}, ${
      autoApprove ? "avto-tasdiq" : "kutilmoqda"
    })`
  );

  const productLink = publicOrigin ? `${publicOrigin.replace(/\/+$/, "")}/product/${created.id}` : null;

  await sendTelegramPhoto(
    chatId,
    resolveTelegramPhotoUrl(created.imageUrl, publicOrigin),
    [
      autoApprove
        ? `🎉 <b>Mahsulot muvaffaqiyatli qo'shildi va TASDIQLANDI!</b>`
        : `✅ <b>Mahsulot adminga tasdiqlash uchun yuborildi!</b>`,
      ``,
      `🏪 <b>Do'kon:</b> ${escapeTelegramHtml(rest.name)}`,
      `🎂 <b>Nomi:</b> ${escapeTelegramHtml(created.name)}`,
      `📏 <b>O'lcham:</b> ${escapeTelegramHtml(created.weight)} · 🗂 ${escapeTelegramHtml(created.category)}`,
      `💵 <b>Hamkor tannarxi:</b> ${pricing.partnerPrice.toLocaleString()} so'm`,
      `📈 <b>Ustama:</b> ${
        pricing.markupType === "percent"
          ? `+${pricing.markupValue}%`
          : pricing.markupType === "fixed"
          ? `+${pricing.markupValue.toLocaleString()} so'm`
          : "0%"
      }`,
      `💰 <b>Mijoz narxi:</b> <b>${pricing.finalPrice.toLocaleString()} so'm</b>`,
      galleryImages.length > 0 ? `🖼 <b>Qo'shimcha rasmlar:</b> ${galleryImages.length} ta` : ``,
      `📝 <i>Izohni xohlagan paytda Admin paneldan yoki quyidagi tugma orqali tahrirlashingiz mumkin.</i>`,
      productLink ? `🔗 <a href="${productLink}">Saytda ko'rish</a>` : ``,
    ]
      .filter(Boolean)
      .join("\n"),
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: `➕ Yana qo'shish (${rest.name.slice(0, 18)})`,
              callback_data: `ptr:add_prod:rest:${rest.id}`,
            },
          ],
          [
            { text: "✏️ Izoh / Nomni tahrirlash", callback_data: `ptr:add_prod:edit_note:${created.id}` },
            { text: "🏬 Boshqa do'kon", callback_data: "ptr:add_prod:start" },
          ],
          [
            { text: "🏪 Kabinet", callback_data: `ptr:cabinet:${rest.id}` },
            { text: "🏠 Bosh menyu", callback_data: "hub:home" },
          ],
        ],
      },
    }
  );
}

// ---------------------------------------------------------------------------
// 8. CALLBACK QUERY ROUTER & CONVERSATION DISPATCHER
// ---------------------------------------------------------------------------
export async function handleBotCallbackQuery(params: {
  cq: any;
  user: any;
  tgUser: TgFromUser;
  publicOrigin: string | null;
}) {
  const { cq, user, tgUser, publicOrigin } = params;
  const chatId = cq.message?.chat?.id || tgUser.id;
  const messageId = cq.message?.message_id ? Number(cq.message.message_id) : undefined;
  const hasPhotoInOriginal = Boolean(cq.message?.photo && cq.message.photo.length > 0);
  const data = String(cq.data || "");

  if (data === "noop") {
    await answerCallbackQuerySafe(cq.id);
    return { handled: true, action: "noop" };
  }

  // Navigation callbacks
  if (data === "hub:home") {
    await answerCallbackQuerySafe(cq.id);
    await clearBotState(tgUser.id);
    await sendMainHub({ chatId, messageId, hasPhotoInOriginal, user, publicOrigin });
    return { handled: true, action: "hub_home" };
  }

  if (data === "nav:menu") {
    await answerCallbackQuerySafe(cq.id);
    await showCategoriesMenu({ chatId, messageId, hasPhotoInOriginal, publicOrigin });
    return { handled: true, action: "nav_menu" };
  }

  if (data === "nav:cart") {
    await answerCallbackQuerySafe(cq.id);
    await showCartCard({ chatId, messageId, hasPhotoInOriginal, user, focusIdx: 0, publicOrigin });
    return { handled: true, action: "nav_cart" };
  }

  if (data === "nav:ai_cake") {
    await answerCallbackQuerySafe(cq.id);
    await showAiCakeHub({ chatId, messageId, hasPhotoInOriginal, userId: user.id, publicOrigin });
    return { handled: true, action: "nav_ai_cake" };
  }

  if (data === "nav:orders") {
    await answerCallbackQuerySafe(cq.id);
    await showOrdersCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      userId: user.id,
      index: 0,
      publicOrigin,
    });
    return { handled: true, action: "nav_orders" };
  }

  if (data === "nav:partner") {
    await answerCallbackQuerySafe(cq.id);
    await showPartnerCabinet({
      chatId,
      messageId,
      hasPhotoInOriginal,
      tgId: tgUser.id,
      user,
      publicOrigin,
    });
    return { handled: true, action: "nav_partner" };
  }

  if (data === "nav:chat") {
    await answerCallbackQuerySafe(cq.id);
    await enterCustomerLiveChat(chatId, user, tgUser.id);
    return { handled: true, action: "nav_chat" };
  }

  if (data === "nav:address") {
    await answerCallbackQuerySafe(cq.id);
    await clearBotState(tgUser.id);
    await showCustomerAddressCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      user,
      publicOrigin,
    });
    return { handled: true, action: "nav_address" };
  }

  if (data === "addr:prompt_gps") {
    await answerCallbackQuerySafe(cq.id);
    await promptCustomerLocationFromBot({ chatId, user, tgId: tgUser.id, publicOrigin });
    return { handled: true, action: "addr_prompt_gps" };
  }

  if (data === "addr:prompt_text") {
    await answerCallbackQuerySafe(cq.id);
    await setBotState(tgUser.id, "customer_set_address_text", {});
    await sendTelegramMessage(
      chatId,
      `✍️ <b>To'liq manzilingizni yozib yuboring:</b>\n\nMasalan: <i>"Chilonzor tumani, 9-kvartal, 14-uy, 2-pod'ezd, 18-xonadon (Korzinka ro'parasi)"</i>`,
      {
        reply_markup: {
          keyboard: [[{ text: "⬅️ Bekor qilish" }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      }
    );
    return { handled: true, action: "addr_prompt_text" };
  }

  if (data === "addr:skip_note") {
    await answerCallbackQuerySafe(cq.id, "Manzil saqlandi!");
    await clearBotState(tgUser.id);
    await showCustomerAddressCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      user,
      publicOrigin,
    });
    return { handled: true, action: "addr_skip_note" };
  }

  if (data.startsWith("addr:apply_order:")) {
    const orderId = Number(data.split(":")[2] || 0);
    const db = getDb();
    const [freshUserRows, ordRows] = await Promise.all([
      db.select().from(users).where(eq(users.id, user.id)).limit(1),
      orderId > 0
        ? db
            .select()
            .from(orders)
            .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
            .limit(1)
        : Promise.resolve([]),
    ]);
    const freshUser = freshUserRows[0] || user;
    const ord = ordRows[0];
    if (!ord || ["completed", "cancelled"].includes(ord.status) || ord.deliverySpeed === "pickup") {
      await answerCallbackQuerySafe(cq.id, "Bu buyurtma manzilini o'zgartirib bo'lmaydi.", true);
      return { handled: true, action: "addr_apply_order_invalid" };
    }
    const coords = getCoordsFromUserRecord(freshUser);
    await db
      .update(orders)
      .set({
        deliveryAddress: freshUser.address,
        deliveryLatitude: coords?.latitude ?? null,
        deliveryLongitude: coords?.longitude ?? null,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, ord.id));

    await logBotAudit(
      freshUser.firstName || "Mijoz",
      "customer_order_location_synced_telegram",
      "orders",
      ord.id,
      `${ord.orderNumber}: ${freshUser.address}`
    );

    const mapsLine = coords
      ? `\n🗺 <a href="${buildGoogleMapsUrl(coords.latitude, coords.longitude)}">Google Maps</a> · <a href="${buildYandexMapsUrl(coords.latitude, coords.longitude)}">Yandex Maps</a>`
      : "";
    const adminIds = getEnvAdminTelegramIds();
    const restRows = ord.restaurantId
      ? await db.select().from(restaurants).where(eq(restaurants.id, ord.restaurantId)).limit(1)
      : [];
    const targets = new Set<string>(
      [restRows[0]?.ownerTelegramId ? String(restRows[0].ownerTelegramId).trim() : null, ...adminIds].filter(
        (x): x is string => Boolean(x)
      )
    );
    for (const tId of targets) {
      await sendTelegramMessage(
        tId,
        `📍 <b>Buyurtma ${escapeTelegramHtml(ord.orderNumber)} manzili yangilandi!</b>\n👤 Mijoz: ${escapeTelegramHtml(freshUser.firstName)}\n🏠 Manzil: ${escapeTelegramHtml(freshUser.address)}${mapsLine}`
      ).catch(() => {});
    }

    await answerCallbackQuerySafe(cq.id, `✅ ${ord.orderNumber} manzili yangilandi!`);
    await sendTelegramMessage(
      chatId,
      `✅ <b>Buyurtma ${escapeTelegramHtml(ord.orderNumber)} yetkazish manzili yangilandi!</b>\n📍 ${escapeTelegramHtml(freshUser.address)}${mapsLine}`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: "🏠 Bosh menyu", callback_data: "hub:home" }]],
        },
      }
    );
    return { handled: true, action: "addr_apply_order_ok" };
  }

  // Product Carousel & Cart Actions
  if (data.startsWith("prod:")) {
    await answerCallbackQuerySafe(cq.id);
    const [, catSlug, idxRaw] = data.split(":");
    await showProductCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      userId: user.id,
      catSlug: catSlug || "all",
      index: Number(idxRaw || 0),
      publicOrigin,
    });
    return { handled: true, action: "prod_view" };
  }

  if (data.startsWith("cart_add:")) {
    const [, prodIdRaw, catSlug, idxRaw] = data.split(":");
    const prodId = Number(prodIdRaw);
    if (!Number.isInteger(prodId) || prodId <= 0) {
      await answerCallbackQuerySafe(cq.id, "Yaroqsiz mahsulot", true);
      return { handled: true, action: "cart_add_invalid" };
    }
    const db = getDb();
    const pRows = await db
      .select()
      .from(products)
      .where(and(eq(products.id, prodId), eq(products.isActive, true)))
      .limit(1);
    if (!pRows.length) {
      await answerCallbackQuerySafe(cq.id, "Mahsulot topilmadi", true);
      return { handled: true, action: "cart_add_missing" };
    }
    const p = pRows[0];
    const availableStock = Number(p.stock || 0);
    if (availableStock <= 0) {
      await answerCallbackQuerySafe(cq.id, "Mahsulot omborda tugagan", true);
      return { handled: true, action: "cart_add_out_of_stock" };
    }
    const existing = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.userId, user.id), eq(cartItems.productId, p.id)))
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(cartItems)
        .set({
          quantity: Math.min(50, availableStock, existing[0].quantity + 1),
          unitPrice: Number(p.price),
          customTitle: p.name,
          imageUrl: p.imageUrl,
        })
        .where(eq(cartItems.id, existing[0].id));
    } else {
      await db.insert(cartItems).values({
        userId: user.id,
        productId: p.id,
        customTitle: p.name,
        imageUrl: p.imageUrl,
        unitPrice: Number(p.price),
        quantity: 1,
      });
    }
    await answerCallbackQuerySafe(cq.id, `✅ "${p.name}" savatchaga qo'shildi!`);
    await showProductCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      userId: user.id,
      catSlug: catSlug || "all",
      index: Number(idxRaw || 0),
      publicOrigin,
    });
    return { handled: true, action: "cart_add" };
  }

  if (data.startsWith("fav_toggle:")) {
    const [, prodIdRaw, catSlug, idxRaw] = data.split(":");
    const prodId = Number(prodIdRaw);
    if (!Number.isInteger(prodId) || prodId <= 0) {
      await answerCallbackQuerySafe(cq.id, "Yaroqsiz mahsulot", true);
      return { handled: true, action: "fav_toggle_invalid" };
    }
    const db = getDb();
    const existing = await db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, user.id), eq(favorites.productId, prodId)))
      .limit(1);
    if (existing.length > 0) {
      await db.delete(favorites).where(eq(favorites.id, existing[0].id));
      await answerCallbackQuerySafe(cq.id, "Sevimlilardan olib tashlandi");
    } else {
      await db.insert(favorites).values({ userId: user.id, productId: prodId, occasionTag: "Tantana" });
      await answerCallbackQuerySafe(cq.id, "❤️ Sevimlilarga saqlandi!");
    }
    await showProductCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      userId: user.id,
      catSlug: catSlug || "all",
      index: Number(idxRaw || 0),
      publicOrigin,
    });
    return { handled: true, action: "fav_toggle" };
  }

  if (data.startsWith("cart_add_ai:")) {
    const cakeId = Number(data.split(":")[1]);
    if (!Number.isInteger(cakeId) || cakeId <= 0) {
      await answerCallbackQuerySafe(cq.id, "Yaroqsiz tort ID", true);
      return { handled: true, action: "cart_add_ai_invalid" };
    }
    const db = getDb();
    const cakeRows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
    if (!cakeRows.length) {
      await answerCallbackQuerySafe(cq.id, "AI tort topilmadi.", true);
      return { handled: true, action: "cart_add_ai_missing" };
    }
    const cake = cakeRows[0];
    if (!cake.userId || cake.userId !== user.id) {
      await answerCallbackQuerySafe(cq.id, "Ruxsat yo'q.", true);
      return { handled: true, action: "cart_add_ai_forbidden" };
    }
    if (cake.deletedByUser) {
      await answerCallbackQuerySafe(cq.id, "Bu dizayn o'chirilgan.", true);
      return { handled: true, action: "cart_add_ai_deleted" };
    }
    if (cake.quoteStatus !== "quoted" || !cake.ownerQuotedPrice || Number(cake.ownerQuotedPrice) < 50000) {
      await answerCallbackQuerySafe(cq.id, "Narx hali restoran tomonidan tasdiqlanmagan.", true);
      return { handled: true, action: "cart_add_ai_unquoted" };
    }
    const existingAi = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.userId, user.id), eq(cartItems.aiCakeId, cake.id)))
      .limit(1);
    if (existingAi.length > 0) {
      await db
        .update(cartItems)
        .set({
          quantity: Math.min(50, existingAi[0].quantity + 1),
          unitPrice: Number(cake.ownerQuotedPrice),
        })
        .where(eq(cartItems.id, existingAi[0].id));
    } else {
      await db.insert(cartItems).values({
        userId: user.id,
        aiCakeId: cake.id,
        customTitle: `AI Tort (Tasdiqlangan): ${cake.flavor} (${cake.size})`,
        imageUrl: cake.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
        unitPrice: Number(cake.ownerQuotedPrice),
        quantity: 1,
      });
    }
    await answerCallbackQuerySafe(cq.id, "✅ AI tort savatchaga qo'shildi!");
    await showCartCard({ chatId, user, focusIdx: 0, publicOrigin });
    return { handled: true, action: "cart_add_ai" };
  }

  if (data.startsWith("cart_view:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[1] || 0);
    await showCartCard({ chatId, messageId, hasPhotoInOriginal, user, focusIdx: idx, publicOrigin });
    return { handled: true, action: "cart_view" };
  }

  if (data.startsWith("cart_qty:")) {
    await answerCallbackQuerySafe(cq.id);
    const [, idRaw, deltaRaw, idxRaw] = data.split(":");
    const itemId = Number(idRaw);
    const delta = Number(deltaRaw);
    const db = getDb();
    const rows = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.id, itemId), eq(cartItems.userId, user.id)))
      .limit(1);
    if (rows.length > 0) {
      const nextQty = rows[0].quantity + delta;
      if (nextQty <= 0) {
        await db.delete(cartItems).where(eq(cartItems.id, rows[0].id));
      } else {
        await db
          .update(cartItems)
          .set({ quantity: Math.min(50, nextQty) })
          .where(eq(cartItems.id, rows[0].id));
      }
    }
    await showCartCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      user,
      focusIdx: Number(idxRaw || 0),
      publicOrigin,
    });
    return { handled: true, action: "cart_qty" };
  }

  if (data === "cart_clear") {
    const db = getDb();
    await db.delete(cartItems).where(eq(cartItems.userId, user.id));
    await answerCallbackQuerySafe(cq.id, "Savatcha tozalandi");
    await showCartCard({ chatId, messageId, hasPhotoInOriginal, user, focusIdx: 0, publicOrigin });
    return { handled: true, action: "cart_clear" };
  }

  // Checkout wizard callbacks
  if (data === "co:start") {
    await answerCallbackQuerySafe(cq.id);
    const db = getDb();
    const rows = await db.select().from(cartItems).where(eq(cartItems.userId, user.id)).limit(1);
    if (!rows.length) {
      await sendTelegramMessage(chatId, "🛒 Savatchangiz bo'sh.");
      return { handled: true, action: "co_empty" };
    }
    await setBotState(tgUser.id, "checkout_phone", {});
    if (user.phone && String(user.phone).replace(/\D/g, "").length >= 9) {
      await sendTelegramMessage(
        chatId,
        `📞 <b>Yetkazib berish uchun ishlab turgan telefon raqam:</b>\n\nKuryer qo'ng'iroq qilishi uchun ayni damda ishlab turgan raqamingizni tasdiqlang yoki boshqa faol raqam yozib yuboring:\nHozirgi raqam: <b>${escapeTelegramHtml(
          user.phone
        )}</b>`,
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: `✅ Shu raqam ishlayapti (${user.phone})`, callback_data: "co:phone_keep" }],
              [{ text: "❌ Bekor qilish", callback_data: "co:cancel" }],
            ],
          },
        }
      );
      await sendTelegramMessage(chatId, "Yoki yangi raqam yozing / Telegram kontaktni ulashing:", {
        reply_markup: {
          keyboard: [[{ text: "📱 Telefon raqamni ulashish", request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      });
      return { handled: true, action: "co_phone_confirm" };
    }
    await sendTelegramMessage(
      chatId,
      "📱 Yetkazib berishda kuryer bog'lanishi uchun ishlab turgan telefon raqamingizni ulashing yoki yozib yuboring (masalan: +998901234567):",
      {
        reply_markup: {
          keyboard: [[{ text: "📱 Telefon raqamni ulashish", request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      }
    );
    return { handled: true, action: "co_phone_prompt" };
  }

  if (data === "co:phone_keep") {
    await answerCallbackQuerySafe(cq.id);
    if (!user.phone || String(user.phone).replace(/\D/g, "").length < 9) {
      await sendTelegramMessage(chatId, "Iltimos, ishlab turgan telefon raqam kiriting (masalan: +998901234567).");
      return { handled: true, action: "co_phone_missing" };
    }
    await showCheckoutAddressStep(chatId, user, tgUser.id, user.phone);
    return { handled: true, action: "co_phone_keep" };
  }

  if (data === "co:addr_keep") {
    await answerCallbackQuerySafe(cq.id);
    const state = await getBotState(tgUser.id);
    const userCoords = getCoordsFromUserRecord(user);
    const draft = {
      ...state.draftJson,
      address: user.address,
      deliveryLatitude: state.draftJson?.deliveryLatitude ?? userCoords?.latitude ?? null,
      deliveryLongitude: state.draftJson?.deliveryLongitude ?? userCoords?.longitude ?? null,
    };
    await showCheckoutSpeedStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_addr_keep" };
  }

  if (data.startsWith("co:set_speed:")) {
    await answerCallbackQuerySafe(cq.id);
    const speed = normalizeDeliverySpeed(data.split(":")[2]);
    const state = await getBotState(tgUser.id);
    if (speed === "scheduled") {
      const draft = { ...state.draftJson, deliverySpeed: "scheduled" };
      await showCheckoutScheduleStep(chatId, user, tgUser.id, draft);
      return { handled: true, action: "co_speed_scheduled_prompt" };
    }
    const draft = {
      ...state.draftJson,
      deliverySpeed: speed,
      scheduledDate: null,
      scheduledTimeSlot: null,
      scheduledDeliveryAt: null,
    };
    await showCheckoutPerksStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_speed" };
  }

  if (data.startsWith("co:set_schedule:")) {
    await answerCallbackQuerySafe(cq.id);
    const parts = data.split(":");
    const rawOffset = Number(parts[2] || 0);
    const offsetDays = Number.isFinite(rawOffset)
      ? Math.max(0, Math.min(30, Math.floor(rawOffset)))
      : 0;
    const slotText = (parts.slice(3).join(":") || "15:00 – 18:00").slice(0, 40);
    const dateStr = getTashkentDateStrOffset(offsetDays);
    const state = await getBotState(tgUser.id);
    const draft = {
      ...state.draftJson,
      deliverySpeed: "scheduled",
      scheduledDate: dateStr,
      scheduledTimeSlot: slotText,
      scheduledDeliveryAt: `${dateStr} · ${slotText}`,
    };
    await showCheckoutPerksStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_schedule_picked" };
  }

  if (data === "co:toggle_bonus") {
    await answerCallbackQuerySafe(cq.id);
    const state = await getBotState(tgUser.id);
    const draft = { ...state.draftJson, useBonus: !state.draftJson.useBonus };
    await showCheckoutPerksStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_toggle_bonus" };
  }

  if (data === "co:promo_prompt") {
    await answerCallbackQuerySafe(cq.id);
    const state = await getBotState(tgUser.id);
    await setBotState(tgUser.id, "checkout_promo", state.draftJson);
    await sendTelegramMessage(chatId, "🎟 Promokodni yozib yuboring (masalan: <code>BAHOR15</code>):");
    return { handled: true, action: "co_promo_prompt" };
  }

  if (data === "co:payment") {
    await answerCallbackQuerySafe(cq.id);
    const state = await getBotState(tgUser.id);
    await showCheckoutPaymentStep(chatId, tgUser.id, state.draftJson);
    return { handled: true, action: "co_payment" };
  }

  if (data.startsWith("co:set_pay:")) {
    await answerCallbackQuerySafe(cq.id);
    const method = data.slice("co:set_pay:".length) || "Payme";
    const state = await getBotState(tgUser.id);
    const draft = { ...state.draftJson, paymentMethod: method };
    await showCheckoutReviewStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_set_pay" };
  }

  if (data === "co:confirm") {
    await answerCallbackQuerySafe(cq.id, "Buyurtma rasmiylashtirilmoqda...");
    const state = await getBotState(tgUser.id);
    const draft = state.draftJson || {};
    const db = getDb();
    const cartRows = await db.select().from(cartItems).where(eq(cartItems.userId, user.id));
    if (!cartRows.length) {
      await clearBotState(tgUser.id);
      await sendTelegramMessage(chatId, "🛒 Savatchangiz bo'sh.");
      return { handled: true, action: "co_confirm_empty" };
    }

    try {
      const items = cartRows.map((c) => ({
        productId: c.productId,
        aiCakeId: c.aiCakeId,
        name: c.customTitle || "Mahsulot",
        quantity: c.quantity,
      }));
      const result = await createAuthoritativeOrderForUser({
        userId: user.id,
        items,
        deliverySpeed: draft.deliverySpeed || "medium",
        scheduledDeliveryAt: draft.scheduledDeliveryAt || null,
        scheduledDate: draft.scheduledDate || null,
        scheduledTimeSlot: draft.scheduledTimeSlot || null,
        useBonus: Boolean(draft.useBonus),
        promoCode: draft.promoCode || null,
        deliveryAddress: draft.address || user.address,
        deliveryLatitude: draft.deliveryLatitude ?? user.latitude ?? null,
        deliveryLongitude: draft.deliveryLongitude ?? user.longitude ?? null,
        phone: draft.phone || user.phone,
        paymentMethod: draft.paymentMethod || user.preferredPayment || "Payme",
        notifyTelegram: true,
        publicOrigin,
      });
      await clearBotState(tgUser.id);
      const pickupGiftNote =
        result.pickupBonusAwarded > 0
          ? result.rewardsPendingPayment
            ? `\n🎁 O'zim olib ketaman bonusi (+${result.pickupBonusAwarded.toLocaleString()} so'm) to'lov tasdiqlangach hisobingizga tushadi.`
            : `\n🎁 O'zim olib ketaman bonusi: <b>+${result.pickupBonusAwarded.toLocaleString()} so'm</b> hisobingizga qo'shildi!`
          : "";
      const inlineRows: Array<Array<Record<string, unknown>>> = [];
      if (result.payUrl) {
        inlineRows.push([{ text: "💳 TolovGo orqali to'lash", url: result.payUrl }]);
      }
      inlineRows.push([
        { text: "📦 Buyurtmalarim", callback_data: "nav:orders" },
        { text: "🏠 Bosh menyu", callback_data: "hub:home" },
      ]);
      await sendTelegramMessage(
        chatId,
        `✅ <b>Buyurtmangiz (${escapeTelegramHtml(
          result.order.orderNumber
        )}) muvaffaqiyatli yaratildi!</b>${pickupGiftNote}\n🪙 Yangi bonus balans: ${result.bonusCoins.toLocaleString()} so'm${
          result.payUrl ? "\n\n💳 <i>Onlayn to'lovni yakunlash uchun quyidagi TolovGo tugmasini bosing:</i>" : ""
        }`,
        {
          reply_markup: {
            inline_keyboard: inlineRows,
          },
        }
      );
    } catch (err: any) {
      await sendTelegramMessage(
        chatId,
        `⚠️ Buyurtmani yakunlab bo'lmadi: ${escapeTelegramHtml(err?.message || "Xatolik")}`
      );
    }
    return { handled: true, action: "co_confirm" };
  }

  if (data === "co:cancel") {
    await answerCallbackQuerySafe(cq.id, "Bekor qilindi");
    await clearBotState(tgUser.id);
    await sendTelegramMessage(chatId, "Buyurtma rasmiylashtirish bekor qilindi.", {
      reply_markup: { remove_keyboard: true },
    });
    await sendMainHub({ chatId, user, publicOrigin });
    return { handled: true, action: "co_cancel" };
  }

  // AI Cake Builder callbacks
  if (data === "ai:start") {
    await answerCallbackQuerySafe(cq.id);
    await setBotState(tgUser.id, "ai_cake_step", {});
    await sendTelegramMessage(chatId, "🎂 <b>1/5 — Tort ta'mini tanlang:</b>", {
      reply_markup: {
        inline_keyboard: FLAVORS.map((f, idx) => [{ text: f, callback_data: `ai:flavor:${idx}` }]),
      },
    });
    return { handled: true, action: "ai_start" };
  }

  if (data.startsWith("ai:flavor:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 0);
    const flavor = FLAVORS[idx] || FLAVORS[0];
    const state = await getBotState(tgUser.id);
    await setBotState(tgUser.id, "ai_cake_step", { ...state.draftJson, flavor });
    await sendTelegramMessage(
      chatId,
      `🎂 Ta'm: <b>${escapeTelegramHtml(flavor)}</b>\n\n⚖️ <b>2/5 — Vazn va o'lchamni tanlang:</b>`,
      {
        reply_markup: {
          inline_keyboard: [
            SIZES.slice(0, 2).map((s, i) => ({ text: s, callback_data: `ai:size:${i}` })),
            SIZES.slice(2).map((s, i) => ({ text: s, callback_data: `ai:size:${i + 2}` })),
          ],
        },
      }
    );
    return { handled: true, action: "ai_flavor" };
  }

  if (data.startsWith("ai:size:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 1);
    const size = SIZES[idx] || SIZES[1];
    const state = await getBotState(tgUser.id);
    await setBotState(tgUser.id, "ai_cake_step", { ...state.draftJson, size });
    await sendTelegramMessage(
      chatId,
      `⚖️ Vazn: <b>${escapeTelegramHtml(size)}</b>\n\n✨ <b>3/5 — Bezak turini tanlang:</b>`,
      {
        reply_markup: {
          inline_keyboard: TOPPINGS.map((t, i) => [{ text: t, callback_data: `ai:topping:${i}` }]),
        },
      }
    );
    return { handled: true, action: "ai_size" };
  }

  if (data.startsWith("ai:topping:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 0);
    const topping = TOPPINGS[idx] || TOPPINGS[0];
    const state = await getBotState(tgUser.id);
    await setBotState(tgUser.id, "ai_cake_step", { ...state.draftJson, topping });
    await sendTelegramMessage(
      chatId,
      `✨ Bezak: <b>${escapeTelegramHtml(topping)}</b>\n\n🎉 <b>4/5 — Qaysi tadbir uchun?</b>`,
      {
        reply_markup: {
          inline_keyboard: OCCASIONS.map((o, i) => [{ text: o, callback_data: `ai:occasion:${i}` }]),
        },
      }
    );
    return { handled: true, action: "ai_topping" };
  }

  if (data.startsWith("ai:occasion:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 0);
    const occasion = OCCASIONS[idx] || OCCASIONS[0];
    const state = await getBotState(tgUser.id);
    await setBotState(tgUser.id, "ai_cake_prompt", { ...state.draftJson, occasion });
    await sendTelegramMessage(
      chatId,
      `🎉 Tadbir: <b>${escapeTelegramHtml(occasion)}</b>\n\n📝 <b>5/5 — Faqat 1 qatli tort, shirinlik yoki savat shirinliklari tavsifini yozing</b>${
        occasion === "Tug'ilgan kun"
          ? ` (masalan: <i>"Tortga Sevara 25 yosh deb yozilsin, qulupnayli oq krem"</i>)`
          : ` (masalan: <i>"Oq krem ustida makaron va rezavorlar"</i>)`
      }\n⚠️ <i>2 qatli tortlar va mavzudan tashqari tavsiflarga ruxsat berilmaydi.</i>`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "⏭ Tavsifsiz Yaratish", callback_data: "ai:generate_now" }],
            [{ text: "❌ Bekor qilish", callback_data: "hub:home" }],
          ],
        },
      }
    );
    return { handled: true, action: "ai_occasion" };
  }

  if (data === "ai:generate_now") {
    await answerCallbackQuerySafe(cq.id, "AI tort yaratilmoqda...");
    const state = await getBotState(tgUser.id);
    await generateBotAiCake({
      chatId,
      tgId: tgUser.id,
      user,
      draft: state.draftJson,
      publicOrigin,
    });
    return { handled: true, action: "ai_generate_now" };
  }

  if (data.startsWith("ai:submit_quote:")) {
    const cakeId = Number(data.split(":")[2]);
    try {
      const res = await submitAiCakeQuoteApplication({
        cakeId,
        userId: user.id,
        publicOrigin,
      });
      await answerCallbackQuerySafe(cq.id, "📩 Ariza restoranga yuborildi!");
      await sendTelegramMessage(
        chatId,
        `📩 <b>Ariza #${cakeId} yuborildi!</b>\n🏪 Restoran: <b>${escapeTelegramHtml(
          res.cake.matchedRestaurantName || "Hamkor qandolatxona"
        )}</b>\n\nRestoran egasi yakuniy narxni tasdiqlashi bilan shu chatga rasm va "🛒 Savatga qo'shish" tugmasi keladi!`,
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: "🎨 Mening AI Tortlarim", callback_data: "ai:gallery:0" }],
              [{ text: "🏠 Bosh menyu", callback_data: "hub:home" }],
            ],
          },
        }
      );
    } catch (err: any) {
      await answerCallbackQuerySafe(cq.id, err?.message || "Xatolik", true);
    }
    return { handled: true, action: "ai_submit_quote" };
  }

  if (data.startsWith("ai:gallery:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 0);
    await showAiCakeGallery({
      chatId,
      messageId,
      hasPhotoInOriginal,
      userId: user.id,
      index: idx,
      publicOrigin,
    });
    return { handled: true, action: "ai_gallery" };
  }

  // Orders callbacks
  if (data.startsWith("ord:view:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 0);
    await showOrdersCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      userId: user.id,
      index: idx,
      publicOrigin,
    });
    return { handled: true, action: "ord_view" };
  }

  if (data.startsWith("ord:reorder:")) {
    const orderId = Number(data.split(":")[2]);
    const db = getDb();
    const ordRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
      .limit(1);
    if (!ordRows.length) {
      await answerCallbackQuerySafe(cq.id, "Buyurtma topilmadi", true);
      return { handled: true, action: "ord_reorder_missing" };
    }
    const activeProducts = await db
      .select()
      .from(products)
      .where(eq(products.isActive, true));
    const prodByName = new Map(activeProducts.map((p) => [p.name.toLowerCase(), p]));
    let added = 0;

    for (const item of ordRows[0].itemsJson || []) {
      const matchedProd = prodByName.get(String(item.name || "").toLowerCase());
      if (matchedProd && Number(matchedProd.stock) > 0) {
        const existing = await db
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.userId, user.id), eq(cartItems.productId, matchedProd.id)))
          .limit(1);
        const maxAllowed = Math.min(50, Number(matchedProd.stock));
        if (existing.length > 0) {
          await db
            .update(cartItems)
            .set({
              quantity: Math.min(maxAllowed, existing[0].quantity + Math.max(1, item.quantity)),
              unitPrice: Number(matchedProd.price),
            })
            .where(eq(cartItems.id, existing[0].id));
        } else {
          await db.insert(cartItems).values({
            userId: user.id,
            productId: matchedProd.id,
            customTitle: matchedProd.name,
            imageUrl: matchedProd.imageUrl,
            unitPrice: Number(matchedProd.price),
            quantity: Math.max(1, Math.min(maxAllowed, item.quantity)),
          });
        }
        added += 1;
      }
    }

    if (added === 0) {
      await answerCallbackQuerySafe(cq.id, "Bu buyurtmadagi mahsulotlar katalogda yoki omborda topilmadi.", true);
      return { handled: true, action: "ord_reorder_empty" };
    }
    await answerCallbackQuerySafe(cq.id, `✅ ${added} ta mahsulot savatga qo'shildi!`);
    await showCartCard({ chatId, user, focusIdx: 0, publicOrigin });
    return { handled: true, action: "ord_reorder" };
  }

  // Partner cabinet callbacks
  if (data.startsWith("ptr:cabinet:")) {
    await answerCallbackQuerySafe(cq.id);
    const restId = Number(data.split(":")[2] || 0);
    await showPartnerCabinet({
      chatId,
      messageId,
      hasPhotoInOriginal,
      tgId: tgUser.id,
      user,
      publicOrigin,
      selectedRestaurantId: Number.isInteger(restId) && restId > 0 ? restId : undefined,
    });
    return { handled: true, action: "ptr_cabinet_switch" };
  }

  if (data.startsWith("ptr:loc:")) {
    const restId = Number(data.split(":")[2] || 0);
    if (!Number.isInteger(restId) || restId <= 0) {
      await answerCallbackQuerySafe(cq.id, "Noto'g'ri restoran", true);
      return { handled: true, action: "ptr_loc_invalid" };
    }
    const db = getDb();
    const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restId)).limit(1);
    const rest = rRows[0];
    if (!canTelegramUserAccessRestaurant(rest, tgUser.id, user)) {
      await answerCallbackQuerySafe(
        cq.id,
        "⛔ Bu Telegram hisobi ushbu restoran kabinetiga ulanmagan.",
        true
      );
      return { handled: true, action: "ptr_loc_denied" };
    }
    await answerCallbackQuerySafe(cq.id);
    await setBotState(tgUser.id, "partner_set_location", { restaurantId: rest.id });
    await sendTelegramMessage(
      chatId,
      `📍 <b>${escapeTelegramHtml(rest.name)}</b> do'koni joylashuvini xaritadan yuboring.\n\n` +
        `Pastdagi <b>"📍 Xarita orqali joylashuvni yuborish"</b> tugmasini bosing yoki Telegram skrepka (📎 &rarr; Location) orqali aniq nuqtani belgilab yuboring.`,
      {
        reply_markup: {
          keyboard: [
            [{ text: "📍 Xarita orqali joylashuvni yuborish", request_location: true }],
            [{ text: "⬅️ Bekor qilish" }],
          ],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      }
    );
    return { handled: true, action: "ptr_loc_prompt" };
  }

  if (data.startsWith("ptr:auth_link:")) {
    const restId = Number(data.split(":")[2] || 0);
    if (!Number.isInteger(restId) || restId <= 0) {
      await answerCallbackQuerySafe(cq.id, "Noto'g'ri restoran", true);
      return { handled: true, action: "ptr_auth_link_invalid" };
    }
    const db = getDb();
    const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restId)).limit(1);
    const rest = rRows[0];
    if (!canTelegramUserAccessRestaurant(rest, tgUser.id, user)) {
      await answerCallbackQuerySafe(
        cq.id,
        "⛔ Bu Telegram hisobi ushbu restoran kabinetiga ulanmagan.",
        true
      );
      return { handled: true, action: "ptr_auth_link_denied" };
    }
    await answerCallbackQuerySafe(cq.id, "🔑 Yangi parolsiz kirish havolasi yaratildi!");
    await sendPartnerAccessCardToTelegram({
      chatId,
      restaurant: rest,
      tgId: tgUser.id,
      publicOrigin,
    });
    return { handled: true, action: "ptr_auth_link_sent" };
  }

  // Bot Fast Product Creation Wizard callbacks
  if (data === "ptr:add_prod:start" || data.startsWith("ptr:add_prod:page:")) {
    await answerCallbackQuerySafe(cq.id);
    const page = data.startsWith("ptr:add_prod:page:") ? Number(data.split(":")[3] || 0) : 0;
    await clearBotState(tgUser.id);
    await showBotAddProductShopPicker({
      chatId,
      messageId,
      hasPhotoInOriginal,
      tgId: tgUser.id,
      user,
      page,
      publicOrigin,
    });
    return { handled: true, action: "ptr_add_prod_start" };
  }

  if (data === "ptr:add_prod:cancel") {
    await answerCallbackQuerySafe(cq.id, "Bekor qilindi");
    await clearBotState(tgUser.id);
    await showPartnerCabinet({
      chatId,
      tgId: tgUser.id,
      user,
      publicOrigin,
    });
    return { handled: true, action: "ptr_add_prod_cancel" };
  }

  if (data.startsWith("ptr:add_prod:rest:")) {
    const restId = Number(data.split(":")[3] || 0);
    await answerCallbackQuerySafe(cq.id);
    if (!Number.isInteger(restId) || restId <= 0) {
      await sendTelegramMessage(chatId, "⚠️ Noto'g'ri do'kon tanlandi.");
      return { handled: true, action: "ptr_add_prod_rest_invalid" };
    }
    await startBotAddProductForRestaurant({
      chatId,
      tgId: tgUser.id,
      user,
      restaurantId: restId,
    });
    return { handled: true, action: "ptr_add_prod_rest_selected" };
  }

  if (data === "ptr:add_prod:polish") {
    const state = await getBotState(tgUser.id);
    const draft = state.draftJson || {};
    if (!draft.imageUrl) {
      await answerCallbackQuerySafe(cq.id, "Avval asosiy rasm yuboring", true);
      return { handled: true, action: "ptr_add_prod_polish_no_img" };
    }
    await answerCallbackQuerySafe(cq.id, "✨ AI studiya fonini yasamoqda (5–15 sek)...");
    try {
      const polished = await polishProductPhotoStudio({
        imageUrl: draft.originalImageUrl || draft.imageUrl,
        productNameHint: draft.name || draft.rawCaption || null,
        userId: user.id,
      });
      const nextDraft = {
        ...draft,
        imageUrl: polished.imageUrl,
        originalImageUrl: draft.originalImageUrl || draft.imageUrl,
      };
      await setBotState(tgUser.id, "adm_add_prod_cover_confirm", nextDraft);
      await sendBotAddProductCoverPreview({
        chatId,
        draft: nextDraft,
        publicOrigin,
        statusNote: `AI Studio fon yaratildi (${polished.providerUsed})`,
      });
    } catch (err: any) {
      await sendTelegramMessage(
        chatId,
        `⚠️ <b>AI fonni yaxshilab bo'lmadi:</b> ${escapeTelegramHtml(err?.message || "Xatolik")}\n\nAsl rasm bilan davom etishingiz mumkin.`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: "➕ Qo'shimcha rasm", callback_data: "ptr:add_prod:gallery" },
                { text: "➡️ Narxga o'tish", callback_data: "ptr:add_prod:to_price" },
              ],
            ],
          },
        }
      );
    }
    return { handled: true, action: "ptr_add_prod_polished" };
  }

  if (data === "ptr:add_prod:gallery") {
    const state = await getBotState(tgUser.id);
    const draft = state.draftJson || {};
    if (!draft.imageUrl) {
      await answerCallbackQuerySafe(cq.id, "Avval asosiy rasm yuboring", true);
      return { handled: true, action: "ptr_add_prod_gallery_no_img" };
    }
    await answerCallbackQuerySafe(cq.id);
    await setBotState(tgUser.id, "adm_add_prod_gallery", draft);
    await sendTelegramMessage(
      chatId,
      `🖼 <b>Qo'shimcha rasmlar (ixtiyoriy, 0/8)</b>\n\nQo'shimcha rasmlarni yuboring (1 tadan yoki albom qilib). Tayyor bo'lgach pastdagi tugmani bosing:`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "✅ Rasmlar tayyor → Narxga o'tish", callback_data: "ptr:add_prod:to_price" }],
            [{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }],
          ],
        },
      }
    );
    return { handled: true, action: "ptr_add_prod_gallery_prompt" };
  }

  if (data === "ptr:add_prod:to_price") {
    const state = await getBotState(tgUser.id);
    const draft = state.draftJson || {};
    if (!draft.imageUrl) {
      await answerCallbackQuerySafe(cq.id, "Avval asosiy rasm yuboring", true);
      return { handled: true, action: "ptr_add_prod_to_price_no_img" };
    }
    await answerCallbackQuerySafe(cq.id, "🤖 Mahsulot tahlil qilinmoqda...");
    await promptBotAddProductPriceStep({ chatId, tgId: tgUser.id, draft });
    return { handled: true, action: "ptr_add_prod_to_price" };
  }

  if (data.startsWith("ptr:add_prod:use_price:")) {
    const priceVal = Number(data.split(":")[3] || 0);
    const state = await getBotState(tgUser.id);
    const draft = state.draftJson || {};
    if (!Number.isFinite(priceVal) || priceVal < 1000) {
      await answerCallbackQuerySafe(cq.id, "Noto'g'ri narx", true);
      return { handled: true, action: "ptr_add_prod_use_price_invalid" };
    }
    await answerCallbackQuerySafe(cq.id);
    await promptBotAddProductMarkupStep({
      chatId,
      tgId: tgUser.id,
      draft,
      partnerPrice: Math.round(priceVal),
    });
    return { handled: true, action: "ptr_add_prod_use_price" };
  }

  if (data.startsWith("ptr:add_prod:save:")) {
    const [, , , mTypeRaw, mValRaw] = data.split(":");
    const state = await getBotState(tgUser.id);
    const draft = state.draftJson || {};
    if (!draft.restaurantId || !draft.partnerPrice) {
      await answerCallbackQuerySafe(cq.id, "Sessiya eskirgan. Qaytadan boshlang.", true);
      return { handled: true, action: "ptr_add_prod_save_expired" };
    }
    const markupType = mTypeRaw === "fixed" ? "fixed" : mTypeRaw === "percent" ? "percent" : "none";
    const markupValue = Math.max(0, Math.round(Number(mValRaw || 0)));
    await answerCallbackQuerySafe(cq.id, "💾 Saqlanmoqda...");
    await finalizeBotAddProductSave({
      chatId,
      tgUser,
      user,
      draft,
      markupType,
      markupValue,
      publicOrigin,
    });
    return { handled: true, action: "ptr_add_prod_saved" };
  }

  if (data.startsWith("ptr:add_prod:edit_note:")) {
    const prodId = Number(data.split(":")[3] || 0);
    if (!Number.isInteger(prodId) || prodId <= 0) {
      await answerCallbackQuerySafe(cq.id, "Noto'g'ri mahsulot", true);
      return { handled: true, action: "ptr_add_prod_edit_invalid" };
    }
    await answerCallbackQuerySafe(cq.id);
    await setBotState(tgUser.id, "adm_add_prod_edit_note", { productId: prodId });
    await sendTelegramMessage(
      chatId,
      `✏️ <b>Mahsulot #${prodId} izohi yoki nomini tahrirlash:</b>\n\nYangi izoh yozing (yoki <code>Nom | Izoh</code> shaklida yuboring):`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }]],
        },
      }
    );
    return { handled: true, action: "ptr_add_prod_edit_note_prompt" };
  }

  if (data.startsWith("ptr:quotes:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 0);
    await showPartnerQuotesCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      tgId: tgUser.id,
      user,
      index: idx,
      publicOrigin,
    });
    return { handled: true, action: "ptr_quotes" };
  }

  if (data.startsWith("ptr:orders:")) {
    await answerCallbackQuerySafe(cq.id);
    const idx = Number(data.split(":")[2] || 0);
    await showPartnerOrdersCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      tgId: tgUser.id,
      user,
      index: idx,
      publicOrigin,
    });
    return { handled: true, action: "ptr_orders" };
  }

  if (data.startsWith("partner_quick_quote:")) {
    const [, cakeIdRaw, priceRaw] = data.split(":");
    const cakeId = Number(cakeIdRaw);
    const quotedPrice = Math.round(Number(priceRaw || 0));
    if (
      Number.isInteger(cakeId) &&
      cakeId > 0 &&
      Number.isFinite(quotedPrice) &&
      quotedPrice >= 50000 &&
      quotedPrice <= MAX_MONEY_UZS
    ) {
      await answerCallbackQuerySafe(cq.id, "Narx tasdiqlanmoqda...");
      await applyQuoteAndNotify({
        chatId,
        tgUser,
        cakeId,
        quotedPrice,
        prepTime: "2–3 soat",
        publicOrigin,
      });
    } else {
      await answerCallbackQuerySafe(cq.id, "Noto'g'ri narx", true);
    }
    return { handled: true, action: "partner_quick_quote" };
  }

  if (data.startsWith("quote_prompt:")) {
    await answerCallbackQuerySafe(cq.id);
    const cakeId = Number(data.split(":")[1]);
    if (Number.isInteger(cakeId) && cakeId > 0) {
      const db = getDb();
      const rows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
      if (rows.length > 0 && (await canTelegramUserQuoteCake(tgUser.id, rows[0]))) {
        await setBotState(tgUser.id, "partner_custom_quote", { cakeId });
        await sendTelegramMessage(
          chatId,
          `💬 <b>Ariza #${cakeId} uchun narx va vaqtni yozing:</b>\n\nMasalan: <code>320000 3 soat</code>\n<i>(Yoki <code>/narx ${cakeId} 320000 3 soat</code>)</i>`
        );
      } else {
        await sendTelegramMessage(chatId, "⛔ Sizda bu arizaga narx qo'yish huquqi yo'q.");
      }
    }
    return { handled: true, action: "quote_prompt" };
  }

  if (data.startsWith("quote_reject:")) {
    const cakeId = Number(data.split(":")[1]);
    if (Number.isInteger(cakeId) && cakeId > 0) {
      const db = getDb();
      const rows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
      if (rows.length > 0 && (await canTelegramUserQuoteCake(tgUser.id, rows[0]))) {
        await db
          .update(aiCakes)
          .set({ quoteStatus: "rejected", status: "rejected", ownerNote: "Restoran hozircha band." })
          .where(eq(aiCakes.id, cakeId));
        await logBotAudit(tgUser.firstName, "ai_cake_rejected", "ai_cakes", cakeId, "Telegram bot orqali rad etildi");
        await answerCallbackQuerySafe(cq.id, "❌ Ariza rad etildi");
        await sendTelegramMessage(chatId, `❌ Ariza #${cakeId} rad etildi.`);
      } else {
        await answerCallbackQuerySafe(cq.id, "⛔ Ruxsat yo'q", true);
      }
    }
    return { handled: true, action: "quote_reject" };
  }

  if (data.startsWith("partner_order_status:")) {
    const [, orderIdRaw, nextStatus] = data.split(":");
    const orderId = Number(orderIdRaw);
    if (!["preparing", "delivering", "completed"].includes(nextStatus)) {
      await answerCallbackQuerySafe(cq.id, "Noto'g'ri holat", true);
      return { handled: true, action: "partner_order_invalid" };
    }
    const db = getDb();
    const { isAdmin, owned } = await getPartnerRestaurantsForTgUser(tgUser.id, user.id);
    const ordRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!ordRows.length) {
      await answerCallbackQuerySafe(cq.id, "Buyurtma topilmadi", true);
      return { handled: true, action: "partner_order_missing" };
    }
    const ord = ordRows[0];
    const ownsOrderRest = Boolean(ord.restaurantId && owned.some((r) => r.id === ord.restaurantId));
    if (!isAdmin && !ownsOrderRest) {
      await answerCallbackQuerySafe(cq.id, "⛔ Ruxsat yo'q", true);
      return { handled: true, action: "partner_order_forbidden" };
    }

    await db
      .update(orders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(orders.id, orderId));

    await logBotAudit(
      tgUser.firstName,
      "partner_order_status_updated",
      "orders",
      orderId,
      `${ord.orderNumber} -> ${nextStatus}`
    );

    const custRows = await db.select().from(users).where(eq(users.id, ord.userId)).limit(1);
    if (custRows[0]?.telegramId) {
      await sendTelegramMessage(
        custRows[0].telegramId,
        `🔔 <b>Buyurtma ${escapeTelegramHtml(ord.orderNumber)} holati yangilandi:</b>\n\n${
          ORDER_STATUS_UZ[nextStatus] || nextStatus
        }`
      );
    }

    await answerCallbackQuerySafe(cq.id, `✅ Holat: ${ORDER_STATUS_UZ[nextStatus]}`);
    await showPartnerOrdersCard({
      chatId,
      messageId,
      hasPhotoInOriginal,
      tgId: tgUser.id,
      user,
      index: 0,
      publicOrigin,
    });
    return { handled: true, action: "partner_order_status" };
  }

  // Support Chat callbacks (Customer + Admin)
  if (data === "chat:exit") {
    await answerCallbackQuerySafe(cq.id, "Chatdan chiqildi");
    await clearBotState(tgUser.id);
    await sendMainHub({ chatId, user, publicOrigin });
    return { handled: true, action: "chat_exit" };
  }

  if (data.startsWith("admin_reply:")) {
    if (!(await isTelegramUserAdmin(tgUser.id))) {
      await answerCallbackQuerySafe(cq.id, "⛔ Faqat adminlar uchun", true);
      return { handled: true, action: "admin_reply_forbidden" };
    }
    const threadId = Number(data.split(":")[1]);
    await setBotState(tgUser.id, "admin_reply_chat", { threadId });
    await answerCallbackQuerySafe(cq.id);
    await sendTelegramMessage(
      chatId,
      `✍️ <b>Suhbat #CHAT-${threadId} uchun javobingizni yozing</b> (yoki rasm yuboring). Mijozga va Admin CRM ga darhol yetkaziladi.`
    );
    return { handled: true, action: "admin_reply_prompt" };
  }

  if (data.startsWith("admin_close:")) {
    if (!(await isTelegramUserAdmin(tgUser.id))) {
      await answerCallbackQuerySafe(cq.id, "⛔ Faqat adminlar uchun", true);
      return { handled: true, action: "admin_close_forbidden" };
    }
    const threadId = Number(data.split(":")[1]);
    const db = getDb();
    const updated = await db
      .update(supportThreads)
      .set({ status: "closed", unreadAdminCount: 0, updatedAt: new Date() })
      .where(eq(supportThreads.id, threadId))
      .returning();

    if (updated[0]?.telegramId) {
      await sendTelegramMessage(
        updated[0].telegramId,
        "✅ Murojaatingiz operator tomonidan yakunlandi. Yangi savol bo'lsa /chat yuboring."
      );
    }
    await answerCallbackQuerySafe(cq.id, "Suhbat yopildi");
    await sendTelegramMessage(chatId, `✅ Suhbat #CHAT-${threadId} yopildi.`);
    return { handled: true, action: "admin_close" };
  }

  // Email Admin Callbacks (Mail Workspace <-> Telegram)
  if (data.startsWith("mail_reply:")) {
    if (!(await isTelegramUserAdmin(tgUser.id))) {
      await answerCallbackQuerySafe(cq.id, "⛔ Faqat adminlar uchun", true);
      return { handled: true, action: "mail_reply_forbidden" };
    }
    const mailId = Number(data.split(":")[1]);
    if (!Number.isInteger(mailId) || mailId <= 0) {
      await answerCallbackQuerySafe(cq.id, "Noto'g'ri xabar ID", true);
      return { handled: true, action: "mail_reply_invalid" };
    }
    const db = getDb();
    const [msgRows, aliases] = await Promise.all([
      db.select().from(mailMessages).where(eq(mailMessages.id, mailId)).limit(1),
      db.select().from(mailSenderAliases).where(eq(mailSenderAliases.isActive, true)).limit(20),
    ]);
    const orig = msgRows[0];
    if (!orig) {
      await answerCallbackQuerySafe(cq.id, "Email topilmadi", true);
      return { handled: true, action: "mail_reply_not_found" };
    }
    const recips = [...(orig.toEmails || []), ...(orig.ccEmails || [])].map((e) => e.toLowerCase());
    const matchedAlias =
      aliases.find((a) => recips.includes(a.email.toLowerCase())) ||
      aliases.find((a) => a.isDefault) ||
      aliases[0];
    const sendFromEmail = matchedAlias?.email || "hello@sweetmarket.uz";
    const toTarget = orig.replyToEmails?.[0] || orig.fromEmail;

    await setBotState(tgUser.id, "admin_reply_mail", { messageId: mailId });
    await answerCallbackQuerySafe(cq.id);
    await sendTelegramMessage(
      chatId,
      `✍️ <b>Email #MAIL-${mailId} ga javob yozing</b>\n` +
        `📤 <b>Qaysi pochtadan:</b> <code>${escapeTelegramHtml(sendFromEmail)}</code>\n` +
        `📥 <b>Kimga:</b> <code>${escapeTelegramHtml(toTarget)}</code>\n` +
        `📌 <b>Mavzu:</b> ${escapeTelegramHtml(orig.subject)}\n\n` +
        `<i>Javob matnini yuboring (bekor qilish uchun /cancel yozing).</i>`
    );
    return { handled: true, action: "mail_reply_prompt" };
  }

  if (data.startsWith("mail_read:")) {
    if (!(await isTelegramUserAdmin(tgUser.id))) {
      await answerCallbackQuerySafe(cq.id, "⛔ Faqat adminlar uchun", true);
      return { handled: true, action: "mail_read_forbidden" };
    }
    const mailId = Number(data.split(":")[1]);
    if (Number.isInteger(mailId) && mailId > 0) {
      const db = getDb();
      await db
        .update(mailMessages)
        .set({ isRead: true, updatedAt: new Date() })
        .where(eq(mailMessages.id, mailId));
    }
    await answerCallbackQuerySafe(cq.id, "✅ O'qildi deb belgilandi");
    return { handled: true, action: "mail_read" };
  }

  if (data.startsWith("mail_star:")) {
    if (!(await isTelegramUserAdmin(tgUser.id))) {
      await answerCallbackQuerySafe(cq.id, "⛔ Faqat adminlar uchun", true);
      return { handled: true, action: "mail_star_forbidden" };
    }
    const mailId = Number(data.split(":")[1]);
    if (Number.isInteger(mailId) && mailId > 0) {
      const db = getDb();
      const rows = await db
        .select({ isStarred: mailMessages.isStarred })
        .from(mailMessages)
        .where(eq(mailMessages.id, mailId))
        .limit(1);
      const nextStar = !(rows[0]?.isStarred);
      await db
        .update(mailMessages)
        .set({ isStarred: nextStar, updatedAt: new Date() })
        .where(eq(mailMessages.id, mailId));
      await answerCallbackQuerySafe(cq.id, nextStar ? "⭐ Yulduzcha qo'shildi" : "Yulduzcha olib tashlandi");
      return { handled: true, action: "mail_star" };
    }
    await answerCallbackQuerySafe(cq.id);
    return { handled: true, action: "mail_star_noop" };
  }

  return { handled: false };
}

export async function handleConversationalStateOrCommand(params: {
  chatId: string | number;
  message: any;
  user: any;
  tgUser: TgFromUser;
  text: string;
  publicOrigin: string | null;
}): Promise<{ handled: boolean; action?: string }> {
  const { chatId, message, user, tgUser, text, publicOrigin } = params;

  // 1. Admin replying directly in Telegram via native swipe-reply to a relayed message or email notification
  if (message.reply_to_message && (await isTelegramUserAdmin(tgUser.id))) {
    const replyTarget = message.reply_to_message;
    const replyBody = String(replyTarget.text || replyTarget.caption || "");

    // 1A. Email swipe-reply (#MAIL-<id>)
    const mailMatch = /#MAIL-(\d+)/.exec(replyBody);
    if (mailMatch) {
      const mailId = Number(mailMatch[1]);
      const replyText = text || (typeof message.caption === "string" ? message.caption.trim() : "");
      if (mailId > 0 && replyText) {
        const res = await deliverAdminMailReplyFromTelegram({
          messageId: mailId,
          replyText,
          adminLabel: tgUser.firstName || tgUser.username || tgUser.id,
        });
        if (res.ok) {
          await sendTelegramMessage(
            chatId,
            `✅ <b>Email javob yuborildi!</b>\n` +
              `📤 <b>Kimdan:</b> <code>${escapeTelegramHtml(res.fromEmail)}</code>\n` +
              `📥 <b>Kimga:</b> <code>${escapeTelegramHtml(res.toEmail)}</code>\n` +
              `📌 <b>Mavzu:</b> ${escapeTelegramHtml(res.subject)}`
          );
        } else {
          await sendTelegramMessage(chatId, `⚠️ Email javob yuborilmadi: ${escapeTelegramHtml(res.error)}`);
        }
        return { handled: true, action: "admin_mail_swipe_reply" };
      }
    }

    const idMatch = /#CHAT-(\d+)/.exec(replyBody);
    let threadId = idMatch ? Number(idMatch[1]) : 0;

    if (!threadId && replyTarget.message_id) {
      const db = getDb();
      const recentMsgs = await db
        .select()
        .from(supportMessages)
        .where(eq(supportMessages.senderType, "customer"))
        .orderBy(desc(supportMessages.createdAt))
        .limit(40);
      const found = recentMsgs.find(
        (m) =>
          Array.isArray(m.adminRelayMessageIdsJson) &&
          m.adminRelayMessageIdsJson.some(
            (r) => r.adminChatId === tgUser.id && Number(r.messageId) === Number(replyTarget.message_id)
          )
      );
      if (found) threadId = found.threadId;
    }

    if (threadId > 0) {
      let photoUrl: string | null = null;
      let tgFileId: string | null = null;
      if (Array.isArray(message.photo) && message.photo.length > 0) {
        tgFileId = String(message.photo[message.photo.length - 1].file_id || "");
        photoUrl = await downloadAndPersistTelegramPhoto(tgFileId);
      }
      const replyText = text || (typeof message.caption === "string" ? message.caption.trim() : "");
      await deliverAdminChatReplyToCustomer({
        threadId,
        adminName: tgUser.firstName || "Operator",
        text: replyText || null,
        photoUrl,
        telegramFileId: tgFileId,
        publicOrigin,
      });
      await sendTelegramMessage(
        chatId,
        `✅ Javob mijozga (#CHAT-${threadId}) va Admin CRM ga yuborildi.`
      );
      return { handled: true, action: "admin_swipe_reply" };
    }
  }

  // 2. Slash commands (always reset temporary non-chat states cleanly)
  if (text.startsWith("/")) {
    const cmd = text.split(/\s+/)[0].toLowerCase().split("@")[0];

    if (cmd === "/menu") {
      await clearBotState(tgUser.id);
      await showCategoriesMenu({ chatId, publicOrigin });
      return { handled: true, action: "cmd_menu" };
    }
    if (cmd === "/cart") {
      await clearBotState(tgUser.id);
      await showCartCard({ chatId, user, focusIdx: 0, publicOrigin });
      return { handled: true, action: "cmd_cart" };
    }
    if (cmd === "/ai_tort") {
      await clearBotState(tgUser.id);
      await showAiCakeHub({ chatId, userId: user.id, publicOrigin });
      return { handled: true, action: "cmd_ai_tort" };
    }
    if (cmd === "/orders") {
      await clearBotState(tgUser.id);
      await showOrdersCard({ chatId, userId: user.id, index: 0, publicOrigin });
      return { handled: true, action: "cmd_orders" };
    }
    if (cmd === "/manzil" || cmd === "/address" || cmd === "/lokatsiya") {
      await clearBotState(tgUser.id);
      await showCustomerAddressCard({ chatId, user, publicOrigin });
      return { handled: true, action: "cmd_manzil" };
    }
    if (cmd === "/chat") {
      await enterCustomerLiveChat(chatId, user, tgUser.id);
      return { handled: true, action: "cmd_chat" };
    }
    if (cmd === "/partner") {
      await clearBotState(tgUser.id);
      await showPartnerCabinet({ chatId, tgId: tgUser.id, user, publicOrigin });
      return { handled: true, action: "cmd_partner" };
    }
    if (cmd === "/add_product" || cmd === "/mahsulot") {
      await clearBotState(tgUser.id);
      await showBotAddProductShopPicker({
        chatId,
        tgId: tgUser.id,
        user,
        page: 0,
        publicOrigin,
      });
      return { handled: true, action: "cmd_add_product" };
    }
    if (cmd === "/narx") {
      const parts = text.replace(/^\/narx(@\S+)?\s*/i, "").trim().split(/\s+/);
      const cakeId = Number(parts[0]);
      const priceRaw = Number((parts[1] || "").replace(/[^\d]/g, ""));
      const prepTime = parts.slice(2).join(" ").trim().slice(0, 60) || "2–3 soat";
      if (
        !Number.isInteger(cakeId) ||
        cakeId <= 0 ||
        !Number.isFinite(priceRaw) ||
        priceRaw < 50000 ||
        priceRaw > 50000000
      ) {
        await sendTelegramMessage(
          chatId,
          "⚠️ Noto'g'ri format. Namuna:\n<code>/narx 12 320000 3 soat</code>"
        );
        return { handled: true, action: "narx_invalid" };
      }
      await applyQuoteAndNotify({
        chatId,
        tgUser,
        cakeId,
        quotedPrice: Math.round(priceRaw),
        prepTime,
        publicOrigin,
      });
      return { handled: true, action: "narx_quoted" };
    }
    if (cmd === "/mail" || cmd === "/pochta") {
      await clearBotState(tgUser.id);
      if (!(await isTelegramUserAdmin(tgUser.id))) {
        await sendTelegramMessage(chatId, "⛔ Bu bo‘lim faqat adminlar uchun.");
        return { handled: true, action: "cmd_mail_forbidden" };
      }
      const db = getDb();
      const recent = await db
        .select()
        .from(mailMessages)
        .where(eq(mailMessages.direction, "inbound"))
        .orderBy(desc(mailMessages.createdAt))
        .limit(5);
      if (!recent.length) {
        await sendTelegramMessage(
          chatId,
          "📭 Hozircha kiruvchi email xabarlari yo‘q.\n🌐 Mail Workspace: https://www.sweetmarket.uz/admin/mail"
        );
        return { handled: true, action: "cmd_mail_empty" };
      }
      const lines = recent.map(
        (m, i) =>
          `${i + 1}. ${m.isRead ? "📖" : "🆕"} <b>[#MAIL-${m.id}]</b> ${escapeTelegramHtml(m.fromEmail)} → <code>${escapeTelegramHtml((m.toEmails || [])[0] || "")}</code>\n   📌 ${escapeTelegramHtml(m.subject)}${m.snippet ? `\n   <i>${escapeTelegramHtml(m.snippet.slice(0, 90))}</i>` : ""}`
      );
      await sendTelegramMessage(
        chatId,
        `📬 <b>Oxirgi kiruvchi email xabarlar:</b>\n\n${lines.join("\n\n")}`,
        {
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              ...recent.map((m) => [
                {
                  text: `✍️ Javob #MAIL-${m.id} (${(m.toEmails?.[0] || "mail").split("@")[0]})`,
                  callback_data: `mail_reply:${m.id}`,
                },
              ]),
              [{ text: "🌐 To‘liq Mail Sahifasini Ochish", url: "https://www.sweetmarket.uz/admin/mail" }],
            ],
          },
        }
      );
      return { handled: true, action: "cmd_mail_list" };
    }
    if (cmd === "/cancel") {
      await clearBotState(tgUser.id);
      await sendTelegramMessage(chatId, "✅ Amal bekor qilindi.");
      return { handled: true, action: "cmd_cancel" };
    }
  }

  // 3. Shared Telegram Location (during checkout)
  const state = await getBotState(tgUser.id);

  if (text === "⬅️ Bekor qilish") {
    await clearBotState(tgUser.id);
    await sendTelegramMessage(chatId, "Amal bekor qilindi.", {
      reply_markup: { remove_keyboard: true },
    });
    await sendMainHub({ chatId, user, publicOrigin });
    return { handled: true, action: "reply_cancel" };
  }

  if (message.location && state.mode === "partner_set_location") {
    const restId = Number(state.draftJson?.restaurantId || 0);
    const lat = Number(message.location.latitude);
    const lon = Number(message.location.longitude);
    if (
      restId > 0 &&
      Number.isFinite(lat) &&
      lat >= -90 &&
      lat <= 90 &&
      Number.isFinite(lon) &&
      lon >= -180 &&
      lon <= 180
    ) {
      const db = getDb();
      const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restId)).limit(1);
      const rest = rRows[0];
      if (!canTelegramUserAccessRestaurant(rest, tgUser.id, user)) {
        await clearBotState(tgUser.id);
        await sendTelegramMessage(chatId, "⛔ Sizda ushbu do'kon manzilini yangilash huquqi yo'q.", {
          reply_markup: { remove_keyboard: true },
        });
        return { handled: true, action: "ptr_loc_denied_msg" };
      }

      const now = new Date();
      await db
        .update(restaurants)
        .set({
          latitude: lat,
          longitude: lon,
          locationUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(restaurants.id, rest.id));

      await logBotAudit(
        tgUser.firstName,
        "partner_location_updated_telegram",
        "restaurants",
        rest.id,
        `Lat=${lat.toFixed(6)}, Lng=${lon.toFixed(6)}`
      );

      await setBotState(tgUser.id, "partner_set_location_note", { restaurantId: rest.id });
      await sendTelegramMessage(
        chatId,
        `✅ <b>${escapeTelegramHtml(rest.name)}</b> xarita nuqtasi saqlandi! (${lat.toFixed(5)}, ${lon.toFixed(5)})\n\n` +
          `📝 Endi mijozlar va kuryerlar uchun <b>manzil izohini</b> yozing (masalan: <i>"Chilonzor 5-kvartal, 12-uy, oq bino, 1-qavat kirish"</i>):`,
        {
          reply_markup: {
            keyboard: [[{ text: "⏭ O'tkazib yuborish" }], [{ text: "⬅️ Bekor qilish" }]],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        }
      );
      return { handled: true, action: "ptr_location_saved" };
    }
  }

  if (state.mode === "partner_set_location_note" && text) {
    const restId = Number(state.draftJson?.restaurantId || 0);
    await clearBotState(tgUser.id);
    if (text === "⏭ O'tkazib yuborish") {
      await sendTelegramMessage(chatId, "✅ Xarita nuqtasi saqlandi.", {
        reply_markup: { remove_keyboard: true },
      });
      await showPartnerCabinet({
        chatId,
        tgId: tgUser.id,
        user,
        publicOrigin,
        selectedRestaurantId: restId > 0 ? restId : undefined,
      });
      return { handled: true, action: "ptr_location_note_skipped" };
    }
    if (restId > 0) {
      const db = getDb();
      const rRows = await db.select().from(restaurants).where(eq(restaurants.id, restId)).limit(1);
      const rest = rRows[0];
      if (canTelegramUserAccessRestaurant(rest, tgUser.id, user)) {
        const cleanNote = text.trim().slice(0, 240);
        await db
          .update(restaurants)
          .set({ pickupAddressNote: cleanNote, updatedAt: new Date() })
          .where(eq(restaurants.id, rest.id));
        await logBotAudit(
          tgUser.firstName,
          "partner_location_note_updated_telegram",
          "restaurants",
          rest.id,
          cleanNote
        );
        await sendTelegramMessage(
          chatId,
          `✅ Manzil izohi saqlandi: <i>${escapeTelegramHtml(cleanNote)}</i>`,
          { reply_markup: { remove_keyboard: true } }
        );
        await showPartnerCabinet({
          chatId,
          tgId: tgUser.id,
          user,
          publicOrigin,
          selectedRestaurantId: rest.id,
        });
        return { handled: true, action: "ptr_location_note_saved" };
      }
    }
  }

  if (message.location) {
    const lat = Number(message.location.latitude);
    const lon = Number(message.location.longitude);
    if (!isValidLatLng(lat, lon)) {
      await sendTelegramMessage(chatId, "⚠️ Yuborilgan lokatsiya koordinatalari noto'g'ri, qayta urinib ko'ring.");
      return { handled: true, action: "location_invalid" };
    }

    if (state.mode === "live_chat") {
      await handleCustomerLiveChatMessage({ chatId, message, user, tgUser, text });
      return { handled: true, action: "live_chat_location" };
    }

    if (state.mode === "checkout_address") {
      const geo = await reverseGeocodeUzbekCoords(lat, lon);
      const db = getDb();
      const now = new Date();
      await db
        .update(users)
        .set({
          address: geo.formattedAddress,
          latitude: lat,
          longitude: lon,
          locationUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, user.id));
      user.address = geo.formattedAddress;
      user.latitude = lat;
      user.longitude = lon;

      const draft = {
        ...state.draftJson,
        address: geo.formattedAddress,
        deliveryLatitude: lat,
        deliveryLongitude: lon,
      };
      await sendTelegramMessage(
        chatId,
        `📍 <b>Lokatsiya aniqlandi va saqlandi!</b>\n🏠 <i>${escapeTelegramHtml(geo.formattedAddress)}</i>\n🗺 <a href="${buildGoogleMapsUrl(lat, lon)}">Google Maps</a> · <a href="${buildYandexMapsUrl(lat, lon)}">Yandex Maps</a>`,
        { reply_markup: { remove_keyboard: true } }
      );
      await showCheckoutSpeedStep(chatId, user, tgUser.id, draft);
      return { handled: true, action: "co_location" };
    }

    // Any other state (idle, customer_set_location, etc.): update user profile + offer active order sync
    const applyOrderId =
      state.mode === "customer_set_location" && state.draftJson?.applyToOrderId
        ? Number(state.draftJson.applyToOrderId)
        : null;
    await applyCustomerLocationEverywhere({
      chatId,
      lat,
      lon,
      user,
      tgUser,
      applyToOrderId: applyOrderId,
      publicOrigin,
    });
    return { handled: true, action: "customer_location_saved" };
  }

  // 4. Active conversational modes
  if (state.mode === "admin_reply_chat" && (await isTelegramUserAdmin(tgUser.id))) {
    const threadId = Number(state.draftJson?.threadId || 0);
    if (threadId > 0) {
      let photoUrl: string | null = null;
      let tgFileId: string | null = null;
      if (Array.isArray(message.photo) && message.photo.length > 0) {
        tgFileId = String(message.photo[message.photo.length - 1].file_id || "");
        photoUrl = await downloadAndPersistTelegramPhoto(tgFileId);
      }
      const replyText = text || (typeof message.caption === "string" ? message.caption.trim() : "");
      if (replyText || photoUrl) {
        await deliverAdminChatReplyToCustomer({
          threadId,
          adminName: tgUser.firstName || "Operator",
          text: replyText || null,
          photoUrl,
          telegramFileId: tgFileId,
          publicOrigin,
        });
        await clearBotState(tgUser.id);
        await sendTelegramMessage(
          chatId,
          `✅ Javob mijozga (#CHAT-${threadId}) va Admin CRM ga yuborildi.`
        );
        return { handled: true, action: "admin_mode_reply" };
      }
    }
  }

  if (state.mode === "admin_reply_mail" && (await isTelegramUserAdmin(tgUser.id))) {
    const mailId = Number(state.draftJson?.messageId || 0);
    const replyText = text || (typeof message.caption === "string" ? message.caption.trim() : "");
    if (mailId > 0 && replyText) {
      const res = await deliverAdminMailReplyFromTelegram({
        messageId: mailId,
        replyText,
        adminLabel: tgUser.firstName || tgUser.username || tgUser.id,
      });
      await clearBotState(tgUser.id);
      if (res.ok) {
        await sendTelegramMessage(
          chatId,
          `✅ <b>Email javob yuborildi!</b>\n` +
            `📤 <b>Kimdan:</b> <code>${escapeTelegramHtml(res.fromEmail)}</code>\n` +
            `📥 <b>Kimga:</b> <code>${escapeTelegramHtml(res.toEmail)}</code>\n` +
            `📌 <b>Mavzu:</b> ${escapeTelegramHtml(res.subject)}`
        );
      } else {
        await sendTelegramMessage(chatId, `⚠️ Email javob yuborilmadi: ${escapeTelegramHtml(res.error)}`);
      }
      return { handled: true, action: "admin_mode_mail_reply" };
    }
  }

  if (state.mode === "partner_custom_quote") {
    const cakeId = Number(state.draftJson?.cakeId || 0);
    const tokens = text.trim().split(/\s+/);
    const priceRaw = Number((tokens[0] || "").replace(/[^\d]/g, ""));
    const prepTime = tokens.slice(1).join(" ").trim().slice(0, 60) || "2–3 soat";
    if (cakeId > 0 && Number.isFinite(priceRaw) && priceRaw >= 50000 && priceRaw <= 50000000) {
      await clearBotState(tgUser.id);
      await applyQuoteAndNotify({
        chatId,
        tgUser,
        cakeId,
        quotedPrice: Math.round(priceRaw),
        prepTime,
        publicOrigin,
      });
      return { handled: true, action: "partner_custom_quote" };
    }
    await sendTelegramMessage(
      chatId,
      "⚠️ Narx kamida 50,000 so'm bo'lishi kerak. Namuna: <code>320000 3 soat</code>"
    );
    return { handled: true, action: "partner_custom_quote_retry" };
  }

  if (state.mode === "checkout_phone" && text) {
    const cleanPhone = text.trim().slice(0, 32);
    if (cleanPhone.replace(/[^\d]/g, "").length >= 9) {
      if (!user.phone) {
        const db = getDb();
        await db
          .update(users)
          .set({ phone: cleanPhone, updatedAt: new Date() })
          .where(eq(users.id, user.id));
        user.phone = cleanPhone;
      }
      await sendTelegramMessage(chatId, `✅ Yetkazib berish raqami: <b>${escapeTelegramHtml(cleanPhone)}</b>`, {
        reply_markup: { remove_keyboard: true },
      });
      await showCheckoutAddressStep(chatId, user, tgUser.id, cleanPhone);
      return { handled: true, action: "co_phone_text" };
    }
    await sendTelegramMessage(chatId, "Iltimos, ishlab turgan to'g'ri telefon raqam kiriting (kamida 9 ta raqam, masalan: +998901234567).");
    return { handled: true, action: "co_phone_invalid" };
  }

  if (state.mode === "customer_set_address_note" && text) {
    await clearBotState(tgUser.id);
    if (text === "⏭ O'tkazib yuborish") {
      await showCustomerAddressCard({ chatId, user, publicOrigin });
      return { handled: true, action: "customer_note_skipped" };
    }
    const cleanNote = text.trim().slice(0, 90);
    const lat = Number(state.draftJson?.latitude || user.latitude || 0);
    const lon = Number(state.draftJson?.longitude || user.longitude || 0);
    const baseRaw = String(state.draftJson?.baseAddress || user.address || "")
      .replace(/\s*\[-?\d{1,3}\.\d+,\s*-?\d{1,3}\.\d+\]\s*$/, "")
      .trim();
    const coordSuffix = isValidLatLng(lat, lon)
      ? ` [${lat.toFixed(5)}, ${lon.toFixed(5)}]`
      : "";
    const combinedAddr = `${baseRaw}, ${cleanNote}${coordSuffix}`.slice(0, 200);
    const db = getDb();
    await db
      .update(users)
      .set({ address: combinedAddr, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    user.address = combinedAddr;
    await sendTelegramMessage(
      chatId,
      `✅ <b>Manzil to'ldirildi:</b>\n📍 <i>${escapeTelegramHtml(combinedAddr)}</i>`,
      {
        reply_markup: { remove_keyboard: true },
      }
    );
    await showCustomerAddressCard({ chatId, user, publicOrigin });
    return { handled: true, action: "customer_note_saved" };
  }

  if (state.mode === "customer_set_address_text" && text) {
    const cleanAddr = text.trim().slice(0, 200);
    const extracted = extractCoordsFromAddress(cleanAddr);
    const db = getDb();
    await db
      .update(users)
      .set({
        address: cleanAddr,
        latitude: extracted?.latitude ?? null,
        longitude: extracted?.longitude ?? null,
        locationUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
    user.address = cleanAddr;
    user.latitude = extracted?.latitude ?? null;
    user.longitude = extracted?.longitude ?? null;
    await clearBotState(tgUser.id);
    await sendTelegramMessage(
      chatId,
      `✅ Manzil yangilandi: <i>${escapeTelegramHtml(cleanAddr)}</i>`,
      { reply_markup: { remove_keyboard: true } }
    );
    await showCustomerAddressCard({ chatId, user, publicOrigin });
    return { handled: true, action: "customer_address_text_saved" };
  }

  if (state.mode === "checkout_address" && text) {
    const addr = text.trim().slice(0, 200);
    const extracted = extractCoordsFromAddress(addr);
    const db = getDb();
    await db
      .update(users)
      .set({
        address: addr,
        latitude: extracted?.latitude ?? null,
        longitude: extracted?.longitude ?? null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
    user.address = addr;
    const draft = {
      ...state.draftJson,
      address: addr,
      deliveryLatitude: extracted?.latitude ?? null,
      deliveryLongitude: extracted?.longitude ?? null,
    };
    await sendTelegramMessage(chatId, `📍 Manzil saqlandi: <i>${escapeTelegramHtml(addr)}</i>`, {
      reply_markup: { remove_keyboard: true },
    });
    await showCheckoutSpeedStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_address_text" };
  }

  if (state.mode === "checkout_schedule" && text) {
    const raw = text.trim().slice(0, 80);
    const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(raw);
    const draft = {
      ...state.draftJson,
      deliverySpeed: "scheduled",
      scheduledDate: dateMatch ? dateMatch[1] : null,
      scheduledTimeSlot: dateMatch ? raw.replace(dateMatch[1], "").trim() || null : null,
      scheduledDeliveryAt: raw,
    };
    await showCheckoutPerksStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_schedule_text" };
  }

  if (state.mode === "checkout_promo" && text) {
    const db = getDb();
    const cartRows = await db.select().from(cartItems).where(eq(cartItems.userId, user.id));
    const subtotal = cartRows.reduce((s, r) => s + Number(r.unitPrice) * Number(r.quantity), 0);
    const check = await validatePromoPreview({
      code: text,
      userId: user.id,
      subtotalAmount: subtotal,
    });
    if (!check.valid) {
      await sendTelegramMessage(chatId, `⚠️ ${escapeTelegramHtml(check.error)}`, {
        reply_markup: {
          inline_keyboard: [[{ text: "➡️ Promokodsiz davom etish", callback_data: "co:payment" }]],
        },
      });
      return { handled: true, action: "co_promo_invalid" };
    }
    const draft = { ...state.draftJson, promoCode: check.promo.code };
    await sendTelegramMessage(
      chatId,
      `✅ Promokod <b>${escapeTelegramHtml(check.promo.code)}</b> qo'llandi (-${check.discount.toLocaleString()} so'm)!`
    );
    await showCheckoutPerksStep(chatId, user, tgUser.id, draft);
    return { handled: true, action: "co_promo_applied" };
  }

  if (state.mode === "ai_cake_prompt" && text) {
    const draft = { ...state.draftJson, customPrompt: text.slice(0, 280) };
    await generateBotAiCake({ chatId, tgId: tgUser.id, user, draft, publicOrigin });
    return { handled: true, action: "ai_prompt_generated" };
  }

  // 5. Guided Bot Fast Product Creation Wizard states
  if (state.mode === "adm_add_prod_cover" || state.mode === "adm_add_prod_cover_confirm") {
    const fileId = extractTelegramPhotoFileId(message);
    if (fileId) {
      const persistedUrl = await downloadAndPersistTelegramPhoto(fileId, "product");
      if (!persistedUrl) {
        await sendTelegramMessage(chatId, "⚠️ Rasmni yuklab bo'lmadi, qayta urinib ko'ring.");
        return { handled: true, action: "adm_add_prod_cover_err" };
      }
      const caption = typeof message.caption === "string" ? message.caption.trim() : "";
      const parsed = parseUzbekProductCaption(caption);
      const nextDraft = {
        ...state.draftJson,
        imageUrl: persistedUrl,
        originalImageUrl: persistedUrl,
        rawCaption: caption,
        name: parsed.name || state.draftJson?.name || "",
        captionPrice: parsed.partnerPrice ?? state.draftJson?.captionPrice ?? null,
        weight: parsed.weight || "1.0 kg",
        category: parsed.category || "Tortlar",
        notes: parsed.notes || "",
        aiAnalyzed: false,
      };
      await setBotState(tgUser.id, "adm_add_prod_cover_confirm", nextDraft);
      await sendBotAddProductCoverPreview({ chatId, draft: nextDraft, publicOrigin });
      return { handled: true, action: "adm_add_prod_cover_saved" };
    }
    await sendTelegramMessage(
      chatId,
      "📸 Iltimos, mahsulotning <b>asosiy rasmini</b> yuboring (foto yoki rasm-fayl).",
      {
        reply_markup: {
          inline_keyboard: [[{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }]],
        },
      }
    );
    return { handled: true, action: "adm_add_prod_cover_need_photo" };
  }

  if (state.mode === "adm_add_prod_gallery") {
    const fileId = extractTelegramPhotoFileId(message);
    if (fileId) {
      const draft = state.draftJson || {};
      const existing: string[] = Array.isArray(draft.galleryImages) ? draft.galleryImages : [];
      if (existing.length >= 8) {
        await sendTelegramMessage(
          chatId,
          "ℹ️ Maksimal 8 ta qo'shimcha rasm yuklandi. Endi narx bosqichiga o'ting:",
          {
            reply_markup: {
              inline_keyboard: [
                [{ text: "➡️ Keyingi: Narxga o'tish", callback_data: "ptr:add_prod:to_price" }],
              ],
            },
          }
        );
        return { handled: true, action: "adm_add_prod_gallery_full" };
      }
      const persistedUrl = await downloadAndPersistTelegramPhoto(fileId, "product");
      if (persistedUrl && !existing.includes(persistedUrl)) {
        const nextGallery = [...existing, persistedUrl];
        await setBotState(tgUser.id, "adm_add_prod_gallery", {
          ...draft,
          galleryImages: nextGallery,
        });
        await sendTelegramMessage(
          chatId,
          `✅ Qo'shimcha rasm saqlandi (<b>${nextGallery.length}/8</b>). Yana rasm yuboring yoki keyingi bosqichga o'ting:`,
          {
            reply_markup: {
              inline_keyboard: [
                [{ text: "✅ Rasmlar tayyor → Narxga o'tish", callback_data: "ptr:add_prod:to_price" }],
                [{ text: "❌ Bekor qilish", callback_data: "ptr:add_prod:cancel" }],
              ],
            },
          }
        );
      }
      return { handled: true, action: "adm_add_prod_gallery_added" };
    }
    if (text) {
      await sendTelegramMessage(chatId, "🖼 Qo'shimcha rasm yuboring yoki tugmani bosing:", {
        reply_markup: {
          inline_keyboard: [
            [{ text: "✅ Rasmlar tayyor → Narxga o'tish", callback_data: "ptr:add_prod:to_price" }],
          ],
        },
      });
      return { handled: true, action: "adm_add_prod_gallery_hint" };
    }
  }

  if (state.mode === "adm_add_prod_price" && text) {
    const draft = { ...(state.draftJson || {}) };
    let nextPrice: number | null = null;
    if (text.includes("|")) {
      const parts = text.split("|").map((s) => s.trim());
      nextPrice = parseUzbekExplicitPrice(parts[0] || "");
      if (parts[1]) draft.name = parts[1].slice(0, 120);
      if (parts[2]) draft.weight = parts[2].slice(0, 40);
    } else {
      const parsedCap = parseUzbekProductCaption(text);
      nextPrice = parsedCap.partnerPrice ?? parseUzbekExplicitPrice(text);
      if (parsedCap.name && parsedCap.name.length >= 3) {
        draft.name = parsedCap.name;
      }
      if (parsedCap.weight && parsedCap.weight !== "1.0 kg") {
        draft.weight = parsedCap.weight;
      }
      if (parsedCap.notes) {
        draft.notes = parsedCap.notes;
      }
    }

    if (!nextPrice || nextPrice < 1000 || nextPrice > MAX_MONEY_UZS) {
      await sendTelegramMessage(
        chatId,
        "⚠️ Narxni tushunib bo'lmadi. Namuna: <code>115 ming</code>, <code>150000</code> yoki <code>115 ming | Malina tort | 19 sm</code>"
      );
      return { handled: true, action: "adm_add_prod_price_retry" };
    }

    await promptBotAddProductMarkupStep({
      chatId,
      tgId: tgUser.id,
      draft,
      partnerPrice: nextPrice,
    });
    return { handled: true, action: "adm_add_prod_price_ok" };
  }

  if (state.mode === "adm_add_prod_markup" && text) {
    const cleaned = text.trim().toLowerCase();
    let markupType: "none" | "percent" | "fixed" = "none";
    let markupValue = 0;

    if (cleaned.includes("%")) {
      const pct = Number(cleaned.replace(/[^\d.]/g, ""));
      if (!Number.isFinite(pct) || pct < 0 || pct > 500) {
        await sendTelegramMessage(chatId, "⚠️ Foiz 0 dan 500 gacha bo'lishi kerak (masalan: <code>15%</code>).");
        return { handled: true, action: "adm_add_prod_markup_retry" };
      }
      markupType = pct === 0 ? "none" : "percent";
      markupValue = Math.round(pct);
    } else if (/ming|k\b|so'm|som/i.test(cleaned)) {
      const fixedVal = parseUzbekExplicitPrice(cleaned);
      if (fixedVal === null || fixedVal < 0 || fixedVal > MAX_MONEY_UZS) {
        await sendTelegramMessage(chatId, "⚠️ Ustama summasini to'g'ri kiriting (masalan: <code>25 ming</code>).");
        return { handled: true, action: "adm_add_prod_markup_retry" };
      }
      markupType = fixedVal === 0 ? "none" : "fixed";
      markupValue = fixedVal;
    } else {
      const num = Number(cleaned.replace(/[^\d]/g, ""));
      if (!Number.isFinite(num) || num < 0) {
        await sendTelegramMessage(
          chatId,
          "⚠️ Ustama qiymatini yozing (masalan: <code>15%</code> yoki <code>25000</code>) yoki tugmani bosing."
        );
        return { handled: true, action: "adm_add_prod_markup_retry" };
      }
      if (num === 0) {
        markupType = "none";
        markupValue = 0;
      } else if (num <= 200) {
        markupType = "percent";
        markupValue = num;
      } else {
        markupType = "fixed";
        markupValue = Math.min(MAX_MONEY_UZS, num);
      }
    }

    await finalizeBotAddProductSave({
      chatId,
      tgUser,
      user,
      draft: state.draftJson || {},
      markupType,
      markupValue,
      publicOrigin,
    });
    return { handled: true, action: "adm_add_prod_markup_saved" };
  }

  if (state.mode === "adm_add_prod_edit_note" && text) {
    const productId = Number(state.draftJson?.productId || 0);
    await clearBotState(tgUser.id);
    if (productId > 0) {
      const db = getDb();
      const rows = await db.select().from(products).where(eq(products.id, productId)).limit(1);
      if (rows[0]) {
        const patch: Record<string, unknown> = {};
        if (text.includes("|")) {
          const [n, d] = text.split("|").map((x) => x.trim());
          if (n) patch.name = n.slice(0, 120);
          if (d !== undefined) patch.description = d.slice(0, 500) || null;
        } else {
          patch.description = text.trim().slice(0, 500);
        }
        await db.update(products).set(patch).where(eq(products.id, productId));
        await logBotAudit(tgUser.firstName, "telegram_bot_product_note_updated", "products", productId, text.slice(0, 100));
        await sendTelegramMessage(
          chatId,
          `✅ Mahsulot #${productId} muvaffaqiyatli yangilandi!`,
          {
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: `➕ Yana qo'shish`,
                    callback_data: rows[0].restaurantId
                      ? `ptr:add_prod:rest:${rows[0].restaurantId}`
                      : "ptr:add_prod:start",
                  },
                  { text: "🏠 Bosh menyu", callback_data: "hub:home" },
                ],
              ],
            },
          }
        );
        return { handled: true, action: "adm_add_prod_note_updated" };
      }
    }
  }

  if (state.mode === "live_chat") {
    await handleCustomerLiveChatMessage({ chatId, message, user, tgUser, text });
    return { handled: true, action: "live_chat_msg" };
  }

  return { handled: false };
}
