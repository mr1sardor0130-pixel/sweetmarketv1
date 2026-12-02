import crypto from "crypto";
import { desc, eq } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { aiCakes, auditLogs, orders, restaurants, telegramAuthSessions, users } from "../db/schema.ts";
import { isEnvAdminTelegramId } from "./auth.ts";

let lastConfiguredWebhookUrl: string | null = null;

export function getTelegramBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || "").trim();
}

export function getTelegramBotUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME || "").trim().replace(/^@/, "");
}

export function getTelegramWebhookSecret(): string {
  const raw = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (!raw) return "";
  return raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256);
}

export function isTelegramConfigured(): boolean {
  return getTelegramBotToken().length > 0;
}

export function resolvePublicHttpsOrigin(fallbackHost?: string, fallbackProto?: string): string | null {
  const candidates = [
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
    fallbackHost && fallbackProto === "https" ? `https://${fallbackHost}` : "",
  ];

  for (const candidate of candidates) {
    const trimmed = (candidate || "").trim().replace(/\/+$/, "");
    if (!trimmed || trimmed === "MY_APP_URL") continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" && !parsed.hostname.includes("localhost")) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed candidate
    }
  }
  return null;
}

export function generateSpecialNumericCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export interface VerifiedTelegramUser {
  id: string;
  firstName: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
}

export function verifyTelegramWebAppInitData(
  initData: string,
  botToken: string
): VerifiedTelegramUser | null {
  if (!initData || !botToken) return null;

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get("hash");
    if (!hash) return null;

    const authDate = Number(params.get("auth_date") || "0");
    if (!authDate || Math.floor(Date.now() / 1000) - authDate > 86400) {
      return null;
    }

    const pairs: string[] = [];
    params.forEach((value, key) => {
      if (key !== "hash") {
        pairs.push(`${key}=${value}`);
      }
    });
    pairs.sort();
    const dataCheckString = pairs.join("\n");

    const secretKey = crypto
      .createHmac("sha256", "WebAppData")
      .update(botToken)
      .digest();

    const expectedHash = crypto
      .createHmac("sha256", secretKey)
      .update(dataCheckString)
      .digest("hex");

    const hashBuf = Buffer.from(hash, "hex");
    const expBuf = Buffer.from(expectedHash, "hex");
    if (hashBuf.length !== expBuf.length || !crypto.timingSafeEqual(hashBuf, expBuf)) {
      return null;
    }

    const userRaw = params.get("user");
    if (!userRaw) return null;
    const parsedUser = JSON.parse(userRaw);
    if (!parsedUser?.id) return null;

    return {
      id: String(parsedUser.id),
      firstName: String(parsedUser.first_name || "Telegram Foydalanuvchi"),
      lastName: parsedUser.last_name ? String(parsedUser.last_name) : undefined,
      username: parsedUser.username ? String(parsedUser.username) : undefined,
      photoUrl: parsedUser.photo_url ? String(parsedUser.photo_url) : undefined,
    };
  } catch {
    return null;
  }
}

export async function callTelegramBotApi(method: string, body: Record<string, unknown>) {
  const token = getTelegramBotToken();
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN sozlanmagan.");
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) {
    throw new Error(data.description || `Telegram API xatoligi (${method})`);
  }
  return data.result;
}

export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  extra: Record<string, unknown> = {}
) {
  if (!isTelegramConfigured()) return null;
  try {
    return await callTelegramBotApi("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      ...extra,
    });
  } catch (error) {
    console.error("Telegram sendMessage failed:", error);
    return null;
  }
}

export async function sendTelegramPhoto(
  chatId: string | number,
  photoUrl: string | null | undefined,
  caption: string,
  extra: Record<string, unknown> = {}
) {
  if (!isTelegramConfigured()) return null;
  if (photoUrl && /^https:\/\//i.test(photoUrl)) {
    try {
      return await callTelegramBotApi("sendPhoto", {
        chat_id: chatId,
        photo: photoUrl,
        caption: caption.slice(0, 1020),
        parse_mode: "HTML",
        ...extra,
      });
    } catch (error) {
      console.warn("Telegram sendPhoto fallback to sendMessage:", error);
    }
  }
  return await sendTelegramMessage(chatId, caption, extra);
}

export async function ensureTelegramWebhook(publicHttpsOrigin: string) {
  const token = getTelegramBotToken();
  if (!token || !publicHttpsOrigin) {
    return { configured: false, reason: "Missing bot token or HTTPS origin" };
  }

  const webhookUrl = `${publicHttpsOrigin.replace(/\/+$/, "")}/api/telegram/webhook`;
  if (lastConfiguredWebhookUrl === webhookUrl) {
    return { configured: true, webhookUrl, cached: true };
  }

  const rawSecret = getTelegramWebhookSecret();
  const validSecret = /^[A-Za-z0-9_-]{1,256}$/.test(rawSecret) ? rawSecret : "";

  const webhookPayload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ["message", "callback_query"],
  };
  if (validSecret) {
    webhookPayload.secret_token = validSecret;
  }

  await callTelegramBotApi("setWebhook", webhookPayload);

  // Set persistent Mini App Menu Button so users can launch SweetMarket straight inside Telegram
  await callTelegramBotApi("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "SweetMarket",
      web_app: { url: publicHttpsOrigin },
    },
  });

  // Register localized Telegram bot command menu
  await callTelegramBotApi("setMyCommands", {
    commands: [
      { command: "start", description: "SweetMarket ilovasini ochish" },
      { command: "orders", description: "Buyurtmalarim holatini ko'rish" },
      { command: "phone", description: "Telefon raqamni hisobga ulash" },
    ],
  });

  lastConfiguredWebhookUrl = webhookUrl;
  return { configured: true, webhookUrl, menuButtonUrl: publicHttpsOrigin, cached: false };
}

export async function getTelegramWebhookInfo() {
  if (!isTelegramConfigured()) return null;
  return await callTelegramBotApi("getWebhookInfo", {});
}

export async function upsertTelegramUser(tgUser: VerifiedTelegramUser, phone?: string | null) {
  const dbReady = await ensureDatabaseReady();
  if (!dbReady) {
    throw new Error("Neon ma'lumotlar bazasi ulanmagan.");
  }
  const db = getDb();
  const isEnvMaster = isEnvAdminTelegramId(tgUser.id);

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, tgUser.id))
    .limit(1);

  if (existing.length > 0) {
    const current = existing[0];
    const preserveAdmin = current.role === "admin" || isEnvMaster;
    const nextRole = preserveAdmin ? "admin" : current.role;
    const nextIsMaster = Boolean(current.isMasterAdmin || isEnvMaster);

    const updated = await db
      .update(users)
      .set({
        firstName: tgUser.firstName || current.firstName,
        lastName: tgUser.lastName ?? current.lastName,
        telegramUsername: tgUser.username ?? current.telegramUsername,
        photoUrl: current.photoUrl || tgUser.photoUrl || null,
        phone: phone || current.phone,
        role: nextRole,
        isMasterAdmin: nextIsMaster,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();
    return updated[0];
  }

  const inserted = await db
    .insert(users)
    .values({
      telegramId: tgUser.id,
      telegramUsername: tgUser.username ?? null,
      firstName: tgUser.firstName,
      lastName: tgUser.lastName ?? null,
      photoUrl: tgUser.photoUrl ?? null,
      phone: phone ?? null,
      role: isEnvMaster ? "admin" : "customer",
      isMasterAdmin: isEnvMaster,
    })
    .returning();
  return inserted[0];
}

function buildWebAppKeyboard(publicOrigin: string | null) {
  if (!publicOrigin) return undefined;
  return {
    inline_keyboard: [
      [
        {
          text: "🍰 SweetMarket Ilovasini Ochish",
          web_app: { url: publicOrigin },
        },
      ],
    ],
  };
}

export async function verifyCodeSessionFromBot(
  codeOrToken: string,
  tgUser: VerifiedTelegramUser,
  phone?: string | null
) {
  if (!isDatabaseConfigured()) return null;
  await ensureDatabaseReady();
  const db = getDb();

  const clean = codeOrToken.trim();
  const matched = await db
    .select()
    .from(telegramAuthSessions)
    .where(
      /^\d{6}$/.test(clean)
        ? eq(telegramAuthSessions.code, clean)
        : eq(telegramAuthSessions.sessionToken, clean)
    )
    .limit(1);

  if (!matched.length) return null;
  const session = matched[0];
  if (session.status !== "pending" || new Date(session.expiresAt) < new Date()) {
    return null;
  }

  const user = await upsertTelegramUser(tgUser, phone || session.phone);

  await db
    .update(telegramAuthSessions)
    .set({
      status: "verified",
      telegramId: tgUser.id,
      telegramUsername: tgUser.username ?? null,
      firstName: tgUser.firstName,
      photoUrl: user.photoUrl ?? null,
      phone: user.phone ?? null,
    })
    .where(eq(telegramAuthSessions.id, session.id));

  return { session, user };
}

async function canTelegramUserQuoteCake(
  tgId: string,
  cake: { matchedRestaurantId: number | null }
): Promise<boolean> {
  if (isEnvAdminTelegramId(tgId)) return true;
  const db = getDb();
  const uRows = await db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  if (uRows.length > 0 && (uRows[0].role === "admin" || uRows[0].role === "manager") && !uRows[0].isBlocked) {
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

export async function handleTelegramUpdate(update: any, publicOrigin: string | null) {
  // Handle inline button clicks on AI Cake quote applications
  if (update?.callback_query) {
    const cq = update.callback_query;
    const fromId = String(cq.from?.id || "");
    const chatId = cq.message?.chat?.id || fromId;
    const data = String(cq.data || "");

    try {
      await callTelegramBotApi("answerCallbackQuery", { callback_query_id: cq.id });
    } catch {
      // Ignore callback answer timeout
    }

    if (data.startsWith("quote_prompt:")) {
      const cakeId = Number(data.split(":")[1]);
      if (Number.isInteger(cakeId) && cakeId > 0) {
        await sendTelegramMessage(
          chatId,
          `💬 <b>Ariza #${cakeId} uchun narx qo'yish:</b>\n\nQuyidagi formatda xabar yuboring:\n<code>/narx ${cakeId} 320000 3 soat</code>\n\n<i>(Birinchi raqam — ariza ID, ikkinchi raqam — yakuniy narx so'mda, qolgani tayyorlash vaqti)</i>`
        );
      }
      return { handled: true, action: "quote_prompt" };
    }

    if (data.startsWith("quote_reject:") && isDatabaseConfigured()) {
      const cakeId = Number(data.split(":")[1]);
      if (Number.isInteger(cakeId) && cakeId > 0) {
        await ensureDatabaseReady();
        const db = getDb();
        const rows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
        if (rows.length > 0 && (await canTelegramUserQuoteCake(fromId, rows[0]))) {
          await db
            .update(aiCakes)
            .set({ quoteStatus: "rejected", status: "rejected", ownerNote: "Restoran hozircha band." })
            .where(eq(aiCakes.id, cakeId));
          await logAuditTelegram(cq.from?.first_name || "Restoran", "ai_cake_rejected", cakeId, "Telegram bot orqali rad etildi");
          await sendTelegramMessage(chatId, `❌ Ariza #${cakeId} rad etildi.`);
        } else {
          await sendTelegramMessage(chatId, "⛔ Sizda bu arizani boshqarish huquqi yo'q.");
        }
      }
      return { handled: true, action: "quote_reject" };
    }
    return { handled: false };
  }

  const message = update?.message;
  if (!message || !message.from) {
    return { handled: false };
  }

  const chatId = message.chat.id;
  const tgUser: VerifiedTelegramUser = {
    id: String(message.from.id),
    firstName: String(message.from.first_name || "Foydalanuvchi"),
    lastName: message.from.last_name ? String(message.from.last_name) : undefined,
    username: message.from.username ? String(message.from.username) : undefined,
  };

  const webAppMarkup = buildWebAppKeyboard(publicOrigin);
  const text = typeof message.text === "string" ? message.text.trim() : "";

  // 1. Contact shared by user (Telegram phone number verification)
  if (message.contact && String(message.contact.user_id || "") === tgUser.id) {
    const sharedPhone = String(message.contact.phone_number || "").trim();
    if (isDatabaseConfigured()) {
      await upsertTelegramUser(tgUser, sharedPhone);
    }
    await sendTelegramMessage(
      chatId,
      `✅ Telefon raqamingiz (<b>${sharedPhone}</b>) SweetMarket hisobingizga ulandi!\n\nIlovaga qaytishingiz yoki quyidagi tugma orqali ochishingiz mumkin.`,
      {
        reply_markup: webAppMarkup || { remove_keyboard: true },
      }
    );
    return { handled: true, action: "contact_linked" };
  }

  // 2. /start or /start auth_<code>
  if (text.startsWith("/start")) {
    const arg = text.replace("/start", "").trim();
    if (arg.startsWith("auth_")) {
      const code = arg.slice(5).trim();
      const verified = await verifyCodeSessionFromBot(code, tgUser);
      if (verified) {
        await sendTelegramMessage(
          chatId,
          `🎉 <b>SweetMarket hisobingiz tasdiqlandi!</b>\n\nSalom, ${tgUser.firstName}! Endi brauzerda avtomatik kirishingiz yoki ilovani shu yerdan ochishingiz mumkin.`,
          { reply_markup: webAppMarkup }
        );
        return { handled: true, action: "auth_verified" };
      }
      await sendTelegramMessage(
        chatId,
        "⚠️ Ushbu tasdiqlash kodi eskirgan yoki topilmadi. Ilovadan yangi kod oling.",
        { reply_markup: webAppMarkup }
      );
      return { handled: true, action: "auth_expired" };
    }

    if (isDatabaseConfigured()) {
      await upsertTelegramUser(tgUser);
    }

    await sendTelegramMessage(
      chatId,
      `🎂 <b>SweetMarket</b> rasmiy botiga xush kelibsiz, ${tgUser.firstName}!\n\n• Ilovani Telegram ichida ochish uchun pastdagi tugmani bosing.\n• Saytdan kirish uchun berilgan <b>6 xonali maxsus kodni</b> shu yerga yuboring.\n• Telefon raqamingizni ulash uchun /phone buyrug'ini yuboring.`,
      { reply_markup: webAppMarkup }
    );
    return { handled: true, action: "start" };
  }

  // 3. /phone -> ask user to share Telegram contact button
  if (text === "/phone") {
    await sendTelegramMessage(
      chatId,
      "📱 SweetMarket hisobingizga telefon raqamini biriktirish uchun pastdagi tugmani bosing:",
      {
        reply_markup: {
          keyboard: [[{ text: "📱 Telefon raqamni ulashish", request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      }
    );
    return { handled: true, action: "phone_prompt" };
  }

  // 4. /orders -> show latest user orders from Neon
  if (text === "/orders") {
    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(chatId, "Buyurtmalar bazasi hali ulanmagan.");
      return { handled: true, action: "orders_no_db" };
    }
    await ensureDatabaseReady();
    const db = getDb();
    const foundUser = await db
      .select()
      .from(users)
      .where(eq(users.telegramId, tgUser.id))
      .limit(1);

    if (!foundUser.length) {
      await sendTelegramMessage(
        chatId,
        "Sizda hali buyurtmalar topilmadi. Ilovani ochib birinchi buyurtmangizni bering!",
        { reply_markup: webAppMarkup }
      );
      return { handled: true, action: "orders_empty" };
    }

    const userOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, foundUser[0].id))
      .orderBy(desc(orders.createdAt))
      .limit(5);

    if (!userOrders.length) {
      await sendTelegramMessage(
        chatId,
        "Sizda hozircha buyurtmalar yo'q.",
        { reply_markup: webAppMarkup }
      );
      return { handled: true, action: "orders_none" };
    }

    const lines = userOrders.map(
      (o) => `• <b>${o.orderNumber}</b> — ${o.totalAmount.toLocaleString()} so'm (${o.status})`
    );
    await sendTelegramMessage(
      chatId,
      `📦 <b>So'nggi buyurtmalaringiz:</b>\n\n${lines.join("\n")}`,
      { reply_markup: webAppMarkup }
    );
    return { handled: true, action: "orders_listed" };
  }

  // 5. Restaurant owner / Admin quote command: /narx <cakeId> <price> [prepTime]
  if (text.startsWith("/narx")) {
    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(chatId, "Ma'lumotlar bazasi hali ulanmagan.");
      return { handled: true, action: "narx_no_db" };
    }
    const parts = text.replace(/^\/narx\s*/i, "").trim().split(/\s+/);
    const cakeId = Number(parts[0]);
    const priceRaw = Number((parts[1] || "").replace(/[^\d]/g, ""));
    const prepTime = parts.slice(2).join(" ").trim().slice(0, 60) || "2–3 soat";

    if (!Number.isInteger(cakeId) || cakeId <= 0 || !Number.isFinite(priceRaw) || priceRaw < 50000 || priceRaw > 50000000) {
      await sendTelegramMessage(
        chatId,
        "⚠️ Noto'g'ri format. Namuna:\n<code>/narx 12 320000 3 soat</code>"
      );
      return { handled: true, action: "narx_invalid" };
    }

    await ensureDatabaseReady();
    const db = getDb();
    const cakeRows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
    if (!cakeRows.length) {
      await sendTelegramMessage(chatId, `❌ Ariza #${cakeId} topilmadi.`);
      return { handled: true, action: "narx_not_found" };
    }
    const cake = cakeRows[0];
    if (!(await canTelegramUserQuoteCake(tgUser.id, cake))) {
      await sendTelegramMessage(chatId, "⛔ Sizda ushbu arizaga narx qo'yish ruxsati yo'q.");
      return { handled: true, action: "narx_forbidden" };
    }

    const quotedPrice = Math.round(priceRaw);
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

    await logAuditTelegram(tgUser.firstName, "ai_cake_quoted_telegram", cakeId, `${quotedPrice.toLocaleString()} so'm`);

    // Notify customer via Telegram if linked
    if (cake.userId) {
      const custRows = await db.select().from(users).where(eq(users.id, cake.userId)).limit(1);
      if (custRows.length > 0 && custRows[0].telegramId) {
        await sendTelegramMessage(
          custRows[0].telegramId,
          `🎂 <b>Maxsus AI Tortingiz Narxi Tasdiqlandi!</b>\n\n• <b>Tort:</b> ${cake.flavor} (${cake.size})\n• <b>Tasdiqlangan narx:</b> <b>${quotedPrice.toLocaleString()} so'm</b>\n• <b>Tayyorlash vaqti:</b> ${prepTime}\n\nIlovani ochib savatchaga qo'shishingiz va buyurtma berishingiz mumkin!`,
          { reply_markup: webAppMarkup }
        );
      }
    }

    await sendTelegramMessage(
      chatId,
      `✅ <b>Ariza #${cakeId} narxi tasdiqlandi!</b>\n💰 Narx: <b>${quotedPrice.toLocaleString()} so'm</b>\n⏱ Tayyorlash: ${prepTime}\nMijozga xabar yuborildi.`
    );
    return { handled: true, action: "narx_quoted" };
  }

  // 6. 6-digit special numeric verification code sent directly to the bot
  if (/^\d{6}$/.test(text)) {
    const verified = await verifyCodeSessionFromBot(text, tgUser);
    if (verified) {
      await sendTelegramMessage(
        chatId,
        `✅ <b>Kod (${text}) tasdiqlandi!</b>\n\nSweetMarket saytida hisobingizga kirdingiz.`,
        { reply_markup: webAppMarkup }
      );
      return { handled: true, action: "code_verified" };
    }
    await sendTelegramMessage(
      chatId,
      "❌ Bu 6 xonali kod topilmadi yoki muddati tugagan. Iltimos, ilovadan yangi kod oling."
    );
    return { handled: true, action: "code_invalid" };
  }

  // Default fallback reply
  await sendTelegramMessage(
    chatId,
    "🍰 SweetMarket ilovasini ochish uchun tugmani bosing yoki saytdagi 6 xonali kirish kodini yuboring.",
    { reply_markup: webAppMarkup }
  );
  return { handled: true, action: "fallback" };
}

async function logAuditTelegram(actor: string, action: string, entityId: number, details: string) {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      actor,
      action,
      entityType: "ai_cakes",
      entityId: String(entityId),
      details,
    });
  } catch {
    // Non-critical audit skip
  }
}
