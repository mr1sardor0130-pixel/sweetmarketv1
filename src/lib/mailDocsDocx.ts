import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

interface BuildMailGuideDocxOptions {
  baseUrl: string;
  webhookUrl: string;
  defaultFrom: string;
}

export interface MailThreadDocxMessage {
  id: number;
  direction: string;
  fromName?: string | null;
  fromEmail: string;
  toEmails: string[];
  ccEmails?: string[];
  subject: string;
  status: string;
  bodyText?: string | null;
  bodyHtml?: string | null;
  snippet?: string | null;
  attachmentsJson?: Array<{ filename: string; contentType: string; sizeBytes?: number }>;
  createdAt: Date | string;
}

export interface MailThreadDocxEvent {
  eventType: string;
  summary?: string | null;
  occurredAt: Date | string;
}

function heading1(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 280, after: 120 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 30,
        color: "5B2E10",
        font: "Calibri",
      }),
    ],
  });
}

function heading2(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 200, after: 90 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 24,
        color: "1E293B",
        font: "Calibri",
      }),
    ],
  });
}

function bodyPara(text: string, boldPrefix?: string): Paragraph {
  const children: TextRun[] = [];
  if (boldPrefix) {
    children.push(
      new TextRun({
        text: boldPrefix,
        bold: true,
        size: 21,
        color: "0F172A",
        font: "Calibri",
      })
    );
  }
  children.push(
    new TextRun({
      text,
      size: 21,
      color: "334155",
      font: "Calibri",
    })
  );
  return new Paragraph({
    spacing: { after: 90 },
    children,
  });
}

function codeBlock(lines: string[]): Paragraph {
  return new Paragraph({
    spacing: { before: 70, after: 120 },
    shading: {
      type: ShadingType.CLEAR,
      fill: "F1F5F9",
      color: "auto",
    },
    border: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
    },
    children: lines.flatMap((line, idx) => [
      new TextRun({
        text: line,
        font: "Consolas",
        size: 18,
        color: "0F172A",
      }),
      ...(idx < lines.length - 1 ? [new TextRun({ break: 1 })] : []),
    ]),
  });
}

function simpleTable(headers: string[], rows: string[][]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h) =>
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: "5B2E10", color: "auto" },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: [
                    new TextRun({
                      text: h,
                      bold: true,
                      size: 19,
                      color: "FFFFFF",
                      font: "Calibri",
                    }),
                  ],
                }),
              ],
            })
        ),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            children: r.map(
              (cell) =>
                new TableCell({
                  children: [
                    new Paragraph({
                      spacing: { before: 50, after: 50 },
                      children: [
                        new TextRun({
                          text: cell,
                          size: 19,
                          color: "1E293B",
                          font: "Calibri",
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      ),
    ],
  });
}

function htmlToPlainLines(html?: string | null, text?: string | null): string[] {
  const raw =
    (text && text.trim()) ||
    String(html || "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h1|h2|h3|h4|tr|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"');
  return raw
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].length > 0));
}

export async function buildMailWorkspaceGuideDocx(
  opts: BuildMailGuideDocxOptions
): Promise<Buffer> {
  const doc = new Document({
    creator: "SweetMarket Admin Mail Workspace",
    title: "SweetMarket Mail Workspace & Resend API Qo'llanmasi",
    sections: [
      {
        children: [
          new Paragraph({
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: "SWEETMARKET MAIL WORKSPACE",
                bold: true,
                size: 38,
                color: "5B2E10",
                font: "Calibri",
              }),
            ],
          }),
          bodyPara(
            "Resend API asosida qurilgan Admin Gmail Workspace: kiruvchi va chiquvchi xatlar, suhbat zanjirlari, fayl biriktirish, rejalashtirish, batch, domenlar, kontaktlar, broadcastlar va webhooklar qo'llanmasi."
          ),

          heading1("1. Server Sozlamalari (.env / Vercel)"),
          simpleTable(
            ["O'zgaruvchi", "Vazifasi", "Namuna qiymat"],
            [
              ["RESEND_API_KEY", "Resend API kaliti (faqat serverda)", "re_xxxxxxxxx"],
              ["RESEND_WEBHOOK_SECRET", "Svix webhook imzo tekshiruv kaliti", "whsec_xxxxxxxxx"],
              ["RESEND_DEFAULT_FROM", "Standart yuboruvchi manzil", opts.defaultFrom],
            ]
          ),

          heading1("2. Kiruvchi Xatlar (Inbound) va Webhook Sozlash"),
          bodyPara("1) Resend Dashboard → Domains bo'limida domeningiz uchun Receiving (MX) yozuvlarini yoqing.", "1-qadam: "),
          bodyPara("2) DNS provayderingizda (Cloudflare / Eskiz) Resend bergan SPF, DKIM va MX yozuvlarini kiriting.", "2-qadam: "),
          bodyPara(`3) Webhooks bo'limida quyidagi URL'ni ro'yxatdan o'tkazing:`, "3-qadam: "),
          codeBlock([opts.webhookUrl]),
          bodyPara(
            "Hodisalar: email.received, email.sent, email.delivered, email.delivery_delayed, email.bounced, email.complained, email.opened, email.clicked."
          ),
          bodyPara(
            "Kiruvchi xat kelganda tizim avtomatik tarzda Resend'dan to'liq matn va biriktirmalarni yuklab, Admin Mail Workspace'ga saqlaydi hamda admin Telegram'ga bildirishnoma yuboradi."
          ),

          heading1("3. Barcha Workspace Imkoniyatlari"),
          simpleTable(
            ["Bo'lim / Funksiya", "Nima qila oladi"],
            [
              ["Papkalar va Yorliqlar", "Kiruvchi, Yulduzchali, Yuborilgan, Rejalashtirilgan, Qoralamalar, Arxiv, Chiqindi va shaxsiy yorliqlar."],
              ["Yozish va Javob (Thread)", "Rich HTML / oddiy matn, CC/BCC/Reply-To, In-Reply-To / References bo'yicha suhbat zanjiri, Hammaga javob, Yo'naltirish."],
              ["Fayl biriktirish", "Chiquvchi xatlarga fayl biriktirish (base64) va kiruvchi xat fayllarini signed URL orqali yuklab olish."],
              ["Rejalashtirish (Schedule)", "Xatlarni 30 kungacha oldinga rejalashtirish, vaqtini o'zgartirish va bekor qilish."],
              ["Batch va Broadcast", "Bir martada 100 tagacha shaxsiy email (Batch) hamda auditoriyaga ommaviy Broadcast kampaniyalari."],
              ["Aliaslar va Shablonlar", "hello@, sardor@, support@ kabi bir nechta pochta manzillari, HTML imzo va tayyor shablonlar."],
              ["Domenlar & Kontaktlar", "Domen qo'shish/DNS tekshirish hamda Resend Contacts/Audiences boshqaruvi."],
              ["DOCX Eksport", "Har bir suhbat (thread) va ushbu qo'llanmani Word (.docx) formatida yuklab olish."],
            ]
          ),

          heading1("4. API Endpointlar Ro'yxati"),
          heading2(`Base URL: ${opts.baseUrl}/api/admin/mail`),
          simpleTable(
            ["Metod & Yo'l", "Vazifasi"],
            [
              ["GET /status", "Papka hisoblagichlari, aliaslar, shablonlar va Resend holati"],
              ["GET /messages", "Xatlar ro'yxati (folder, search, label, mailbox, unread filtrlari)"],
              ["GET /messages/:id", "Xat va to'liq suhbat zanjiri + Resend hodisalar tarixi"],
              ["GET /messages/:id/docx", "Suhbatni Word (.docx) hujjat sifatida yuklab olish"],
              ["POST /messages/send", "Yangi xat, javob, qoralama yoki rejalashtirilgan xat yuborish"],
              ["POST /messages/batch", "100 tagacha emailni batch orqali yuborish"],
              ["PATCH /messages/:id", "O'qildi/yulduzcha/papka/yorliq yoki rejalashtirilgan vaqtni yangilash"],
              ["POST /messages/:id/cancel", "Rejalashtirilgan xatni bekor qilish"],
              ["POST /messages/bulk", "Bir nechta xat ustida ommaviy amallar"],
              ["POST /sync", "Resend'dan oxirgi kiruvchi va chiquvchi xatlarni sinxronlash"],
              ["GET|POST|DELETE /domains", "Domen va DNS yozuvlarini boshqarish va verify qilish"],
              ["GET|POST|PATCH|DELETE /contacts", "Resend kontaktlari va auditoriyalarini boshqarish"],
              ["GET|POST|DELETE /broadcasts", "Ommaviy Broadcast kampaniyalarini yaratish va yuborish"],
              ["GET|POST|DELETE /webhooks", "Resend webhooklarini boshqarish va yetkazilish jurnali"],
            ]
          ),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

export async function buildMailThreadDocx(params: {
  subject: string;
  thread: MailThreadDocxMessage[];
  events: MailThreadDocxEvent[];
}): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: params.subject || "(Mavzusiz)",
          bold: true,
          size: 34,
          color: "5B2E10",
          font: "Calibri",
        }),
      ],
    }),
    bodyPara(
      `SweetMarket Mail Workspace arxivi · Xabarlar soni: ${params.thread.length} · Eksport vaqti: ${new Date().toLocaleString("uz-UZ")}`
    ),
  ];

  for (let i = 0; i < params.thread.length; i++) {
    const m = params.thread[i];
    const when = new Date(m.createdAt).toLocaleString("uz-UZ");
    children.push(
      heading2(`${i + 1}. ${m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail}`)
    );
    children.push(bodyPara((m.toEmails || []).join(", ") || "—", "Kimga: "));
    if (m.ccEmails && m.ccEmails.length > 0) {
      children.push(bodyPara(m.ccEmails.join(", "), "CC: "));
    }
    children.push(bodyPara(`${when} · Holat: ${m.status}`, "Sana: "));

    const lines = htmlToPlainLines(m.bodyHtml, m.bodyText || m.snippet);
    if (lines.length === 0) {
      children.push(bodyPara("(Bo'sh xabar)"));
    } else {
      for (const line of lines) {
        children.push(bodyPara(line));
      }
    }

    if (m.attachmentsJson && m.attachmentsJson.length > 0) {
      children.push(
        bodyPara(
          m.attachmentsJson.map((a) => a.filename).join(", "),
          "Biriktirmalar: "
        )
      );
    }
  }

  if (params.events.length > 0) {
    children.push(heading1("Yetkazilish Tarixi (Resend Events)"));
    for (const ev of params.events) {
      children.push(
        bodyPara(
          `${new Date(ev.occurredAt).toLocaleString("uz-UZ")} — ${ev.summary || ""}`,
          `${ev.eventType}: `
        )
      );
    }
  }

  const doc = new Document({
    creator: "SweetMarket Mail Workspace",
    title: params.subject || "SweetMarket Email",
    sections: [{ children }],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
