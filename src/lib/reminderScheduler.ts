import { eq } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { auditLogs, birthdayReminders, users } from "../db/schema.ts";
import { escapeTelegramHtml, isTelegramConfigured, sendTelegramMessage } from "./telegram.ts";

let schedulerStarted = false;

function getTashkentYmd(): { year: number; month: number; day: number } {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m, d] = formatted.split("-").map((n) => Number(n));
  return { year: y, month: m, day: d };
}

function daysBetweenCalendarDates(
  from: { year: number; month: number; day: number },
  targetMonth: number,
  targetDay: number
): { daysUntil: number; targetYear: number } {
  const todayUtc = Date.UTC(from.year, from.month - 1, from.day);
  const safeDay = (yr: number, mo: number, da: number) => {
    const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    return Math.min(Math.max(1, da), lastDay);
  };

  let targetYear = from.year;
  let targetUtc = Date.UTC(targetYear, targetMonth - 1, safeDay(targetYear, targetMonth, targetDay));
  if (targetUtc < todayUtc) {
    targetYear += 1;
    targetUtc = Date.UTC(targetYear, targetMonth - 1, safeDay(targetYear, targetMonth, targetDay));
  }
  const daysUntil = Math.round((targetUtc - todayUtc) / (24 * 60 * 60 * 1000));
  return { daysUntil, targetYear };
}

export async function runBirthdayRemindersCheck(publicOrigin?: string | null): Promise<{
  checked: number;
  sent: number;
  skipped: number;
}> {
  if (!isDatabaseConfigured() || !isTelegramConfigured()) {
    return { checked: 0, sent: 0, skipped: 0 };
  }

  try {
    await ensureDatabaseReady();
    const db = getDb();
    const allReminders = await db.select().from(birthdayReminders);
    if (!allReminders.length) {
      return { checked: 0, sent: 0, skipped: 0 };
    }

    const allUsers = await db.select().from(users);
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const today = getTashkentYmd();

    let sent = 0;
    let skipped = 0;
    const baseUrl = (publicOrigin || process.env.APP_URL || "").trim();
    const validHttpsUrl =
      baseUrl && baseUrl !== "MY_APP_URL" && baseUrl.startsWith("https://")
        ? baseUrl.replace(/\/+$/, "")
        : null;

    for (const rem of allReminders) {
      const owner = userMap.get(rem.userId);
      if (!owner || !owner.telegramId || owner.isBlocked || owner.notifyOrders === false) {
        skipped += 1;
        continue;
      }

      const { daysUntil, targetYear } = daysBetweenCalendarDates(
        today,
        Number(rem.birthMonth),
        Number(rem.birthDay)
      );
      if (rem.lastNotifiedYear === targetYear) {
        skipped += 1;
        continue;
      }

      const windowDays = Math.min(30, Math.max(0, Number(rem.notifyDaysBefore ?? 3)));
      if (daysUntil > windowDays) {
        skipped += 1;
        continue;
      }

      const whenLabel =
        daysUntil === 0
          ? "BUGUN!"
          : daysUntil === 1
          ? "ERTAGA (1 kun qoldi)!"
          : `${daysUntil} kundan keyin (${rem.birthDate})`;

      const text = [
        `🎂 <b>Yaqiningizning tug'ilgan kuni yaqinlashmoqda!</b>`,
        ``,
        `👤 <b>${escapeTelegramHtml(rem.friendName)}</b> (${escapeTelegramHtml(rem.relation)})`,
        `📅 Sana: <b>${escapeTelegramHtml(whenLabel)}</b>`,
        rem.notes ? `📝 Eslatma: ${escapeTelegramHtml(rem.notes)}` : null,
        ``,
        `🎁 Oldindan chiroyli ism yozilgan 1 qatli bayram torti yoki sovg'a savatini tayyorlab qo'ying!`,
      ]
        .filter(Boolean)
        .join("\n");

      const sentRes = await sendTelegramMessage(
        owner.telegramId,
        text,
        validHttpsUrl
          ? {
              reply_markup: {
                inline_keyboard: [
                  [
                    {
                      text: "🎂 SweetMarket'da Tort Buyurtma Qilish",
                      web_app: { url: validHttpsUrl },
                    },
                  ],
                ],
              },
            }
          : undefined
      ).catch(() => null);

      if (sentRes) {
        await db
          .update(birthdayReminders)
          .set({ lastNotifiedYear: targetYear })
          .where(eq(birthdayReminders.id, rem.id));
        sent += 1;
      } else {
        skipped += 1;
      }
    }

    if (sent > 0) {
      await db
        .insert(auditLogs)
        .values({
          actor: "Tug'ilgan kun eslatmachi",
          action: "birthday_reminders_dispatched",
          entityType: "birthday_reminders",
          details: `${sent} ta mijozga Telegram orqali tug'ilgan kun eslatmasi yuborildi.`,
        })
        .catch(() => {});
    }

    return { checked: allReminders.length, sent, skipped };
  } catch (err) {
    console.error("Birthday reminder scheduler error:", err);
    return { checked: 0, sent: 0, skipped: 0 };
  }
}

export function startBirthdayReminderScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const initialTimer = setTimeout(() => {
    void runBirthdayRemindersCheck();
  }, 25_000);
  if (typeof initialTimer.unref === "function") initialTimer.unref();

  const intervalTimer = setInterval(() => {
    void runBirthdayRemindersCheck();
  }, 6 * 60 * 60 * 1000);
  if (typeof intervalTimer.unref === "function") intervalTimer.unref();
}
