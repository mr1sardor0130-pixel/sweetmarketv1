import { desc } from "drizzle-orm";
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

export async function getCanonicalStoreSettings(
  dbInstance: NeonDb = getDb()
): Promise<typeof schema.storeSettings.$inferSelect | null> {
  const rows = await dbInstance
    .select()
    .from(schema.storeSettings)
    .orderBy(desc(schema.storeSettings.updatedAt), desc(schema.storeSettings.id))
    .limit(1);
  return rows[0] || null;
}

export async function getCanonicalAdminCredential(
  dbInstance: NeonDb = getDb()
): Promise<typeof schema.adminCredentials.$inferSelect | null> {
  const rows = await dbInstance
    .select()
    .from(schema.adminCredentials)
    .orderBy(desc(schema.adminCredentials.updatedAt), desc(schema.adminCredentials.id))
    .limit(1);
  return rows[0] || null;
}

export async function ensureAdminCredentialSchema(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const sql = getSqlClient();
  await sql`
    CREATE TABLE IF NOT EXISTS admin_credentials (
      id SERIAL PRIMARY KEY,
      label TEXT NOT NULL DEFAULT 'Primary Admin',
      password_hash TEXT,
      totp_secret TEXT,
      totp_pending_secret TEXT,
      is_totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      action_otp_hash TEXT,
      action_otp_expires_at TIMESTAMP,
      action_otp_purpose TEXT,
      action_otp_attempts INTEGER NOT NULL DEFAULT 0,
      is_master_admin BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS label TEXT NOT NULL DEFAULT 'Primary Admin'`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS password_hash TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS totp_secret TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS totp_pending_secret TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS is_totp_enabled BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS login_otp_enabled BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS login_otp_method TEXT NOT NULL DEFAULT 'totp'`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS action_otp_hash TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS action_otp_expires_at TIMESTAMP`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS action_otp_purpose TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS action_otp_attempts INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS panic_locked BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS panic_locked_at TIMESTAMP`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS panic_locked_by TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS login_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS step_up_required BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS bind_session_to_device BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS bind_session_to_ip TEXT NOT NULL DEFAULT 'subnet'`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS allowed_admin_ips TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS immutable_audit_chat_id TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS trusted_devices_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS decoy_mode TEXT NOT NULL DEFAULT 'off'`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS decoy_password_hash TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS decoy_puzzle_hash TEXT`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS decoy_puzzle_length INTEGER NOT NULL DEFAULT 4`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS decoy_has_pin BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS decoy_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS is_master_admin BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT NOW()`;
  await sql`ALTER TABLE admin_credentials ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW()`;
  await sql`ALTER TABLE admin_credentials ALTER COLUMN password_hash DROP NOT NULL`.catch(() => {});
  await sql`ALTER TABLE admin_credentials ALTER COLUMN label SET DEFAULT 'Primary Admin'`.catch(() => {});
  await sql`ALTER TABLE admin_credentials ALTER COLUMN created_at SET DEFAULT NOW()`.catch(() => {});
  await sql`ALTER TABLE admin_credentials ALTER COLUMN updated_at SET DEFAULT NOW()`.catch(() => {});
  await sql`UPDATE admin_credentials SET is_totp_enabled = FALSE WHERE is_totp_enabled IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET login_otp_enabled = FALSE WHERE login_otp_enabled IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET login_otp_method = 'totp' WHERE login_otp_method IS NULL OR login_otp_method = ''`.catch(() => {});
  await sql`UPDATE admin_credentials SET action_otp_attempts = 0 WHERE action_otp_attempts IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET session_version = 1 WHERE session_version IS NULL OR session_version < 1`.catch(() => {});
  await sql`UPDATE admin_credentials SET panic_locked = FALSE WHERE panic_locked IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET login_alert_enabled = TRUE WHERE login_alert_enabled IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET step_up_required = TRUE WHERE step_up_required IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET bind_session_to_device = TRUE WHERE bind_session_to_device IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET bind_session_to_ip = 'subnet' WHERE bind_session_to_ip IS NULL OR bind_session_to_ip = ''`.catch(() => {});
  await sql`UPDATE admin_credentials SET trusted_devices_json = '[]'::jsonb WHERE trusted_devices_json IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET decoy_mode = 'off' WHERE decoy_mode IS NULL OR decoy_mode = ''`.catch(() => {});
  await sql`UPDATE admin_credentials SET decoy_puzzle_length = 4 WHERE decoy_puzzle_length IS NULL OR decoy_puzzle_length < 3`.catch(() => {});
  await sql`UPDATE admin_credentials SET decoy_has_pin = FALSE WHERE decoy_has_pin IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET decoy_alert_enabled = TRUE WHERE decoy_alert_enabled IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET is_master_admin = TRUE WHERE is_master_admin IS NULL`.catch(() => {});
  await sql`UPDATE admin_credentials SET label = 'Primary Admin' WHERE label IS NULL OR label = ''`.catch(() => {});
  await sql`UPDATE admin_credentials SET updated_at = NOW() WHERE updated_at IS NULL`.catch(() => {});
  await sql`
    SELECT setval(
      pg_get_serial_sequence('admin_credentials', 'id'),
      COALESCE((SELECT MAX(id) FROM admin_credentials), 0) + 1,
      false
    )
  `.catch(() => {});

  await sql`
    CREATE TABLE IF NOT EXISTS admin_passkeys (
      id SERIAL PRIMARY KEY,
      label TEXT NOT NULL DEFAULT 'Passkey Kalit',
      credential_id TEXT NOT NULL UNIQUE,
      public_key TEXT NOT NULL,
      counter INTEGER NOT NULL DEFAULT 0,
      transports JSONB NOT NULL DEFAULT '[]'::jsonb,
      device_type TEXT NOT NULL DEFAULT 'multiDevice',
      backed_up BOOLEAN NOT NULL DEFAULT FALSE,
      aaguid TEXT,
      created_by TEXT,
      last_used_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS admin_webauthn_challenges (
      id SERIAL PRIMARY KEY,
      challenge_hash TEXT NOT NULL UNIQUE,
      challenge TEXT NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'login',
      user_id INTEGER NOT NULL DEFAULT 0,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
}

export async function ensureStoreSettingsPauseSchema(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const sql = getSqlClient();
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_paused BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_pause_message TEXT DEFAULT 'Platformada texnik tanaffus (YaTT ga o''tish ishlari olib borilmoqda). Tez orada qaytamiz!'`;
  await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_paused_at TIMESTAMP`;
}

export async function ensureTeamSchema(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const sql = getSqlClient();
  await sql`
    CREATE TABLE IF NOT EXISTS team_members (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT 'Jamoa a''zosi',
      department TEXT NOT NULL DEFAULT 'Boshqaruv',
      role TEXT NOT NULL DEFAULT 'viewer',
      password_hash TEXT,
      telegram_id TEXT UNIQUE,
      telegram_username TEXT,
      pending_telegram_username TEXT,
      telegram_link_code TEXT UNIQUE,
      telegram_link_expires_at TIMESTAMP,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      last_login_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS otp_enabled BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS otp_method TEXT NOT NULL DEFAULT 'telegram'`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS totp_secret TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS totp_pending_secret TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS otp_code_hash TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMP`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS otp_purpose TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS otp_attempts INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP`;
  await sql`
    CREATE TABLE IF NOT EXISTS team_auth_sessions (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      session_token TEXT NOT NULL UNIQUE,
      member_id INTEGER REFERENCES team_members(id) ON DELETE CASCADE,
      telegram_id TEXT,
      telegram_username TEXT,
      first_name TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS team_goals (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      quarter TEXT NOT NULL DEFAULT '2026 Q4',
      department TEXT NOT NULL DEFAULT 'Strategiya',
      owner_member_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
      target_value DOUBLE PRECISION NOT NULL DEFAULT 100,
      current_value DOUBLE PRECISION NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT '%',
      status TEXT NOT NULL DEFAULT 'on_track',
      priority TEXT NOT NULL DEFAULT 'high',
      due_date TEXT,
      created_by TEXT NOT NULL DEFAULT 'SweetTeam',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS team_tasks (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      goal_id INTEGER REFERENCES team_goals(id) ON DELETE SET NULL,
      assignee_member_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
      department TEXT NOT NULL DEFAULT 'Operatsiya',
      status TEXT NOT NULL DEFAULT 'todo',
      priority TEXT NOT NULL DEFAULT 'medium',
      due_date TEXT,
      is_milestone BOOLEAN NOT NULL DEFAULT FALSE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT 'SweetTeam',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS team_plans (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT,
      phase TEXT NOT NULL DEFAULT '2026 Q4',
      department TEXT NOT NULL DEFAULT 'Strategiya',
      owner_member_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
      goal_id INTEGER REFERENCES team_goals(id) ON DELETE SET NULL,
      start_date TEXT,
      end_date TEXT,
      status TEXT NOT NULL DEFAULT 'planned',
      progress_percent INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT 'SweetTeam',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS team_company_profile (
      id INTEGER PRIMARY KEY,
      company_name TEXT NOT NULL DEFAULT 'Wentric',
      tagline TEXT NOT NULL DEFAULT 'Raqamli tijorat va texnologik ekotizim bosh kompaniyasi',
      domain TEXT NOT NULL DEFAULT 'wentric.uz',
      description TEXT NOT NULL DEFAULT 'Wentric — zamonaviy raqamli xizmatlar, marketplace va texnologik mahsulotlarni birlashtiruvchi bosh kompaniya. SweetMarket ushbu ekotizimning asosiy bo''linmasi hisoblanadi.',
      legal_entity TEXT,
      logo_url TEXT NOT NULL DEFAULT '/assets/wentric-logo.jpg',
      subsidiary_name TEXT NOT NULL DEFAULT 'SweetMarket',
      subsidiary_domain TEXT NOT NULL DEFAULT 'sweetmarket.uz',
      subsidiary_logo_url TEXT NOT NULL DEFAULT '/assets/aistudio/sweetmarket_icon_trimmed.png',
      headquarters TEXT NOT NULL DEFAULT 'Toshkent, O''zbekiston',
      founded_year TEXT NOT NULL DEFAULT '2026',
      updated_by TEXT,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS avatar_url TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS bio TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS journal_title TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS status_note TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS founder_quote TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS website_url TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS instagram_url TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS linkedin_url TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS youtube_url TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS contact_email TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS contact_phone TEXT`;
  await sql`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS is_public_profile BOOLEAN NOT NULL DEFAULT TRUE`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS instagram_url TEXT`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS telegram_url TEXT`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS linkedin_url TEXT`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS youtube_url TEXT`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS contact_email TEXT`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS contact_phone TEXT`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS contact_address TEXT`;
  await sql`ALTER TABLE team_company_profile ADD COLUMN IF NOT EXISTS working_hours TEXT`;
  await sql`
    CREATE TABLE IF NOT EXISTS team_journal_entries (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES team_members(id) ON DELETE CASCADE,
      author_username TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_department TEXT NOT NULL DEFAULT 'Boshqaruv',
      author_role TEXT NOT NULL DEFAULT 'viewer',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'update',
      visibility TEXT NOT NULL DEFAULT 'team',
      is_public BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE team_journal_entries ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`
    CREATE TABLE IF NOT EXISTS team_tariffs (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      price_label TEXT NOT NULL,
      billing_note TEXT,
      summary TEXT,
      features_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_featured BOOLEAN NOT NULL DEFAULT FALSE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_by TEXT NOT NULL DEFAULT 'Wentric',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS team_announcements (
      id SERIAL PRIMARY KEY,
      kind TEXT NOT NULL DEFAULT 'news',
      title TEXT NOT NULL,
      summary TEXT,
      body TEXT NOT NULL,
      published_date TEXT NOT NULL,
      is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
      is_published BOOLEAN NOT NULL DEFAULT TRUE,
      author_member_id INTEGER REFERENCES team_members(id) ON DELETE SET NULL,
      author_username TEXT NOT NULL DEFAULT 'wentric',
      author_name TEXT NOT NULL DEFAULT 'Wentric',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS team_inquiries (
      id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      contact TEXT NOT NULL,
      subject TEXT,
      message TEXT NOT NULL,
      target_member_username TEXT,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS team_member_boxes (
      id SERIAL PRIMARY KEY,
      member_id INTEGER NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Yo''nalish',
      body TEXT NOT NULL,
      link_label TEXT,
      link_url TEXT,
      is_visible BOOLEAN NOT NULL DEFAULT TRUE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_team_journal_member_date ON team_journal_entries(member_id, entry_date DESC)`;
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
        bonus_coins INTEGER NOT NULL DEFAULT 0,
        welcome_bonus_claimed BOOLEAN NOT NULL DEFAULT FALSE,
        role TEXT NOT NULL DEFAULT 'customer',
        birth_date TEXT,
        favorite_flavor TEXT,
        preferred_payment TEXT NOT NULL DEFAULT 'TolovGo',
        notify_orders BOOLEAN NOT NULL DEFAULT TRUE,
        notify_promos BOOLEAN NOT NULL DEFAULT TRUE,
        is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
        notes TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date TEXT`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS favorite_flavor TEXT`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_payment TEXT NOT NULL DEFAULT 'TolovGo'`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_orders BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_promos BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS notes TEXT`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_master_admin BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_totp_enabled BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE users ALTER COLUMN bonus_coins SET DEFAULT 0`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS welcome_bonus_claimed BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMP`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_username TEXT UNIQUE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_password_hash TEXT`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS wentric_id TEXT UNIQUE`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS wentric_code TEXT`;
    await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT`;

    await sql`
      CREATE TABLE IF NOT EXISTS wentric_oauth_states (
        state TEXT PRIMARY KEY,
        nonce_hash TEXT NOT NULL,
        expires_at TIMESTAMP NOT NULL
      )
    `;

    await ensureAdminCredentialSchema();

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
    await sql`ALTER TABLE telegram_auth_sessions ADD COLUMN IF NOT EXISTS link_user_id INTEGER`;

    await sql`
      CREATE TABLE IF NOT EXISTS categories (
        id SERIAL PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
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
        weight TEXT NOT NULL DEFAULT '1.0 kg',
        prep_time TEXT NOT NULL DEFAULT '40 daqiqa',
        tags JSONB NOT NULL DEFAULT '[]'::jsonb,
        stock INTEGER NOT NULL DEFAULT 25,
        sales_count INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_special_offer BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS weight TEXT NOT NULL DEFAULT '1.0 kg'`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS prep_time TEXT NOT NULL DEFAULT '40 daqiqa'`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS stock INTEGER NOT NULL DEFAULT 25`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS sales_count INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS restaurant_id INTEGER`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS target_gender TEXT NOT NULL DEFAULT 'unisex'`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS target_recipients JSONB NOT NULL DEFAULT '["all"]'::jsonb`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS partner_price INTEGER`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS markup_type TEXT NOT NULL DEFAULT 'none'`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS markup_value INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS pricing_status TEXT NOT NULL DEFAULT 'approved'`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS gallery_images JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS is_draft BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`UPDATE products SET partner_price = price WHERE partner_price IS NULL`;

    await sql`
      CREATE TABLE IF NOT EXISTS favorites (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        occasion_tag TEXT NOT NULL DEFAULT 'Tantana',
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, product_id)
      )
    `;
    await sql`ALTER TABLE favorites ADD COLUMN IF NOT EXISTS occasion_tag TEXT NOT NULL DEFAULT 'Tantana'`;

    await sql`
      CREATE TABLE IF NOT EXISTS restaurants (
        id SERIAL PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT,
        address TEXT NOT NULL DEFAULT 'Toshkent sh.',
        phone TEXT,
        specialties JSONB NOT NULL DEFAULT '[]'::jsonb,
        owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        owner_telegram_id TEXT,
        login_username TEXT UNIQUE,
        login_password_hash TEXT,
        last_login_at TIMESTAMP,
        logo_url TEXT,
        pending_brand_name TEXT,
        pending_logo_url TEXT,
        pending_description TEXT,
        brand_status TEXT NOT NULL DEFAULT 'none',
        brand_submitted_at TIMESTAMP,
        brand_reviewed_at TIMESTAMP,
        brand_review_note TEXT,
        is_verified BOOLEAN NOT NULL DEFAULT FALSE,
        working_hours TEXT NOT NULL DEFAULT '09:00 – 22:00',
        is_accepting_orders BOOLEAN NOT NULL DEFAULT TRUE,
        min_order_amount INTEGER NOT NULL DEFAULT 50000,
        banner_image_url TEXT,
        pickup_address_note TEXT,
        self_delivery_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        custom_delivery_hours_min INTEGER NOT NULL DEFAULT 3,
        accepts_custom_ai_cakes BOOLEAN NOT NULL DEFAULT FALSE,
        rating TEXT NOT NULL DEFAULT '4.9',
        prep_capacity INTEGER NOT NULL DEFAULT 10,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS login_username TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS login_password_hash TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS logo_url TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS pending_brand_name TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS pending_logo_url TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS pending_description TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS brand_status TEXT NOT NULL DEFAULT 'none'`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS brand_submitted_at TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS brand_reviewed_at TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS brand_review_note TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS working_hours TEXT NOT NULL DEFAULT '09:00 – 22:00'`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS is_accepting_orders BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS min_order_amount INTEGER NOT NULL DEFAULT 50000`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS banner_image_url TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS pickup_address_note TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS self_delivery_enabled BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_delivery_hours_min INTEGER NOT NULL DEFAULT 3`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS accepts_custom_ai_cakes BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_telegram_username TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS owner_name TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS owner_phone TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS legal_name TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS stir_inn TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS mfo TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS bank_account TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS vat_rate INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS fiscal_terminal_id TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_otp_enabled BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_otp_method TEXT NOT NULL DEFAULT 'telegram'`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_totp_secret TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_totp_pending_secret TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_otp_code_hash TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_otp_expires_at TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_otp_purpose TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_otp_attempts INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS partner_category TEXT NOT NULL DEFAULT 'Restoran'`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain_target_mode TEXT NOT NULL DEFAULT 'storefront'`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain_status TEXT NOT NULL DEFAULT 'none'`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain_verification_token TEXT`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain_verified_at TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain_checked_at TIMESTAMP`;
    await sql`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain_last_error TEXT`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurants_login_username ON restaurants (login_username) WHERE login_username IS NOT NULL`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurants_custom_domain ON restaurants (custom_domain) WHERE custom_domain IS NOT NULL`;

    await sql`
      CREATE TABLE IF NOT EXISTS partner_telegram_sessions (
        id SERIAL PRIMARY KEY,
        restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL,
        code TEXT NOT NULL UNIQUE,
        session_token TEXT NOT NULL UNIQUE,
        telegram_id TEXT,
        telegram_username TEXT,
        first_name TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS cart_items (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        ai_cake_id INTEGER,
        custom_title TEXT,
        image_url TEXT,
        unit_price INTEGER NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS image_url TEXT`;
    await sql`ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS ai_cake_id INTEGER`;

    await sql`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        order_number TEXT NOT NULL UNIQUE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
        items_json JSONB NOT NULL,
        subtotal_amount INTEGER NOT NULL DEFAULT 0,
        delivery_speed TEXT NOT NULL DEFAULT 'medium',
        delivery_fee INTEGER NOT NULL DEFAULT 0,
        scheduled_delivery_at TEXT,
        pickup_bonus_awarded INTEGER NOT NULL DEFAULT 0,
        service_fee INTEGER NOT NULL DEFAULT 0,
        bonus_used INTEGER NOT NULL DEFAULT 0,
        promo_code TEXT,
        promo_discount INTEGER NOT NULL DEFAULT 0,
        total_amount INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        payment_method TEXT NOT NULL DEFAULT 'TolovGo',
        payment_status TEXT NOT NULL DEFAULT 'pending',
        delivery_address TEXT NOT NULL,
        phone TEXT,
        courier_name TEXT,
        customer_note TEXT,
        admin_note TEXT,
        telegram_notified BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS restaurant_id INTEGER`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal_amount INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_speed TEXT NOT NULL DEFAULT 'medium'`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_delivery_at TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_bonus_awarded INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_fee INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS bonus_used INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_discount INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'TolovGo'`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending'`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS courier_name TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_note TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS admin_note TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS tolovgo_order_id TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS tolovgo_pay_url TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS cake_inscription TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS birthday_extras_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS birthday_extras_total INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS cashback_awarded INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS rewards_credited BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_latitude DOUBLE PRECISION`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_longitude DOUBLE PRECISION`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW()`;

    await sql`
      CREATE TABLE IF NOT EXISTS checkout_sessions (
        id SERIAL PRIMARY KEY,
        order_number TEXT NOT NULL UNIQUE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
        items_json JSONB NOT NULL,
        subtotal_amount INTEGER NOT NULL DEFAULT 0,
        delivery_speed TEXT NOT NULL DEFAULT 'medium',
        delivery_fee INTEGER NOT NULL DEFAULT 0,
        scheduled_delivery_at TEXT,
        pickup_bonus_awarded INTEGER NOT NULL DEFAULT 0,
        cashback_awarded INTEGER NOT NULL DEFAULT 0,
        service_fee INTEGER NOT NULL DEFAULT 0,
        bonus_used INTEGER NOT NULL DEFAULT 0,
        promo_code TEXT,
        promo_discount INTEGER NOT NULL DEFAULT 0,
        total_amount INTEGER NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'TolovGo',
        tolovgo_order_id TEXT NOT NULL,
        tolovgo_pay_url TEXT NOT NULL,
        cake_inscription TEXT,
        birthday_extras_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        birthday_extras_total INTEGER NOT NULL DEFAULT 0,
        delivery_address TEXT NOT NULL,
        phone TEXT,
        customer_note TEXT,
        attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        notify_telegram BOOLEAN NOT NULL DEFAULT TRUE,
        integrity_sig TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'awaiting_payment',
        committed_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE checkout_sessions ADD COLUMN IF NOT EXISTS delivery_latitude DOUBLE PRECISION`;
    await sql`ALTER TABLE checkout_sessions ADD COLUMN IF NOT EXISTS delivery_longitude DOUBLE PRECISION`;
    await sql`CREATE INDEX IF NOT EXISTS idx_checkout_sessions_tolovgo_id ON checkout_sessions (tolovgo_order_id)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_checkout_sessions_user_status ON checkout_sessions (user_id, status)`;

    await sql`
      CREATE TABLE IF NOT EXISTS ai_cakes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        flavor TEXT NOT NULL,
        size TEXT NOT NULL,
        topping TEXT NOT NULL,
        prompt TEXT,
        occasion TEXT,
        ai_model TEXT NOT NULL DEFAULT 'black-forest-labs/FLUX.1-schnell',
        ai_description TEXT,
        image_url TEXT,
        price INTEGER NOT NULL DEFAULT 0,
        estimated_min_price INTEGER NOT NULL DEFAULT 180000,
        estimated_max_price INTEGER NOT NULL DEFAULT 250000,
        matched_restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
        ai_match_reason TEXT,
        owner_quoted_price INTEGER,
        owner_prep_time TEXT,
        owner_note TEXT,
        quote_status TEXT NOT NULL DEFAULT 'generated',
        quoted_at TIMESTAMP,
        status TEXT NOT NULL DEFAULT 'generated',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS prompt TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS occasion TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS ai_model TEXT NOT NULL DEFAULT 'black-forest-labs/FLUX.1-schnell'`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS ai_description TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS estimated_min_price INTEGER NOT NULL DEFAULT 180000`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS estimated_max_price INTEGER NOT NULL DEFAULT 250000`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS matched_restaurant_id INTEGER`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS ai_match_reason TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS owner_quoted_price INTEGER`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS owner_prep_time TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS owner_note TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS quote_status TEXT NOT NULL DEFAULT 'generated'`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS quoted_at TIMESTAMP`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'generated'`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS cake_category TEXT NOT NULL DEFAULT 'Tortlar'`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS inscription_text TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS inscription_color TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS birthday_extras_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS height_cm INTEGER DEFAULT 10`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS width_cm INTEGER DEFAULT 28`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS cake_shape TEXT DEFAULT 'Dumaloq'`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS filling TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS sweetness_level TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS reference_image_url TEXT`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS target_gender TEXT NOT NULL DEFAULT 'unisex'`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS target_recipient TEXT NOT NULL DEFAULT 'all'`;
    await sql`ALTER TABLE ai_cakes ADD COLUMN IF NOT EXISTS deleted_by_user BOOLEAN NOT NULL DEFAULT FALSE`;

    await sql`
      CREATE TABLE IF NOT EXISTS promo_codes (
        id SERIAL PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        discount_type TEXT NOT NULL DEFAULT 'bonus_coins',
        value INTEGER NOT NULL,
        min_order_amount INTEGER NOT NULL DEFAULT 0,
        max_uses INTEGER NOT NULL DEFAULT 100,
        used_count INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        expires_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS promo_redemptions (
        id SERIAL PRIMARY KEY,
        promo_id INTEGER NOT NULL REFERENCES promo_codes(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        redeemed_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE(promo_id, user_id)
      )
    `;
    await sql`
      DELETE FROM promo_redemptions a
      USING promo_redemptions b
      WHERE a.id > b.id AND a.promo_id = b.promo_id AND a.user_id = b.user_id
    `;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_redemptions_promo_user
      ON promo_redemptions (promo_id, user_id)
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS banners (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        discount_label TEXT NOT NULL,
        cta_text TEXT NOT NULL DEFAULT 'Katalogga o''tish',
        promo_code TEXT,
        image_url TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS store_settings (
        id SERIAL PRIMARY KEY,
        store_name TEXT NOT NULL DEFAULT 'SweetMarket',
        tagline TEXT NOT NULL DEFAULT 'Shirinliklar dunyosi',
        support_phone TEXT NOT NULL DEFAULT '+998 71 200 45 45',
        working_hours TEXT NOT NULL DEFAULT 'Har kuni 08:00 – 23:00',
        free_delivery_threshold INTEGER NOT NULL DEFAULT 200000,
        delivery_fee INTEGER NOT NULL DEFAULT 15000,
        express_delivery_fee INTEGER NOT NULL DEFAULT 35000,
        standard_delivery_fee INTEGER NOT NULL DEFAULT 15000,
        slow_delivery_fee INTEGER NOT NULL DEFAULT 8000,
        service_fee_percent INTEGER NOT NULL DEFAULT 5,
        service_fee_max INTEGER NOT NULL DEFAULT 35000,
        cashback_percent INTEGER NOT NULL DEFAULT 5,
        pickup_bonus_amount INTEGER NOT NULL DEFAULT 3400,
        scheduled_delivery_fee INTEGER NOT NULL DEFAULT 12000,
        self_delivery_min_hours INTEGER NOT NULL DEFAULT 3,
        self_delivery_standard_hours_max INTEGER NOT NULL DEFAULT 24,
        self_delivery_max_days INTEGER NOT NULL DEFAULT 10,
        self_delivery_time_slots JSONB NOT NULL DEFAULT '["09:00 – 12:00","12:00 – 15:00","15:00 – 18:00","18:00 – 21:00","21:00 – 23:00"]'::jsonb,
        ai_image_model TEXT NOT NULL DEFAULT 'black-forest-labs/FLUX.1-schnell',
        privacy_policy_text TEXT,
        public_offer_text TEXT,
        legal_updated_at TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS express_delivery_fee INTEGER NOT NULL DEFAULT 35000`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS standard_delivery_fee INTEGER NOT NULL DEFAULT 15000`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS slow_delivery_fee INTEGER NOT NULL DEFAULT 8000`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS service_fee_percent INTEGER NOT NULL DEFAULT 5`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS service_fee_max INTEGER NOT NULL DEFAULT 35000`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS pickup_bonus_amount INTEGER NOT NULL DEFAULT 3400`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS welcome_bonus_enabled BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS welcome_bonus_amount INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS scheduled_delivery_fee INTEGER NOT NULL DEFAULT 12000`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS ready_cake_min_minutes INTEGER NOT NULL DEFAULT 45`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS self_delivery_min_hours INTEGER NOT NULL DEFAULT 3`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS self_delivery_standard_hours_max INTEGER NOT NULL DEFAULT 24`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS self_delivery_max_days INTEGER NOT NULL DEFAULT 10`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS self_delivery_time_slots JSONB NOT NULL DEFAULT '["09:00 – 12:00","12:00 – 15:00","15:00 – 18:00","18:00 – 21:00","21:00 – 23:00"]'::jsonb`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_commission_mode TEXT NOT NULL DEFAULT 'percent'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_commission_percent DOUBLE PRECISION NOT NULL DEFAULT 5`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_commission_fixed INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS turnover_tax_name TEXT NOT NULL DEFAULT 'Aylanma (oborot) solig''i'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS turnover_tax_percent DOUBLE PRECISION NOT NULL DEFAULT 4`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS turnover_tax_base TEXT NOT NULL DEFAULT 'platform_commission'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS extra_taxes_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tax_base_migrated_v2 BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`
      UPDATE store_settings
      SET turnover_tax_base = 'platform_commission',
          extra_taxes_json = COALESCE(
            (
              SELECT jsonb_agg(
                CASE
                  WHEN jsonb_typeof(elem) = 'object'
                  THEN elem || jsonb_build_object('base', 'platform_commission')
                  ELSE elem
                END
              )
              FROM jsonb_array_elements(extra_taxes_json) AS elem
            ),
            '[]'::jsonb
          ),
          tax_base_migrated_v2 = TRUE
      WHERE tax_base_migrated_v2 = FALSE
    `;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS privacy_policy_text TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS public_offer_text TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS legal_updated_at TIMESTAMP`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS android_api_enabled BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS android_min_version_code INTEGER NOT NULL DEFAULT 1`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS android_maintenance_message TEXT DEFAULT 'Ilovada texnik yangilanish ishlari olib borilmoqda. Tez orada qaytamiz.'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tolovgo_enabled BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tolovgo_merchant_id TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tolovgo_api_key_encrypted TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tolovgo_secret_key_encrypted TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tolovgo_webhook_domain TEXT NOT NULL DEFAULT 'tolovgo.uz'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_paused BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_pause_message TEXT DEFAULT 'Platformada texnik tanaffus (YaTT ga o''tish ishlari olib borilmoqda). Tez orada qaytamiz!'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS platform_paused_at TIMESTAMP`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain TEXT NOT NULL DEFAULT 'seller.sweetmarket.uz'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain_enabled BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain_target_mode TEXT NOT NULL DEFAULT 'apply'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain_status TEXT NOT NULL DEFAULT 'pending'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain_verification_token TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain_verified_at TIMESTAMP`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain_checked_at TIMESTAMP`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS seller_domain_last_error TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cabinet_domain TEXT NOT NULL DEFAULT 'my.sweetmarket.uz'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cabinet_domain_enabled BOOLEAN NOT NULL DEFAULT TRUE`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cabinet_domain_status TEXT NOT NULL DEFAULT 'pending'`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cabinet_domain_verification_token TEXT`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cabinet_domain_verified_at TIMESTAMP`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cabinet_domain_checked_at TIMESTAMP`;
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cabinet_domain_last_error TEXT`;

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
        deleted_by_user BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE media_files ADD COLUMN IF NOT EXISTS deleted_by_user BOOLEAN NOT NULL DEFAULT FALSE`;

    await sql`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS bot_chat_states (
        id SERIAL PRIMARY KEY,
        telegram_id TEXT NOT NULL UNIQUE,
        mode TEXT NOT NULL DEFAULT 'idle',
        draft_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS support_threads (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        telegram_id TEXT NOT NULL,
        customer_name TEXT NOT NULL DEFAULT 'Mijoz',
        customer_username TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        unread_admin_count INTEGER NOT NULL DEFAULT 0,
        last_message_preview TEXT,
        last_message_at TIMESTAMP NOT NULL DEFAULT NOW(),
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS support_messages (
        id SERIAL PRIMARY KEY,
        thread_id INTEGER NOT NULL REFERENCES support_threads(id) ON DELETE CASCADE,
        sender_type TEXT NOT NULL DEFAULT 'customer',
        sender_name TEXT NOT NULL DEFAULT 'Mijoz',
        message_text TEXT,
        photo_url TEXT,
        telegram_message_id TEXT,
        admin_relay_message_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ai_cake_drafts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        step_index INTEGER NOT NULL DEFAULT 0,
        payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS birthday_reminders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        friend_name TEXT NOT NULL,
        relation TEXT NOT NULL DEFAULT 'Do''st',
        birth_date TEXT NOT NULL,
        birth_month INTEGER NOT NULL,
        birth_day INTEGER NOT NULL,
        notify_days_before INTEGER NOT NULL DEFAULT 3,
        notes TEXT,
        last_notified_year INTEGER,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS reviews (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
        reviewer_name TEXT NOT NULL DEFAULT 'Mijoz',
        rating INTEGER NOT NULL DEFAULT 5,
        comment TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE(order_id, product_id)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS partner_payouts (
        id SERIAL PRIMARY KEY,
        restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
        amount INTEGER NOT NULL,
        period_label TEXT NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'Bank o''tkazmasi',
        reference_number TEXT,
        note TEXT,
        paid_by TEXT NOT NULL DEFAULT 'Admin',
        paid_at TIMESTAMP NOT NULL DEFAULT NOW(),
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS partner_applications (
        id SERIAL PRIMARY KEY,
        application_code TEXT NOT NULL UNIQUE,
        business_name TEXT NOT NULL,
        business_type TEXT NOT NULL DEFAULT 'YaTT',
        legal_name TEXT NOT NULL,
        stir_inn TEXT NOT NULL,
        mfo TEXT,
        bank_account TEXT,
        vat_rate INTEGER NOT NULL DEFAULT 0,
        owner_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        telegram_username TEXT,
        telegram_id TEXT,
        city_address TEXT NOT NULL,
        specialties JSONB NOT NULL DEFAULT '[]'::jsonb,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        admin_note TEXT,
        created_restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
        generated_slug TEXT,
        generated_portal_url TEXT,
        reviewed_by TEXT,
        reviewed_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE partner_applications ADD COLUMN IF NOT EXISTS partner_category TEXT NOT NULL DEFAULT 'Pishiriqchi'`;
    await sql`ALTER TABLE partner_applications ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`;
    await sql`ALTER TABLE partner_applications ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`;

    await sql`
      CREATE TABLE IF NOT EXISTS api_keys (
        id SERIAL PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        signing_secret TEXT,
        name TEXT NOT NULL,
        bundle_id TEXT NOT NULL DEFAULT 'uz.sweetmarket.app',
        sha256_cert TEXT,
        enforce_bundle_id BOOLEAN NOT NULL DEFAULT FALSE,
        require_signature BOOLEAN NOT NULL DEFAULT FALSE,
        min_app_version_code INTEGER NOT NULL DEFAULT 1,
        rate_limit_per_minute INTEGER NOT NULL DEFAULT 120,
        allowed_ips TEXT,
        allowed_scopes JSONB NOT NULL DEFAULT '["catalog","auth","orders","ai_cake","profile","reminders","legal"]'::jsonb,
        request_count INTEGER NOT NULL DEFAULT 0,
        last_used_at TIMESTAMP,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS signing_secret TEXT`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS sha256_cert TEXT`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS enforce_bundle_id BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS require_signature BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS min_app_version_code INTEGER NOT NULL DEFAULT 1`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS allowed_ips TEXT`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS allowed_scopes JSONB NOT NULL DEFAULT '["catalog","auth","orders","ai_cake","profile","reminders","legal"]'::jsonb`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS request_count INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMP`;
    await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW()`;

    const apiKeyCountRes = await sql`SELECT COUNT(*)::int AS cnt FROM api_keys`;
    if (Number((apiKeyCountRes as Array<{ cnt: number }>)[0]?.cnt ?? 0) === 0) {
      await sql`
        INSERT INTO api_keys (key, signing_secret, name, bundle_id, rate_limit_per_minute, is_active, allowed_scopes)
        VALUES ('sm_live_android_dev_key_2026', 'sm_sec_android_dev_hmac_2026', 'Kotlin Android Native App Key', 'uz.sweetmarket.app', 180, TRUE, '["catalog","auth","orders","ai_cake","profile","reminders","legal"]'::jsonb)
        ON CONFLICT (key) DO NOTHING
      `;
    }

    await sql`
      CREATE TABLE IF NOT EXISTS security_incidents (
        id SERIAL PRIMARY KEY,
        incident_code TEXT NOT NULL UNIQUE,
        ip_address TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'O''zbekiston',
        region TEXT NOT NULL DEFAULT 'Aniqlanmoqda',
        city TEXT NOT NULL DEFAULT 'Noma''lum',
        isp TEXT NOT NULL DEFAULT 'Tarmoq provayderi',
        timezone TEXT NOT NULL DEFAULT 'Asia/Tashkent',
        user_agent TEXT,
        target_surface TEXT NOT NULL DEFAULT 'admin_login',
        target_endpoint TEXT NOT NULL,
        attempted_identifier TEXT,
        attempts_count INTEGER NOT NULL DEFAULT 5,
        severity TEXT NOT NULL DEFAULT 'critical',
        status TEXT NOT NULL DEFAULT 'blocked',
        is_read_by_admin BOOLEAN NOT NULL DEFAULT FALSE,
        evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        blocked_until TIMESTAMP NOT NULL,
        unblocked_by TEXT,
        unblocked_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ready_cake_edit_requests (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
        recipient_for TEXT NOT NULL,
        custom_inscription TEXT,
        flavor_note TEXT,
        size_weight_note TEXT,
        changes_requested TEXT NOT NULL,
        delivery_requested BOOLEAN NOT NULL DEFAULT TRUE,
        delivery_address TEXT,
        delivery_phone TEXT,
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        quoted_price INTEGER,
        partner_prep_time TEXT,
        partner_note TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_ready_cake_edit_requests_rest ON ready_cake_edit_requests (restaurant_id, status)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_ready_cake_edit_requests_user ON ready_cake_edit_requests (user_id, created_at DESC)`;

    // Seed categories if empty
    const catCountRes = await sql`SELECT COUNT(*)::int AS cnt FROM categories`;
    if (Number((catCountRes as Array<{ cnt: number }>)[0]?.cnt ?? 0) === 0) {
      await sql`
        INSERT INTO categories (slug, name, description, sort_order)
        VALUES
          ('tortlar', 'Tortlar', 'Bayram va tug''ilgan kun tortlari', 1),
          ('shokolad', 'Shokolad', 'Belgiya va qo''l mehnati shokoladlari', 2),
          ('milliy', 'Milliy', 'An''anaviy o''zbek paxlava va pishiriqlari', 3),
          ('sovgalar', 'Sovg''alar', 'Premium sovg''a savatlari va boks to''plamlar', 4)
        ON CONFLICT (slug) DO NOTHING
      `;
    }

    // Seed initial real products if empty
    const existing = await sql`SELECT COUNT(*)::int AS cnt FROM products`;
    const count = Number((existing as Array<{ cnt: number }>)[0]?.cnt ?? 0);

    if (count === 0) {
      await sql`
        INSERT INTO products (slug, name, category, price, rating, image_url, seller, description, weight, prep_time, tags, target_gender, target_recipients, stock, is_special_offer)
        VALUES
          ('qirollik-tugilgan-kun-torti', 'Qirollik Tug''ilgan Kun Torti', 'Tortlar', 185000, '4.9', '/src/assets/images/product_cake_birthday_1796101392891.jpg', 'Zira Pastry', 'Mayin shokoladli biskvit, tabiiy qaymoqli krem va yangi rezavorlar uyg''unligi.', '1.5 kg', '45 daqiqa', '["Halol","Yangi pishirilgan","Tantana uchun"]'::jsonb, 'female', '["lover","family","friend"]'::jsonb, 18, FALSE),
          ('eksklyuziv-shokolad-toplami', 'Eksklyuziv Shokolad To''plami', 'Shokolad', 145000, '4.8', '/src/assets/images/product_chocolates_1796101392911.jpg', 'Belgian Choco', 'Belgiya qora va sutli shokoladidan tayyorlangan qo''l mehnati praline to''plami.', '420 gr', '25 daqiqa', '["Belgiya kakaosi","Sovg''abop","Premium"]'::jsonb, 'male', '["lover","friend"]'::jsonb, 32, TRUE),
          ('milliy-paxlava-va-pishiriqlar', 'Milliy Paxlava va Pishiriqlar', 'Milliy', 95000, '5.0', '/src/assets/images/product_traditional_baklava_1796101393499.jpg', 'Samarqand Qandolat', 'Tabiiy tog'' asali, xandon pista va yong''oq bilan qat-qat pishirilgan klassik paxlava.', '800 gr', '30 daqiqa', '["Tabiiy asal","Xandon pista","Milliy ta''m"]'::jsonb, 'unisex', '["parents","family"]'::jsonb, 40, FALSE),
          ('bayramona-sovga-savati', 'Bayramona Sovg''a Savati', 'Sovg''alar', 350000, '4.9', '/src/assets/images/product_gift_basket_1796101393052.jpg', 'SweetMarket Lab', 'Shokolad, makaronlar, asal va maxsus tabrik otkritkasi bilan bezatilgan VIP savat.', '2.2 kg', '50 daqiqa', '["VIP qadoq","Bepul yetkazish","Top tanlov"]'::jsonb, 'unisex', '["parents","family","lover"]'::jsonb, 12, FALSE)
        ON CONFLICT (slug) DO NOTHING
      `;
    } else {
      // Backfill rich metadata if starter rows were created before the migration
      await sql`
        UPDATE products SET
          weight = COALESCE(NULLIF(weight, ''), '1.5 kg'),
          prep_time = COALESCE(NULLIF(prep_time, ''), '45 daqiqa'),
          tags = CASE WHEN jsonb_array_length(tags) = 0 THEN '["Halol","Yangi pishirilgan"]'::jsonb ELSE tags END
        WHERE jsonb_array_length(tags) = 0
      `;
      await sql`UPDATE products SET target_gender = 'female', target_recipients = '["lover","family","friend"]'::jsonb WHERE slug = 'qirollik-tugilgan-kun-torti' AND target_gender = 'unisex' AND target_recipients = '["all"]'::jsonb`;
      await sql`UPDATE products SET target_gender = 'male', target_recipients = '["lover","friend"]'::jsonb WHERE slug = 'eksklyuziv-shokolad-toplami' AND target_gender = 'unisex' AND target_recipients = '["all"]'::jsonb`;
      await sql`UPDATE products SET target_gender = 'unisex', target_recipients = '["parents","family"]'::jsonb WHERE slug = 'milliy-paxlava-va-pishiriqlar' AND target_recipients = '["all"]'::jsonb`;
      await sql`UPDATE products SET target_gender = 'unisex', target_recipients = '["parents","family","lover"]'::jsonb WHERE slug = 'bayramona-sovga-savati' AND target_recipients = '["all"]'::jsonb`;
    }

    // Guarded one-time starter home banners seed (never resurrects after deletion)
    const bannerCountRes = await sql`SELECT COUNT(*)::int AS cnt FROM banners`;
    if (Number((bannerCountRes as Array<{ cnt: number }>)[0]?.cnt ?? 0) === 0) {
      const bannerSeededBefore = await sql`
        SELECT 1 FROM audit_logs WHERE action IN ('initial_banners_seeded', 'banner_deleted') LIMIT 1
      `;
      if ((bannerSeededBefore as Array<Record<string, unknown>>).length === 0) {
        await sql`
          INSERT INTO banners (title, subtitle, discount_label, cta_text, promo_code, image_url, sort_order)
          VALUES
            ('Belgiya Shokoladi va Premium To''plamlar', 'Birinchi buyurtma uchun bepul shirinlik qutisi va maxsus chegirma!', '25% Chegirma', 'To''plamlarni ko''rish', 'SWEET20', '/src/assets/images/product_chocolates_1796101392911.jpg', 1),
            ('AI Tort Dizayn Studiyasi', 'O''z orzuyingizdagi tortni sun''iy intellekt yordamida yarating', 'Yangi Xizmat', 'AI Dizayner', NULL, '/src/assets/images/product_cake_birthday_1796101392891.jpg', 2)
        `;
        await sql`
          INSERT INTO audit_logs (actor, action, entity_type, entity_id, details)
          VALUES ('System', 'initial_banners_seeded', 'banners', 'seed', 'Boshlang''ich bannerlar bir marta yaratildi')
        `;
      }
    }

    // Seed default partner bakeries / restaurants if empty
    const restRes = await sql`SELECT COUNT(*)::int AS cnt FROM restaurants`;
    if (Number((restRes as Array<{ cnt: number }>)[0]?.cnt ?? 0) === 0) {
      await sql`
        INSERT INTO restaurants (slug, name, description, address, phone, specialties, rating, prep_capacity, is_active, accepts_custom_ai_cakes)
        VALUES
          ('zira-pastry', 'Zira Pastry', 'Tug''ilgan kun, mevali va klassik qaymoqli bayram tortlari ustaxonasi.', 'Toshkent sh., Yunusobod 4-mavze', '+998 71 201 11 22', '["Tug''ilgan kun","Mevali","Vanilli","Rezavorlar","To''y va Marosim"]'::jsonb, '4.9', 15, TRUE, TRUE),
          ('belgian-choco', 'Belgian Choco', 'Haqiqiy Belgiya shokoladi, praline va premium oltin bezakli VIP tortlar.', 'Toshkent sh., Mirzo Ulug''bek 18', '+998 71 202 33 44', '["Shokoladli","Belgiya shokoladi","VIP sovg''a","Shokoladli Glazur","Oltin bezak"]'::jsonb, '4.9', 12, TRUE, FALSE),
          ('samarqand-qandolat', 'Samarqand Qandolat', 'Tabiiy tog'' asali, medovik, xandon pista va milliy shirinliklar uyi.', 'Toshkent sh., Chilonzor 9-kvartal', '+998 71 203 55 66', '["Asalli Medovik","Pistali","Milliy","Bayramona tantana","Yong''oqli"]'::jsonb, '5.0', 20, TRUE, FALSE),
          ('sweetmarket-lab', 'SweetMarket Lab', '1 qatli VIP, makaronli va eksklyuziv AI dizayn tortlar hamda savat shirinliklari studiyasi.', 'Toshkent sh., Amir Temur shoh ko''chasi 15', '+998 71 200 45 45', '["1 qatli VIP","3.0 kg","Makaron va Gullar","Velvet Krem","Savat shirinliklari"]'::jsonb, '4.9', 10, TRUE, TRUE)
        ON CONFLICT (slug) DO NOTHING
      `;
    }

    // Seed default store settings singleton row
    const settingsRes = await sql`SELECT COUNT(*)::int AS cnt FROM store_settings`;
    if (Number((settingsRes as Array<{ cnt: number }>)[0]?.cnt ?? 0) === 0) {
      await sql`
        INSERT INTO store_settings (store_name, tagline, support_phone, working_hours, free_delivery_threshold, delivery_fee, express_delivery_fee, standard_delivery_fee, slow_delivery_fee, service_fee_percent, service_fee_max, cashback_percent, ai_image_model)
        VALUES ('SweetMarket', 'Shirinliklar dunyosi', '+998 71 200 45 45', 'Har kuni 08:00 – 23:00', 200000, 15000, 35000, 15000, 8000, 5, 35000, 5, 'black-forest-labs/FLUX.1-schnell')
      `;
    }

    // One-time idempotent cleanup of legacy unrequested 45,000 welcome bonuses
    const cleanupDoneRes = await sql`
      SELECT 1 FROM audit_logs WHERE action = 'auto_legacy_45k_bonus_cleared' LIMIT 1
    `;
    if ((cleanupDoneRes as Array<Record<string, unknown>>).length === 0) {
      const clearedRows = await sql`
        UPDATE users
        SET bonus_coins = 0,
            updated_at = NOW()
        WHERE role = 'customer'
          AND bonus_coins = 45000
          AND welcome_bonus_claimed = FALSE
          AND id NOT IN (SELECT DISTINCT user_id FROM orders)
          AND id NOT IN (SELECT DISTINCT user_id FROM promo_redemptions)
        RETURNING id
      `;
      const clearedCount = (clearedRows as Array<{ id: number }>).length;
      await sql`
        INSERT INTO audit_logs (actor, action, entity_type, entity_id, details)
        VALUES (
          'System',
          'auto_legacy_45k_bonus_cleared',
          'users',
          'migration',
          ${`Avtomatik tozalash: ${clearedCount} ta eski mijoz hisobidagi 45 000 so'm bonus olib tashlandi.`}
        )
      `;
    }

    await ensureTeamSchema();

    // Admin Mail Workspace (Resend API)
    await sql`
      CREATE TABLE IF NOT EXISTS mail_messages (
        id SERIAL PRIMARY KEY,
        resend_email_id TEXT UNIQUE,
        direction TEXT NOT NULL DEFAULT 'outbound',
        folder TEXT NOT NULL DEFAULT 'inbox',
        thread_key TEXT NOT NULL,
        message_id_header TEXT,
        in_reply_to TEXT,
        references_header TEXT,
        from_email TEXT NOT NULL,
        from_name TEXT,
        to_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
        cc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
        bcc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
        reply_to_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
        subject TEXT NOT NULL DEFAULT '(Mavzusiz)',
        body_text TEXT,
        body_html TEXT,
        snippet TEXT,
        attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'sent',
        scheduled_at TIMESTAMP,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        is_starred BOOLEAN NOT NULL DEFAULT FALSE,
        labels_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        last_event_at TIMESTAMP,
        sent_by_admin TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_mail_messages_folder_created ON mail_messages (folder, created_at DESC)`;
    await sql`CREATE INDEX IF NOT EXISTS idx_mail_messages_thread_key ON mail_messages (thread_key)`;

    await sql`
      CREATE TABLE IF NOT EXISTS mail_sender_aliases (
        id SERIAL PRIMARY KEY,
        display_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        avatar_url TEXT,
        signature_html TEXT,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`ALTER TABLE mail_sender_aliases ADD COLUMN IF NOT EXISTS avatar_url TEXT`;

    await sql`
      CREATE TABLE IF NOT EXISTS mail_templates (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Umumiy',
        subject TEXT NOT NULL,
        body_html TEXT NOT NULL,
        body_text TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS mail_events (
        id SERIAL PRIMARY KEY,
        message_id INTEGER REFERENCES mail_messages(id) ON DELETE CASCADE,
        resend_email_id TEXT,
        event_type TEXT NOT NULL,
        summary TEXT,
        payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        occurred_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_mail_events_msg ON mail_events (message_id, occurred_at DESC)`;

    // SweetMail OAuth 2.0 + MCP Server
    await sql`
      CREATE TABLE IF NOT EXISTS mail_oauth_clients (
        id SERIAL PRIMARY KEY,
        client_id TEXT NOT NULL UNIQUE,
        client_secret_hash TEXT,
        client_name TEXT NOT NULL,
        redirect_uris JSONB NOT NULL DEFAULT '[]'::jsonb,
        grant_types JSONB NOT NULL DEFAULT '["authorization_code","refresh_token"]'::jsonb,
        token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none',
        scopes TEXT NOT NULL DEFAULT 'mail:read mail:write contacts:read',
        created_by_admin TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS mail_oauth_codes (
        id SERIAL PRIMARY KEY,
        code_hash TEXT NOT NULL UNIQUE,
        client_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        redirect_uri TEXT NOT NULL,
        scope TEXT NOT NULL,
        allowed_mailboxes JSONB NOT NULL DEFAULT '[]'::jsonb,
        code_challenge TEXT NOT NULL,
        code_challenge_method TEXT NOT NULL DEFAULT 'S256',
        expires_at TIMESTAMP NOT NULL,
        used_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS mail_oauth_tokens (
        id SERIAL PRIMARY KEY,
        client_id TEXT NOT NULL,
        client_name TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        scope TEXT NOT NULL,
        allowed_mailboxes JSONB NOT NULL DEFAULT '[]'::jsonb,
        access_token_hash TEXT NOT NULL UNIQUE,
        refresh_token_hash TEXT UNIQUE,
        access_expires_at TIMESTAMP NOT NULL,
        refresh_expires_at TIMESTAMP NOT NULL,
        last_used_at TIMESTAMP,
        revoked_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_mail_oauth_tokens_client ON mail_oauth_tokens (client_id, revoked_at)`;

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
