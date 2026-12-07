import crypto from "crypto";

export function getTelegramBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || "").trim();
}

export function getTelegramBotUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME || "").trim().replace(/^@/, "");
}

export function getTelegramWebhookSecret(): string {
  const raw = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (raw) {
    return raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256);
  }
  const token = getTelegramBotToken();
  if (!token) return "";
  return crypto
    .createHmac("sha256", "sweetmarket-tg-webhook-secret-v1")
    .update(token)
    .digest("hex")
    .slice(0, 48);
}

export function isTelegramConfigured(): boolean {
  return getTelegramBotToken().length > 0;
}

export function escapeTelegramHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isSafePublicHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h || h.length > 253) return false;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)) return false;
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return false;
  return true;
}

export function resolvePublicHttpsOrigin(
  fallbackHost?: string,
  fallbackProto?: string
): string | null {
  const cleanHost = (fallbackHost || "").split(",")[0].trim().toLowerCase();
  const safeFallbackHost =
    /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(cleanHost) && !cleanHost.includes("@")
      ? cleanHost
      : "";
  const cleanProto = (fallbackProto || "").split(",")[0].trim().toLowerCase();

  const candidates = [
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
    safeFallbackHost && cleanProto === "https" ? `https://${safeFallbackHost}` : "",
  ];

  for (const candidate of candidates) {
    const trimmed = (candidate || "").trim().replace(/\/+$/, "");
    if (!trimmed || trimmed === "MY_APP_URL") continue;
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        isSafePublicHostname(parsed.hostname)
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed candidate
    }
  }
  return null;
}

export function resolveTelegramPhotoUrl(
  rawUrl: string | null | undefined,
  publicOrigin: string | null
): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/") && publicOrigin) {
    return `${publicOrigin.replace(/\/+$/, "")}${trimmed}`;
  }
  return null;
}

export async function callTelegramBotApi(
  method: string,
  body: Record<string, unknown>
): Promise<any> {
  const token = getTelegramBotToken();
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN sozlanmagan.");
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as {
    ok: boolean;
    result?: unknown;
    description?: string;
  };
  if (!data.ok) {
    throw new Error(data.description || `Telegram API xatoligi (${method})`);
  }
  return data.result;
}

async function sendTelegramPhotoDataUrl(
  chatId: string | number,
  dataUrl: string,
  caption: string,
  extra: Record<string, unknown> = {}
) {
  const token = getTelegramBotToken();
  if (!token) return null;

  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const ext = mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : "png";
  const buffer = Buffer.from(match[2], "base64");

  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", new Blob([buffer], { type: mimeType }), `sweetmarket-${Date.now()}.${ext}`);
  form.append("caption", caption.slice(0, 1020));
  form.append("parse_mode", "HTML");
  if (extra.reply_markup) {
    form.append("reply_markup", JSON.stringify(extra.reply_markup));
  }
  if (extra.reply_to_message_id) {
    form.append("reply_to_message_id", String(extra.reply_to_message_id));
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  const data = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) {
    throw new Error(data.description || "Telegram sendPhoto (multipart) xatoligi");
  }
  return data.result;
}

export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  extra: Record<string, unknown> = {}
): Promise<any> {
  if (!isTelegramConfigured()) return null;
  try {
    return await callTelegramBotApi("sendMessage", {
      chat_id: chatId,
      text: text.slice(0, 4090),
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
): Promise<any> {
  if (!isTelegramConfigured()) return null;
  if (photoUrl) {
    if (/^https:\/\//i.test(photoUrl)) {
      try {
        return await callTelegramBotApi("sendPhoto", {
          chat_id: chatId,
          photo: photoUrl,
          caption: caption.slice(0, 1020),
          parse_mode: "HTML",
          ...extra,
        });
      } catch (error) {
        console.warn("Telegram sendPhoto HTTPS fallback to sendMessage:", error);
      }
    } else if (/^data:image\//i.test(photoUrl)) {
      try {
        return await sendTelegramPhotoDataUrl(chatId, photoUrl, caption, extra);
      } catch (error) {
        console.warn("Telegram sendPhoto DataURL fallback to sendMessage:", error);
      }
    }
  }
  return await sendTelegramMessage(chatId, caption, extra);
}

export async function editTelegramMessageCard(params: {
  chatId: string | number;
  messageId?: number;
  photoUrl?: string | null;
  captionOrText: string;
  replyMarkup?: Record<string, unknown>;
  hasPhotoInOriginal?: boolean;
}) {
  const { chatId, messageId, photoUrl, captionOrText, replyMarkup, hasPhotoInOriginal } = params;
  if (!isTelegramConfigured()) return null;

  if (messageId) {
    if (photoUrl && /^https:\/\//i.test(photoUrl) && hasPhotoInOriginal !== false) {
      try {
        return await callTelegramBotApi("editMessageMedia", {
          chat_id: chatId,
          message_id: messageId,
          media: {
            type: "photo",
            media: photoUrl,
            caption: captionOrText.slice(0, 1020),
            parse_mode: "HTML",
          },
          reply_markup: replyMarkup,
        });
      } catch {
        // Fallback to editing caption or sending fresh card
      }
    }

    if (hasPhotoInOriginal) {
      try {
        return await callTelegramBotApi("editMessageCaption", {
          chat_id: chatId,
          message_id: messageId,
          caption: captionOrText.slice(0, 1020),
          parse_mode: "HTML",
          reply_markup: replyMarkup,
        });
      } catch {
        // Fallback below
      }
    } else {
      try {
        return await callTelegramBotApi("editMessageText", {
          chat_id: chatId,
          message_id: messageId,
          text: captionOrText.slice(0, 4090),
          parse_mode: "HTML",
          reply_markup: replyMarkup,
        });
      } catch {
        // Fallback below
      }
    }
  }

  return await sendTelegramPhoto(chatId, photoUrl, captionOrText, {
    reply_markup: replyMarkup,
  });
}

export async function answerCallbackQuerySafe(
  callbackQueryId: string,
  text?: string,
  showAlert = false
) {
  try {
    await callTelegramBotApi("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      ...(text ? { text: text.slice(0, 190), show_alert: showAlert } : {}),
    });
  } catch {
    // Ignore expired callback query timeouts
  }
}

export function buildWebAppKeyboard(publicOrigin: string | null) {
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
