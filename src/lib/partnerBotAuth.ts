import crypto from "crypto";
import { lt } from "drizzle-orm";
import { getCanonicalStoreSettings, getDb } from "../db/index.ts";
import { partnerTelegramSessions, restaurants, users } from "../db/schema.ts";
import { isEnvAdminTelegramId } from "./auth.ts";
import { normalizeCustomDomain } from "./customDomain.ts";
import { escapeTelegramHtml, isTelegramConfigured, sendTelegramMessage } from "./telegramHelpers.ts";

/**
 * Returns `https://<cabinetDomain>` when the unified partner cabinet subdomain
 * (e.g. `my.sweetmarket.uz`) is enabled and DNS-verified (`active`).
 * Otherwise safely falls back to the caller's public HTTPS origin so links never break.
 */
export async function resolveActiveCabinetOrigin(
  fallbackOrigin: string | null
): Promise<string | null> {
  const cleanFallback = fallbackOrigin ? fallbackOrigin.replace(/\/+$/, "") : null;
  try {
    const settingsRow = await getCanonicalStoreSettings();
    const enabled = settingsRow ? settingsRow.cabinetDomainEnabled !== false : false;
    const status = String(settingsRow?.cabinetDomainStatus || "").toLowerCase();
    const domain = normalizeCustomDomain(settingsRow?.cabinetDomain || "");
    if (enabled && status === "active" && domain) {
      return `https://${domain}`;
    }
  } catch {
    // Fall back silently to caller origin if settings table lookup fails
  }
  return cleanFallback;
}

export function hashPartnerMagicToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function canTelegramUserAccessRestaurant(
  rest: typeof restaurants.$inferSelect | null | undefined,
  tgId: string | null | undefined,
  dbUser?: typeof users.$inferSelect | null
): boolean {
  const cleanTgId = String(tgId || "").trim();
  if (!rest || !rest.isActive || !cleanTgId) return false;
  if (dbUser?.isBlocked) return false;

  if (rest.ownerTelegramId && rest.ownerTelegramId.trim() === cleanTgId) {
    return true;
  }
  if (
    rest.ownerUserId &&
    dbUser &&
    dbUser.id === rest.ownerUserId &&
    dbUser.telegramId?.trim() === cleanTgId
  ) {
    return true;
  }
  if (isEnvAdminTelegramId(cleanTgId)) {
    return true;
  }
  if (dbUser && !dbUser.isBlocked && dbUser.role === "admin") {
    return true;
  }
  return false;
}

export async function createPartnerMagicHashLink(params: {
  db: ReturnType<typeof getDb>;
  restaurant: Pick<typeof restaurants.$inferSelect, "id" | "slug" | "name">;
  tgId: string;
  publicOrigin: string | null;
}) {
  const { db, restaurant, tgId, publicOrigin } = params;

  await db
    .delete(partnerTelegramSessions)
    .where(lt(partnerTelegramSessions.expiresAt, new Date()))
    .catch(() => {});

  const rawKey = crypto.randomBytes(24).toString("hex");
  const tokenHash = hashPartnerMagicToken(rawKey);
  const uniqueCode = `mh_${crypto.randomBytes(8).toString("hex")}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await db.insert(partnerTelegramSessions).values({
    restaurantId: restaurant.id,
    purpose: "magic_hash",
    code: uniqueCode,
    sessionToken: tokenHash,
    telegramId: tgId,
    status: "pending",
    expiresAt,
  });

  const resolvedOrigin = await resolveActiveCabinetOrigin(publicOrigin);
  const cleanOrigin = resolvedOrigin ? resolvedOrigin.replace(/\/+$/, "") : null;
  const webAppUrl = cleanOrigin ? `${cleanOrigin}/partner/${restaurant.slug}` : null;
  const chromeUrl = cleanOrigin
    ? `${cleanOrigin}/partner/${restaurant.slug}?auth_hash=${rawKey}`
    : null;

  return {
    webAppUrl,
    chromeUrl,
    expiresAt,
  };
}

export async function sendPartnerAccessCardToTelegram(params: {
  chatId: string | number;
  restaurant: typeof restaurants.$inferSelect;
  tgId: string;
  publicOrigin: string | null;
  linkedByAdmin?: boolean;
}) {
  const { chatId, restaurant, tgId, publicOrigin, linkedByAdmin = false } = params;
  if (!isTelegramConfigured()) {
    return { sent: false, webAppUrl: null, hasChromeUrl: false };
  }

  const db = getDb();
  const { webAppUrl, chromeUrl } = await createPartnerMagicHashLink({
    db,
    restaurant,
    tgId,
    publicOrigin,
  });

  const title = linkedByAdmin
    ? "✅ <b>Restoran kabineti Telegram hisobingizga ulandi!</b>"
    : "🔑 <b>Hamkor Kabinetiga Parolsiz Kirish</b>";

  const displayCabinetPath = webAppUrl || `/partner/${restaurant.slug}`;
  const lines = [
    title,
    "",
    `🏪 <b>Restoran:</b> ${escapeTelegramHtml(restaurant.name)}`,
    `🔗 <b>Kabinet manzili:</b> <code>${escapeTelegramHtml(displayCabinetPath)}</code>`,
    "",
    "• <b>WebApp:</b> Telegram ichidan loginsiz darhol kirish.",
    "• <b>Chrome / Brauzer:</b> 1 martalik xavfsiz Auth Key Hash havolasi (10 daqiqa amal qiladi, login va parolsiz).",
    "",
    "⚠️ Havolani boshqalarga bermang — u faqat 1 marta ishlaydi.",
  ];

  const inlineKeyboard: Array<Array<Record<string, unknown>>> = [];
  if (webAppUrl) {
    inlineKeyboard.push([
      { text: "📱 WebAppda ochish (Parolsiz)", web_app: { url: webAppUrl } },
    ]);
  }
  if (chromeUrl) {
    inlineKeyboard.push([
      { text: "🌐 Chrome / Brauzerda ochish", url: chromeUrl },
    ]);
  }
  inlineKeyboard.push([
    {
      text: "🔄 Yangi bir martalik kalit yaratish",
      callback_data: `ptr:auth_link:${restaurant.id}`,
    },
  ]);

  const sent = await sendTelegramMessage(chatId, lines.join("\n"), {
    reply_markup: { inline_keyboard: inlineKeyboard },
  });

  return {
    sent: Boolean(sent),
    webAppUrl,
    hasChromeUrl: Boolean(chromeUrl),
  };
}
