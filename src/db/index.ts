import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema.ts";

export function getDatabaseUrl(): string {
  const direct = (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.NEON_DATABASE_URL ||
    ""
  ).trim();

  if (direct) return direct;

  const host = (
    process.env.PGHOST ||
    process.env.POSTGRES_HOST ||
    process.env.PGHOST_UNPOOLED ||
    ""
  ).trim();
  const user = (process.env.POSTGRES_USER || process.env.PGUSER || "").trim();
  const password = (process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD || "").trim();
  const database = (process.env.PGDATABASE || process.env.POSTGRES_DATABASE || "neondb").trim();

  if (host && user && password) {
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/${encodeURIComponent(database)}?sslmode=require`;
  }

  return "";
}

export function isDatabaseConfigured(): boolean {
  return getDatabaseUrl().length > 0;
}

type NeonDb = NeonHttpDatabase<typeof schema>;

let cachedDb: NeonDb | null = null;
let cachedSql: NeonQueryFunction<false, false> | null = null;
let schemaInitialized = false;
let schemaInitPromise: Promise<void> | null = null;

export function getSqlClient(): NeonQueryFunction<false, false> {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error("Neon database connection string is not configured.");
  }
  if (!cachedSql) {
    cachedSql = neon(url);
  }
  return cachedSql;
}

export function getDb(): NeonDb {
  if (!cachedDb) {
    cachedDb = drizzle(getSqlClient(), { schema });
  }
  return cachedDb;
}

export async function ensureDatabaseReady(): Promise<boolean> {
  if (!isDatabaseConfigured()) {
    return false;
  }
  if (schemaInitialized) {
    return true;
  }
  if (schemaInitPromise) {
    await schemaInitPromise;
    return schemaInitialized;
  }

  schemaInitPromise = (async () => {
    const sql = getSqlClient();

    await sql`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        telegram_id TEXT UNIQUE,
        telegram_username TEXT,
        first_name TEXT NOT NULL DEFAULT 'Mehmon',
        last_name TEXT,
        phone TEXT,
        address TEXT NOT NULL DEFAULT 'Toshkent sh., Amir Temur ko''chasi 15-uy',
        photo_url TEXT,
        auth_code TEXT,
        bonus_coins INTEGER NOT NULL DEFAULT 45000,
        role TEXT NOT NULL DEFAULT 'customer',
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS telegram_auth_sessions (
        id SERIAL PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        session_token TEXT NOT NULL UNIQUE,
        phone TEXT,
        telegram_id TEXT,
        telegram_username TEXT,
        first_name TEXT,
        photo_url TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        price INTEGER NOT NULL,
        rating TEXT NOT NULL DEFAULT '4.9',
        image_url TEXT NOT NULL,
        seller TEXT NOT NULL,
        description TEXT,
        is_special_offer BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS favorites (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, product_id)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS cart_items (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        custom_title TEXT,
        unit_price INTEGER NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        order_number TEXT NOT NULL UNIQUE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        items_json JSONB NOT NULL,
        total_amount INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'delivering',
        delivery_address TEXT NOT NULL,
        phone TEXT,
        telegram_notified BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ai_cakes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        flavor TEXT NOT NULL,
        size TEXT NOT NULL,
        topping TEXT NOT NULL,
        image_url TEXT,
        price INTEGER NOT NULL DEFAULT 210000,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS media_files (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        file_name TEXT NOT NULL,
        content_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        blob_url TEXT NOT NULL,
        blob_pathname TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT 'general',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    const existing = await sql`SELECT COUNT(*)::int AS cnt FROM products`;
    const count = Number((existing as Array<{ cnt: number }>)[0]?.cnt ?? 0);

    if (count === 0) {
      await sql`
        INSERT INTO products (slug, name, category, price, rating, image_url, seller, description, is_special_offer)
        VALUES
          ('qirollik-tugilgan-kun-torti', 'Qirollik Tug''ilgan Kun Torti', 'Tortlar', 185000, '4.9', '/src/assets/images/product_cake_birthday_1796101392891.jpg', 'Zira Pastry', 'Maxsus bayramona bezakli shokoladli tort', FALSE),
          ('eksklyuziv-shokolad-toplami', 'Eksklyuziv Shokolad To''plami', 'Shokolad', 145000, '4.8', '/src/assets/images/product_chocolates_1796101392911.jpg', 'Belgian Choco', 'Tabiiy Belgiya shokoladidan tayyorlangan to''plam', TRUE),
          ('milliy-paxlava-va-pishiriqlar', 'Milliy Paxlava va Pishiriqlar', 'Milliy', 95000, '5.0', '/src/assets/images/product_traditional_baklava_1796101393499.jpg', 'Samarqand Qandolat', 'Asalli va yong''oqli an''anaviy milliy paxlava', FALSE),
          ('bayramona-sovga-savati', 'Bayramona Sovg''a Savati', 'Sovg''alar', 350000, '4.9', '/src/assets/images/product_gift_basket_1796101393052.jpg', 'SweetMarket Lab', 'Yaqinlar uchun hashamatli shirinliklar savati', FALSE)
        ON CONFLICT (slug) DO NOTHING
      `;
    }

    schemaInitialized = true;
  })();

  try {
    await schemaInitPromise;
    return true;
  } catch (error) {
    schemaInitPromise = null;
    console.error("Failed to initialize Neon schema:", error);
    throw new Error("Ma'lumotlar bazasi bilan bog'lanib bo'lmadi.", { cause: error });
  }
}
