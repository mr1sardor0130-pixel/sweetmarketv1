import crypto from "crypto";

const RESEND_API_BASE = "https://api.resend.com";
const MAX_WEBHOOK_TOLERANCE_SECONDS = 300; // 5 minutes replay protection

export function getResendApiKey(): string {
  return (process.env.RESEND_API_KEY || "").trim();
}

export function getResendWebhookSecret(): string {
  return (process.env.RESEND_WEBHOOK_SECRET || "").trim();
}

export function getResendDefaultFrom(): string {
  return (process.env.RESEND_DEFAULT_FROM || "SweetMarket <hello@sweetmarket.uz>").trim();
}

export function isResendConfigured(): boolean {
  const key = getResendApiKey();
  return key.length > 5 && !key.startsWith("MY_");
}

export interface ResendApiError {
  statusCode: number;
  name?: string;
  message: string;
}

export interface ResendResult<T> {
  data: T | null;
  error: ResendApiError | null;
}

async function resendRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    query?: Record<string, string | number | undefined>;
    idempotencyKey?: string;
  } = {}
): Promise<ResendResult<T>> {
  const apiKey = getResendApiKey();
  if (!isResendConfigured()) {
    return {
      data: null,
      error: {
        statusCode: 503,
        name: "missing_api_key",
        message: "RESEND_API_KEY server sozlamalarida kiritilmagan.",
      },
    };
  }

  const url = new URL(`${RESEND_API_BASE}${path}`);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && String(v) !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "User-Agent": "sweetmarket-mail-workspace/1.0",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  try {
    const res = await fetch(url.toString(), {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(15000),
    });

    const text = await res.text();
    let parsed: any = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      return {
        data: null,
        error: {
          statusCode: res.status,
          name: parsed?.name || "resend_error",
          message:
            parsed?.message ||
            parsed?.error ||
            `Resend API xatosi (${res.status}).`,
        },
      };
    }

    return { data: parsed as T, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        statusCode: 502,
        name: "network_error",
        message: err instanceof Error ? err.message : "Resend serveriga ulanib bo'lmadi.",
      },
    };
  }
}

// ================= SEND / OUTBOUND EMAILS =================

export interface ResendSendEmailPayload {
  from: string;
  to: string[];
  subject: string;
  cc?: string[];
  bcc?: string[];
  reply_to?: string[];
  html?: string;
  text?: string;
  headers?: Record<string, string>;
  scheduled_at?: string;
  tags?: Array<{ name: string; value: string }>;
  attachments?: Array<{
    filename: string;
    content: string; // base64
    content_type?: string;
  }>;
}

export interface ResendEmailListItem {
  id: string;
  to: string[];
  from: string;
  created_at: string;
  subject: string;
  bcc?: string[] | null;
  cc?: string[] | null;
  reply_to?: string[] | null;
  last_event?: string | null;
  scheduled_at?: string | null;
}

export interface ResendEmailDetail extends ResendEmailListItem {
  html?: string | null;
  text?: string | null;
  headers?: Record<string, string> | null;
  tags?: Array<{ name: string; value: string }> | null;
}

export interface ResendReceivedEmailDetail {
  id: string;
  to: string[];
  from: string;
  created_at: string;
  subject: string;
  bcc?: string[];
  cc?: string[];
  reply_to?: string[];
  message_id?: string | null;
  html?: string | null;
  text?: string | null;
  headers?: Record<string, string> | null;
  attachments?: Array<{
    id: string;
    filename: string;
    content_type: string;
    content_disposition?: string | null;
    content_id?: string | null;
  }>;
}

export interface ResendAttachmentItem {
  id: string;
  filename: string;
  content_type: string;
  size?: number;
  content_disposition?: string | null;
  content_id?: string | null;
  download_url?: string | null;
  expires_at?: string | null;
}

export const resendApi = {
  // Outbound Emails
  sendEmail: (payload: ResendSendEmailPayload, idempotencyKey?: string) =>
    resendRequest<{ id: string }>("/emails", {
      method: "POST",
      body: payload,
      idempotencyKey,
    }),

  sendBatchEmails: (payloads: ResendSendEmailPayload[]) =>
    resendRequest<{ data: Array<{ id: string }> }>("/emails/batch", {
      method: "POST",
      body: payloads,
    }),

  listEmails: (params?: { limit?: number; after?: string; before?: string }) =>
    resendRequest<{ object: string; has_more: boolean; data: ResendEmailListItem[] }>("/emails", {
      query: params,
    }),

  getEmail: (id: string) =>
    resendRequest<ResendEmailDetail>(`/emails/${encodeURIComponent(id)}`),

  updateEmail: (id: string, body: { scheduled_at: string }) =>
    resendRequest<{ id: string }>(`/emails/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body,
    }),

  cancelEmail: (id: string) =>
    resendRequest<{ id: string }>(`/emails/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
    }),

  listSentAttachments: (emailId: string) =>
    resendRequest<{ object: string; has_more: boolean; data: ResendAttachmentItem[] }>(
      `/emails/${encodeURIComponent(emailId)}/attachments`
    ),

  getSentAttachment: (emailId: string, attachmentId: string) =>
    resendRequest<ResendAttachmentItem>(
      `/emails/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(attachmentId)}`
    ),

  // Inbound / Receiving Emails
  listReceivedEmails: (params?: { limit?: number; after?: string; before?: string }) =>
    resendRequest<{ object: string; has_more: boolean; data: ResendReceivedEmailDetail[] }>(
      "/emails/receiving",
      { query: params }
    ),

  getReceivedEmail: (id: string) =>
    resendRequest<ResendReceivedEmailDetail>(`/emails/receiving/${encodeURIComponent(id)}`),

  listReceivedAttachments: (emailId: string) =>
    resendRequest<{ object: string; has_more: boolean; data: ResendAttachmentItem[] }>(
      `/emails/receiving/${encodeURIComponent(emailId)}/attachments`
    ),

  getReceivedAttachment: (emailId: string, attachmentId: string) =>
    resendRequest<ResendAttachmentItem>(
      `/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(attachmentId)}`
    ),

  // Domains
  listDomains: () =>
    resendRequest<{
      data: Array<{
        id: string;
        name: string;
        status: string;
        created_at: string;
        region: string;
        capabilities?: { sending?: string; receiving?: string };
      }>;
    }>("/domains"),

  createDomain: (body: {
    name: string;
    region?: string;
    capabilities?: { sending?: "enabled" | "disabled"; receiving?: "enabled" | "disabled" };
  }) => resendRequest<Record<string, any>>("/domains", { method: "POST", body }),

  getDomain: (id: string) =>
    resendRequest<Record<string, any>>(`/domains/${encodeURIComponent(id)}`),

  verifyDomain: (id: string) =>
    resendRequest<{ object: string; id: string }>(`/domains/${encodeURIComponent(id)}/verify`, {
      method: "POST",
    }),

  deleteDomain: (id: string) =>
    resendRequest<{ deleted: boolean; id: string }>(`/domains/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Contacts & Audiences
  listAudiences: () =>
    resendRequest<{
      data: Array<{ id: string; name: string; created_at: string }>;
    }>("/audiences"),

  createAudience: (body: { name: string }) =>
    resendRequest<{ id: string; name: string }>("/audiences", { method: "POST", body }),

  deleteAudience: (id: string) =>
    resendRequest<{ deleted: boolean }>(`/audiences/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  listContacts: (audienceId?: string) =>
    resendRequest<{
      data: Array<{
        id: string;
        email: string;
        first_name?: string | null;
        last_name?: string | null;
        created_at: string;
        unsubscribed: boolean;
      }>;
    }>(audienceId ? `/audiences/${encodeURIComponent(audienceId)}/contacts` : "/contacts"),

  createContact: (
    body: {
      email: string;
      first_name?: string;
      last_name?: string;
      unsubscribed?: boolean;
    },
    audienceId?: string
  ) =>
    resendRequest<{ id: string }>(
      audienceId ? `/audiences/${encodeURIComponent(audienceId)}/contacts` : "/contacts",
      { method: "POST", body }
    ),

  updateContact: (
    contactId: string,
    body: { first_name?: string; last_name?: string; unsubscribed?: boolean },
    audienceId?: string
  ) =>
    resendRequest<{ id: string }>(
      audienceId
        ? `/audiences/${encodeURIComponent(audienceId)}/contacts/${encodeURIComponent(contactId)}`
        : `/contacts/${encodeURIComponent(contactId)}`,
      { method: "PATCH", body }
    ),

  deleteContact: (contactId: string, audienceId?: string) =>
    resendRequest<{ deleted: boolean }>(
      audienceId
        ? `/audiences/${encodeURIComponent(audienceId)}/contacts/${encodeURIComponent(contactId)}`
        : `/contacts/${encodeURIComponent(contactId)}`,
      { method: "DELETE" }
    ),

  // Broadcasts
  listBroadcasts: () =>
    resendRequest<{
      data: Array<{
        id: string;
        name: string;
        audience_id?: string | null;
        segment_id?: string | null;
        status: string;
        created_at: string;
        scheduled_at?: string | null;
        sent_at?: string | null;
      }>;
    }>("/broadcasts"),

  createBroadcast: (body: {
    name?: string;
    audience_id: string;
    from: string;
    subject: string;
    html?: string;
    text?: string;
    reply_to?: string[];
  }) => resendRequest<{ id: string }>("/broadcasts", { method: "POST", body }),

  getBroadcast: (id: string) =>
    resendRequest<Record<string, any>>(`/broadcasts/${encodeURIComponent(id)}`),

  sendBroadcast: (id: string, body?: { scheduled_at?: string }) =>
    resendRequest<{ id: string }>(`/broadcasts/${encodeURIComponent(id)}/send`, {
      method: "POST",
      body: body || {},
    }),

  deleteBroadcast: (id: string) =>
    resendRequest<{ deleted: boolean }>(`/broadcasts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Webhooks management
  listWebhooks: () =>
    resendRequest<{
      data: Array<{
        id: string;
        endpoint: string;
        events: string[];
        status: string;
        created_at: string;
      }>;
    }>("/webhooks"),

  createWebhook: (body: { endpoint: string; events: string[] }) =>
    resendRequest<{ object: string; id: string; signing_secret?: string }>("/webhooks", {
      method: "POST",
      body,
    }),

  deleteWebhook: (id: string) =>
    resendRequest<{ deleted: boolean }>(`/webhooks/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
};

// ================= SVIX / RESEND WEBHOOK VERIFICATION =================

export function verifyResendWebhookSignature(params: {
  rawBody: string;
  svixId?: string | string[];
  svixTimestamp?: string | string[];
  svixSignature?: string | string[];
  secret?: string;
}): boolean {
  const secret = (params.secret || getResendWebhookSecret()).trim();
  const id = Array.isArray(params.svixId) ? params.svixId[0] : params.svixId;
  const ts = Array.isArray(params.svixTimestamp) ? params.svixTimestamp[0] : params.svixTimestamp;
  const sigHeader = Array.isArray(params.svixSignature)
    ? params.svixSignature[0]
    : params.svixSignature;

  if (!secret || !id || !ts || !sigHeader || !params.rawBody) {
    return false;
  }

  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > MAX_WEBHOOK_TOLERANCE_SECONDS) {
    return false;
  }

  const secretKeyBase64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  let secretBytes: Buffer;
  try {
    secretBytes = Buffer.from(secretKeyBase64, "base64");
  } catch {
    return false;
  }
  if (!secretBytes.length) return false;

  const signedContent = `${id}.${ts}.${params.rawBody}`;
  const expected = crypto
    .createHmac("sha256", secretBytes)
    .update(signedContent, "utf8")
    .digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");

  const candidates = sigHeader.split(" ");
  for (const candidate of candidates) {
    const [version, value] = candidate.split(",");
    if (version !== "v1" || !value) continue;
    const candidateBuf = Buffer.from(value.trim(), "utf8");
    if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

// ================= ADDRESS, THREADING & SAFE HTML HELPERS =================

export function parseSenderIdentity(raw: string | null | undefined): {
  email: string;
  name: string | null;
} {
  const input = String(raw || "").trim();
  if (!input) return { email: "", name: null };
  const angle = input.match(/^(.*?)<([^>]+)>$/);
  if (angle) {
    const name = angle[1].replace(/^["'\s]+|["'\s]+$/g, "").trim() || null;
    const email = angle[2].trim().toLowerCase();
    return { email, name };
  }
  return { email: input.toLowerCase(), name: null };
}

export function normalizeEmailList(input: unknown): string[] {
  const items: string[] = Array.isArray(input)
    ? input.map((v) => String(v || "").trim()).filter(Boolean)
    : typeof input === "string"
      ? input.split(/[,;\n]+/).map((v) => v.trim()).filter(Boolean)
      : [];
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const { email } = parseSenderIdentity(item);
    if (!email || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) continue;
    if (!seen.has(email)) {
      seen.add(email);
      valid.push(email);
    }
  }
  return valid;
}

export function normalizeSubjectForThread(subject: string | null | undefined): string {
  return String(subject || "")
    .replace(/^\s*((re|fwd?|fw|javob)\s*:\s*)+/i, "")
    .trim()
    .toLowerCase();
}

export function computeThreadKey(params: {
  referencesHeader?: string | null;
  inReplyTo?: string | null;
  messageIdHeader?: string | null;
  subject?: string | null;
}): string {
  const refs = String(params.referencesHeader || "")
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (refs.length > 0) {
    return `ref:${refs[0].toLowerCase().slice(0, 180)}`;
  }
  const replyTo = String(params.inReplyTo || "").trim();
  if (replyTo) {
    return `ref:${replyTo.toLowerCase().slice(0, 180)}`;
  }
  const normSubj = normalizeSubjectForThread(params.subject);
  if (normSubj && normSubj !== "(mavzusiz)") {
    const hash = crypto.createHash("sha1").update(normSubj).digest("hex").slice(0, 16);
    return `subj:${hash}`;
  }
  const msgId = String(params.messageIdHeader || "").trim();
  if (msgId) {
    return `ref:${msgId.toLowerCase().slice(0, 180)}`;
  }
  return `single:${crypto.randomUUID()}`;
}

export function buildEmailSnippet(text?: string | null, html?: string | null): string {
  const raw =
    (text && text.trim()) ||
    (html || "")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ");
  return raw.replace(/\s+/g, " ").trim().slice(0, 180);
}

/**
 * Strips executable elements/attributes from untrusted email HTML.
 * Frontend ALSO renders email HTML inside a strictly sandboxed iframe (no allow-scripts, no allow-same-origin).
 */
export function sanitizeEmailHtml(rawHtml: string | null | undefined): string {
  let html = String(rawHtml || "");
  if (!html) return "";
  html = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[^>]*>/gi, "")
    .replace(/<form[\s\S]*?<\/form>/gi, "")
    .replace(/<base[^>]*>/gi, "")
    .replace(/<meta[^>]*http-equiv[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, "")
    .replace(/(href|src)\s*=\s*"\s*(javascript|vbscript|data:text\/html)[^"]*"/gi, '$1="#"')
    .replace(/(href|src)\s*=\s*'\s*(javascript|vbscript|data:text\/html)[^']*'/gi, "$1='#'");
  return html;
}

export function mapResendEventToStatus(eventType: string): string {
  switch (eventType) {
    case "email.received":
      return "received";
    case "email.sent":
      return "sent";
    case "email.delivered":
      return "delivered";
    case "email.delivery_delayed":
      return "delivery_delayed";
    case "email.bounced":
      return "bounced";
    case "email.complained":
      return "complained";
    case "email.opened":
      return "opened";
    case "email.clicked":
      return "clicked";
    case "email.failed":
      return "failed";
    case "email.scheduled":
      return "scheduled";
    default:
      return "sent";
  }
}

export function getHeaderValue(
  headers: Record<string, string> | null | undefined,
  key: string
): string | null {
  if (!headers || typeof headers !== "object") return null;
  const target = key.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && v !== undefined && v !== null) {
      return String(v);
    }
  }
  return null;
}
