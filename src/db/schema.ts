import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  telegramId: text("telegram_id").unique(),
  telegramUsername: text("telegram_username"),
  firstName: text("first_name").notNull().default("Mehmon"),
  lastName: text("last_name"),
  phone: text("phone"),
  address: text("address").notNull().default("Toshkent sh., Amir Temur ko'chasi 15-uy"),
  photoUrl: text("photo_url"),
  authCode: text("auth_code"),
  bonusCoins: integer("bonus_coins").notNull().default(45000),
  role: text("role").notNull().default("customer"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const telegramAuthSessions = pgTable("telegram_auth_sessions", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  sessionToken: text("session_token").notNull().unique(),
  phone: text("phone"),
  telegramId: text("telegram_id"),
  telegramUsername: text("telegram_username"),
  firstName: text("first_name"),
  photoUrl: text("photo_url"),
  status: text("status").notNull().default("pending"), // pending | verified | expired
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  price: integer("price").notNull(),
  rating: text("rating").notNull().default("4.9"),
  imageUrl: text("image_url").notNull(),
  seller: text("seller").notNull(),
  description: text("description"),
  isSpecialOffer: boolean("is_special_offer").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const favorites = pgTable("favorites", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  productId: integer("product_id")
    .references(() => products.id, { onDelete: "cascade" })
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const cartItems = pgTable("cart_items", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  productId: integer("product_id").references(() => products.id, {
    onDelete: "set null",
  }),
  customTitle: text("custom_title"),
  unitPrice: integer("unit_price").notNull(),
  quantity: integer("quantity").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export interface OrderItemSnapshot {
  name: string;
  quantity: number;
  unitPrice: number;
}

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  itemsJson: jsonb("items_json").$type<OrderItemSnapshot[]>().notNull(),
  totalAmount: integer("total_amount").notNull(),
  status: text("status").notNull().default("delivering"), // pending | preparing | delivering | completed
  deliveryAddress: text("delivery_address").notNull(),
  phone: text("phone"),
  telegramNotified: boolean("telegram_notified").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const aiCakes = pgTable("ai_cakes", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  flavor: text("flavor").notNull(),
  size: text("size").notNull(),
  topping: text("topping").notNull(),
  imageUrl: text("image_url"),
  price: integer("price").notNull().default(210000),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const mediaFiles = pgTable("media_files", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  blobUrl: text("blob_url").notNull(),
  blobPathname: text("blob_pathname").notNull(),
  purpose: text("purpose").notNull().default("general"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
