import "dotenv/config";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../src/db/index.ts";
import { auditLogs, orders, promoRedemptions, users } from "../src/db/schema.ts";

function printHelp() {
  console.log(`
SweetMarket — Eski 45 000 so'm xush kelibsiz bonusini tozalash skripti

Foydalanish:
  npm run bonus:clear-45k -- [bayroqlar]
  npx tsx scripts/remove-legacy-45k-bonus.ts [bayroqlar]

Bayroqlar:
  --dry-run   Bazaga yozmasdan, nechta foydalanuvchi tozalanishini ko'rsatadi
  --force     Buyurtma yoki promokod ishlatgan mijozlardagi 45 000 bonusni ham 0 ga tushiradi
  --help, -h  Yordam matnini chiqaradi

Standart xavfsiz rejim:
  Faqat role = 'customer', bonus_coins = 45000, welcome_bonus_claimed = false
  hamda buyurtma/promokod tarixiga ega bo'lmagan avtomatik berilgan hisoblarni tozalaydi.
`);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help") || args.has("-h")) {
    printHelp();
    process.exit(0);
  }

  const dryRun = args.has("--dry-run");
  const forceAll = args.has("--force");

  if (!isDatabaseConfigured()) {
    console.error(
      "[Xatolik] DATABASE_URL sozlanmagan. .env faylida yoki muhitda DATABASE_URL ni kiriting."
    );
    process.exit(1);
  }

  await ensureDatabaseReady();
  const db = getDb();

  const orderUserSubquery = db.select({ userId: orders.userId }).from(orders);
  const promoUserSubquery = db.select({ userId: promoRedemptions.userId }).from(promoRedemptions);

  const condition = forceAll
    ? and(eq(users.role, "customer"), eq(users.bonusCoins, 45000))
    : and(
        eq(users.role, "customer"),
        eq(users.bonusCoins, 45000),
        eq(users.welcomeBonusClaimed, false),
        notInArray(users.id, orderUserSubquery),
        notInArray(users.id, promoUserSubquery)
      );

  const candidates = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      telegramUsername: users.telegramUsername,
      phone: users.phone,
      bonusCoins: users.bonusCoins,
      welcomeBonusClaimed: users.welcomeBonusClaimed,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(condition);

  console.log(
    `[Rejim: ${forceAll ? "FORCE" : "XAVFSIZ"}${dryRun ? " · DRY-RUN" : ""}] Topilgan hisoblar: ${candidates.length} ta`
  );

  if (candidates.length > 0) {
    console.table(
      candidates.slice(0, 25).map((u) => ({
        ID: u.id,
        Ism: u.firstName,
        Telegram: u.telegramUsername || "-",
        Bonus: u.bonusCoins,
        Claimed: u.welcomeBonusClaimed,
      }))
    );
    if (candidates.length > 25) {
      console.log(`... va yana ${candidates.length - 25} ta foydalanuvchi.`);
    }
  }

  if (dryRun) {
    console.log("Dry-run rejimi: bazaga hech qanday o'zgartirish kiritilmadi.");
    process.exit(0);
  }

  if (candidates.length === 0) {
    console.log("Tozalanadigan 45 000 so'mlik eski bonuslar topilmadi.");
    process.exit(0);
  }

  const updated = await db
    .update(users)
    .set({
      bonusCoins: 0,
      updatedAt: sql`NOW()`,
    })
    .where(condition)
    .returning({ id: users.id });

  await db.insert(auditLogs).values({
    actor: "CLI Script",
    action: "cli_legacy_45k_bonus_cleared",
    entityType: "users",
    entityId: "bulk",
    details: `${updated.length} ta foydalanuvchidagi eski 45 000 so'm bonus olib tashlandi (rejim: ${
      forceAll ? "force" : "safe"
    }).`,
  });

  console.log(`Muvaffaqiyatli tozalandi: ${updated.length} ta hisob 0 so'm qilindi.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[Xatolik] Skript bajarilishida muammo:", err);
  process.exit(1);
});
