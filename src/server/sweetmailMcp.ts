import type express from "express";
import type { NextFunction, Request, Response } from "express";
import { desc, eq } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { mailEvents, mailMessages, mailSenderAliases } from "../db/schema.ts";
import { createRateLimiter, parseStrictInt, setNoStoreHeaders } from "../lib/security.ts";
import {
  buildEmailSnippet,
  computeThreadKey,
  getResendDefaultFrom,
  isResendConfigured,
  normalizeEmailList,
  parseSenderIdentity,
  resendApi,
  sanitizeEmailHtml,
} from "../lib/resendClient.ts";
import {
  buildBrandLogoHtml,
  formatFromHeader,
  seedDefaultMailDataIfEmpty,
} from "./mailRoutes.ts";
import {
  setSweetMailCorsHeaders,
  verifySweetMailBearer,
  type SweetMailAuthContext,
  type SweetMailAuthenticatedRequest,
} from "./sweetmailOAuth.ts";

const VALID_FOLDERS = new Set(["inbox", "sent", "drafts", "scheduled", "archive", "trash"]);

function hasScope(auth: SweetMailAuthContext, required: string): boolean {
  return auth.scopes.includes(required);
}

function escapeBasicHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function htmlToCleanText(html: string): string {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeAllowedMailboxes(auth: SweetMailAuthContext): string[] {
  return (auth.allowedMailboxes || []).map((e) => e.toLowerCase().trim()).filter(Boolean);
}

function messageAllowedForAuth(
  msg: { fromEmail: string; toEmails: string[]; ccEmails: string[] },
  allowedList: string[]
): boolean {
  if (allowedList.length === 0) return true;
  const parties = new Set(
    [msg.fromEmail, ...(msg.toEmails || []), ...(msg.ccEmails || [])].map((e) =>
      String(e || "").toLowerCase().trim()
    )
  );
  return allowedList.some((mb) => parties.has(mb));
}

async function ensureMailDb() {
  if (!isDatabaseConfigured()) {
    throw new Error("Ma'lumotlar bazasi ulanmagan.");
  }
  const ready = await ensureDatabaseReady();
  if (!ready) {
    throw new Error("Ma'lumotlar bazasi tayyor emas.");
  }
  await seedDefaultMailDataIfEmpty().catch(() => {});
  return getDb();
}

// ================= CORE SCOPED SWEETMAIL OPERATIONS =================

async function opListMailboxes(auth: SweetMailAuthContext) {
  const db = await ensureMailDb();
  const allowed = normalizeAllowedMailboxes(auth);
  const aliases = await db
    .select({
      id: mailSenderAliases.id,
      displayName: mailSenderAliases.displayName,
      email: mailSenderAliases.email,
      avatarUrl: mailSenderAliases.avatarUrl,
      isDefault: mailSenderAliases.isDefault,
    })
    .from(mailSenderAliases)
    .where(eq(mailSenderAliases.isActive, true))
    .orderBy(desc(mailSenderAliases.isDefault), mailSenderAliases.id);

  return allowed.length
    ? aliases.filter((a) => allowed.includes(a.email.toLowerCase().trim()))
    : aliases;
}

async function opListFolders(auth: SweetMailAuthContext, mailboxFilter?: string) {
  const db = await ensureMailDb();
  const allowed = normalizeAllowedMailboxes(auth);
  const mb = mailboxFilter ? mailboxFilter.toLowerCase().trim() : "";
  if (mb && allowed.length > 0 && !allowed.includes(mb)) {
    throw new Error(`Bu pochtadan foydalanish ruxsati yo'q: ${mb}`);
  }

  const rows = await db
    .select({
      folder: mailMessages.folder,
      fromEmail: mailMessages.fromEmail,
      toEmails: mailMessages.toEmails,
      ccEmails: mailMessages.ccEmails,
      isRead: mailMessages.isRead,
      isStarred: mailMessages.isStarred,
    })
    .from(mailMessages)
    .limit(5000);

  const counts = {
    inbox: 0,
    unread: 0,
    starred: 0,
    sent: 0,
    scheduled: 0,
    drafts: 0,
    archive: 0,
    trash: 0,
  };

  for (const m of rows) {
    if (!messageAllowedForAuth(m, allowed)) continue;
    if (mb && !messageAllowedForAuth(m, [mb])) continue;
    if (m.folder === "inbox") {
      counts.inbox += 1;
      if (!m.isRead) counts.unread += 1;
    } else if (m.folder === "sent") counts.sent += 1;
    else if (m.folder === "scheduled") counts.scheduled += 1;
    else if (m.folder === "drafts") counts.drafts += 1;
    else if (m.folder === "archive") counts.archive += 1;
    else if (m.folder === "trash") counts.trash += 1;
    if (m.isStarred && m.folder !== "trash") counts.starred += 1;
  }

  return counts;
}

async function opListEmails(
  auth: SweetMailAuthContext,
  opts: {
    folder?: string;
    mailbox?: string;
    search?: string;
    unreadOnly?: boolean;
    limit?: number;
  }
) {
  const db = await ensureMailDb();
  const allowed = normalizeAllowedMailboxes(auth);
  const folder = String(opts.folder || "inbox").toLowerCase().trim();
  const mailbox = String(opts.mailbox || "").toLowerCase().trim();
  const search = String(opts.search || "").toLowerCase().trim();
  const limit = Math.min(50, Math.max(1, Number(opts.limit || 20) || 20));

  if (mailbox && allowed.length > 0 && !allowed.includes(mailbox)) {
    throw new Error(`Bu pochta manziliga ruxsat berilmagan: ${mailbox}`);
  }

  const rows = await db
    .select({
      id: mailMessages.id,
      direction: mailMessages.direction,
      folder: mailMessages.folder,
      threadKey: mailMessages.threadKey,
      fromEmail: mailMessages.fromEmail,
      fromName: mailMessages.fromName,
      toEmails: mailMessages.toEmails,
      ccEmails: mailMessages.ccEmails,
      subject: mailMessages.subject,
      snippet: mailMessages.snippet,
      status: mailMessages.status,
      isRead: mailMessages.isRead,
      isStarred: mailMessages.isStarred,
      attachmentsJson: mailMessages.attachmentsJson,
      createdAt: mailMessages.createdAt,
    })
    .from(mailMessages)
    .orderBy(desc(mailMessages.createdAt))
    .limit(500);

  const out = [];
  for (const m of rows) {
    if (!messageAllowedForAuth(m, allowed)) continue;
    if (mailbox && !messageAllowedForAuth(m, [mailbox])) continue;

    if (folder === "starred") {
      if (!m.isStarred || m.folder === "trash") continue;
    } else if (folder !== "all" && VALID_FOLDERS.has(folder)) {
      if (m.folder !== folder) continue;
    }

    if (opts.unreadOnly && m.isRead) continue;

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
      if (!hay.includes(search)) continue;
    }

    out.push({
      id: m.id,
      direction: m.direction,
      folder: m.folder,
      threadKey: m.threadKey,
      from: m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail,
      to: m.toEmails,
      cc: m.ccEmails,
      subject: m.subject,
      snippet: m.snippet || "",
      status: m.status,
      isRead: m.isRead,
      isStarred: m.isStarred,
      attachmentCount: Array.isArray(m.attachmentsJson) ? m.attachmentsJson.length : 0,
      createdAt: m.createdAt,
    });
    if (out.length >= limit) break;
  }

  return out;
}

async function opReadEmail(auth: SweetMailAuthContext, messageId: number) {
  const db = await ensureMailDb();
  const allowed = normalizeAllowedMailboxes(auth);
  const rows = await db.select().from(mailMessages).where(eq(mailMessages.id, messageId)).limit(1);
  if (!rows.length) {
    throw new Error(`Xabar #${messageId} topilmadi.`);
  }
  const msg = rows[0];
  if (!messageAllowedForAuth(msg, allowed)) {
    throw new Error("Ushbu xabarni o'qish uchun ruxsat berilmagan.");
  }

  const threadRows = await db
    .select()
    .from(mailMessages)
    .where(eq(mailMessages.threadKey, msg.threadKey))
    .orderBy(mailMessages.createdAt)
    .limit(30);

  const visibleThread = threadRows
    .filter((t) => messageAllowedForAuth(t, allowed))
    .map((t) => ({
      id: t.id,
      direction: t.direction,
      folder: t.folder,
      from: t.fromName ? `${t.fromName} <${t.fromEmail}>` : t.fromEmail,
      to: t.toEmails,
      cc: t.ccEmails,
      subject: t.subject,
      bodyText: (t.bodyText || htmlToCleanText(t.bodyHtml || "") || t.snippet || "").slice(0, 6000),
      attachments: (t.attachmentsJson || []).map((a) => ({
        filename: a.filename,
        contentType: a.contentType,
        sizeBytes: a.sizeBytes,
      })),
      status: t.status,
      createdAt: t.createdAt,
    }));

  if (!msg.isRead) {
    await db
      .update(mailMessages)
      .set({ isRead: true, updatedAt: new Date() })
      .where(eq(mailMessages.id, msg.id));
  }

  return {
    message: visibleThread.find((t) => t.id === msg.id) || visibleThread[0],
    thread: visibleThread,
  };
}

async function opSendEmail(
  auth: SweetMailAuthContext,
  params: {
    from?: string;
    to: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
    subject: string;
    body?: string;
    html?: string;
    includeLogo?: boolean;
  }
) {
  if (!isResendConfigured()) {
    throw new Error("RESEND_API_KEY serverda sozlanmagan.");
  }
  const db = await ensureMailDb();
  const allowedMailboxes = await opListMailboxes(auth);
  if (allowedMailboxes.length === 0) {
    throw new Error("Yuborish uchun ruxsat berilgan SweetMarket pochta hisobi topilmadi.");
  }

  let selectedAlias =
    allowedMailboxes.find((a) => a.isDefault) || allowedMailboxes[0];
  if (params.from) {
    const parsedFrom = parseSenderIdentity(params.from);
    const wantedEmail = parsedFrom.email.toLowerCase().trim();
    const matched = allowedMailboxes.find((a) => a.email.toLowerCase().trim() === wantedEmail);
    if (!matched) {
      throw new Error(
        `Yuboruvchi hisobga ruxsat yo'q (${wantedEmail}). Ruxsat berilgan hisoblar: ${allowedMailboxes
          .map((a) => a.email)
          .join(", ")}`
      );
    }
    selectedAlias = matched;
  }

  const toList = normalizeEmailList(params.to);
  const ccList = normalizeEmailList(params.cc);
  const bccList = normalizeEmailList(params.bcc);
  if (toList.length === 0) {
    throw new Error("Kamida bitta qabul qiluvchi (to) email manzilini kiriting.");
  }

  const subject = String(params.subject || "").trim().slice(0, 500) || "(Mavzusiz)";
  const plainBody = String(params.body || "").trim();
  const rawHtmlInput = String(params.html || "").trim();
  if (!plainBody && !rawHtmlInput) {
    throw new Error("Xabar matni (body) bo'sh bo'lmasligi kerak.");
  }

  const [fullAlias] = await db
    .select()
    .from(mailSenderAliases)
    .where(eq(mailSenderAliases.id, selectedAlias.id))
    .limit(1);

  const coreHtml = rawHtmlInput
    ? rawHtmlInput
    : `<p>${escapeBasicHtml(plainBody).replace(/\n/g, "<br/>")}</p>`;
  const logoHtml =
    params.includeLogo !== false
      ? buildBrandLogoHtml({
          displayName: selectedAlias.displayName,
          email: selectedAlias.email,
          avatarUrl: selectedAlias.avatarUrl,
        })
      : "";
  const finalHtml = sanitizeEmailHtml(`${logoHtml}${coreHtml}${fullAlias?.signatureHtml || ""}`);
  const finalText = plainBody || htmlToCleanText(coreHtml);

  const fromHeader = formatFromHeader(selectedAlias.displayName, selectedAlias.email);
  const sendRes = await resendApi.sendEmail({
    from: fromHeader,
    to: toList,
    cc: ccList.length ? ccList : undefined,
    bcc: bccList.length ? bccList : undefined,
    subject,
    html: finalHtml,
    text: finalText,
  });

  if (sendRes.error || !sendRes.data?.id) {
    throw new Error(sendRes.error?.message || "Resend orqali xat yuborib bo'lmadi.");
  }

  const threadKey = computeThreadKey({ subject });
  const [saved] = await db
    .insert(mailMessages)
    .values({
      resendEmailId: sendRes.data.id,
      direction: "outbound",
      folder: "sent",
      threadKey,
      fromEmail: selectedAlias.email.toLowerCase(),
      fromName: selectedAlias.displayName,
      toEmails: toList,
      ccEmails: ccList,
      bccEmails: bccList,
      subject,
      bodyText: finalText,
      bodyHtml: finalHtml,
      snippet: buildEmailSnippet(finalText, finalHtml),
      status: "sent",
      isRead: true,
      lastEventAt: new Date(),
      sentByAdmin: `MCP (${auth.clientName})`,
    })
    .returning();

  if (saved) {
    await db.insert(mailEvents).values({
      messageId: saved.id,
      resendEmailId: sendRes.data.id,
      eventType: "email.sent",
      summary: `${auth.clientName} (OAuth/MCP) orqali yuborildi → ${toList.join(", ")}`,
      payloadJson: { to: toList, from: selectedAlias.email, subject, client: auth.clientName },
      occurredAt: new Date(),
    });
  }

  return {
    id: saved?.id ?? null,
    resendEmailId: sendRes.data.id,
    from: fromHeader,
    to: toList,
    subject,
    status: "sent",
  };
}

async function opReplyEmail(
  auth: SweetMailAuthContext,
  params: {
    messageId: number;
    body?: string;
    html?: string;
    from?: string;
    replyAll?: boolean;
    includeLogo?: boolean;
  }
) {
  if (!isResendConfigured()) {
    throw new Error("RESEND_API_KEY serverda sozlanmagan.");
  }
  const db = await ensureMailDb();
  const allowed = normalizeAllowedMailboxes(auth);
  const rows = await db
    .select()
    .from(mailMessages)
    .where(eq(mailMessages.id, params.messageId))
    .limit(1);
  if (!rows.length) {
    throw new Error(`Xabar #${params.messageId} topilmadi.`);
  }
  const orig = rows[0];
  if (!messageAllowedForAuth(orig, allowed)) {
    throw new Error("Ushbu xabarga javob berish uchun ruxsat berilmagan.");
  }

  const allowedMailboxes = await opListMailboxes(auth);
  if (allowedMailboxes.length === 0) {
    throw new Error("Javob yuborish uchun ruxsat berilgan pochta topilmadi.");
  }

  // Match the exact SweetMarket mailbox that received/sent the original email
  const origParties = new Set(
    [orig.fromEmail, ...(orig.toEmails || []), ...(orig.ccEmails || [])].map((e) =>
      String(e || "").toLowerCase().trim()
    )
  );
  let chosenAlias =
    allowedMailboxes.find((a) => origParties.has(a.email.toLowerCase().trim())) ||
    allowedMailboxes.find((a) => a.isDefault) ||
    allowedMailboxes[0];

  if (params.from) {
    const wanted = parseSenderIdentity(params.from).email.toLowerCase().trim();
    const matched = allowedMailboxes.find((a) => a.email.toLowerCase().trim() === wanted);
    if (!matched) {
      throw new Error(`Yuboruvchi hisobga ruxsat yo'q: ${wanted}`);
    }
    chosenAlias = matched;
  }

  const primaryTo =
    orig.direction === "inbound"
      ? (orig.replyToEmails && orig.replyToEmails[0]) || orig.fromEmail
      : (orig.toEmails || []).find((e) => e && e !== "unknown@sweetmarket.uz") || "";

  if (!primaryTo || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(primaryTo)) {
    throw new Error("Qabul qiluvchi email manzili topilmadi.");
  }

  const ccList = params.replyAll
    ? Array.from(new Set([...(orig.toEmails || []), ...(orig.ccEmails || [])])).filter(
        (e) =>
          e &&
          e.toLowerCase() !== primaryTo.toLowerCase() &&
          e.toLowerCase() !== chosenAlias.email.toLowerCase() &&
          e !== "unknown@sweetmarket.uz"
      )
    : [];

  const plainBody = String(params.body || "").trim();
  const rawHtmlInput = String(params.html || "").trim();
  if (!plainBody && !rawHtmlInput) {
    throw new Error("Javob matni (body) bo'sh bo'lmasligi kerak.");
  }

  const [fullAlias] = await db
    .select()
    .from(mailSenderAliases)
    .where(eq(mailSenderAliases.id, chosenAlias.id))
    .limit(1);

  const subject = orig.subject.toLowerCase().startsWith("re:")
    ? orig.subject
    : `Re: ${orig.subject}`;

  const coreHtml = rawHtmlInput
    ? rawHtmlInput
    : `<p>${escapeBasicHtml(plainBody).replace(/\n/g, "<br/>")}</p>`;
  const logoHtml =
    params.includeLogo !== false
      ? buildBrandLogoHtml({
          displayName: chosenAlias.displayName,
          email: chosenAlias.email,
          avatarUrl: chosenAlias.avatarUrl,
        })
      : "";
  const finalHtml = sanitizeEmailHtml(`${logoHtml}${coreHtml}${fullAlias?.signatureHtml || ""}`);
  const finalText = plainBody || htmlToCleanText(coreHtml);

  const headers: Record<string, string> = {};
  if (orig.messageIdHeader) headers["In-Reply-To"] = orig.messageIdHeader;
  const refs = [orig.referencesHeader, orig.messageIdHeader].filter(Boolean).join(" ").trim();
  if (refs) headers["References"] = refs;

  const fromHeader = formatFromHeader(chosenAlias.displayName, chosenAlias.email);
  const sendRes = await resendApi.sendEmail({
    from: fromHeader,
    to: [primaryTo],
    cc: ccList.length ? ccList : undefined,
    subject,
    html: finalHtml,
    text: finalText,
    headers: Object.keys(headers).length ? headers : undefined,
  });

  if (sendRes.error || !sendRes.data?.id) {
    throw new Error(sendRes.error?.message || "Javob yuborib bo'lmadi.");
  }

  const [saved] = await db
    .insert(mailMessages)
    .values({
      resendEmailId: sendRes.data.id,
      direction: "outbound",
      folder: "sent",
      threadKey: orig.threadKey,
      inReplyTo: orig.messageIdHeader || null,
      referencesHeader: refs || null,
      fromEmail: chosenAlias.email.toLowerCase(),
      fromName: chosenAlias.displayName,
      toEmails: [primaryTo],
      ccEmails: ccList,
      subject,
      bodyText: finalText,
      bodyHtml: finalHtml,
      snippet: buildEmailSnippet(finalText, finalHtml),
      status: "sent",
      isRead: true,
      lastEventAt: new Date(),
      sentByAdmin: `MCP (${auth.clientName})`,
    })
    .returning();

  await Promise.all([
    saved
      ? db.insert(mailEvents).values({
          messageId: saved.id,
          resendEmailId: sendRes.data.id,
          eventType: "email.sent",
          summary: `${auth.clientName} (OAuth/MCP) javob yubordi → ${primaryTo}`,
          payloadJson: { to: [primaryTo], from: chosenAlias.email, subject, client: auth.clientName },
          occurredAt: new Date(),
        })
      : Promise.resolve(),
    db
      .update(mailMessages)
      .set({ isRead: true, updatedAt: new Date() })
      .where(eq(mailMessages.id, orig.id)),
  ]);

  return {
    id: saved?.id ?? null,
    resendEmailId: sendRes.data.id,
    from: fromHeader,
    to: [primaryTo],
    cc: ccList,
    subject,
    status: "sent",
  };
}

async function opListContacts(auth: SweetMailAuthContext) {
  const db = await ensureMailDb();
  const allowed = normalizeAllowedMailboxes(auth);
  const resendContacts: Array<{ email: string; firstName?: string | null; lastName?: string | null }> = [];

  if (isResendConfigured()) {
    const r = await resendApi.listContacts().catch(() => null);
    if (r?.data?.data) {
      for (const c of r.data.data) {
        resendContacts.push({
          email: c.email,
          firstName: c.first_name || null,
          lastName: c.last_name || null,
        });
      }
    }
  }

  const recentRows = await db
    .select({
      fromEmail: mailMessages.fromEmail,
      fromName: mailMessages.fromName,
      toEmails: mailMessages.toEmails,
      ccEmails: mailMessages.ccEmails,
    })
    .from(mailMessages)
    .orderBy(desc(mailMessages.createdAt))
    .limit(120);

  const seen = new Map<string, { email: string; name: string | null }>();
  for (const c of resendContacts) {
    const em = c.email.toLowerCase().trim();
    const nm = [c.firstName, c.lastName].filter(Boolean).join(" ").trim() || null;
    if (em) seen.set(em, { email: em, name: nm });
  }
  for (const m of recentRows) {
    if (!messageAllowedForAuth(m, allowed)) continue;
    const candidates = [m.fromEmail, ...(m.toEmails || [])];
    for (const raw of candidates) {
      const em = String(raw || "").toLowerCase().trim();
      if (!em || em === "unknown@sweetmarket.uz") continue;
      if (!seen.has(em)) {
        seen.set(em, {
          email: em,
          name: em === m.fromEmail.toLowerCase() ? m.fromName || null : null,
        });
      }
    }
  }

  return Array.from(seen.values()).slice(0, 100);
}

// ================= MCP TOOL REGISTRY =================

const MCP_TOOLS = [
  {
    name: "list_mailboxes",
    title: "SweetMarket Pochtalarini Ko'rish",
    description:
      "Ruxsat berilgan SweetMarket biznes pochtalarini ko'rsatadi (masalan: hello@sweetmarket.uz, sardor@sweetmarket.uz, support@sweetmarket.uz).",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "list_folders",
    title: "Papkalar va Xatlar Sonini Ko'rish",
    description:
      "Kiruvchi, o'qilmagan, yulduzchali, yuborilgan, rejalashtirilgan, qoralama, arxiv va chiqindi papkalaridagi xatlar sonini qaytaradi.",
    inputSchema: {
      type: "object",
      properties: {
        mailbox: {
          type: "string",
          description: "Ixtiyoriy pochta manzili bo'yicha filtrlash (masalan: sardor@sweetmarket.uz)",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "list_emails",
    title: "Xatlar Ro'yxatini Olish",
    description:
      "SweetMail papkasidagi (inbox, sent, starred, drafts, scheduled, archive, trash) xatlar ro'yxatini qaytaradi.",
    inputSchema: {
      type: "object",
      properties: {
        folder: {
          type: "string",
          enum: ["inbox", "starred", "sent", "scheduled", "drafts", "archive", "trash", "all"],
          default: "inbox",
        },
        mailbox: {
          type: "string",
          description: "Pochta hisobi bo'yicha filtr (masalan: sardor@sweetmarket.uz)",
        },
        unreadOnly: { type: "boolean", description: "Faqat o'qilmagan xatlar" },
        search: { type: "string", description: "Mavzu, yuboruvchi yoki matn bo'yicha qidirish" },
        limit: { type: "number", minimum: 1, maximum: 50, default: 20 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "search_emails",
    title: "Xatlarni Qidirish",
    description: "Barcha papkalar ichidan kalit so'z, email manzil yoki mavzu bo'yicha xatlarni qidiradi.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Qidiruv so'zi yoki email" },
        mailbox: { type: "string", description: "Ixtiyoriy pochta filtri" },
        limit: { type: "number", minimum: 1, maximum: 50, default: 20 },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "read_email",
    title: "Xatni To'liq O'qish",
    description: "Xabar ID raqami bo'yicha to'liq matnini, biriktirmalarini va butun suhbat tarixini ochadi.",
    inputSchema: {
      type: "object",
      properties: {
        messageId: { type: "number", description: "Xabar ID raqami (list_emails natijasidan olinadi)" },
      },
      required: ["messageId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "list_contacts",
    title: "Kontaktlarni Ko'rish",
    description: "Resend kontaktlari va SweetMail orqali yozishilgan manzillar ro'yxatini qaytaradi.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  },
  {
    name: "send_email",
    title: "Yangi Email Yuborish",
    description:
      "SweetMarket pochtasidan yangi xat yuboradi. Har doim foydalanuvchi tasdiqlaganidan keyingina chaqiring.",
    inputSchema: {
      type: "object",
      properties: {
        from: {
          type: "string",
          description: "Qaysi SweetMarket pochtadan yuborish (masalan: sardor@sweetmarket.uz)",
        },
        to: {
          type: "string",
          description: "Qabul qiluvchi email (bir nechta bo'lsa vergul bilan)",
        },
        cc: { type: "string", description: "Ixtiyoriy CC manzillar" },
        subject: { type: "string", description: "Xat mavzusi" },
        body: { type: "string", description: "Xat matni" },
        includeLogo: { type: "boolean", default: true, description: "Hisob logotipini qo'shish" },
      },
      required: ["to", "subject", "body"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true, destructiveHint: true },
  },
  {
    name: "reply_email",
    title: "Xatga Javob Berish",
    description:
      "Mavjud suhbatga (messageId bo'yicha) to'g'ri pochta hisobidan javob xati yuboradi. Yuborishdan oldin foydalanuvchidan tasdiq so'rang.",
    inputSchema: {
      type: "object",
      properties: {
        messageId: { type: "number", description: "Javob berilayotgan xabar ID raqami" },
        body: { type: "string", description: "Javob matni" },
        from: {
          type: "string",
          description: "Ixtiyoriy yuboruvchi pochta (ko'rsatilmasa asl qabul qilgan pochta tanlanadi)",
        },
        replyAll: { type: "boolean", default: false },
        includeLogo: { type: "boolean", default: true },
      },
      required: ["messageId", "body"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true, destructiveHint: true },
  },
];

async function executeMcpTool(
  auth: SweetMailAuthContext,
  toolName: string,
  args: Record<string, any>
): Promise<{ isError?: boolean; data: any; textSummary: string }> {
  try {
    switch (toolName) {
      case "list_mailboxes": {
        if (!hasScope(auth, "mail:read")) throw new Error("mail:read ruxsati kerak.");
        const list = await opListMailboxes(auth);
        return {
          data: { mailboxes: list },
          textSummary: list.length
            ? list.map((m) => `• ${m.displayName} <${m.email}>${m.isDefault ? " (Asosiy)" : ""}`).join("\n")
            : "Ruxsat berilgan pochta topilmadi.",
        };
      }
      case "list_folders": {
        if (!hasScope(auth, "mail:read")) throw new Error("mail:read ruxsati kerak.");
        const counts = await opListFolders(auth, typeof args.mailbox === "string" ? args.mailbox : undefined);
        return {
          data: { folders: counts },
          textSummary: JSON.stringify(counts, null, 2),
        };
      }
      case "list_emails": {
        if (!hasScope(auth, "mail:read")) throw new Error("mail:read ruxsati kerak.");
        const emails = await opListEmails(auth, {
          folder: args.folder,
          mailbox: args.mailbox,
          search: args.search,
          unreadOnly: Boolean(args.unreadOnly),
          limit: args.limit,
        });
        return {
          data: { emails, count: emails.length },
          textSummary: emails.length
            ? emails
                .map(
                  (e) =>
                    `[#${e.id}] ${e.isRead ? "" : "[YANGI] "}${e.subject} — Kimdan: ${e.from} (${e.folder})`
                )
                .join("\n")
            : "Bu bo'limda xatlar topilmadi.",
        };
      }
      case "search_emails": {
        if (!hasScope(auth, "mail:read")) throw new Error("mail:read ruxsati kerak.");
        const emails = await opListEmails(auth, {
          folder: "all",
          mailbox: args.mailbox,
          search: String(args.query || ""),
          limit: args.limit,
        });
        return {
          data: { emails, count: emails.length },
          textSummary: emails.length
            ? emails.map((e) => `[#${e.id}] ${e.subject} — ${e.from} (${e.folder})`).join("\n")
            : `"${args.query}" bo'yicha xatlar topilmadi.`,
        };
      }
      case "read_email": {
        if (!hasScope(auth, "mail:read")) throw new Error("mail:read ruxsati kerak.");
        const parsedId = parseStrictInt(args.messageId, { min: 1, max: 1_000_000_000 });
        if (!parsedId.ok) throw new Error("To'g'ri messageId kiriting.");
        const detail = await opReadEmail(auth, parsedId.value);
        return {
          data: detail,
          textSummary:
            `Mavzu: ${detail.message.subject}\nKimdan: ${detail.message.from}\nKimga: ${detail.message.to.join(", ")}\n\n` +
            detail.message.bodyText,
        };
      }
      case "list_contacts": {
        if (!hasScope(auth, "contacts:read") && !hasScope(auth, "mail:read")) {
          throw new Error("contacts:read ruxsati kerak.");
        }
        const contacts = await opListContacts(auth);
        return {
          data: { contacts, count: contacts.length },
          textSummary: contacts.map((c) => `${c.name ? `${c.name} ` : ""}<${c.email}>`).join("\n"),
        };
      }
      case "send_email": {
        if (!hasScope(auth, "mail:write")) throw new Error("mail:write ruxsati kerak.");
        const sent = await opSendEmail(auth, {
          from: args.from,
          to: args.to,
          cc: args.cc,
          subject: args.subject,
          body: args.body,
          includeLogo: args.includeLogo !== false,
        });
        return {
          data: sent,
          textSummary: `Xat yuborildi! Kimdan: ${sent.from} → Kimga: ${sent.to.join(", ")} | Mavzu: ${sent.subject}`,
        };
      }
      case "reply_email": {
        if (!hasScope(auth, "mail:write")) throw new Error("mail:write ruxsati kerak.");
        const parsedId = parseStrictInt(args.messageId, { min: 1, max: 1_000_000_000 });
        if (!parsedId.ok) throw new Error("To'g'ri messageId kiriting.");
        const replied = await opReplyEmail(auth, {
          messageId: parsedId.value,
          body: args.body,
          from: args.from,
          replyAll: Boolean(args.replyAll),
          includeLogo: args.includeLogo !== false,
        });
        return {
          data: replied,
          textSummary: `Javob yuborildi! Kimdan: ${replied.from} → Kimga: ${replied.to.join(", ")} | Mavzu: ${replied.subject}`,
        };
      }
      default:
        return {
          isError: true,
          data: { error: `Noma'lum tool: ${toolName}` },
          textSummary: `Noma'lum tool: ${toolName}`,
        };
    }
  } catch (err: any) {
    return {
      isError: true,
      data: { error: err?.message || "Amal bajarilmadi." },
      textSummary: `Xatolik: ${err?.message || "Amal bajarilmadi."}`,
    };
  }
}

function isApiSubdomainRequest(req: Request): boolean {
  const host = String(req.get("x-forwarded-host") || req.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return host.startsWith("api.");
}

function onlyOnApiHost(req: Request, _res: Response, next: NextFunction) {
  if (!isApiSubdomainRequest(req)) {
    return next("route");
  }
  next();
}

// ================= EXPRESS ROUTE REGISTRATION =================

export function registerSweetMailMcpAndApiRoutes(app: express.Express): void {
  const mcpSendLimiter = createRateLimiter({
    name: "sweetmail_mcp_send",
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    message: "Juda ko'p email yuborish so'rovi. Biroz kuting.",
  });

  const handleCors = (req: Request, res: Response) => {
    setSweetMailCorsHeaders(req, res, "GET, POST, DELETE, OPTIONS");
    res.status(204).end();
  };

  // --- 1. MCP Streamable HTTP Endpoint (/mcp & /api/mcp) ---
  app.options(["/mcp", "/api/mcp"], handleCors);

  app.get(["/mcp", "/api/mcp"], (req: SweetMailAuthenticatedRequest, res, next) => {
    setSweetMailCorsHeaders(req, res, "GET, POST, DELETE, OPTIONS");
    verifySweetMailBearer(req, res, () => {
      setNoStoreHeaders(res);
      const accept = String(req.headers.accept || "");
      if (accept.includes("text/event-stream")) {
        // Serverless Vercel cannot hold long-lived idle SSE streams safely; return 405 per MCP Streamable HTTP spec
        return res.status(405).setHeader("Allow", "POST").json({
          jsonrpc: "2.0",
          error: { code: -32000, message: "SSE GET stream unsupported; use POST /mcp." },
        });
      }
      return res.json({
        name: "SweetMail MCP Server",
        version: "1.0.0",
        protocolVersion: "2025-03-26",
        client: req.sweetMailAuth?.clientName,
        scopes: req.sweetMailAuth?.scopes,
        allowedMailboxes: req.sweetMailAuth?.allowedMailboxes,
      });
    });
    void next;
  });

  app.delete(["/mcp", "/api/mcp"], (req, res) => {
    setSweetMailCorsHeaders(req, res, "GET, POST, DELETE, OPTIONS");
    verifySweetMailBearer(req, res, () => {
      res.status(200).json({ ok: true });
    });
  });

  app.post(["/mcp", "/api/mcp"], (req: SweetMailAuthenticatedRequest, res) => {
    setSweetMailCorsHeaders(req, res, "GET, POST, DELETE, OPTIONS");
    setNoStoreHeaders(res);

    verifySweetMailBearer(req, res, async () => {
      const auth = req.sweetMailAuth!;
      const body = req.body;

      const handleSingleRpc = async (rpc: any): Promise<any | null> => {
        if (!rpc || rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") {
          return {
            jsonrpc: "2.0",
            id: rpc?.id ?? null,
            error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
          };
        }

        const id = rpc.id !== undefined ? rpc.id : null;
        const isNotification = rpc.id === undefined || rpc.method.startsWith("notifications/");

        if (rpc.method === "notifications/initialized" || rpc.method === "notifications/cancelled") {
          return null;
        }

        if (rpc.method === "initialize") {
          const clientProto = String(rpc.params?.protocolVersion || "2025-03-26");
          const supportedProto =
            clientProto === "2024-11-05" || clientProto === "2025-03-26" || clientProto === "2025-06-18"
              ? clientProto
              : "2025-03-26";
          return {
            jsonrpc: "2.0",
            id,
            result: {
              protocolVersion: supportedProto,
              capabilities: {
                tools: { listChanged: false },
              },
              serverInfo: {
                name: "sweetmail-mcp",
                version: "1.0.0",
              },
              instructions:
                "SweetMarket Mail MCP server. Use list_mailboxes, list_emails, search_emails, read_email, list_folders, list_contacts, send_email, and reply_email. Always ask user confirmation before send_email or reply_email.",
            },
          };
        }

        if (rpc.method === "ping") {
          return { jsonrpc: "2.0", id, result: {} };
        }

        if (rpc.method === "tools/list") {
          return {
            jsonrpc: "2.0",
            id,
            result: { tools: MCP_TOOLS },
          };
        }

        if (rpc.method === "resources/list") {
          return { jsonrpc: "2.0", id, result: { resources: [] } };
        }

        if (rpc.method === "prompts/list") {
          return { jsonrpc: "2.0", id, result: { prompts: [] } };
        }

        if (rpc.method === "tools/call") {
          const toolName = String(rpc.params?.name || "");
          const toolArgs =
            rpc.params?.arguments && typeof rpc.params.arguments === "object"
              ? rpc.params.arguments
              : {};
          const outcome = await executeMcpTool(auth, toolName, toolArgs);
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: outcome.textSummary }],
              structuredContent: outcome.data,
              isError: Boolean(outcome.isError),
            },
          };
        }

        if (isNotification) return null;
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${rpc.method}` },
        };
      };

      const sendMcpJson = (status: number, payload: unknown) => {
        const raw = JSON.stringify(payload);
        res
          .status(status)
          .setHeader("Content-Type", "application/json; charset=utf-8")
          .setHeader("Cache-Control", "no-store, no-cache, no-transform")
          .setHeader("Content-Length", String(Buffer.byteLength(raw, "utf8")))
          .send(raw);
      };

      try {
        if (Array.isArray(body)) {
          const replies = (await Promise.all(body.map(handleSingleRpc))).filter(Boolean);
          if (replies.length === 0) return res.status(202).end();
          return sendMcpJson(200, replies);
        }
        const reply = await handleSingleRpc(body);
        if (!reply) return res.status(202).end();
        return sendMcpJson(200, reply);
      } catch (err: any) {
        console.error("MCP execution error:", err);
        return res.status(500).json({
          jsonrpc: "2.0",
          id: body?.id ?? null,
          error: { code: -32603, message: err?.message || "Internal MCP error." },
        });
      }
    });
  });

  // --- 2. SweetMail OAuth-Protected REST API (/api/sweetmail/* + api.* subdomain aliases) ---
  const wrapRestCors = (req: Request, res: Response, next: NextFunction) => {
    setSweetMailCorsHeaders(req, res, "GET, POST, OPTIONS");
    setNoStoreHeaders(res);
    next();
  };

  app.options(
    [
      "/api/sweetmail/*",
      "/emails",
      "/emails/*",
      "/folders",
      "/contacts",
      "/mailboxes",
    ],
    (req, res) => {
      setSweetMailCorsHeaders(req, res, "GET, POST, OPTIONS");
      res.status(204).end();
    }
  );

  const registerRestEndpoints = (prefix: string, hostGuard?: (req: Request, res: Response, next: NextFunction) => void) => {
    const mw: any[] = [...(hostGuard ? [hostGuard] : []), wrapRestCors, verifySweetMailBearer];

    app.get(`${prefix}/mailboxes`, ...mw, async (req: SweetMailAuthenticatedRequest, res: Response) => {
      try {
        if (!hasScope(req.sweetMailAuth!, "mail:read")) {
          return res.status(403).json({ error: "insufficient_scope", scope: "mail:read" });
        }
        const mailboxes = await opListMailboxes(req.sweetMailAuth!);
        return res.json({ mailboxes });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || "Pochtalar yuklanmadi." });
      }
    });

    app.get(`${prefix}/folders`, ...mw, async (req: SweetMailAuthenticatedRequest, res: Response) => {
      try {
        if (!hasScope(req.sweetMailAuth!, "mail:read")) {
          return res.status(403).json({ error: "insufficient_scope", scope: "mail:read" });
        }
        const mb = typeof req.query.mailbox === "string" ? req.query.mailbox : undefined;
        const folders = await opListFolders(req.sweetMailAuth!, mb);
        return res.json({ folders });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || "Papkalar yuklanmadi." });
      }
    });

    app.get(`${prefix}/emails`, ...mw, async (req: SweetMailAuthenticatedRequest, res: Response) => {
      try {
        if (!hasScope(req.sweetMailAuth!, "mail:read")) {
          return res.status(403).json({ error: "insufficient_scope", scope: "mail:read" });
        }
        const emails = await opListEmails(req.sweetMailAuth!, {
          folder: typeof req.query.folder === "string" ? req.query.folder : "inbox",
          mailbox: typeof req.query.mailbox === "string" ? req.query.mailbox : undefined,
          search: typeof req.query.search === "string" ? req.query.search : undefined,
          unreadOnly: req.query.unread === "1" || req.query.unread === "true",
          limit: Number(req.query.limit || 20),
        });
        return res.json({ emails, count: emails.length });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || "Xatlar yuklanmadi." });
      }
    });

    app.get(`${prefix}/emails/:id`, ...mw, async (req: SweetMailAuthenticatedRequest, res: Response) => {
      try {
        if (!hasScope(req.sweetMailAuth!, "mail:read")) {
          return res.status(403).json({ error: "insufficient_scope", scope: "mail:read" });
        }
        const parsedId = parseStrictInt(req.params.id, { min: 1, max: 1_000_000_000 });
        if (!parsedId.ok) return res.status(400).json({ error: "Noto'g'ri xabar ID." });
        const detail = await opReadEmail(req.sweetMailAuth!, parsedId.value);
        return res.json(detail);
      } catch (err: any) {
        return res.status(404).json({ error: err?.message || "Xabar topilmadi." });
      }
    });

    app.post(`${prefix}/emails/send`, ...mw, mcpSendLimiter, async (req: SweetMailAuthenticatedRequest, res: Response) => {
      try {
        if (!hasScope(req.sweetMailAuth!, "mail:write")) {
          return res.status(403).json({ error: "insufficient_scope", scope: "mail:write" });
        }
        const sent = await opSendEmail(req.sweetMailAuth!, req.body || {});
        return res.json({ ok: true, ...sent });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || "Xat yuborilmadi." });
      }
    });

    app.post(`${prefix}/emails/reply`, ...mw, mcpSendLimiter, async (req: SweetMailAuthenticatedRequest, res: Response) => {
      try {
        if (!hasScope(req.sweetMailAuth!, "mail:write")) {
          return res.status(403).json({ error: "insufficient_scope", scope: "mail:write" });
        }
        const parsedId = parseStrictInt(req.body?.messageId, { min: 1, max: 1_000_000_000 });
        if (!parsedId.ok) return res.status(400).json({ error: "messageId talab qilinadi." });
        const replied = await opReplyEmail(req.sweetMailAuth!, {
          messageId: parsedId.value,
          body: req.body?.body,
          html: req.body?.html,
          from: req.body?.from,
          replyAll: Boolean(req.body?.replyAll),
          includeLogo: req.body?.includeLogo !== false,
        });
        return res.json({ ok: true, ...replied });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || "Javob yuborilmadi." });
      }
    });

    app.get(`${prefix}/contacts`, ...mw, async (req: SweetMailAuthenticatedRequest, res: Response) => {
      try {
        if (!hasScope(req.sweetMailAuth!, "contacts:read") && !hasScope(req.sweetMailAuth!, "mail:read")) {
          return res.status(403).json({ error: "insufficient_scope", scope: "contacts:read" });
        }
        const contacts = await opListContacts(req.sweetMailAuth!);
        return res.json({ contacts, count: contacts.length });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || "Kontaktlar yuklanmadi." });
      }
    });
  };

  registerRestEndpoints("/api/sweetmail");
  registerRestEndpoints("", onlyOnApiHost);
}
