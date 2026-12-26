import type express from "express";
import type { Router, Response } from "express";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import {
  mailEvents,
  mailMessages,
  mailSenderAliases,
  mailTemplates,
  users,
  type MailAttachmentMeta,
  type MailTagItem,
} from "../db/schema.ts";
import { type AuthenticatedRequest, getEnvAdminTelegramIds } from "../lib/auth.ts";
import { parseStrictInt, setNoStoreHeaders } from "../lib/security.ts";
import { sendTelegramMessage } from "../lib/telegramHelpers.ts";
import { resolvePublicHttpsOrigin } from "../lib/telegram.ts";
import { buildMailThreadDocx, buildMailWorkspaceGuideDocx } from "../lib/mailDocsDocx.ts";
import {
  buildEmailSnippet,
  computeThreadKey,
  getHeaderValue,
  getResendDefaultFrom,
  getResendWebhookSecret,
  isResendConfigured,
  mapResendEventToStatus,
  normalizeEmailList,
  parseSenderIdentity,
  resendApi,
  sanitizeEmailHtml,
  verifyResendWebhookSignature,
  type ResendReceivedEmailDetail,
} from "../lib/resendClient.ts";

const VALID_FOLDERS = new Set(["inbox", "sent", "drafts", "scheduled", "archive", "trash"]);
const MAX_ATTACHMENTS_COUNT = 10;
const MAX_TOTAL_ATTACHMENT_BASE64_BYTES = 7 * 1024 * 1024; // ~5MB raw

function parseId(raw: unknown): number | null {
  const parsed = parseStrictInt(raw, { min: 1, max: 1000000000 });
  return parsed.ok ? parsed.value : null;
}

function recIdsFromList(items: Array<{ id?: unknown }>): string[] {
  const out: string[] = [];
  for (const item of items) {
    if (typeof item?.id === "string" && item.id.trim()) {
      out.push(item.id.trim());
    }
  }
  return out;
}

const STATUS_PRIORITY: Record<string, number> = {
  draft: 0,
  queued: 1,
  scheduled: 2,
  sent: 3,
  delivery_delayed: 4,
  delivered: 5,
  opened: 6,
  clicked: 7,
  bounced: 8,
  complained: 8,
  failed: 8,
  canceled: 9,
  received: 10,
};

function escapeTgHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatFromHeader(displayName: string | null | undefined, email: string): string {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = String(displayName || "").replace(/["<>\r\n]/g, "").trim();
  return cleanName ? `${cleanName} <${cleanEmail}>` : cleanEmail;
}

function sanitizeTags(raw: unknown): MailTagItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((t: any) => ({
      name: String(t?.name || "")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 64),
      value: String(t?.value || "")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 128),
    }))
    .filter((t) => t.name && t.value)
    .slice(0, 10);
}

function sanitizeLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of raw) {
    const clean = String(l || "").trim().slice(0, 40);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  }
  return out.slice(0, 12);
}

function sanitizeAvatarUrl(raw: unknown): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (s.startsWith("/assets/") && !s.includes("..")) return s.slice(0, 400);
  try {
    const u = new URL(s);
    if (u.protocol === "https:") return u.toString().slice(0, 500);
  } catch {
    return null;
  }
  return null;
}

function toPublicEmailImageUrl(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl) return null;
  if (avatarUrl.startsWith("https://")) return avatarUrl;
  if (avatarUrl.startsWith("/assets/")) return `https://www.sweetmarket.uz${avatarUrl}`;
  return null;
}

export function buildBrandLogoHtml(params: {
  displayName: string;
  email: string;
  avatarUrl?: string | null;
}): string {
  const imgUrl = toPublicEmailImageUrl(params.avatarUrl);
  if (!imgUrl) return "";
  const safeName = escapeTgHtml(params.displayName || "SweetMarket");
  const safeEmail = escapeTgHtml(params.email || "");
  return `<div style="display:flex;align-items:center;gap:10px;padding-bottom:12px;margin-bottom:14px;border-bottom:1px solid #e5e7eb;"><img src="${imgUrl}" alt="${safeName}" width="36" height="36" style="width:36px;height:36px;border-radius:10px;object-fit:cover;display:block;border:1px solid #e5e7eb;"/><div><div style="font-weight:700;font-size:13px;color:#111827;line-height:1.2;">${safeName}</div><div style="font-size:11px;color:#6b7280;">${safeEmail}</div></div></div>`;
}

async function getAllAdminTelegramRecipients(): Promise<string[]> {
  const set = new Set<string>(getEnvAdminTelegramIds());
  try {
    const db = getDb();
    const adminUsers = await db
      .select({ telegramId: users.telegramId })
      .from(users)
      .where(and(eq(users.isBlocked, false), inArray(users.role, ["admin", "manager"])))
      .limit(50);
    for (const u of adminUsers) {
      const tid = String(u.telegramId || "").trim();
      if (/^-?\d+$/.test(tid)) set.add(tid);
    }
  } catch {
    // ignore DB lookup error, env IDs still apply
  }
  return Array.from(set);
}

export async function seedDefaultMailDataIfEmpty(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const dbReady = await ensureDatabaseReady().catch(() => false);
  if (!dbReady) return;
  const db = getDb();

  const existingAliases = await db.select({ id: mailSenderAliases.id }).from(mailSenderAliases).limit(1);
  if (existingAliases.length === 0) {
    const defaultFrom = parseSenderIdentity(getResendDefaultFrom());
    const domainPart = defaultFrom.email.includes("@") ? defaultFrom.email.split("@")[1] : "sweetmarket.uz";
    await db
      .insert(mailSenderAliases)
      .values([
        {
          displayName: "SweetMarket",
          email: `hello@${domainPart}`,
          avatarUrl: "/assets/aistudio/sweetmarket_icon_trimmed.png",
          signatureHtml: `<p style="color:#6b7280;font-size:12px;margin-top:16px;border-top:1px solid #e5e7eb;padding-top:10px;"><strong>SweetMarket</strong> — AI Tortlar va Qandolat Marketpleysi<br/><a href="https://www.sweetmarket.uz" style="color:#5B2E10;">sweetmarket.uz</a></p>`,
          isDefault: true,
          isActive: true,
        },
        {
          displayName: "Sardor Tuyginov — SweetMarket",
          email: `sardor@${domainPart}`,
          avatarUrl: "https://mmomtizirkskl0sb.public.blob.vercel-storage.com/sweetmarket/avatar/5c537cf7-cd15-4e96-9f82-485bc95511f2.jpg",
          signatureHtml: `<p style="color:#6b7280;font-size:12px;margin-top:16px;border-top:1px solid #e5e7eb;padding-top:10px;"><strong>Sardor Tuyginov</strong><br/>Founder &amp; CEO, SweetMarket<br/><a href="https://www.sweetmarket.uz" style="color:#5B2E10;">www.sweetmarket.uz</a> · +998 95 009 71 29</p>`,
          isDefault: false,
          isActive: true,
        },
        {
          displayName: "SweetMarket Support",
          email: `support@${domainPart}`,
          avatarUrl: "/assets/aistudio/sweetmarket_icon_trimmed.png",
          signatureHtml: `<p style="color:#6b7280;font-size:12px;margin-top:16px;border-top:1px solid #e5e7eb;padding-top:10px;"><strong>SweetMarket Yordam Xizmati</strong><br/>Har kuni 08:00 – 23:00 · <a href="https://www.sweetmarket.uz" style="color:#5B2E10;">sweetmarket.uz</a></p>`,
          isDefault: false,
          isActive: true,
        },
      ])
      .onConflictDoNothing();
  }

  const existingTemplates = await db.select({ id: mailTemplates.id }).from(mailTemplates).limit(1);
  if (existingTemplates.length === 0) {
    await db.insert(mailTemplates).values([
      {
        name: "Hamkor qandolatxona javobi",
        category: "Hamkorlik",
        subject: "SweetMarket hamkorlik bo'yicha javob",
        bodyHtml: `<p>Assalomu alaykum!</p><p><strong>SweetMarket</strong> platformasiga qiziqish bildirganingiz uchun rahmat. Sizning arizangiz ko‘rib chiqilmoqda. Tez orada shaxsiy menejerimiz siz bilan bog‘lanadi.</p><p>Savollaringiz bo‘lsa, shu xatga javob yozishingiz mumkin.</p>`,
        bodyText:
          "Assalomu alaykum!\n\nSweetMarket platformasiga qiziqish bildirganingiz uchun rahmat. Sizning arizangiz ko'rib chiqilmoqda.",
      },
      {
        name: "Startup Pilot & API Partnership (EN)",
        category: "Partnerships",
        subject: "60-Day API Pilot & Partnership Inquiry — SweetMarket",
        bodyHtml: `<p>Hello Team,</p><p>I’m reaching out from <strong>SweetMarket</strong> (<a href="https://www.sweetmarket.uz">sweetmarket.uz</a>), an AI-powered custom cake marketplace operating in Uzbekistan.</p><p>We would love to explore a <strong>60-day startup pilot</strong> to test your API inside our live platform and share a case study afterwards.</p><p>Best regards,<br/>Sardor Tuyginov</p>`,
        bodyText:
          "Hello Team,\n\nI'm reaching out from SweetMarket (sweetmarket.uz), an AI-powered custom cake marketplace operating in Uzbekistan.",
      },
      {
        name: "Buyurtma / Qo'llab-quvvatlash javobi",
        category: "Support",
        subject: "SweetMarket — murojaatingiz bo'yicha ma'lumot",
        bodyHtml: `<p>Assalomu alaykum!</p><p>Murojaatingiz qabul qilindi. Biz holatni tekshirib chiqdik va sizga eng qulay yechimni taqdim etamiz:</p><ul><li>...</li></ul><p>Hurmat bilan, SweetMarket jamoasi.</p>`,
        bodyText: "Assalomu alaykum!\n\nMurojaatingiz qabul qilindi. Biz holatni tekshirib chiqdik.",
      },
    ]);
  }
}

async function ingestInboundEmailFromResend(
  emailId: string,
  metaHint?: {
    from?: string;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    subject?: string;
    message_id?: string | null;
    created_at?: string;
    attachments?: Array<{
      id: string;
      filename: string;
      content_type: string;
      content_disposition?: string | null;
      content_id?: string | null;
    }>;
  },
  notifyTelegram = true
): Promise<{ inserted: boolean; messageId: number | null }> {
  const db = getDb();

  // Check if already ingested
  const existing = await db
    .select({ id: mailMessages.id })
    .from(mailMessages)
    .where(eq(mailMessages.resendEmailId, emailId))
    .limit(1);
  if (existing.length > 0) {
    return { inserted: false, messageId: existing[0].id };
  }

  let detail: ResendReceivedEmailDetail | null = null;
  if (isResendConfigured()) {
    const res = await resendApi.getReceivedEmail(emailId);
    if (res.data) detail = res.data;
  }

  const fromParsed = parseSenderIdentity(detail?.from || metaHint?.from || "unknown@unknown.local");
  const toList = normalizeEmailList(detail?.to || metaHint?.to || []);
  const ccList = normalizeEmailList(detail?.cc || metaHint?.cc || []);
  const bccList = normalizeEmailList(detail?.bcc || metaHint?.bcc || []);
  const replyToList = normalizeEmailList(detail?.reply_to || []);
  const subject = String(detail?.subject || metaHint?.subject || "(Mavzusiz)").slice(0, 500);
  const bodyText = detail?.text || null;
  const bodyHtml = detail?.html ? sanitizeEmailHtml(detail.html) : null;
  const messageIdHeader =
    detail?.message_id ||
    getHeaderValue(detail?.headers, "message-id") ||
    metaHint?.message_id ||
    null;
  const inReplyTo = getHeaderValue(detail?.headers, "in-reply-to");
  const referencesHeader = getHeaderValue(detail?.headers, "references");

  let attachments: MailAttachmentMeta[] = (detail?.attachments || metaHint?.attachments || []).map(
    (a) => ({
      id: String(a.id),
      filename: String(a.filename || "attachment"),
      contentType: String(a.content_type || "application/octet-stream"),
      contentDisposition: a.content_disposition || null,
      contentId: a.content_id || null,
      downloadUrl: null,
    })
  );

  // Hydrate temporary signed download URLs if Resend reports attachments
  if (isResendConfigured() && attachments.length > 0) {
    const attRes = await resendApi.listReceivedAttachments(emailId);
    if (attRes.data?.data?.length) {
      attachments = attRes.data.data.map((a) => ({
        id: String(a.id),
        filename: String(a.filename || "attachment"),
        contentType: String(a.content_type || "application/octet-stream"),
        sizeBytes: typeof a.size === "number" ? a.size : undefined,
        contentDisposition: a.content_disposition || null,
        contentId: a.content_id || null,
        downloadUrl: a.download_url || null,
      }));
    }
  }

  const threadKey = computeThreadKey({
    referencesHeader,
    inReplyTo,
    messageIdHeader,
    subject,
  });

  const createdDate = detail?.created_at || metaHint?.created_at;
  const createdAt = createdDate && !Number.isNaN(Date.parse(createdDate)) ? new Date(createdDate) : new Date();

  const [inserted] = await db
    .insert(mailMessages)
    .values({
      resendEmailId: emailId,
      direction: "inbound",
      folder: "inbox",
      threadKey,
      messageIdHeader,
      inReplyTo,
      referencesHeader,
      fromEmail: fromParsed.email,
      fromName: fromParsed.name,
      toEmails: toList,
      ccEmails: ccList,
      bccEmails: bccList,
      replyToEmails: replyToList,
      subject,
      bodyText,
      bodyHtml,
      snippet: buildEmailSnippet(bodyText, bodyHtml),
      attachmentsJson: attachments,
      status: "received",
      isRead: false,
      isStarred: false,
      labelsJson: [],
      lastEventAt: createdAt,
      createdAt,
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ id: mailMessages.id });

  const msgId = inserted?.id ?? null;

  await db.insert(mailEvents).values({
    messageId: msgId,
    resendEmailId: emailId,
    eventType: "email.received",
    summary: `Kiruvchi xat: ${fromParsed.name || fromParsed.email} — ${subject}`,
    payloadJson: {
      from: fromParsed.email,
      to: toList,
      subject,
      attachmentsCount: attachments.length,
    },
    occurredAt: createdAt,
  });

  if (notifyTelegram && msgId) {
    const adminIds = await getAllAdminTelegramRecipients();
    const preview = escapeTgHtml(buildEmailSnippet(bodyText, bodyHtml).slice(0, 220));
    const tgText = [
      `<b>📩 Yangi Email [#MAIL-${msgId}]</b>`,
      `<b>Kimdan:</b> ${escapeTgHtml(fromParsed.name ? `${fromParsed.name} <${fromParsed.email}>` : fromParsed.email)}`,
      toList.length ? `<b>Qabul qilgan pochta:</b> <code>${escapeTgHtml(toList.join(", "))}</code>` : "",
      `<b>Mavzu:</b> ${escapeTgHtml(subject)}`,
      preview ? `\n<i>${preview}</i>` : "",
      attachments.length ? `\n📎 ${attachments.length} ta fayl biriktirilgan` : "",
      `\n<i>💡 To‘g‘ridan-to‘g‘ri shu xabarga javob (swipe reply) yozishingiz yoki tugmani bosishingiz mumkin.</i>`,
    ]
      .filter(Boolean)
      .join("\n");

    const replyMarkup = {
      inline_keyboard: [
        [
          { text: "✍️ Javob Berish", callback_data: `mail_reply:${msgId}` },
          { text: "✅ O'qildi", callback_data: `mail_read:${msgId}` },
        ],
        [
          { text: "⭐ Yulduzcha", callback_data: `mail_star:${msgId}` },
          { text: "🌐 Mail Sahifasi", url: "https://www.sweetmarket.uz/admin/mail" },
        ],
      ],
    };

    for (const chatId of adminIds) {
      void sendTelegramMessage(chatId, tgText, {
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      }).catch(() => {});
    }
  }

  return { inserted: Boolean(inserted), messageId: msgId };
}

export async function deliverAdminMailReplyFromTelegram(params: {
  messageId: number;
  replyText: string;
  adminLabel: string;
}): Promise<
  | { ok: true; fromEmail: string; toEmail: string; subject: string; resendId: string }
  | { ok: false; error: string }
> {
  if (!isDatabaseConfigured()) {
    return { ok: false, error: "Ma'lumotlar bazasi ulanmagan." };
  }
  const dbReady = await ensureDatabaseReady().catch(() => false);
  if (!dbReady) {
    return { ok: false, error: "Ma'lumotlar bazasi tayyor emas." };
  }
  if (!isResendConfigured()) {
    return { ok: false, error: "RESEND_API_KEY serverda sozlanmagan." };
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(mailMessages)
    .where(eq(mailMessages.id, params.messageId))
    .limit(1);
  if (!rows.length) {
    return { ok: false, error: `#MAIL-${params.messageId} xabari topilmadi.` };
  }
  const orig = rows[0];

  const aliases = await db
    .select()
    .from(mailSenderAliases)
    .where(eq(mailSenderAliases.isActive, true))
    .orderBy(desc(mailSenderAliases.isDefault), mailSenderAliases.id);

  // Match the exact SweetMarket mailbox that received the message so replies never go from wrong account
  const receivedAddrs = [...(orig.toEmails || []), ...(orig.ccEmails || [])].map((e) =>
    e.toLowerCase().trim()
  );
  const matchedAlias =
    aliases.find((a) => receivedAddrs.includes(a.email.toLowerCase().trim())) ||
    aliases.find((a) => a.isDefault) ||
    aliases[0];

  const fallbackFrom = parseSenderIdentity(getResendDefaultFrom());
  const fromEmail = matchedAlias?.email || fallbackFrom.email;
  const fromName = matchedAlias?.displayName || fallbackFrom.name || "SweetMarket";
  const fromHeader = formatFromHeader(fromName, fromEmail);

  const toEmail =
    orig.direction === "inbound"
      ? (orig.replyToEmails && orig.replyToEmails[0]) || orig.fromEmail
      : (orig.toEmails || []).find((e) => e && e !== "unknown@sweetmarket.uz") || "";

  if (!toEmail || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(toEmail)) {
    return { ok: false, error: "Qabul qiluvchi email manzili topilmadi." };
  }

  const cleanText = String(params.replyText || "").trim();
  if (!cleanText) {
    return { ok: false, error: "Javob matni bo'sh." };
  }

  const subject = orig.subject.toLowerCase().startsWith("re:")
    ? orig.subject
    : `Re: ${orig.subject}`;

  const logoBlock = buildBrandLogoHtml({
    displayName: fromName,
    email: fromEmail,
    avatarUrl: matchedAlias?.avatarUrl,
  });
  const escapedBodyHtml = cleanText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
  const fullHtml = sanitizeEmailHtml(
    `${logoBlock}<p>${escapedBodyHtml}</p>${matchedAlias?.signatureHtml || ""}`
  );

  const headers: Record<string, string> = {};
  if (orig.messageIdHeader) headers["In-Reply-To"] = orig.messageIdHeader;
  const refs = [orig.referencesHeader, orig.messageIdHeader].filter(Boolean).join(" ").trim();
  if (refs) headers["References"] = refs;

  const sendRes = await resendApi.sendEmail({
    from: fromHeader,
    to: [toEmail],
    subject,
    html: fullHtml,
    text: cleanText,
    headers: Object.keys(headers).length ? headers : undefined,
  });

  if (sendRes.error || !sendRes.data?.id) {
    return {
      ok: false,
      error: sendRes.error?.message || "Resend orqali javob yuborib bo'lmadi.",
    };
  }

  const resendId = sendRes.data.id;
  const [saved] = await db
    .insert(mailMessages)
    .values({
      resendEmailId: resendId,
      direction: "outbound",
      folder: "sent",
      threadKey: orig.threadKey,
      inReplyTo: orig.messageIdHeader || null,
      referencesHeader: refs || null,
      fromEmail: fromEmail.toLowerCase(),
      fromName,
      toEmails: [toEmail],
      subject,
      bodyText: cleanText,
      bodyHtml: fullHtml,
      snippet: buildEmailSnippet(cleanText, fullHtml),
      status: "sent",
      isRead: true,
      lastEventAt: new Date(),
      sentByAdmin: `Telegram (${params.adminLabel})`,
    })
    .returning();

  await Promise.all([
    db.insert(mailEvents).values({
      messageId: saved?.id ?? orig.id,
      resendEmailId: resendId,
      eventType: "email.sent",
      summary: `Telegramdan javob: ${fromEmail} → ${toEmail}`,
      payloadJson: { to: [toEmail], from: fromEmail, subject, via: "telegram" },
      occurredAt: new Date(),
    }),
    db
      .update(mailMessages)
      .set({ isRead: true, updatedAt: new Date() })
      .where(eq(mailMessages.id, orig.id)),
  ]);

  return { ok: true, fromEmail, toEmail, subject, resendId };
}

// ================= PUBLIC WEBHOOK ENDPOINT (POST /api/webhooks/resend) =================

export function registerResendWebhookRoute(app: express.Application): void {
  app.post("/api/webhooks/resend", async (req: any, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const webhookSecret = getResendWebhookSecret();
      if (!webhookSecret) {
        return res.status(503).json({
          error: "RESEND_WEBHOOK_SECRET serverda sozlanmagan.",
        });
      }

      const rawBody =
        typeof req.rawBody === "string" && req.rawBody.length > 0
          ? req.rawBody
          : JSON.stringify(req.body || {});

      const verified = verifyResendWebhookSignature({
        rawBody,
        svixId: req.headers["svix-id"],
        svixTimestamp: req.headers["svix-timestamp"],
        svixSignature: req.headers["svix-signature"],
        secret: webhookSecret,
      });

      if (!verified) {
        return res.status(401).json({ error: "Invalid webhook signature." });
      }

      const event = req.body || {};
      const eventType = String(event.type || "").trim();
      const data = event.data || {};
      const emailId = String(data.email_id || data.id || "").trim();

      if (!isDatabaseConfigured()) {
        return res.json({ received: true, stored: false });
      }
      const dbReady = await ensureDatabaseReady().catch(() => false);
      if (!dbReady) {
        return res.status(503).json({ error: "Database unavailable." });
      }

      const db = getDb();

      if (eventType === "email.received" && emailId) {
        await ingestInboundEmailFromResend(emailId, data, true);
        return res.json({ received: true, type: eventType });
      }

      if (emailId && eventType.startsWith("email.")) {
        const nextStatus = mapResendEventToStatus(eventType);
        const rows = await db
          .select({ id: mailMessages.id, status: mailMessages.status })
          .from(mailMessages)
          .where(eq(mailMessages.resendEmailId, emailId))
          .limit(1);

        let messageId: number | null = null;
        if (rows.length > 0) {
          messageId = rows[0].id;
          const currentPriority = STATUS_PRIORITY[rows[0].status] ?? 0;
          const nextPriority = STATUS_PRIORITY[nextStatus] ?? 0;
          if (nextPriority >= currentPriority) {
            await db
              .update(mailMessages)
              .set({
                status: nextStatus,
                lastEventAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(mailMessages.id, messageId));
          }
        }

        await db.insert(mailEvents).values({
          messageId,
          resendEmailId: emailId,
          eventType,
          summary: `${eventType}${data.to ? ` → ${Array.isArray(data.to) ? data.to.join(", ") : data.to}` : ""}`,
          payloadJson: {
            to: data.to,
            from: data.from,
            subject: data.subject,
            click: data.click,
            bounce: data.bounce,
          },
          occurredAt: new Date(),
        });
      }

      return res.json({ received: true, type: eventType });
    } catch (error) {
      console.error("Resend webhook error:", error);
      return res.status(500).json({ error: "Webhook processing failed." });
    }
  });
}

// ================= ADMIN ROUTER (/api/admin/mail/*) =================

export function registerMailAdminRoutes(router: Router): void {
  const ensureDb = async (res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: "Ma'lumotlar bazasi ulanmagan." });
      return null;
    }
    const ready = await ensureDatabaseReady().catch(() => false);
    if (!ready) {
      res.status(503).json({ error: "Ma'lumotlar bazasi tayyor emas." });
      return null;
    }
    await seedDefaultMailDataIfEmpty().catch(() => {});
    return getDb();
  };

  // 1. Workspace Status & Folder Counts (supports ?mailbox= account isolation + per-mailbox unread counters)
  router.get("/mail/status", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const mailboxFilter = String(req.query.mailbox || "").trim().toLowerCase();

      const allMsgs = await db
        .select({
          folder: mailMessages.folder,
          fromEmail: mailMessages.fromEmail,
          toEmails: mailMessages.toEmails,
          ccEmails: mailMessages.ccEmails,
          isRead: mailMessages.isRead,
          isStarred: mailMessages.isStarred,
          status: mailMessages.status,
          labelsJson: mailMessages.labelsJson,
        })
        .from(mailMessages)
        .limit(5000);

      const [aliases, templates] = await Promise.all([
        db.select().from(mailSenderAliases).orderBy(desc(mailSenderAliases.isDefault), mailSenderAliases.id),
        db.select().from(mailTemplates).orderBy(mailTemplates.category, mailTemplates.id),
      ]);

      const counts = {
        inbox: 0,
        unread: 0,
        starred: 0,
        sent: 0,
        scheduled: 0,
        drafts: 0,
        archive: 0,
        trash: 0,
        bounced: 0,
      };
      const labelCounts: Record<string, number> = {};
      const mailboxUnread: Record<string, number> = {};
      const mailboxTotals: Record<string, number> = {};
      for (const a of aliases) {
        const em = a.email.toLowerCase();
        mailboxUnread[em] = 0;
        mailboxTotals[em] = 0;
      }

      const belongsToMailbox = (
        m: { fromEmail: string; toEmails: string[]; ccEmails: string[] },
        mb: string
      ) =>
        m.fromEmail.toLowerCase() === mb ||
        (m.toEmails || []).some((e) => e.toLowerCase() === mb) ||
        (m.ccEmails || []).some((e) => e.toLowerCase() === mb);

      for (const m of allMsgs) {
        // Compute per-mailbox badges across all known aliases
        for (const a of aliases) {
          const em = a.email.toLowerCase();
          if (belongsToMailbox(m, em)) {
            if (m.folder !== "trash") {
              mailboxTotals[em] = (mailboxTotals[em] || 0) + 1;
            }
            if (m.folder === "inbox" && !m.isRead) {
              mailboxUnread[em] = (mailboxUnread[em] || 0) + 1;
            }
          }
        }

        if (mailboxFilter && !belongsToMailbox(m, mailboxFilter)) {
          continue;
        }

        if (m.folder === "inbox") {
          counts.inbox += 1;
          if (!m.isRead) counts.unread += 1;
        } else if (m.folder === "sent") counts.sent += 1;
        else if (m.folder === "scheduled") counts.scheduled += 1;
        else if (m.folder === "drafts") counts.drafts += 1;
        else if (m.folder === "archive") counts.archive += 1;
        else if (m.folder === "trash") counts.trash += 1;

        if (m.isStarred && m.folder !== "trash") counts.starred += 1;
        if (m.status === "bounced" || m.status === "failed") counts.bounced += 1;

        if (Array.isArray(m.labelsJson) && m.folder !== "trash") {
          for (const lbl of m.labelsJson) {
            labelCounts[lbl] = (labelCounts[lbl] || 0) + 1;
          }
        }
      }

      return res.json({
        configured: isResendConfigured(),
        webhookSecretConfigured: Boolean(getResendWebhookSecret()),
        defaultFrom: getResendDefaultFrom(),
        counts,
        mailboxUnread,
        mailboxTotals,
        labels: Object.entries(labelCounts).map(([name, count]) => ({ name, count })),
        aliases,
        templates,
      });
    } catch (error) {
      console.error("Mail status error:", error);
      return res.status(500).json({ error: "Mail holatini yuklab bo'lmadi." });
    }
  });

  // 2. List Messages (filtered + searchable)
  router.get("/mail/messages", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const folder = String(req.query.folder || "inbox").toLowerCase();
      const search = String(req.query.search || "").trim().toLowerCase();
      const label = String(req.query.label || "").trim().toLowerCase();
      const mailbox = String(req.query.mailbox || "").trim().toLowerCase();
      const unreadOnly = req.query.unread === "1" || req.query.unread === "true";
      const starredOnly = folder === "starred" || req.query.starred === "1";

      const rows = await db
        .select({
          id: mailMessages.id,
          resendEmailId: mailMessages.resendEmailId,
          direction: mailMessages.direction,
          folder: mailMessages.folder,
          threadKey: mailMessages.threadKey,
          fromEmail: mailMessages.fromEmail,
          fromName: mailMessages.fromName,
          toEmails: mailMessages.toEmails,
          ccEmails: mailMessages.ccEmails,
          subject: mailMessages.subject,
          snippet: mailMessages.snippet,
          attachmentsJson: mailMessages.attachmentsJson,
          status: mailMessages.status,
          scheduledAt: mailMessages.scheduledAt,
          isRead: mailMessages.isRead,
          isStarred: mailMessages.isStarred,
          labelsJson: mailMessages.labelsJson,
          lastEventAt: mailMessages.lastEventAt,
          createdAt: mailMessages.createdAt,
        })
        .from(mailMessages)
        .orderBy(desc(mailMessages.createdAt))
        .limit(500);

      const filtered = rows.filter((m) => {
        if (starredOnly) {
          if (!m.isStarred || m.folder === "trash") return false;
        } else if (folder !== "all" && VALID_FOLDERS.has(folder)) {
          if (m.folder !== folder) return false;
        }
        if (unreadOnly && m.isRead) return false;
        if (label) {
          const hasLabel = (m.labelsJson || []).some((l) => l.toLowerCase() === label);
          if (!hasLabel) return false;
        }
        if (mailbox) {
          const inFrom = m.fromEmail.toLowerCase() === mailbox;
          const inTo = (m.toEmails || []).some((e) => e.toLowerCase() === mailbox);
          const inCc = (m.ccEmails || []).some((e) => e.toLowerCase() === mailbox);
          if (!inFrom && !inTo && !inCc) return false;
        }
        if (search) {
          const hay = [
            m.subject,
            m.snippet || "",
            m.fromEmail,
            m.fromName || "",
            (m.toEmails || []).join(" "),
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      // Count messages per threadKey so UI can display Gmail thread counts like (3)
      const threadCounts: Record<string, number> = {};
      for (const r of rows) {
        if (r.folder !== "trash") {
          threadCounts[r.threadKey] = (threadCounts[r.threadKey] || 0) + 1;
        }
      }

      return res.json({
        messages: filtered.map((m) => ({
          ...m,
          attachmentCount: Array.isArray(m.attachmentsJson) ? m.attachmentsJson.length : 0,
          threadCount: threadCounts[m.threadKey] || 1,
        })),
      });
    } catch (error) {
      console.error("Mail list error:", error);
      return res.status(500).json({ error: "Xabarlarni yuklab bo'lmadi." });
    }
  });

  // 3. Single Message + Full Conversation Thread + Events
  router.get("/mail/messages/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri xabar ID." });

      const found = await db.select().from(mailMessages).where(eq(mailMessages.id, id)).limit(1);
      if (found.length === 0) return res.status(404).json({ error: "Xabar topilmadi." });

      const message = found[0];
      const thread = await db
        .select()
        .from(mailMessages)
        .where(eq(mailMessages.threadKey, message.threadKey))
        .orderBy(mailMessages.createdAt);

      const events = await db
        .select()
        .from(mailEvents)
        .where(
          message.resendEmailId
            ? or(
                eq(mailEvents.messageId, message.id),
                eq(mailEvents.resendEmailId, message.resendEmailId)
              )
            : eq(mailEvents.messageId, message.id)
        )
        .orderBy(desc(mailEvents.occurredAt))
        .limit(50);

      // Mark thread unread inbound messages read on explicit open
      if (!message.isRead && req.query.markRead !== "0") {
        await db
          .update(mailMessages)
          .set({ isRead: true, updatedAt: new Date() })
          .where(eq(mailMessages.id, message.id));
        message.isRead = true;
      }

      return res.json({
        message: {
          ...message,
          bodyHtml: message.bodyHtml ? sanitizeEmailHtml(message.bodyHtml) : null,
        },
        thread: thread.map((t) => ({
          ...t,
          bodyHtml: t.bodyHtml ? sanitizeEmailHtml(t.bodyHtml) : null,
        })),
        events,
      });
    } catch (error) {
      console.error("Mail detail error:", error);
      return res.status(500).json({ error: "Xabar tafsilotlarini yuklab bo'lmadi." });
    }
  });

  // 4. Send Email / Save Draft / Reply / Forward / Schedule
  router.post("/mail/messages/send", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const body = req.body || {};
      const saveAsDraft = Boolean(body.saveAsDraft);
      const draftId = parseId(body.draftId);
      const fromRaw = String(body.from || getResendDefaultFrom()).trim();
      const fromParsed = parseSenderIdentity(fromRaw);
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(fromParsed.email)) {
        return res.status(400).json({ error: "Yuboruvchi email manzili noto'g'ri." });
      }
      const fromHeader = formatFromHeader(body.fromName || fromParsed.name, fromParsed.email);

      const toList = normalizeEmailList(body.to);
      const ccList = normalizeEmailList(body.cc);
      const bccList = normalizeEmailList(body.bcc);
      const replyToList = normalizeEmailList(body.replyTo);
      const subject = String(body.subject || "").trim().slice(0, 500) || "(Mavzusiz)";
      const rawHtml = typeof body.html === "string" ? body.html : "";
      const rawText = typeof body.text === "string" ? body.text : "";
      const safeHtml = rawHtml ? sanitizeEmailHtml(rawHtml) : "";
      const tags = sanitizeTags(body.tags);
      const labels = sanitizeLabels(body.labels);
      const inReplyTo = typeof body.inReplyTo === "string" ? body.inReplyTo.trim() || null : null;
      const referencesHeader =
        typeof body.references === "string" ? body.references.trim() || null : inReplyTo;

      let scheduledAtDate: Date | null = null;
      if (body.scheduledAt) {
        const parsedDate = new Date(String(body.scheduledAt));
        if (Number.isNaN(parsedDate.getTime())) {
          return res.status(400).json({ error: "Rejalashtirilgan vaqt noto'g'ri." });
        }
        if (parsedDate.getTime() < Date.now() + 60 * 1000) {
          return res.status(400).json({ error: "Rejalashtirilgan vaqt kamida 1 daqiqa kelajakda bo'lishi kerak." });
        }
        if (parsedDate.getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000) {
          return res.status(400).json({ error: "Resend maksimal 30 kun oldinga rejalashtirishni qo'llaydi." });
        }
        scheduledAtDate = parsedDate;
      }

      // Validate attachments
      const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
      if (rawAttachments.length > MAX_ATTACHMENTS_COUNT) {
        return res.status(400).json({ error: `Maksimal ${MAX_ATTACHMENTS_COUNT} ta fayl biriktirish mumkin.` });
      }
      let totalBase64Bytes = 0;
      const resendAttachments: Array<{ filename: string; content: string; content_type?: string }> = [];
      const metaAttachments: MailAttachmentMeta[] = [];

      for (let i = 0; i < rawAttachments.length; i++) {
        const att = rawAttachments[i];
        const filename = String(att?.filename || `file-${i + 1}`)
          .replace(/[\\/]/g, "_")
          .slice(0, 140);
        const contentBase64 = String(att?.content || "").replace(/^data:[^;]+;base64,/, "").trim();
        const contentType = String(att?.contentType || "application/octet-stream").slice(0, 120);
        if (!contentBase64) continue;
        totalBase64Bytes += contentBase64.length;
        if (totalBase64Bytes > MAX_TOTAL_ATTACHMENT_BASE64_BYTES) {
          return res.status(400).json({ error: "Umumiy fayl hajmi 5 MB dan oshmasligi kerak." });
        }
        resendAttachments.push({ filename, content: contentBase64, content_type: contentType });
        metaAttachments.push({
          id: `out-${Date.now()}-${i}`,
          filename,
          contentType,
          sizeBytes: Math.floor((contentBase64.length * 3) / 4),
        });
      }

      const threadKey =
        (typeof body.threadKey === "string" && body.threadKey.trim()) ||
        computeThreadKey({ referencesHeader, inReplyTo, subject });

      const actorLabel = req.auth?.isMasterAdmin ? "Master Admin" : req.auth?.role || "Admin";

      if (saveAsDraft) {
        const draftPayload = {
          direction: "outbound",
          folder: "drafts",
          threadKey,
          inReplyTo,
          referencesHeader,
          fromEmail: fromParsed.email,
          fromName: fromParsed.name,
          toEmails: toList,
          ccEmails: ccList,
          bccEmails: bccList,
          replyToEmails: replyToList,
          subject,
          bodyText: rawText || null,
          bodyHtml: safeHtml || null,
          snippet: buildEmailSnippet(rawText, safeHtml),
          attachmentsJson: metaAttachments,
          tagsJson: tags,
          status: "draft",
          scheduledAt: scheduledAtDate,
          isRead: true,
          labelsJson: labels,
          sentByAdmin: actorLabel,
          updatedAt: new Date(),
        };

        if (draftId) {
          const [updated] = await db
            .update(mailMessages)
            .set(draftPayload)
            .where(and(eq(mailMessages.id, draftId), eq(mailMessages.folder, "drafts")))
            .returning();
          if (updated) return res.json({ message: updated, savedAsDraft: true });
        }

        const [created] = await db.insert(mailMessages).values(draftPayload).returning();
        return res.json({ message: created, savedAsDraft: true });
      }

      if (toList.length === 0) {
        return res.status(400).json({ error: "Kamida bitta qabul qiluvchi (To) email kiriting." });
      }
      if (!safeHtml && !rawText.trim()) {
        return res.status(400).json({ error: "Xabar matnini kiriting." });
      }

      let finalHtml = safeHtml;
      if (body.includeLogo === true && finalHtml) {
        const [matchedAlias] = await db
          .select({
            displayName: mailSenderAliases.displayName,
            email: mailSenderAliases.email,
            avatarUrl: mailSenderAliases.avatarUrl,
          })
          .from(mailSenderAliases)
          .where(eq(mailSenderAliases.email, fromParsed.email))
          .limit(1);
        const logoHeader = buildBrandLogoHtml({
          displayName: matchedAlias?.displayName || fromParsed.name || "SweetMarket",
          email: matchedAlias?.email || fromParsed.email,
          avatarUrl: matchedAlias?.avatarUrl,
        });
        if (logoHeader) {
          finalHtml = `${logoHeader}${finalHtml}`;
        }
      }

      const headers: Record<string, string> = {};
      if (inReplyTo) headers["In-Reply-To"] = inReplyTo;
      if (referencesHeader) headers["References"] = referencesHeader;

      const sendResult = await resendApi.sendEmail({
        from: fromHeader,
        to: toList,
        subject,
        cc: ccList.length ? ccList : undefined,
        bcc: bccList.length ? bccList : undefined,
        reply_to: replyToList.length ? replyToList : undefined,
        html: finalHtml || undefined,
        text: rawText.trim() || buildEmailSnippet(rawText, finalHtml),
        headers: Object.keys(headers).length ? headers : undefined,
        scheduled_at: scheduledAtDate ? scheduledAtDate.toISOString() : undefined,
        tags: tags.length ? tags : undefined,
        attachments: resendAttachments.length ? resendAttachments : undefined,
      });

      if (sendResult.error || !sendResult.data?.id) {
        return res.status(sendResult.error?.statusCode || 502).json({
          error: sendResult.error?.message || "Resend orqali yuborib bo'lmadi.",
        });
      }

      const resendId = sendResult.data.id;
      const targetFolder = scheduledAtDate ? "scheduled" : "sent";
      const targetStatus = scheduledAtDate ? "scheduled" : "sent";

      const values = {
        resendEmailId: resendId,
        direction: "outbound",
        folder: targetFolder,
        threadKey,
        inReplyTo,
        referencesHeader,
        fromEmail: fromParsed.email,
        fromName: fromParsed.name,
        toEmails: toList,
        ccEmails: ccList,
        bccEmails: bccList,
        replyToEmails: replyToList,
        subject,
        bodyText: rawText.trim() || null,
        bodyHtml: finalHtml || null,
        snippet: buildEmailSnippet(rawText, finalHtml),
        attachmentsJson: metaAttachments,
        tagsJson: tags,
        status: targetStatus,
        scheduledAt: scheduledAtDate,
        isRead: true,
        labelsJson: labels,
        lastEventAt: new Date(),
        sentByAdmin: actorLabel,
        updatedAt: new Date(),
      };

      let savedMessage: any;
      if (draftId) {
        const [updated] = await db
          .update(mailMessages)
          .set(values)
          .where(and(eq(mailMessages.id, draftId), eq(mailMessages.folder, "drafts")))
          .returning();
        savedMessage = updated;
      }
      if (!savedMessage) {
        const [inserted] = await db.insert(mailMessages).values(values).returning();
        savedMessage = inserted;
      }

      await db.insert(mailEvents).values({
        messageId: savedMessage.id,
        resendEmailId: resendId,
        eventType: scheduledAtDate ? "email.scheduled" : "email.sent",
        summary: `${scheduledAtDate ? "Rejalashtirildi" : "Yuborildi"} → ${toList.join(", ")}`,
        payloadJson: { to: toList, subject, scheduledAt: scheduledAtDate?.toISOString() || null },
        occurredAt: new Date(),
      });

      return res.json({ message: savedMessage, resendId });
    } catch (error) {
      console.error("Mail send error:", error);
      return res.status(500).json({ error: "Xabar yuborishda xatolik yuz berdi." });
    }
  });

  // 5. Batch Send (up to 100 emails)
  router.post("/mail/messages/batch", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const items = Array.isArray(req.body?.emails) ? req.body.emails : [];
      if (items.length === 0 || items.length > 100) {
        return res.status(400).json({ error: "Batch uchun 1 dan 100 tagacha email kiriting." });
      }

      const fromRaw = String(req.body?.from || getResendDefaultFrom()).trim();
      const fromParsed = parseSenderIdentity(fromRaw);
      const fromHeader = formatFromHeader(req.body?.fromName || fromParsed.name, fromParsed.email);

      const payloads = [];
      for (const item of items) {
        const toList = normalizeEmailList(item?.to);
        if (!toList.length) continue;
        const subject = String(item?.subject || req.body?.subject || "(Mavzusiz)").trim().slice(0, 500);
        const html = sanitizeEmailHtml(item?.html || req.body?.html || "");
        const text = String(item?.text || req.body?.text || "").trim();
        payloads.push({
          from: fromHeader,
          to: toList,
          subject,
          html: html || undefined,
          text: text || buildEmailSnippet(text, html),
        });
      }

      if (payloads.length === 0) {
        return res.status(400).json({ error: "To'g'ri email manzillari topilmadi." });
      }

      const batchRes = await resendApi.sendBatchEmails(payloads);
      if (batchRes.error || !batchRes.data?.data) {
        return res.status(batchRes.error?.statusCode || 502).json({
          error: batchRes.error?.message || "Batch yuborishda xatolik.",
        });
      }

      const actorLabel = req.auth?.isMasterAdmin ? "Master Admin" : req.auth?.role || "Admin";
      for (let i = 0; i < payloads.length; i++) {
        const p = payloads[i];
        const resendId = batchRes.data.data[i]?.id || null;
        await db
          .insert(mailMessages)
          .values({
            resendEmailId: resendId,
            direction: "outbound",
            folder: "sent",
            threadKey: computeThreadKey({ subject: p.subject }),
            fromEmail: fromParsed.email,
            fromName: fromParsed.name,
            toEmails: p.to,
            subject: p.subject,
            bodyText: p.text || null,
            bodyHtml: p.html || null,
            snippet: buildEmailSnippet(p.text, p.html),
            status: "sent",
            isRead: true,
            labelsJson: ["Batch"],
            lastEventAt: new Date(),
            sentByAdmin: actorLabel,
          })
          .onConflictDoNothing();
      }

      return res.json({ sentCount: batchRes.data.data.length, ids: batchRes.data.data });
    } catch (error) {
      console.error("Batch send error:", error);
      return res.status(500).json({ error: "Batch yuborib bo'lmadi." });
    }
  });

  // 6. Update message (read, star, folder, labels, reschedule)
  router.patch("/mail/messages/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri xabar ID." });

      const found = await db.select().from(mailMessages).where(eq(mailMessages.id, id)).limit(1);
      if (!found.length) return res.status(404).json({ error: "Xabar topilmadi." });
      const existing = found[0];

      const patch: Record<string, any> = { updatedAt: new Date() };
      if (typeof req.body?.isRead === "boolean") patch.isRead = req.body.isRead;
      if (typeof req.body?.isStarred === "boolean") patch.isStarred = req.body.isStarred;
      if (typeof req.body?.folder === "string" && VALID_FOLDERS.has(req.body.folder)) {
        patch.folder = req.body.folder;
      }
      if (req.body?.labels !== undefined) {
        patch.labelsJson = sanitizeLabels(req.body.labels);
      }

      // Reschedule via Resend API
      if (req.body?.scheduledAt && existing.resendEmailId && existing.status === "scheduled") {
        const nextDate = new Date(String(req.body.scheduledAt));
        if (Number.isNaN(nextDate.getTime()) || nextDate.getTime() < Date.now() + 60 * 1000) {
          return res.status(400).json({ error: "Yangi vaqt kamida 1 daqiqa kelajakda bo'lishi kerak." });
        }
        const upd = await resendApi.updateEmail(existing.resendEmailId, {
          scheduled_at: nextDate.toISOString(),
        });
        if (upd.error) {
          return res.status(upd.error.statusCode || 502).json({ error: upd.error.message });
        }
        patch.scheduledAt = nextDate;
      }

      const [updated] = await db
        .update(mailMessages)
        .set(patch)
        .where(eq(mailMessages.id, id))
        .returning();

      return res.json({ message: updated });
    } catch (error) {
      console.error("Mail update error:", error);
      return res.status(500).json({ error: "Xabarni yangilab bo'lmadi." });
    }
  });

  // 7. Cancel scheduled email via Resend
  router.post("/mail/messages/:id/cancel", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri xabar ID." });

      const found = await db.select().from(mailMessages).where(eq(mailMessages.id, id)).limit(1);
      if (!found.length) return res.status(404).json({ error: "Xabar topilmadi." });
      const msg = found[0];
      if (!msg.resendEmailId) {
        return res.status(400).json({ error: "Bu xabar Resend ID ga ega emas." });
      }

      const cancelRes = await resendApi.cancelEmail(msg.resendEmailId);
      if (cancelRes.error) {
        return res.status(cancelRes.error.statusCode || 502).json({ error: cancelRes.error.message });
      }

      const [updated] = await db
        .update(mailMessages)
        .set({ status: "canceled", folder: "drafts", scheduledAt: null, updatedAt: new Date() })
        .where(eq(mailMessages.id, id))
        .returning();

      await db.insert(mailEvents).values({
        messageId: id,
        resendEmailId: msg.resendEmailId,
        eventType: "email.canceled",
        summary: "Rejalashtirilgan xat bekor qilindi",
        occurredAt: new Date(),
      });

      return res.json({ message: updated });
    } catch (error) {
      console.error("Mail cancel error:", error);
      return res.status(500).json({ error: "Xatni bekor qilib bo'lmadi." });
    }
  });

  // 8. Bulk actions
  router.post("/mail/messages/bulk", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const ids = Array.isArray(req.body?.ids)
        ? (req.body.ids.map((v: any) => parseId(v)).filter((v: number | null): v is number => v !== null))
        : [];
      const action = String(req.body?.action || "");
      if (ids.length === 0) return res.status(400).json({ error: "Xabarlar tanlanmagan." });

      if (action === "mark_read") {
        await db.update(mailMessages).set({ isRead: true, updatedAt: new Date() }).where(inArray(mailMessages.id, ids));
      } else if (action === "mark_unread") {
        await db.update(mailMessages).set({ isRead: false, updatedAt: new Date() }).where(inArray(mailMessages.id, ids));
      } else if (action === "star") {
        await db.update(mailMessages).set({ isStarred: true, updatedAt: new Date() }).where(inArray(mailMessages.id, ids));
      } else if (action === "unstar") {
        await db.update(mailMessages).set({ isStarred: false, updatedAt: new Date() }).where(inArray(mailMessages.id, ids));
      } else if (action === "archive") {
        await db.update(mailMessages).set({ folder: "archive", updatedAt: new Date() }).where(inArray(mailMessages.id, ids));
      } else if (action === "trash") {
        await db.update(mailMessages).set({ folder: "trash", updatedAt: new Date() }).where(inArray(mailMessages.id, ids));
      } else if (action === "restore") {
        await db.update(mailMessages).set({ folder: "inbox", updatedAt: new Date() }).where(inArray(mailMessages.id, ids));
      } else if (action === "delete") {
        await db.delete(mailMessages).where(inArray(mailMessages.id, ids));
      } else {
        return res.status(400).json({ error: "Noto'g'ri amal." });
      }

      return res.json({ ok: true, count: ids.length });
    } catch (error) {
      console.error("Mail bulk error:", error);
      return res.status(500).json({ error: "Ommaviy amal bajarilmadi." });
    }
  });

  // 9. Delete single message
  router.delete("/mail/messages/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri xabar ID." });

      await db.delete(mailMessages).where(eq(mailMessages.id, id));
      return res.json({ ok: true });
    } catch (error) {
      console.error("Mail delete error:", error);
      return res.status(500).json({ error: "Xabarni o'chirib bo'lmadi." });
    }
  });

  // 10. Manual / Auto Sync from Resend API (inbound + outbound + diagnostics)
  router.post("/mail/sync", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      if (!isResendConfigured()) {
        return res.status(503).json({ error: "RESEND_API_KEY sozlanmagan." });
      }

      let inboundImported = 0;
      let outboundImported = 0;
      const warnings: string[] = [];

      const [recRes, sentRes, domainsRes, webhooksRes] = await Promise.all([
        resendApi.listReceivedEmails({ limit: 30 }),
        resendApi.listEmails({ limit: 30 }),
        resendApi.listDomains(),
        resendApi.listWebhooks(),
      ]);

      // 1) Inspect domain receiving capability & webhook registration
      const domainList = domainsRes.data?.data || [];
      const receivingDomains = domainList.filter(
        (d) => (d.capabilities?.receiving || "").toLowerCase() === "enabled"
      );
      const webhookList = webhooksRes.data?.data || [];
      const currentOrigin = resolvePublicHttpsOrigin(
        req.get("x-forwarded-host") || req.get("host"),
        req.protocol
      );
      const hasReceivingWebhook = webhookList.some(
        (w) =>
          w.status !== "disabled" &&
          Array.isArray(w.events) &&
          w.events.includes("email.received") &&
          (!currentOrigin || String(w.endpoint || "").includes("/api/webhooks/resend"))
      );
      const webhookSecretConfigured = Boolean(getResendWebhookSecret());

      let restrictedApiKey = false;
      if (recRes.error) {
        const msg = recRes.error.message || "";
        if (
          recRes.error.statusCode === 401 ||
          recRes.error.statusCode === 403 ||
          /restrict|permission|authorized|sending only/i.test(msg)
        ) {
          restrictedApiKey = true;
          warnings.push(
            "RESEND_API_KEY faqat yuborish (Sending access) ruxsatiga ega. Kiruvchi xatlarni o‘qish uchun Resend’da 'Full access' API kalit yarating va Vercel’da yangilang."
          );
        } else {
          warnings.push(`Kiruvchi sinxronizatsiya: ${msg}`);
        }
      } else if (recRes.data?.data?.length) {
        const recItems = recRes.data.data;
        const recIds = recIdsFromList(recItems);
        const existingRows = recIds.length
          ? await db
              .select({ resendEmailId: mailMessages.resendEmailId })
              .from(mailMessages)
              .where(inArray(mailMessages.resendEmailId, recIds))
          : [];
        const existingSet = new Set(
          existingRows.map((r) => r.resendEmailId).filter((v): v is string => Boolean(v))
        );
        const newInbound = recItems.filter((item) => item.id && !existingSet.has(item.id));

        for (let i = 0; i < newInbound.length; i += 5) {
          const chunk = newInbound.slice(i, i + 5);
          const results = await Promise.all(
            chunk.map((item) => ingestInboundEmailFromResend(item.id, item, false))
          );
          for (const r of results) {
            if (r.inserted) inboundImported += 1;
          }
        }
      }

      if (domainList.length > 0 && receivingDomains.length === 0) {
        warnings.push(
          "Resend’da domeningiz uchun 'Receiving' (kiruvchi pochta) yoqilmagan. Resend Dashboard → Domains bo‘limida Receiving’ni yoqing."
        );
      }

      // Sync sent (outbound) emails
      if (sentRes.error) {
        warnings.push(`Yuborilgan sinxronizatsiya: ${sentRes.error.message}`);
      } else if (sentRes.data?.data?.length) {
        const sentItems = sentRes.data.data;
        const sentIds = recIdsFromList(sentItems);
        const existingSent = sentIds.length
          ? await db
              .select({
                id: mailMessages.id,
                resendEmailId: mailMessages.resendEmailId,
                status: mailMessages.status,
              })
              .from(mailMessages)
              .where(inArray(mailMessages.resendEmailId, sentIds))
          : [];
        const existingMap = new Map(
          existingSent
            .filter((r) => r.resendEmailId)
            .map((r) => [r.resendEmailId as string, r])
        );

        const toInsert: typeof sentItems = [];
        for (const item of sentItems) {
          const mappedStatus = item.last_event
            ? mapResendEventToStatus(`email.${item.last_event}`)
            : item.scheduled_at
              ? "scheduled"
              : "sent";
          const found = existingMap.get(item.id);
          if (found) {
            const cur = STATUS_PRIORITY[found.status] ?? 0;
            const nxt = STATUS_PRIORITY[mappedStatus] ?? 0;
            if (nxt > cur) {
              await db
                .update(mailMessages)
                .set({ status: mappedStatus, lastEventAt: new Date(), updatedAt: new Date() })
                .where(eq(mailMessages.id, found.id));
            }
          } else {
            toInsert.push(item);
          }
        }

        for (let i = 0; i < toInsert.length; i += 5) {
          const chunk = toInsert.slice(i, i + 5);
          await Promise.all(
            chunk.map(async (item) => {
              const mappedStatus = item.last_event
                ? mapResendEventToStatus(`email.${item.last_event}`)
                : item.scheduled_at
                  ? "scheduled"
                  : "sent";
              const detailRes = await resendApi.getEmail(item.id);
              const d = detailRes.data || item;
              const fromParsed = parseSenderIdentity(d.from || getResendDefaultFrom());
              const html = (d as any).html ? sanitizeEmailHtml((d as any).html) : null;
              const text = (d as any).text || null;
              const createdAt =
                d.created_at && !Number.isNaN(Date.parse(d.created_at))
                  ? new Date(d.created_at)
                  : new Date();
              const scheduledAt =
                d.scheduled_at && !Number.isNaN(Date.parse(d.scheduled_at))
                  ? new Date(d.scheduled_at)
                  : null;

              const [ins] = await db
                .insert(mailMessages)
                .values({
                  resendEmailId: item.id,
                  direction: "outbound",
                  folder: scheduledAt && mappedStatus === "scheduled" ? "scheduled" : "sent",
                  threadKey: computeThreadKey({ subject: d.subject }),
                  fromEmail: fromParsed.email,
                  fromName: fromParsed.name,
                  toEmails: normalizeEmailList(d.to),
                  ccEmails: normalizeEmailList(d.cc),
                  bccEmails: normalizeEmailList(d.bcc),
                  replyToEmails: normalizeEmailList(d.reply_to),
                  subject: String(d.subject || "(Mavzusiz)").slice(0, 500),
                  bodyText: text,
                  bodyHtml: html,
                  snippet: buildEmailSnippet(text, html),
                  status: mappedStatus,
                  scheduledAt,
                  isRead: true,
                  lastEventAt: createdAt,
                  createdAt,
                  updatedAt: new Date(),
                })
                .onConflictDoNothing()
                .returning({ id: mailMessages.id });
              if (ins?.id) outboundImported += 1;
            })
          );
        }
      }

      return res.json({
        inboundImported,
        outboundImported,
        warnings,
        diagnostics: {
          restrictedApiKey,
          receivingEnabled: receivingDomains.length > 0,
          receivingDomainCount: receivingDomains.length,
          webhookSecretConfigured,
          hasReceivingWebhook,
          totalReceivedOnResend: recRes.data?.data?.length ?? 0,
        },
      });
    } catch (error) {
      console.error("Mail sync error:", error);
      return res.status(500).json({ error: "Resend sinxronizatsiyasida xatolik." });
    }
  });

  // 11. Fetch fresh signed download URL for an attachment
  router.get(
    "/mail/messages/:id/attachments/:attachmentId",
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        setNoStoreHeaders(res);
        const db = await ensureDb(res);
        if (!db) return;

        const id = parseId(req.params.id);
        const attachmentId = String(req.params.attachmentId || "").trim();
        if (!id || !attachmentId) return res.status(400).json({ error: "Noto'g'ri parametr." });

        const found = await db.select().from(mailMessages).where(eq(mailMessages.id, id)).limit(1);
        if (!found.length) return res.status(404).json({ error: "Xabar topilmadi." });
        const msg = found[0];
        if (!msg.resendEmailId) return res.status(404).json({ error: "Biriktirma topilmadi." });

        const attRes =
          msg.direction === "inbound"
            ? await resendApi.getReceivedAttachment(msg.resendEmailId, attachmentId)
            : await resendApi.getSentAttachment(msg.resendEmailId, attachmentId);

        if (attRes.error || !attRes.data?.download_url) {
          return res.status(attRes.error?.statusCode || 404).json({
            error: attRes.error?.message || "Yuklab olish havolasi olinmadi.",
          });
        }

        return res.json({ attachment: attRes.data });
      } catch (error) {
        console.error("Attachment URL error:", error);
        return res.status(500).json({ error: "Biriktirmani yuklab bo'lmadi." });
      }
    }
  );

  // 12. Sender Aliases CRUD
  router.get("/mail/aliases", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      const aliases = await db
        .select()
        .from(mailSenderAliases)
        .orderBy(desc(mailSenderAliases.isDefault), mailSenderAliases.id);
      return res.json({ aliases });
    } catch (error) {
      return res.status(500).json({ error: "Aliaslarni yuklab bo'lmadi." });
    }
  });

  router.post("/mail/aliases", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const email = String(req.body?.email || "").trim().toLowerCase();
      const displayName = String(req.body?.displayName || "").trim().slice(0, 120);
      const avatarUrl = sanitizeAvatarUrl(req.body?.avatarUrl);
      const signatureHtml = req.body?.signatureHtml ? sanitizeEmailHtml(req.body.signatureHtml) : null;
      const isDefault = Boolean(req.body?.isDefault);

      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || !displayName) {
        return res.status(400).json({ error: "Ism va to'g'ri email kiriting." });
      }
      if (isDefault) {
        await db.update(mailSenderAliases).set({ isDefault: false });
      }
      const [created] = await db
        .insert(mailSenderAliases)
        .values({ displayName, email, avatarUrl, signatureHtml, isDefault, isActive: true })
        .returning();
      return res.json({ alias: created });
    } catch (error: any) {
      if (error?.code === "23505") {
        return res.status(409).json({ error: "Bu email alias allaqachon mavjud." });
      }
      return res.status(500).json({ error: "Alias yaratib bo'lmadi." });
    }
  });

  router.patch("/mail/aliases/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri ID." });

      const patch: Record<string, any> = { updatedAt: new Date() };
      if (typeof req.body?.displayName === "string" && req.body.displayName.trim()) {
        patch.displayName = req.body.displayName.trim().slice(0, 120);
      }
      if (req.body?.avatarUrl !== undefined) {
        patch.avatarUrl = sanitizeAvatarUrl(req.body.avatarUrl);
      }
      if (req.body?.signatureHtml !== undefined) {
        patch.signatureHtml = req.body.signatureHtml ? sanitizeEmailHtml(req.body.signatureHtml) : null;
      }
      if (typeof req.body?.isActive === "boolean") patch.isActive = req.body.isActive;
      if (req.body?.isDefault === true) {
        await db.update(mailSenderAliases).set({ isDefault: false });
        patch.isDefault = true;
      }
      const [updated] = await db
        .update(mailSenderAliases)
        .set(patch)
        .where(eq(mailSenderAliases.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: "Alias topilmadi." });
      return res.json({ alias: updated });
    } catch (error) {
      return res.status(500).json({ error: "Alias yangilanmadi." });
    }
  });

  router.delete("/mail/aliases/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri ID." });
      await db.delete(mailSenderAliases).where(eq(mailSenderAliases.id, id));
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Alias o'chirilmadi." });
    }
  });

  // 13. Email Templates CRUD
  router.get("/mail/templates", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      const templates = await db
        .select()
        .from(mailTemplates)
        .orderBy(mailTemplates.category, mailTemplates.id);
      return res.json({ templates });
    } catch (error) {
      return res.status(500).json({ error: "Shablonlarni yuklab bo'lmadi." });
    }
  });

  router.post("/mail/templates", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      const name = String(req.body?.name || "").trim().slice(0, 120);
      const category = String(req.body?.category || "Umumiy").trim().slice(0, 60);
      const subject = String(req.body?.subject || "").trim().slice(0, 300);
      const bodyHtml = sanitizeEmailHtml(req.body?.bodyHtml || "");
      const bodyText = typeof req.body?.bodyText === "string" ? req.body.bodyText : null;
      if (!name || !subject || !bodyHtml) {
        return res.status(400).json({ error: "Nomi, mavzusi va matnini kiriting." });
      }
      const [created] = await db
        .insert(mailTemplates)
        .values({ name, category, subject, bodyHtml, bodyText })
        .returning();
      return res.json({ template: created });
    } catch (error) {
      return res.status(500).json({ error: "Shablon yaratib bo'lmadi." });
    }
  });

  router.delete("/mail/templates/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri ID." });
      await db.delete(mailTemplates).where(eq(mailTemplates.id, id));
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Shablon o'chirilmadi." });
    }
  });

  // 14. Domains API (Resend)
  router.get("/mail/domains", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.listDomains();
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ domains: r.data?.data || [] });
    } catch (error) {
      return res.status(500).json({ error: "Domenlarni yuklab bo'lmadi." });
    }
  });

  router.get("/mail/domains/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.getDomain(String(req.params.id));
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ domain: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Domen ma'lumotlari olinmadi." });
    }
  });

  router.post("/mail/domains", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const name = String(req.body?.name || "").trim().toLowerCase();
      if (!name || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(name)) {
        return res.status(400).json({ error: "To'g'ri domen nomini kiriting (masalan: sweetmarket.uz)." });
      }
      const r = await resendApi.createDomain({
        name,
        region: typeof req.body?.region === "string" ? req.body.region : "eu-west-1",
        capabilities: {
          sending: "enabled",
          receiving: "enabled",
        },
      });
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ domain: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Domen qo'shib bo'lmadi." });
    }
  });

  router.post("/mail/domains/:id/verify", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.verifyDomain(String(req.params.id));
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true, data: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Domenni tekshirib bo'lmadi." });
    }
  });

  router.delete("/mail/domains/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.deleteDomain(String(req.params.id));
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Domenni o'chirib bo'lmadi." });
    }
  });

  // 15. Audiences & Contacts API (Resend)
  router.get("/mail/audiences", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.listAudiences();
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ audiences: r.data?.data || [] });
    } catch (error) {
      return res.status(500).json({ error: "Auditoriyalarni yuklab bo'lmadi." });
    }
  });

  router.post("/mail/audiences", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const name = String(req.body?.name || "").trim().slice(0, 120);
      if (!name) return res.status(400).json({ error: "Auditoriya nomini kiriting." });
      const r = await resendApi.createAudience({ name });
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ audience: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Auditoriya yaratib bo'lmadi." });
    }
  });

  router.delete("/mail/audiences/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.deleteAudience(String(req.params.id));
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Auditoriyani o'chirib bo'lmadi." });
    }
  });

  router.get("/mail/contacts", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const audienceId = req.query.audienceId ? String(req.query.audienceId) : undefined;
      const r = await resendApi.listContacts(audienceId);
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ contacts: r.data?.data || [] });
    } catch (error) {
      return res.status(500).json({ error: "Kontaktlarni yuklab bo'lmadi." });
    }
  });

  router.post("/mail/contacts", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const email = String(req.body?.email || "").trim().toLowerCase();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
        return res.status(400).json({ error: "To'g'ri email kiriting." });
      }
      const audienceId = req.body?.audienceId ? String(req.body.audienceId) : undefined;
      const r = await resendApi.createContact(
        {
          email,
          first_name: req.body?.firstName ? String(req.body.firstName).trim() : undefined,
          last_name: req.body?.lastName ? String(req.body.lastName).trim() : undefined,
          unsubscribed: Boolean(req.body?.unsubscribed),
        },
        audienceId
      );
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ contact: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Kontakt qo'shib bo'lmadi." });
    }
  });

  router.patch("/mail/contacts/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const audienceId = req.body?.audienceId ? String(req.body.audienceId) : undefined;
      const r = await resendApi.updateContact(
        String(req.params.id),
        {
          first_name: req.body?.firstName !== undefined ? String(req.body.firstName) : undefined,
          last_name: req.body?.lastName !== undefined ? String(req.body.lastName) : undefined,
          unsubscribed: typeof req.body?.unsubscribed === "boolean" ? req.body.unsubscribed : undefined,
        },
        audienceId
      );
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Kontakt yangilanmadi." });
    }
  });

  router.delete("/mail/contacts/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const audienceId = req.query.audienceId ? String(req.query.audienceId) : undefined;
      const r = await resendApi.deleteContact(String(req.params.id), audienceId);
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Kontakt o'chirilmadi." });
    }
  });

  // 16. Broadcasts API (Resend)
  router.get("/mail/broadcasts", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.listBroadcasts();
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ broadcasts: r.data?.data || [] });
    } catch (error) {
      return res.status(500).json({ error: "Broadcastlarni yuklab bo'lmadi." });
    }
  });

  router.post("/mail/broadcasts", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const audienceId = String(req.body?.audienceId || "").trim();
      const from = String(req.body?.from || getResendDefaultFrom()).trim();
      const subject = String(req.body?.subject || "").trim();
      const html = sanitizeEmailHtml(req.body?.html || "");
      const name = String(req.body?.name || subject).trim().slice(0, 120);
      if (!audienceId || !subject || !html) {
        return res.status(400).json({ error: "Auditoriya, mavzu va xat matnini kiriting." });
      }
      const r = await resendApi.createBroadcast({
        name,
        audience_id: audienceId,
        from,
        subject,
        html,
        text: buildEmailSnippet(req.body?.text, html),
      });
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ broadcast: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Broadcast yaratib bo'lmadi." });
    }
  });

  router.post("/mail/broadcasts/:id/send", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const scheduledAt = req.body?.scheduledAt ? String(req.body.scheduledAt) : undefined;
      const r = await resendApi.sendBroadcast(
        String(req.params.id),
        scheduledAt ? { scheduled_at: scheduledAt } : undefined
      );
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true, data: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Broadcast yuborib bo'lmadi." });
    }
  });

  router.delete("/mail/broadcasts/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.deleteBroadcast(String(req.params.id));
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Broadcast o'chirilmadi." });
    }
  });

  // 17. Webhooks API (Resend) & Delivery Event Log
  router.get("/mail/webhooks", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.listWebhooks();
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ webhooks: r.data?.data || [] });
    } catch (error) {
      return res.status(500).json({ error: "Webhooklarni yuklab bo'lmadi." });
    }
  });

  router.post("/mail/webhooks", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const endpoint = String(req.body?.endpoint || "").trim();
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(endpoint);
      } catch {
        return res.status(400).json({ error: "To'g'ri HTTPS endpoint URL kiriting." });
      }
      if (parsedUrl.protocol !== "https:") {
        return res.status(400).json({ error: "Webhook faqat https:// bo'lishi shart." });
      }
      const events = Array.isArray(req.body?.events) && req.body.events.length
        ? req.body.events.map((e: any) => String(e))
        : [
            "email.received",
            "email.sent",
            "email.delivered",
            "email.delivery_delayed",
            "email.bounced",
            "email.complained",
            "email.opened",
            "email.clicked",
          ];
      const r = await resendApi.createWebhook({ endpoint, events });
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ webhook: r.data });
    } catch (error) {
      return res.status(500).json({ error: "Webhook yaratib bo'lmadi." });
    }
  });

  router.delete("/mail/webhooks/:id", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const r = await resendApi.deleteWebhook(String(req.params.id));
      if (r.error) return res.status(r.error.statusCode || 502).json({ error: r.error.message });
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ error: "Webhook o'chirilmadi." });
    }
  });

  router.get("/mail/events", async (_req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;
      const events = await db
        .select()
        .from(mailEvents)
        .orderBy(desc(mailEvents.occurredAt))
        .limit(100);
      return res.json({ events });
    } catch (error) {
      return res.status(500).json({ error: "Hodisalar jurnalini yuklab bo'lmadi." });
    }
  });

  // 18. Export Mail Workspace Guide & Individual Threads as Word (.docx)
  router.get("/mail/guide/docx", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const origin =
        resolvePublicHttpsOrigin(req.get("x-forwarded-host") || req.get("host"), req.protocol) ||
        "https://www.sweetmarket.uz";
      const buffer = await buildMailWorkspaceGuideDocx({
        baseUrl: origin,
        webhookUrl: `${origin}/api/webhooks/resend`,
        defaultFrom: getResendDefaultFrom(),
      });
      const filename = "SweetMarket_Mail_Workspace_Resend_Guide.docx";
      const contentType =
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

      if (String(req.query.format || "").toLowerCase() === "json") {
        return res.json({
          filename,
          contentType,
          base64: buffer.toString("base64"),
        });
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(buffer);
    } catch (error) {
      console.error("Mail guide docx error:", error);
      return res.status(500).json({ error: "DOCX qo'llanmani yaratib bo'lmadi." });
    }
  });

  router.get("/mail/messages/:id/docx", async (req: AuthenticatedRequest, res: Response) => {
    try {
      setNoStoreHeaders(res);
      const db = await ensureDb(res);
      if (!db) return;

      const id = parseId(req.params.id);
      if (!id) return res.status(400).json({ error: "Noto'g'ri xabar ID." });

      const found = await db.select().from(mailMessages).where(eq(mailMessages.id, id)).limit(1);
      if (!found.length) return res.status(404).json({ error: "Xabar topilmadi." });
      const msg = found[0];

      const thread = await db
        .select()
        .from(mailMessages)
        .where(eq(mailMessages.threadKey, msg.threadKey))
        .orderBy(mailMessages.createdAt);

      const events = await db
        .select()
        .from(mailEvents)
        .where(
          msg.resendEmailId
            ? or(
                eq(mailEvents.messageId, msg.id),
                eq(mailEvents.resendEmailId, msg.resendEmailId)
              )
            : eq(mailEvents.messageId, msg.id)
        )
        .orderBy(desc(mailEvents.occurredAt))
        .limit(50);

      const buffer = await buildMailThreadDocx({
        subject: msg.subject,
        thread,
        events,
      });

      const safeSlug = String(msg.subject || "email")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48);
      const filename = `SweetMarket_Mail_${msg.id}_${safeSlug || "thread"}.docx`;
      const contentType =
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

      if (String(req.query.format || "").toLowerCase() === "json") {
        return res.json({
          filename,
          contentType,
          base64: buffer.toString("base64"),
        });
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(buffer);
    } catch (error) {
      console.error("Mail thread docx error:", error);
      return res.status(500).json({ error: "Suhbatni DOCX formatiga eksport qilib bo'lmadi." });
    }
  });
}
