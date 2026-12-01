import { defineConfig } from "drizzle-kit";

const fallbackUrl =
  (process.env.PGHOST || process.env.PGHOST_UNPOOLED) &&
  (process.env.POSTGRES_USER || process.env.PGUSER) &&
  (process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD)
    ? `postgresql://${encodeURIComponent(process.env.POSTGRES_USER || process.env.PGUSER || "")}:${encodeURIComponent(process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD || "")}@${process.env.PGHOST || process.env.PGHOST_UNPOOLED}/${encodeURIComponent(process.env.PGDATABASE || process.env.POSTGRES_DATABASE || "neondb")}?sslmode=require`
    : "";

const connectionString =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_URL_NON_POOLING ||
  fallbackUrl;

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: connectionString,
  },
  verbose: true,
});
