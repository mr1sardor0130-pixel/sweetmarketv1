import crypto from "crypto";
import { and, eq, isNull, ne } from "drizzle-orm";
import {
  ensureDatabaseReady,
  ensureTeamSchema,
  getCanonicalStoreSettings,
  getDb,
  isDatabaseConfigured,
} from "../db/index.ts";
import {
  aiCakes,
  auditLogs,
  birthdayReminders,
  cartItems,
  favorites,
  orders,
  partnerTelegramSessions,
  restaurants,
  reviews,
  supportThreads,
  teamAuthSessions,
  teamMembers,
  telegramAuthSessions,
  users,
} from "../db/schema.ts";
import { isEnvAdminTelegramId } from "./auth.ts";
import {
  clearBotState,
  getBotState,
  handleBotCallbackQuery,
  handleConversationalStateOrCommand,
  promptCustomerLocationFromBot,
  sendMainHub,
  setBotState,
  showCheckoutAddressStep,
  showPartnerCabinet,
} from "./telegramFlows.ts";
import {
  buildWebAppKeyboard,
  callTelegramBotApi,
  escapeTelegramHtml,
  getTelegramBotToken,
  getTelegramBotUsername,
  getTelegramWebhookSecret,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
  sendTelegramPhoto,
} from "./telegramHelpers.ts";

export {
  buildWebAppKeyboard,
  callTelegramBotApi,
  escapeTelegramHtml,
  getTelegramBotToken,
  getTelegramBotUsername,
  getTelegramWebhookSecret,
  isTelegramConfigured,
  resolvePublicHttpsOrigin,
  sendTelegramMessage,
  sendTelegramPhoto,
};

let lastConfiguredWebhookUrl: string | null = null;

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

export async function ensureTelegramWebhook(publicHttpsOrigin: string, force = false) {
  const token = getTelegramBotToken();
  if (!token || !publicHttpsOrigin) {
    return { configured: false, reason: "Missing bot token or HTTPS origin" };
  }

  const webhookUrl = `${publicHttpsOrigin.replace(/\/+$/, "")}/api/telegram/webhook`;
  if (!force && lastConfiguredWebhookUrl === webhookUrl) {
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

  // Persistent Mini App Menu Button
  await callTelegramBotApi("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "SweetMarket",
      web_app: { url: publicHttpsOrigin },
    },
  });

  // Short slash command navigation inside Telegram chat
  await callTelegramBotApi("setMyCommands", {
    commands: [
      { command: "start", description: "SweetMarket bosh menyu" },
      { command: "menu", description: "Rasmli shirinliklar katalogi" },
      { command: "cart", description: "Savatcha va buyurtma berish" },
      { command: "ai_tort", description: "AI Tort dizayneri va arizalar" },
      { command: "orders", description: "Buyurtmalarim holati" },
      { command: "manzil", description: "Manzil va xarita (GPS yuborish)" },
      { command: "chat", description: "Operator bilan jonli chat" },
      { command: "partner", description: "Restoran hamkor kabineti" },
      { command: "phone", description: "Telefon raqamni ulash" },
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

  const settings = await getCanonicalStoreSettings(db);
  const welcomeEnabled = Boolean(settings?.welcomeBonusEnabled);
  const welcomeAmount = welcomeEnabled
    ? Math.max(0, Math.min(1_000_000, Math.round(Number(settings?.welcomeBonusAmount || 0))))
    : 0;

  const inserted = await db
    .insert(users)
    .values({
      telegramId: tgUser.id,
      telegramUsername: tgUser.username ?? null,
      firstName: tgUser.firstName,
      lastName: tgUser.lastName ?? null,
      photoUrl: tgUser.photoUrl ?? null,
      phone: phone ?? null,
      bonusCoins: welcomeAmount,
      welcomeBonusClaimed: welcomeAmount > 0,
      role: isEnvMaster ? "admin" : "customer",
      isMasterAdmin: isEnvMaster,
    })
    .returning();

  if (welcomeAmount > 0 && inserted[0]) {
    await db
      .insert(auditLogs)
      .values({
        actor: "System",
        action: "welcome_bonus_awarded",
        entityType: "users",
        entityId: String(inserted[0].id),
        details: `Yangi Telegram foydalanuvchi: +${welcomeAmount.toLocaleString()} so'm`,
      })
      .catch(() => {});
  }
  return inserted[0];
}

async function isEmptyTelegramGhostUser(
  db: ReturnType<typeof getDb>,
  candidate: typeof users.$inferSelect
): Promise<boolean> {
  try {
    if (
      candidate.wentricId ||
      candidate.isMasterAdmin ||
      candidate.role !== "customer" ||
      (candidate.bonusCoins || 0) > 0
    ) {
      return false;
    }
    const [o, a, r, f, c, b, s] = await Promise.all([
      db.select({ id: orders.id }).from(orders).where(eq(orders.userId, candidate.id)).limit(1),
      db.select({ id: aiCakes.id }).from(aiCakes).where(eq(aiCakes.userId, candidate.id)).limit(1),
      db.select({ id: reviews.id }).from(reviews).where(eq(reviews.userId, candidate.id)).limit(1),
      db.select({ id: favorites.id }).from(favorites).where(eq(favorites.userId, candidate.id)).limit(1),
      db.select({ id: cartItems.id }).from(cartItems).where(eq(cartItems.userId, candidate.id)).limit(1),
      db.select({ id: birthdayReminders.id }).from(birthdayReminders).where(eq(birthdayReminders.userId, candidate.id)).limit(1),
      db.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.userId, candidate.id)).limit(1),
    ]);
    return (
      o.length === 0 &&
      a.length === 0 &&
      r.length === 0 &&
      f.length === 0 &&
      c.length === 0 &&
      b.length === 0 &&
      s.length === 0
    );
  } catch {
    // Fail closed — never delete or overwrite if check fails
    return false;
  }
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

  // Unified account linking mode (Wentric ID -> Telegram on ONE shared user row)
  if (session.linkUserId && session.linkUserId > 0) {
    const targetRows = await db
      .select()
      .from(users)
      .where(eq(users.id, session.linkUserId))
      .limit(1);
    const targetUser = targetRows[0];

    if (targetUser && !targetUser.isBlocked) {
      if (targetUser.telegramId && targetUser.telegramId !== tgUser.id) {
        await db
          .update(telegramAuthSessions)
          .set({ status: "conflict" })
          .where(eq(telegramAuthSessions.id, session.id));
        return {
          session,
          conflict: true as const,
          error: "Bu SweetMarket hisobiga allaqachon boshqa Telegram akkaunti ulangan.",
        };
      }

      if (!targetUser.telegramId) {
        const otherRows = await db
          .select()
          .from(users)
          .where(and(eq(users.telegramId, tgUser.id), ne(users.id, targetUser.id)))
          .limit(1);
        if (otherRows.length > 0) {
          const other = otherRows[0];
          const isGhost = await isEmptyTelegramGhostUser(db, other);
          if (!isGhost) {
            await db
              .update(telegramAuthSessions)
              .set({ status: "conflict" })
              .where(eq(telegramAuthSessions.id, session.id));
            return {
              session,
              conflict: true as const,
              error:
                "Bu Telegram akkaunti allaqachon boshqa SweetMarket hisobiga (buyurtmalar yoki Wentric ID bilan) ulangan. Xavfsizlik uchun avtomatik birlashtirilmadi.",
            };
          }
          // Safely remove empty ghost row created solely by opening /start in the bot
          await db
            .delete(users)
            .where(and(eq(users.id, other.id), isNull(users.wentricId)));
        }
      }

      const nextPhone = phone || session.phone || targetUser.phone || null;
      const updatedRows = await db
        .update(users)
        .set({
          telegramId: tgUser.id,
          telegramUsername: tgUser.username ?? targetUser.telegramUsername ?? null,
          phone: nextPhone,
          firstName:
            targetUser.firstName && targetUser.firstName !== "Mehmon"
              ? targetUser.firstName
              : tgUser.firstName,
          lastName: targetUser.lastName ?? tgUser.lastName ?? null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, targetUser.id))
        .returning();
      const linkedUser = updatedRows[0] || targetUser;

      await db
        .update(telegramAuthSessions)
        .set({
          status: "verified",
          telegramId: tgUser.id,
          telegramUsername: tgUser.username ?? null,
          firstName: tgUser.firstName,
          photoUrl: linkedUser.photoUrl ?? null,
          phone: linkedUser.phone ?? null,
        })
        .where(eq(telegramAuthSessions.id, session.id));

      return { session, user: linkedUser, linked: true as const, conflict: false as const };
    }
  }

  const user = await upsertTelegramUser(tgUser, phone || session.phone);
  if (user.isBlocked) {
    return null;
  }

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

  return { session, user, linked: false as const, conflict: false as const };
}

export async function verifyPartnerSessionFromBot(
  codeOrToken: string,
  tgUser: VerifiedTelegramUser,
  expectedPurpose?: "login" | "link" | "recover"
): Promise<
  | { ok: true; purpose: string; restaurant: typeof restaurants.$inferSelect }
  | { ok: false; reason: "not_found" | "expired" | "mismatch" | "inactive" }
> {
  if (!isDatabaseConfigured()) return { ok: false, reason: "not_found" };
  await ensureDatabaseReady();
  const db = getDb();

  const clean = codeOrToken.trim();
  const matched = await db
    .select()
    .from(partnerTelegramSessions)
    .where(
      /^\d{6}$/.test(clean)
        ? eq(partnerTelegramSessions.code, clean)
        : eq(partnerTelegramSessions.sessionToken, clean)
    )
    .limit(1);

  if (!matched.length) return { ok: false, reason: "not_found" };
  const session = matched[0];
  if (expectedPurpose && session.purpose !== expectedPurpose) {
    return { ok: false, reason: "not_found" };
  }
  if (session.status !== "pending" || new Date(session.expiresAt) < new Date()) {
    return { ok: false, reason: "expired" };
  }

  const rRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, session.restaurantId))
    .limit(1);
  if (!rRows.length) return { ok: false, reason: "not_found" };
  const rest = rRows[0];
  if (!rest.isActive) return { ok: false, reason: "inactive" };

  const user = await upsertTelegramUser(tgUser);
  if (user.isBlocked) {
    return { ok: false, reason: "mismatch" };
  }

  if (session.purpose === "link") {
    const updatedRest = await db
      .update(restaurants)
      .set({
        ownerTelegramId: tgUser.id,
        partnerTelegramUsername: tgUser.username ?? null,
        ownerUserId: rest.ownerUserId || user.id,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, rest.id))
      .returning();

    await db
      .update(partnerTelegramSessions)
      .set({
        status: "verified",
        telegramId: tgUser.id,
        telegramUsername: tgUser.username ?? null,
        firstName: tgUser.firstName,
      })
      .where(eq(partnerTelegramSessions.id, session.id));

    return { ok: true, purpose: "link", restaurant: updatedRest[0] || rest };
  }

  // For login or recover, verify caller is the linked ownerTelegramId (or ENV admin if explicitly allowed? No, strict ownerTelegramId match!)
  if (!rest.ownerTelegramId || rest.ownerTelegramId.trim() !== tgUser.id) {
    await db
      .update(partnerTelegramSessions)
      .set({
        status: "mismatch",
        telegramId: tgUser.id,
        telegramUsername: tgUser.username ?? null,
        firstName: tgUser.firstName,
      })
      .where(eq(partnerTelegramSessions.id, session.id));
    return { ok: false, reason: "mismatch" };
  }

  // Keep username fresh on verified owner check
  if ((tgUser.username ?? null) !== rest.partnerTelegramUsername) {
    await db
      .update(restaurants)
      .set({
        partnerTelegramUsername: tgUser.username ?? null,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, rest.id));
  }

  await db
    .update(partnerTelegramSessions)
    .set({
      status: "verified",
      telegramId: tgUser.id,
      telegramUsername: tgUser.username ?? null,
      firstName: tgUser.firstName,
    })
    .where(and(eq(partnerTelegramSessions.id, session.id), eq(partnerTelegramSessions.status, "pending")));

  return { ok: true, purpose: session.purpose, restaurant: rest };
}

async function answerCallbackQuerySafe(
  callbackQueryId: string | undefined,
  text: string,
  showAlert = false
): Promise<void> {
  if (!callbackQueryId) return;
  try {
    await callTelegramBotApi("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      text: text.slice(0, 190),
      show_alert: showAlert,
    });
  } catch {
    // Ignore transient callback answer failures
  }
}

export async function handleTelegramUpdate(update: any, publicOrigin: string | null) {
  // 1. Inline callback queries
  if (update?.callback_query) {
    const cq = update.callback_query;
    const tgUser: VerifiedTelegramUser = {
      id: String(cq.from?.id || ""),
      firstName: String(cq.from?.first_name || "Foydalanuvchi"),
      lastName: cq.from?.last_name ? String(cq.from.last_name) : undefined,
      username: cq.from?.username ? String(cq.from.username) : undefined,
    };

    if (!isDatabaseConfigured()) {
      await sendTelegramMessage(
        cq.message?.chat?.id || tgUser.id,
        "Ma'lumotlar bazasi hali ulanmagan."
      );
      return { handled: true, action: "no_db" };
    }

    const cbData = String(cq.data || "");
    if (cbData.startsWith("sec_unblock:")) {
      const { isEnvAdminTelegramId } = await import("./auth.ts");
      if (!isEnvAdminTelegramId(tgUser.id)) {
        await sendTelegramMessage(
          cq.message?.chat?.id || tgUser.id,
          "⛔ Faqat Bosh Administrator IP blokini yecha oladi."
        );
        return { handled: true, action: "sec_unblock_denied" };
      }
      const incidentId = Number(cbData.replace("sec_unblock:", ""));
      if (Number.isSafeInteger(incidentId) && incidentId > 0) {
        const { unblockSecurityIncidentByIdOrIp } = await import("./intrusionDefense.ts");
        const unlocked = await unblockSecurityIncidentByIdOrIp({
          id: incidentId,
          actor: `Telegram Admin (${tgUser.id})`,
        });
        await sendTelegramMessage(
          cq.message?.chat?.id || tgUser.id,
          unlocked
            ? `🔓 <b>Blok yechildi:</b> <code>${escapeTelegramHtml(unlocked.ipAddress)}</code> (${escapeTelegramHtml(unlocked.incidentCode)}) endi tizimga kira oladi.`
            : "ℹ️ Ushbu hodisa allaqachon yechilgan yoki topilmadi."
        );
      }
      return { handled: true, action: "sec_unblock" };
    }

    if (
      cbData === "adm_panic_kill" ||
      cbData === "adm_unpanic" ||
      cbData.startsWith("adm_trust_dev:")
    ) {
      const { isEnvAdminTelegramId } = await import("./auth.ts");
      const actorUser = await upsertTelegramUser(tgUser);
      const isMasterActor =
        isEnvAdminTelegramId(tgUser.id) ||
        (!actorUser.isBlocked && actorUser.role === "admin" && Boolean(actorUser.isMasterAdmin));

      if (!isMasterActor) {
        await answerCallbackQuerySafe(cq.id, "Faqat Master Admin boshqara oladi.", true);
        await sendTelegramMessage(
          cq.message?.chat?.id || tgUser.id,
          "⛔ Faqat Bosh Administrator (Master Admin) ushbu xavfsizlik amalini bajara oladi."
        );
        return { handled: true, action: "adm_security_denied" };
      }

      const {
        triggerAdminPanicLockdown,
        unlockAdminPanic,
        trustAdminDeviceFingerprint,
      } = await import("./adminSecurity.ts");

      if (cbData === "adm_panic_kill") {
        await answerCallbackQuerySafe(cq.id, "Panic rejimi faollashtirilmoqda...");
        await triggerAdminPanicLockdown({
          actor: `Telegram Master (${tgUser.id})`,
          reason: "Telegram ogohlantirishdan 'Bu men emasman!' tugmasi bosildi",
          lockLogin: true,
        });
        return { handled: true, action: "adm_panic_kill" };
      }

      if (cbData === "adm_unpanic") {
        const resUnlock = await unlockAdminPanic({
          actor: `Telegram Master (${tgUser.id})`,
        });
        await answerCallbackQuerySafe(cq.id, "Panic bloklash yechildi!");
        await sendTelegramMessage(
          cq.message?.chat?.id || tgUser.id,
          `🔓 <b>Panic bloklash yechildi!</b>\n\nEndi ishonchli qurilmadan Admin CRM ga qayta kirishingiz mumkin (Sessiya versiyasi: <code>v${resUnlock.sessionVersion}</code>).`
        );
        return { handled: true, action: "adm_unpanic" };
      }

      const fp = cbData.slice("adm_trust_dev:".length).trim();
      await trustAdminDeviceFingerprint(fp, {
        label: "Telegram orqali tasdiqlangan qurilma",
        ip: "Verified via Bot",
      });
      await answerCallbackQuerySafe(cq.id, "Qurilma ishonchli ro'yxatga qo'shildi!");
      await sendTelegramMessage(
        cq.message?.chat?.id || tgUser.id,
        `✅ Ushbu qurilma (<code>${escapeTelegramHtml(fp)}</code>) <b>ishonchli qurilmalar</b> ro'yxatiga qo'shildi.`
      );
      return { handled: true, action: "adm_trust_dev" };
    }

    const user = await upsertTelegramUser(tgUser);
    if (user.isBlocked) {
      return { handled: true, action: "blocked_user" };
    }
    return await handleBotCallbackQuery({ cq, user, tgUser, publicOrigin });
  }

  // 2. Incoming messages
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

  if (!isDatabaseConfigured()) {
    await sendTelegramMessage(
      chatId,
      "🎂 SweetMarket bot faol! Mini App ni ochish uchun pastdagi tugmani bosing.",
      { reply_markup: webAppMarkup }
    );
    return { handled: true, action: "no_db_fallback" };
  }

  const user = await upsertTelegramUser(tgUser);
  if (user.isBlocked) {
    await sendTelegramMessage(chatId, "⛔ Kechirasiz, hisobingiz bloklangan.");
    return { handled: true, action: "blocked_user" };
  }

  // 2a. Contact shared (Telegram phone linking, onboarding contact link, or checkout phone step)
  if (message.contact && String(message.contact.user_id || "") === tgUser.id) {
    const sharedPhone = String(message.contact.phone_number || "").trim();
    const state = await getBotState(tgUser.id);

    if (state.mode === "contact_link" && typeof state.draftJson?.code === "string") {
      const linkResult = await verifyCodeSessionFromBot(state.draftJson.code, tgUser, sharedPhone);
      await clearBotState(tgUser.id);
      if (linkResult && linkResult.conflict) {
        await sendTelegramMessage(chatId, `⚠️ ${escapeTelegramHtml(linkResult.error)}`, {
          reply_markup: { remove_keyboard: true },
        });
        return { handled: true, action: "contact_link_conflict" };
      }
      await sendTelegramMessage(
        chatId,
        `✅ Telefon raqamingiz (<b>${escapeTelegramHtml(
          sharedPhone
        )}</b>) Telegram Contact orqali hisobingizga ulandi! Endi sahifaga qaytishingiz mumkin.`,
        { reply_markup: { remove_keyboard: true } }
      );
      await sendTelegramMessage(chatId, "🎂 Ilovani ochish:", { reply_markup: webAppMarkup });
      return { handled: true, action: "contact_linked_session" };
    }

    const updatedUser = await upsertTelegramUser(tgUser, sharedPhone);

    await sendTelegramMessage(
      chatId,
      `✅ Telefon raqamingiz (<b>${escapeTelegramHtml(
        sharedPhone
      )}</b>) SweetMarket hisobingizga ulandi!`,
      { reply_markup: { remove_keyboard: true } }
    );

    if (state.mode === "checkout_phone") {
      await showCheckoutAddressStep(chatId, updatedUser, tgUser.id, sharedPhone);
    } else {
      await sendMainHub({ chatId, user: updatedUser, publicOrigin });
    }
    return { handled: true, action: "contact_linked" };
  }

  // 2b. /start, /start auth_<code>, or /start contact_<code>
  if (text.startsWith("/start")) {
    await clearBotState(tgUser.id);
    const arg = text.replace(/^\/start(@\S+)?/i, "").trim();

    // SweetTeam Group Inc.: 1-tap Telegram linking or login
    if (arg.startsWith("team_link_")) {
      const code = arg.slice("team_link_".length).trim();
      try {
        await ensureTeamSchema();
        const db = getDb();
        const rows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.telegramLinkCode, code))
          .limit(1);
        const member = rows[0];
        if (!member || !member.isActive) {
          await sendTelegramMessage(
            chatId,
            "⚠️ SweetTeam ulash havolasi yaroqsiz yoki eskirgan. Paneldan yangi havola yarating.",
            { reply_markup: webAppMarkup }
          );
          return { handled: true, action: "team_link_invalid" };
        }
        if (
          member.telegramLinkExpiresAt &&
          new Date(member.telegramLinkExpiresAt).getTime() < Date.now()
        ) {
          await sendTelegramMessage(
            chatId,
            "⌛ SweetTeam ulash havolasining muddati tugagan. Paneldan yangi havola oling.",
            { reply_markup: webAppMarkup }
          );
          return { handled: true, action: "team_link_expired" };
        }

        // Prevent linking the same Telegram account to two different team logins
        const conflict = await db
          .select({ id: teamMembers.id, username: teamMembers.username })
          .from(teamMembers)
          .where(eq(teamMembers.telegramId, String(tgUser.id)))
          .limit(1);
        if (conflict[0] && conflict[0].id !== member.id) {
          await sendTelegramMessage(
            chatId,
            `⛔ Bu Telegram hisobi allaqachon <b>@${escapeTelegramHtml(conflict[0].username)}</b> SweetTeam loginiga bog'langan.`,
            { reply_markup: webAppMarkup }
          );
          return { handled: true, action: "team_link_conflict" };
        }

        await db
          .update(teamMembers)
          .set({
            telegramId: String(tgUser.id),
            telegramUsername: tgUser.username ? tgUser.username.replace(/^@/, "") : null,
            pendingTelegramUsername: null,
            telegramLinkCode: null,
            telegramLinkExpiresAt: null,
            updatedAt: new Date(),
          })
          .where(eq(teamMembers.id, member.id));

        const teamUrl = publicOrigin ? `${publicOrigin.replace(/\/+$/, "")}/team` : null;
        await sendTelegramMessage(
          chatId,
          `✅ <b>Telegram hisobingiz SweetTeam Group Inc. paneliga bog'landi!</b>\n\n👤 Ism: <b>${escapeTelegramHtml(
            member.displayName
          )}</b>\n🔑 Login: <code>${escapeTelegramHtml(member.username)}</code>\n💼 Lavozim: ${escapeTelegramHtml(
            member.title
          )}${teamUrl ? `\n\n🔗 Panel: ${teamUrl}` : ""}`,
          { reply_markup: webAppMarkup }
        );
        return { handled: true, action: "team_link_verified" };
      } catch (err) {
        console.error("team_link bot error:", err);
        await sendTelegramMessage(chatId, "Telegramni SweetTeam ga ulashda xatolik yuz berdi.");
        return { handled: true, action: "team_link_error" };
      }
    }

    if (arg.startsWith("team_login_")) {
      const code = arg.slice("team_login_".length).trim();
      try {
        await ensureTeamSchema();
        const db = getDb();
        const sRows = await db
          .select()
          .from(teamAuthSessions)
          .where(eq(teamAuthSessions.code, code))
          .limit(1);
        const sess = sRows[0];
        if (
          !sess ||
          sess.status !== "pending" ||
          new Date(sess.expiresAt).getTime() < Date.now()
        ) {
          await sendTelegramMessage(
            chatId,
            "⚠️ Kirish havolasi eskirgan yoki ishlatilgan. SweetTeam sahifasidan qayta urinib ko'ring.",
            { reply_markup: webAppMarkup }
          );
          return { handled: true, action: "team_login_invalid" };
        }

        const senderTgId = String(tgUser.id);
        const cleanSenderUsername = tgUser.username
          ? tgUser.username.replace(/^@/, "").toLowerCase()
          : null;

        let matchedMember = (
          await db
            .select()
            .from(teamMembers)
            .where(eq(teamMembers.telegramId, senderTgId))
            .limit(1)
        )[0];

        if (!matchedMember && cleanSenderUsername) {
          const pendingRows = await db
            .select()
            .from(teamMembers)
            .where(eq(teamMembers.pendingTelegramUsername, cleanSenderUsername))
            .limit(1);
          if (pendingRows[0] && pendingRows[0].isActive) {
            const updated = await db
              .update(teamMembers)
              .set({
                telegramId: senderTgId,
                telegramUsername: tgUser.username!.replace(/^@/, ""),
                pendingTelegramUsername: null,
                updatedAt: new Date(),
              })
              .where(eq(teamMembers.id, pendingRows[0].id))
              .returning();
            matchedMember = updated[0] || pendingRows[0];
          }
        }

        const isAdminTg = isEnvAdminTelegramId(senderTgId);
        if (!matchedMember && !isAdminTg) {
          const dbAdmins = await db
            .select({ id: users.id, role: users.role, isBlocked: users.isBlocked })
            .from(users)
            .where(eq(users.telegramId, senderTgId))
            .limit(1);
          const uAdmin = dbAdmins[0];
          if (!uAdmin || uAdmin.isBlocked || (uAdmin.role !== "admin" && uAdmin.role !== "manager")) {
            await db
              .update(teamAuthSessions)
              .set({ status: "denied" })
              .where(eq(teamAuthSessions.id, sess.id));
            await sendTelegramMessage(
              chatId,
              "⛔ Bu Telegram hisobi SweetTeam Group Inc. jamoasiga biriktirilmagan. Admin orqali login yaratib Telegramingizni bog'lang.",
              { reply_markup: webAppMarkup }
            );
            return { handled: true, action: "team_login_denied" };
          }
        }

        if (matchedMember && !matchedMember.isActive) {
          await db
            .update(teamAuthSessions)
            .set({ status: "denied" })
            .where(eq(teamAuthSessions.id, sess.id));
          await sendTelegramMessage(
            chatId,
            "⛔ Sizning SweetTeam hisobingiz vaqtincha faolsizlantirilgan.",
            { reply_markup: webAppMarkup }
          );
          return { handled: true, action: "team_login_inactive" };
        }

        await db
          .update(teamAuthSessions)
          .set({
            status: "verified",
            memberId: matchedMember?.id || null,
            telegramId: senderTgId,
            telegramUsername: tgUser.username ? tgUser.username.replace(/^@/, "") : null,
            firstName: tgUser.firstName || matchedMember?.displayName || "Admin",
          })
          .where(eq(teamAuthSessions.id, sess.id));

        await sendTelegramMessage(
          chatId,
          `🔓 <b>SweetTeam Group Inc. paneliga kirish tasdiqlandi!</b>\n\nSalom, <b>${escapeTelegramHtml(
            matchedMember?.displayName || tgUser.firstName || "Rahbar"
          )}</b>!\nBrauzer sahifasiga qayting — boshqaruv paneli avtomatik ochiladi.`,
          { reply_markup: webAppMarkup }
        );
        return { handled: true, action: "team_login_verified" };
      } catch (err) {
        console.error("team_login bot error:", err);
        await sendTelegramMessage(chatId, "Kirishni tasdiqlashda xatolik yuz berdi.");
        return { handled: true, action: "team_login_error" };
      }
    }

    // Opportunistic auto-binding if a SweetTeam member was pre-linked by @username
    if (tgUser.username) {
      try {
        await ensureTeamSchema();
        const db = getDb();
        const cleanU = tgUser.username.replace(/^@/, "").toLowerCase();
        const pendingRows = await db
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.pendingTelegramUsername, cleanU))
          .limit(1);
        if (pendingRows[0] && !pendingRows[0].telegramId) {
          await db
            .update(teamMembers)
            .set({
              telegramId: String(tgUser.id),
              telegramUsername: tgUser.username.replace(/^@/, ""),
              pendingTelegramUsername: null,
              updatedAt: new Date(),
            })
            .where(eq(teamMembers.id, pendingRows[0].id));
        }
      } catch {
        // Non-blocking auto-bind
      }
    }

    if (arg.startsWith("contact_")) {
      const code = arg.slice(8).trim();
      await setBotState(tgUser.id, "contact_link", { code });
      await sendTelegramMessage(
        chatId,
        "📱 SweetMarket profilingizga telefon raqamingizni xavfsiz ulash uchun pastdagi <b>Telefon raqamni ulashish</b> tugmasini bosing:",
        {
          reply_markup: {
            keyboard: [[{ text: "📱 Telefon raqamni ulashish", request_contact: true }]],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        }
      );
      return { handled: true, action: "contact_link_prompt" };
    }
    if (arg.startsWith("partner_link_") || arg.startsWith("partner_auth_") || arg.startsWith("partner_recover_")) {
      const expectedPurpose = arg.startsWith("partner_link_")
        ? "link"
        : arg.startsWith("partner_auth_")
        ? "login"
        : "recover";
      const code = arg
        .replace(/^partner_(link|auth|recover)_/, "")
        .trim();
      const result = await verifyPartnerSessionFromBot(code, tgUser, expectedPurpose);
      if (result.ok) {
        const rest = result.restaurant;
        const portalUrl = publicOrigin ? `${publicOrigin.replace(/\/+$/, "")}/partner/${rest.slug}` : null;
        if (result.purpose === "link") {
          await sendTelegramMessage(
            chatId,
            `✅ <b>Telegram hisobingiz Hamkor Kabinetiga ulandi!</b>\n\n🏪 Restoran: <b>${escapeTelegramHtml(rest.name)}</b> (/${escapeTelegramHtml(rest.slug)})\n🔐 Endi parolsiz Telegram Auth orqali kirish, OTP himoya kodlarini olish va login/parolni tiklash ishlaydi.${portalUrl ? `\n\n🔗 Kabinet: ${portalUrl}` : ""}`,
            { reply_markup: webAppMarkup }
          );
        } else if (result.purpose === "login") {
          await sendTelegramMessage(
            chatId,
            `🔓 <b>Hamkor kabinetiga kirish tasdiqlandi!</b>\n\n🏪 <b>${escapeTelegramHtml(rest.name)}</b>\nBrauzer sahifasiga qayting — kabinetingiz avtomatik ochiladi.`,
            { reply_markup: webAppMarkup }
          );
        } else {
          await sendTelegramMessage(
            chatId,
            `🔑 <b>Kabinetni tiklash tasdiqlandi!</b>\n\n🏪 <b>${escapeTelegramHtml(rest.name)}</b>\n👤 Hamkor loginingiz: <code>${escapeTelegramHtml(rest.loginUsername || "hali yaratilmagan")}</code>\n\nEndi brauzer sahifasida yangi parol (va xohlasangiz yangi login) o'rnatishingiz mumkin.`,
            { reply_markup: webAppMarkup }
          );
        }
        return { handled: true, action: `partner_${expectedPurpose}_verified` };
      }

      const reasonMsg =
        result.reason === "mismatch"
          ? "⛔ Bu Telegram hisobi ushbu restoran kabinetiga ulanmagan. Faqat ulangan hamkor Telegram akkaunti orqali tasdiqlash mumkin."
          : result.reason === "inactive"
          ? "⛔ Ushbu restoran kabineti vaqtincha faol emas."
          : "⚠️ Ushbu tasdiqlash havolasi eskirgan yoki allaqachon ishlatilgan. Sahifadan yangi so'rov yuboring.";
      await sendTelegramMessage(chatId, reasonMsg, { reply_markup: webAppMarkup });
      return { handled: true, action: `partner_${expectedPurpose}_${result.reason}` };
    }
    if (arg.startsWith("auth_")) {
      const code = arg.slice(5).trim();
      const verified = await verifyCodeSessionFromBot(code, tgUser);
      if (verified && verified.conflict) {
        await sendTelegramMessage(chatId, `⚠️ ${escapeTelegramHtml(verified.error)}`, {
          reply_markup: webAppMarkup,
        });
        return { handled: true, action: "auth_conflict" };
      }
      if (verified && !verified.conflict) {
        await sendTelegramMessage(
          chatId,
          verified.linked
            ? `✅ <b>Telegram hisobingiz Wentric ID profilingizga muvaffaqiyatli ulandi!</b>\n\nEndi ikkala usul ham bitta hisobingizda ishlaydi. Brauzer sahifasiga qaytishingiz mumkin.`
            : `🎉 <b>SweetMarket hisobingiz tasdiqlandi!</b>\n\nSalom, ${escapeTelegramHtml(
                tgUser.firstName
              )}! Endi brauzerda avtomatik kirishingiz yoki quyidagi tugmalar orqali botda davom etishingiz mumkin.`,
          { reply_markup: webAppMarkup }
        );
        await sendMainHub({ chatId, user: verified.user, publicOrigin });
        return { handled: true, action: verified.linked ? "auth_linked" : "auth_verified" };
      }
      await sendTelegramMessage(
        chatId,
        "⚠️ Ushbu tasdiqlash kodi eskirgan yoki topilmadi. Ilovadan yangi kod oling.",
        { reply_markup: webAppMarkup }
      );
      return { handled: true, action: "auth_expired" };
    }

    if (arg === "address" || arg === "loc" || arg === "manzil") {
      await promptCustomerLocationFromBot({ chatId, user, tgId: tgUser.id, publicOrigin });
      return { handled: true, action: "start_address" };
    }

    if (arg === "partner") {
      await showPartnerCabinet({ chatId, tgId: tgUser.id, user, publicOrigin });
      return { handled: true, action: "start_partner" };
    }

    await sendMainHub({ chatId, user, publicOrigin });
    return { handled: true, action: "start" };
  }

  // 2c-bis. Master Admin 1-second Security Kill-Switch commands (/panic, /unpanic, /sec_status, /decoy_off)
  if (/^\/(panic|unpanic|sec_status|decoy_off)(@\S+)?(\s|$)/i.test(text)) {
    const isMasterActor =
      isEnvAdminTelegramId(tgUser.id) ||
      (!user.isBlocked && user.role === "admin" && Boolean(user.isMasterAdmin));
    if (isMasterActor) {
      const cmd = text.toLowerCase().split(/[@\s]/)[0];
      const {
        triggerAdminPanicLockdown,
        unlockAdminPanic,
        getAdminSecurityStatusSnapshot,
        ensureCanonicalAdminCredential,
      } = await import("./adminSecurity.ts");

      if (cmd === "/panic") {
        await triggerAdminPanicLockdown({
          actor: `Telegram Master (${tgUser.id})`,
          reason: "Telegram /panic buyrug'i orqali zudlik bilan bloklandi",
          lockLogin: true,
        });
        return { handled: true, action: "adm_cmd_panic" };
      }

      if (cmd === "/unpanic") {
        const resUnlock = await unlockAdminPanic({
          actor: `Telegram Master (${tgUser.id})`,
        });
        await sendTelegramMessage(
          chatId,
          `🔓 <b>Panic bloklash yechildi!</b>\n\nEndi ishonchli qurilma + 2FA/Passkey orqali Admin CRM ga kirishingiz mumkin.\nSessiya versiyasi: <code>v${resUnlock.sessionVersion}</code>`,
          { reply_markup: webAppMarkup }
        );
        return { handled: true, action: "adm_cmd_unpanic" };
      }

      if (cmd === "/decoy_off") {
        const cred = await ensureCanonicalAdminCredential();
        if (cred) {
          const { adminCredentials } = await import("../db/schema.ts");
          const db = getDb();
          await db
            .update(adminCredentials)
            .set({ decoyMode: "off", updatedAt: new Date() })
            .where(eq(adminCredentials.id, cred.id));
        }
        await sendTelegramMessage(
          chatId,
          `🪤 <b>Soxta Panel (Decoy) rejimi o'chirildi!</b>\n\nEndi <code>/admin</code> sahifasi to'g'ridan-to'g'ri standart haqiqiy kirish oynasini ko'rsatadi.`,
          { reply_markup: webAppMarkup }
        );
        return { handled: true, action: "adm_cmd_decoy_off" };
      }

      if (cmd === "/sec_status") {
        const snap = await getAdminSecurityStatusSnapshot();
        await sendTelegramMessage(
          chatId,
          `🛡 <b>MASTER ADMIN QALQONI — HOLAT</b>\n\n` +
            `🚨 Panic rejim: <b>${snap.panicLocked ? "🔴 BLOKLANGAN" : "🟢 Faol / Ochiq"}</b>\n` +
            `🪤 Soxta Panel (Decoy): <b>${escapeTelegramHtml(snap.decoyMode)}</b>${
              snap.decoyPuzzleConfigured ? " (Jumboq sozlangan)" : ""
            }\n` +
            `🔢 Sessiya versiyasi: <code>v${snap.sessionVersion}</code>\n` +
            `🔑 Passkey kalitlar: <b>${snap.passkeyCount} ta</b>\n` +
            `🔐 Authenticator 2FA: <b>${snap.totpEnabled ? "Yoqilgan" : "O'chiq"}</b>\n` +
            `🛡 Step-Up 2FA: <b>${snap.stepUpRequired ? "Majburiy" : "O'chiq"}</b>\n` +
            `📱 Qurilma bog'lash (UA): <b>${snap.bindSessionToDevice ? "Yoqilgan" : "O'chiq"}</b>\n` +
            `🌐 IP bog'lash rejimi: <code>${escapeTelegramHtml(snap.bindSessionToIp)}</code>\n` +
            `📋 IP Allowlist: <code>${escapeTelegramHtml(snap.allowedAdminIps || "Hamma IP (bo'sh)")}</code>\n` +
            `📜 Immutable Audit Kanal: <b>${
              snap.immutableAuditChatId || snap.envAuditChannelConfigured ? "Ulangan" : "Ulanmagan"
            }</b>\n` +
            `✅ Ishonchli qurilmalar: <b>${snap.trustedDevices.length} ta</b>`,
          {
            reply_markup: {
              inline_keyboard: [
                [
                  snap.panicLocked
                    ? { text: "🔓 Panic blokni yechish", callback_data: "adm_unpanic" }
                    : { text: "🚨 Favqulodda Panic (/panic)", callback_data: "adm_panic_kill" },
                ],
              ],
            },
          }
        );
        return { handled: true, action: "adm_cmd_sec_status" };
      }
    }
  }

  // 2c. /phone -> ask user to share Telegram contact button
  if (text === "/phone") {
    await clearBotState(tgUser.id);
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

  // 2d. Conversational bot flows & short slash commands (/menu, /cart, /ai_tort, /orders, /chat, /partner, /narx)
  const flowResult = await handleConversationalStateOrCommand({
    chatId,
    message,
    user,
    tgUser,
    text,
    publicOrigin,
  });
  if (flowResult.handled) {
    return flowResult;
  }

  // 2e. 6-digit login/partner code sent directly when user is idle
  if (/^\d{6}$/.test(text)) {
    const verified = await verifyCodeSessionFromBot(text, tgUser);
    if (verified && verified.conflict) {
      await sendTelegramMessage(chatId, `⚠️ ${escapeTelegramHtml(verified.error)}`, {
        reply_markup: webAppMarkup,
      });
      return { handled: true, action: "code_conflict" };
    }
    if (verified && !verified.conflict) {
      await sendTelegramMessage(
        chatId,
        verified.linked
          ? `✅ <b>Kod (${text}) tasdiqlandi!</b>\n\nTelegram hisobingiz mavjud Wentric ID profilingizga muvaffaqiyatli ulandi.`
          : `✅ <b>Kod (${text}) tasdiqlandi!</b>\n\nSweetMarket saytida hisobingizga kirdingiz.`,
        { reply_markup: webAppMarkup }
      );
      return { handled: true, action: verified.linked ? "code_linked" : "code_verified" };
    }

    const partnerResult = await verifyPartnerSessionFromBot(text, tgUser);
    if (partnerResult.ok) {
      const rest = partnerResult.restaurant;
      await sendTelegramMessage(
        chatId,
        `✅ <b>Hamkor kodi (${text}) tasdiqlandi!</b>\n\n🏪 <b>${escapeTelegramHtml(rest.name)}</b>\n${
          partnerResult.purpose === "recover" && rest.loginUsername
            ? `👤 Hamkor loginingiz: <code>${escapeTelegramHtml(rest.loginUsername)}</code>\n`
            : ""
        }Brauzer sahifasiga qayting — jarayon avtomatik davom etadi.`,
        { reply_markup: webAppMarkup }
      );
      return { handled: true, action: "partner_code_verified" };
    }
    if (partnerResult.reason === "mismatch") {
      await sendTelegramMessage(
        chatId,
        "⛔ Bu 6 xonali hamkor kodi faqat ushbu restoranga ulangan Telegram egasi tomonidan tasdiqlanishi mumkin."
      );
      return { handled: true, action: "partner_code_mismatch" };
    }

    await sendTelegramMessage(
      chatId,
      "❌ Bu 6 xonali kod topilmadi yoki muddati tugagan. Iltimos, ilovadan yangi kod oling."
    );
    return { handled: true, action: "code_invalid" };
  }

  // 2f. Default photo hub fallback
  await sendMainHub({ chatId, user, publicOrigin });
  return { handled: true, action: "fallback_hub" };
}
