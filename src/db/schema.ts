import {
  boolean,
  doublePrecision,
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
  wentricId: text("wentric_id").unique(),
  wentricCode: text("wentric_code"),
  email: text("email"),
  firstName: text("first_name").notNull().default("Mehmon"),
  lastName: text("last_name"),
  phone: text("phone"),
  address: text("address").notNull().default("Toshkent sh., Amir Temur ko'chasi 15-uy"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  locationUpdatedAt: timestamp("location_updated_at"),
  photoUrl: text("photo_url"),
  authCode: text("auth_code"),
  bonusCoins: integer("bonus_coins").notNull().default(0),
  welcomeBonusClaimed: boolean("welcome_bonus_claimed").notNull().default(false),
  role: text("role").notNull().default("customer"), // customer | admin | manager | marketer | courier
  staffUsername: text("staff_username").unique(),
  staffPasswordHash: text("staff_password_hash"),
  isMasterAdmin: boolean("is_master_admin").notNull().default(false),
  totpSecret: text("totp_secret"),
  isTotpEnabled: boolean("is_totp_enabled").notNull().default(false),
  birthDate: text("birth_date"),
  favoriteFlavor: text("favorite_flavor"),
  preferredPayment: text("preferred_payment").notNull().default("TolovGo"),
  notifyOrders: boolean("notify_orders").notNull().default(true),
  notifyPromos: boolean("notify_promos").notNull().default(true),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  isBlocked: boolean("is_blocked").notNull().default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export interface AdminTrustedDeviceEntry {
  fingerprint: string;
  label: string;
  ip: string;
  addedAt: string;
}

export const adminCredentials = pgTable("admin_credentials", {
  id: serial("id").primaryKey(),
  label: text("label").notNull().default("Primary Admin"),
  passwordHash: text("password_hash"),
  totpSecret: text("totp_secret"),
  totpPendingSecret: text("totp_pending_secret"),
  isTotpEnabled: boolean("is_totp_enabled").notNull().default(false),
  loginOtpEnabled: boolean("login_otp_enabled").notNull().default(false),
  loginOtpMethod: text("login_otp_method").notNull().default("totp"), // totp | telegram | both
  actionOtpHash: text("action_otp_hash"),
  actionOtpExpiresAt: timestamp("action_otp_expires_at"),
  actionOtpPurpose: text("action_otp_purpose"),
  actionOtpAttempts: integer("action_otp_attempts").notNull().default(0),
  sessionVersion: integer("session_version").notNull().default(1),
  panicLocked: boolean("panic_locked").notNull().default(false),
  panicLockedAt: timestamp("panic_locked_at"),
  panicLockedBy: text("panic_locked_by"),
  loginAlertEnabled: boolean("login_alert_enabled").notNull().default(true),
  stepUpRequired: boolean("step_up_required").notNull().default(true),
  bindSessionToDevice: boolean("bind_session_to_device").notNull().default(true),
  bindSessionToIp: text("bind_session_to_ip").notNull().default("subnet"), // off | subnet | strict
  allowedAdminIps: text("allowed_admin_ips"),
  immutableAuditChatId: text("immutable_audit_chat_id"),
  trustedDevicesJson: jsonb("trusted_devices_json")
    .$type<AdminTrustedDeviceEntry[]>()
    .notNull()
    .default([]),
  decoyMode: text("decoy_mode").notNull().default("off"), // off | duress_only | always_decoy
  decoyPasswordHash: text("decoy_password_hash"),
  decoyPuzzleHash: text("decoy_puzzle_hash"),
  decoyPuzzleLength: integer("decoy_puzzle_length").notNull().default(4),
  decoyHasPin: boolean("decoy_has_pin").notNull().default(false),
  decoyAlertEnabled: boolean("decoy_alert_enabled").notNull().default(true),
  isMasterAdmin: boolean("is_master_admin").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const adminPasskeys = pgTable("admin_passkeys", {
  id: serial("id").primaryKey(),
  label: text("label").notNull().default("Passkey Kalit"),
  credentialId: text("credential_id").notNull().unique(),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  transports: jsonb("transports").$type<string[]>().notNull().default([]),
  deviceType: text("device_type").notNull().default("multiDevice"),
  backedUp: boolean("backed_up").notNull().default(false),
  aaguid: text("aaguid"),
  createdBy: text("created_by"),
  lastUsedAt: timestamp("last_used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const adminWebauthnChallenges = pgTable("admin_webauthn_challenges", {
  id: serial("id").primaryKey(),
  challengeHash: text("challenge_hash").notNull().unique(),
  challenge: text("challenge").notNull(),
  purpose: text("purpose").notNull().default("login"), // register | login | step_up
  userId: integer("user_id").notNull().default(0),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const telegramAuthSessions = pgTable("telegram_auth_sessions", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  sessionToken: text("session_token").notNull().unique(),
  linkUserId: integer("link_user_id"),
  phone: text("phone"),
  telegramId: text("telegram_id"),
  telegramUsername: text("telegram_username"),
  firstName: text("first_name"),
  photoUrl: text("photo_url"),
  status: text("status").notNull().default("pending"), // pending | verified | conflict | expired
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  price: integer("price").notNull(),
  partnerPrice: integer("partner_price"),
  markupType: text("markup_type").notNull().default("none"), // none | fixed | percent
  markupValue: integer("markup_value").notNull().default(0),
  pricingStatus: text("pricing_status").notNull().default("approved"), // approved | pending_review
  rating: text("rating").notNull().default("4.9"),
  imageUrl: text("image_url").notNull(),
  galleryImages: jsonb("gallery_images").$type<string[]>().notNull().default([]),
  seller: text("seller").notNull(),
  description: text("description"),
  weight: text("weight").notNull().default("1.0 kg"),
  prepTime: text("prep_time").notNull().default("40 daqiqa"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  stock: integer("stock").notNull().default(25),
  salesCount: integer("sales_count").notNull().default(0),
  restaurantId: integer("restaurant_id"),
  targetGender: text("target_gender").notNull().default("unisex"), // unisex | female | male | kids
  targetRecipients: jsonb("target_recipients").$type<string[]>().notNull().default(["all"]),
  isActive: boolean("is_active").notNull().default(true),
  isDraft: boolean("is_draft").notNull().default(false),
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
  occasionTag: text("occasion_tag").notNull().default("Tantana"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const restaurants = pgTable("restaurants", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  partnerCategory: text("partner_category").notNull().default("Restoran"), // Pishiriqchi | Restoran | Sexchi
  description: text("description"),
  address: text("address").notNull().default("Toshkent sh."),
  phone: text("phone"),
  specialties: jsonb("specialties").$type<string[]>().notNull().default([]),
  ownerUserId: integer("owner_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  ownerTelegramId: text("owner_telegram_id"),
  partnerTelegramUsername: text("partner_telegram_username"),
  ownerName: text("owner_name"),
  ownerPhone: text("owner_phone"),
  legalName: text("legal_name"),
  stirInn: text("stir_inn"),
  mfo: text("mfo"),
  bankAccount: text("bank_account"),
  vatRate: integer("vat_rate").notNull().default(0),
  fiscalTerminalId: text("fiscal_terminal_id"),
  loginUsername: text("login_username").unique(),
  loginPasswordHash: text("login_password_hash"),
  partnerOtpEnabled: boolean("partner_otp_enabled").notNull().default(false),
  partnerOtpMethod: text("partner_otp_method").notNull().default("telegram"), // telegram | totp | both
  partnerTotpSecret: text("partner_totp_secret"),
  partnerTotpPendingSecret: text("partner_totp_pending_secret"),
  partnerOtpCodeHash: text("partner_otp_code_hash"),
  partnerOtpExpiresAt: timestamp("partner_otp_expires_at"),
  partnerOtpPurpose: text("partner_otp_purpose"), // login | recovery
  partnerOtpAttempts: integer("partner_otp_attempts").notNull().default(0),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until"),
  lastLoginAt: timestamp("last_login_at"),
  logoUrl: text("logo_url"),
  pendingBrandName: text("pending_brand_name"),
  pendingLogoUrl: text("pending_logo_url"),
  pendingDescription: text("pending_description"),
  brandStatus: text("brand_status").notNull().default("none"), // none | pending | approved | rejected
  brandSubmittedAt: timestamp("brand_submitted_at"),
  brandReviewedAt: timestamp("brand_reviewed_at"),
  brandReviewNote: text("brand_review_note"),
  isVerified: boolean("is_verified").notNull().default(false),
  workingHours: text("working_hours").notNull().default("09:00 – 22:00"),
  isAcceptingOrders: boolean("is_accepting_orders").notNull().default(true),
  minOrderAmount: integer("min_order_amount").notNull().default(50000),
  bannerImageUrl: text("banner_image_url"),
  pickupAddressNote: text("pickup_address_note"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  locationUpdatedAt: timestamp("location_updated_at"),
  selfDeliveryEnabled: boolean("self_delivery_enabled").notNull().default(true),
  customDeliveryHoursMin: integer("custom_delivery_hours_min").notNull().default(3),
  acceptsCustomAiCakes: boolean("accepts_custom_ai_cakes").notNull().default(false),
  rating: text("rating").notNull().default("4.9"),
  prepCapacity: integer("prep_capacity").notNull().default(10),
  customDomain: text("custom_domain").unique(),
  customDomainTargetMode: text("custom_domain_target_mode").notNull().default("storefront"),
  customDomainStatus: text("custom_domain_status").notNull().default("none"),
  customDomainVerificationToken: text("custom_domain_verification_token"),
  customDomainVerifiedAt: timestamp("custom_domain_verified_at"),
  customDomainCheckedAt: timestamp("custom_domain_checked_at"),
  customDomainLastError: text("custom_domain_last_error"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const partnerTelegramSessions = pgTable("partner_telegram_sessions", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id")
    .references(() => restaurants.id, { onDelete: "cascade" })
    .notNull(),
  purpose: text("purpose").notNull(), // login | link | recover
  code: text("code").notNull().unique(),
  sessionToken: text("session_token").notNull().unique(),
  telegramId: text("telegram_id"),
  telegramUsername: text("telegram_username"),
  firstName: text("first_name"),
  status: text("status").notNull().default("pending"), // pending | verified | consumed | expired | mismatch
  expiresAt: timestamp("expires_at").notNull(),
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
  aiCakeId: integer("ai_cake_id"),
  customTitle: text("custom_title"),
  imageUrl: text("image_url"),
  unitPrice: integer("unit_price").notNull(),
  quantity: integer("quantity").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export interface OrderItemSnapshot {
  productId?: number | null;
  aiCakeId?: number | null;
  name: string;
  quantity: number;
  unitPrice: number;
  image?: string;
}

export interface OrderAttachmentSnapshot {
  mediaId?: number | null;
  url: string;
  fileName?: string | null;
  contentType?: string | null;
  kind?: "reference" | "ai_cake" | "file";
}

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  itemsJson: jsonb("items_json").$type<OrderItemSnapshot[]>().notNull(),
  subtotalAmount: integer("subtotal_amount").notNull().default(0),
  deliverySpeed: text("delivery_speed").notNull().default("medium"), // fast | medium | slow | scheduled | pickup
  deliveryFee: integer("delivery_fee").notNull().default(0),
  scheduledDeliveryAt: text("scheduled_delivery_at"),
  pickupBonusAwarded: integer("pickup_bonus_awarded").notNull().default(0),
  cashbackAwarded: integer("cashback_awarded").notNull().default(0),
  rewardsCredited: boolean("rewards_credited").notNull().default(false),
  serviceFee: integer("service_fee").notNull().default(0),
  bonusUsed: integer("bonus_used").notNull().default(0),
  promoCode: text("promo_code"),
  promoDiscount: integer("promo_discount").notNull().default(0),
  totalAmount: integer("total_amount").notNull(),
  status: text("status").notNull().default("pending"), // pending | preparing | delivering | completed | cancelled
  paymentMethod: text("payment_method").notNull().default("TolovGo"),
  paymentStatus: text("payment_status").notNull().default("pending"), // pending | paid | refunded
  tolovgoOrderId: text("tolovgo_order_id"),
  tolovgoPayUrl: text("tolovgo_pay_url"),
  cakeInscription: text("cake_inscription"),
  birthdayExtrasJson: jsonb("birthday_extras_json").$type<string[]>().notNull().default([]),
  birthdayExtrasTotal: integer("birthday_extras_total").notNull().default(0),
  deliveryAddress: text("delivery_address").notNull(),
  deliveryLatitude: doublePrecision("delivery_latitude"),
  deliveryLongitude: doublePrecision("delivery_longitude"),
  phone: text("phone"),
  courierName: text("courier_name"),
  customerNote: text("customer_note"),
  adminNote: text("admin_note"),
  attachmentsJson: jsonb("attachments_json").$type<OrderAttachmentSnapshot[]>().notNull().default([]),
  telegramNotified: boolean("telegram_notified").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const checkoutSessions = pgTable("checkout_sessions", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  itemsJson: jsonb("items_json").$type<OrderItemSnapshot[]>().notNull(),
  subtotalAmount: integer("subtotal_amount").notNull().default(0),
  deliverySpeed: text("delivery_speed").notNull().default("medium"),
  deliveryFee: integer("delivery_fee").notNull().default(0),
  scheduledDeliveryAt: text("scheduled_delivery_at"),
  pickupBonusAwarded: integer("pickup_bonus_awarded").notNull().default(0),
  cashbackAwarded: integer("cashback_awarded").notNull().default(0),
  serviceFee: integer("service_fee").notNull().default(0),
  bonusUsed: integer("bonus_used").notNull().default(0),
  promoCode: text("promo_code"),
  promoDiscount: integer("promo_discount").notNull().default(0),
  totalAmount: integer("total_amount").notNull(),
  paymentMethod: text("payment_method").notNull().default("TolovGo"),
  tolovgoOrderId: text("tolovgo_order_id").notNull(),
  tolovgoPayUrl: text("tolovgo_pay_url").notNull(),
  cakeInscription: text("cake_inscription"),
  birthdayExtrasJson: jsonb("birthday_extras_json").$type<string[]>().notNull().default([]),
  birthdayExtrasTotal: integer("birthday_extras_total").notNull().default(0),
  deliveryAddress: text("delivery_address").notNull(),
  deliveryLatitude: doublePrecision("delivery_latitude"),
  deliveryLongitude: doublePrecision("delivery_longitude"),
  phone: text("phone"),
  customerNote: text("customer_note"),
  attachmentsJson: jsonb("attachments_json").$type<OrderAttachmentSnapshot[]>().notNull().default([]),
  notifyTelegram: boolean("notify_telegram").notNull().default(true),
  integritySig: text("integrity_sig").notNull(),
  status: text("status").notNull().default("awaiting_payment"), // awaiting_payment | processing | completed | expired | failed
  committedOrderId: integer("committed_order_id").references(() => orders.id, {
    onDelete: "set null",
  }),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const aiCakes = pgTable("ai_cakes", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  flavor: text("flavor").notNull(),
  size: text("size").notNull(),
  heightCm: integer("height_cm").default(10),
  widthCm: integer("width_cm").default(28),
  cakeShape: text("cake_shape").default("Dumaloq"),
  filling: text("filling"),
  sweetnessLevel: text("sweetness_level"),
  topping: text("topping").notNull(),
  cakeCategory: text("cake_category").notNull().default("Tortlar"),
  targetGender: text("target_gender").notNull().default("unisex"),
  targetRecipient: text("target_recipient").notNull().default("all"),
  prompt: text("prompt"),
  occasion: text("occasion"),
  inscriptionText: text("inscription_text"),
  inscriptionColor: text("inscription_color"),
  birthdayExtrasJson: jsonb("birthday_extras_json").$type<string[]>().notNull().default([]),
  aiModel: text("ai_model").notNull().default("black-forest-labs/FLUX.1-schnell"),
  aiDescription: text("ai_description"),
  imageUrl: text("image_url"),
  referenceImageUrl: text("reference_image_url"),
  price: integer("price").notNull().default(0),
  estimatedMinPrice: integer("estimated_min_price").notNull().default(180000),
  estimatedMaxPrice: integer("estimated_max_price").notNull().default(250000),
  matchedRestaurantId: integer("matched_restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  aiMatchReason: text("ai_match_reason"),
  ownerQuotedPrice: integer("owner_quoted_price"),
  ownerPrepTime: text("owner_prep_time"),
  ownerNote: text("owner_note"),
  quoteStatus: text("quote_status").notNull().default("generated"), // generated | pending_quote | quoted | rejected | ordered
  quotedAt: timestamp("quoted_at"),
  status: text("status").notNull().default("generated"), // generated | pending_quote | quoted | ordered | featured
  deletedByUser: boolean("deleted_by_user").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const promoCodes = pgTable("promo_codes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  discountType: text("discount_type").notNull().default("bonus_coins"), // bonus_coins | percent | fixed
  value: integer("value").notNull(),
  minOrderAmount: integer("min_order_amount").notNull().default(0),
  maxUses: integer("max_uses").notNull().default(100),
  usedCount: integer("used_count").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const promoRedemptions = pgTable("promo_redemptions", {
  id: serial("id").primaryKey(),
  promoId: integer("promo_id")
    .references(() => promoCodes.id, { onDelete: "cascade" })
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  redeemedAt: timestamp("redeemed_at").defaultNow().notNull(),
});

export const banners = pgTable("banners", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull(),
  discountLabel: text("discount_label").notNull(),
  ctaText: text("cta_text").notNull().default("Katalogga o'tish"),
  promoCode: text("promo_code"),
  imageUrl: text("image_url").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const storeSettings = pgTable("store_settings", {
  id: serial("id").primaryKey(),
  storeName: text("store_name").notNull().default("SweetMarket"),
  tagline: text("tagline").notNull().default("Shirinliklar dunyosi"),
  supportPhone: text("support_phone").notNull().default("+998 71 200 45 45"),
  workingHours: text("working_hours").notNull().default("Har kuni 08:00 – 23:00"),
  freeDeliveryThreshold: integer("free_delivery_threshold").notNull().default(200000),
  deliveryFee: integer("delivery_fee").notNull().default(15000),
  expressDeliveryFee: integer("express_delivery_fee").notNull().default(35000),
  standardDeliveryFee: integer("standard_delivery_fee").notNull().default(15000),
  slowDeliveryFee: integer("slow_delivery_fee").notNull().default(8000),
  serviceFeePercent: integer("service_fee_percent").notNull().default(5),
  serviceFeeMax: integer("service_fee_max").notNull().default(35000),
  cashbackPercent: integer("cashback_percent").notNull().default(5),
  pickupBonusAmount: integer("pickup_bonus_amount").notNull().default(3400),
  welcomeBonusEnabled: boolean("welcome_bonus_enabled").notNull().default(false),
  welcomeBonusAmount: integer("welcome_bonus_amount").notNull().default(0),
  scheduledDeliveryFee: integer("scheduled_delivery_fee").notNull().default(12000),
  readyCakeMinMinutes: integer("ready_cake_min_minutes").notNull().default(45),
  selfDeliveryMinHours: integer("self_delivery_min_hours").notNull().default(3),
  selfDeliveryStandardHoursMax: integer("self_delivery_standard_hours_max").notNull().default(24),
  selfDeliveryMaxDays: integer("self_delivery_max_days").notNull().default(10),
  selfDeliveryTimeSlots: jsonb("self_delivery_time_slots")
    .$type<string[]>()
    .notNull()
    .default(["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00", "18:00 – 21:00", "21:00 – 23:00"]),
  aiImageModel: text("ai_image_model").notNull().default("black-forest-labs/FLUX.1-schnell"),
  platformCommissionMode: text("platform_commission_mode").notNull().default("percent"), // percent | fixed | both
  platformCommissionPercent: doublePrecision("platform_commission_percent").notNull().default(5),
  platformCommissionFixed: integer("platform_commission_fixed").notNull().default(0),
  turnoverTaxName: text("turnover_tax_name").notNull().default("Aylanma (oborot) solig'i"),
  turnoverTaxPercent: doublePrecision("turnover_tax_percent").notNull().default(4),
  turnoverTaxBase: text("turnover_tax_base").notNull().default("platform_commission"), // platform_commission | gross_turnover
  extraTaxesJson: jsonb("extra_taxes_json")
    .$type<
      Array<{
        id: string;
        name: string;
        type: "percent" | "fixed";
        rate: number;
        base: "gross_turnover" | "platform_commission";
        isActive: boolean;
      }>
    >()
    .notNull()
    .default([]),
  privacyPolicyText: text("privacy_policy_text"),
  publicOfferText: text("public_offer_text"),
  legalUpdatedAt: timestamp("legal_updated_at"),
  androidApiEnabled: boolean("android_api_enabled").notNull().default(true),
  androidMinVersionCode: integer("android_min_version_code").notNull().default(1),
  androidMaintenanceMessage: text("android_maintenance_message").default(
    "Ilovada texnik yangilanish ishlari olib borilmoqda. Tez orada qaytamiz."
  ),
  tolovgoEnabled: boolean("tolovgo_enabled").notNull().default(true),
  tolovgoMerchantId: text("tolovgo_merchant_id"),
  tolovgoApiKeyEncrypted: text("tolovgo_api_key_encrypted"),
  tolovgoSecretKeyEncrypted: text("tolovgo_secret_key_encrypted"),
  tolovgoWebhookDomain: text("tolovgo_webhook_domain").notNull().default("tolovgo.uz"),
  platformPaused: boolean("platform_paused").notNull().default(false),
  platformPauseMessage: text("platform_pause_message").default(
    "Platformada texnik tanaffus (YaTT ga o'tish ishlari olib borilmoqda). Tez orada qaytamiz!"
  ),
  platformPausedAt: timestamp("platform_paused_at"),
  sellerDomain: text("seller_domain").notNull().default("seller.sweetmarket.uz"),
  sellerDomainEnabled: boolean("seller_domain_enabled").notNull().default(true),
  sellerDomainTargetMode: text("seller_domain_target_mode").notNull().default("apply"),
  sellerDomainStatus: text("seller_domain_status").notNull().default("pending"),
  sellerDomainVerificationToken: text("seller_domain_verification_token"),
  sellerDomainVerifiedAt: timestamp("seller_domain_verified_at"),
  sellerDomainCheckedAt: timestamp("seller_domain_checked_at"),
  sellerDomainLastError: text("seller_domain_last_error"),
  cabinetDomain: text("cabinet_domain").notNull().default("my.sweetmarket.uz"),
  cabinetDomainEnabled: boolean("cabinet_domain_enabled").notNull().default(true),
  cabinetDomainStatus: text("cabinet_domain_status").notNull().default("pending"),
  cabinetDomainVerificationToken: text("cabinet_domain_verification_token"),
  cabinetDomainVerifiedAt: timestamp("cabinet_domain_verified_at"),
  cabinetDomainCheckedAt: timestamp("cabinet_domain_checked_at"),
  cabinetDomainLastError: text("cabinet_domain_last_error"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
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
  deletedByUser: boolean("deleted_by_user").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  details: text("details"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const botChatStates = pgTable("bot_chat_states", {
  id: serial("id").primaryKey(),
  telegramId: text("telegram_id").notNull().unique(),
  mode: text("mode").notNull().default("idle"),
  draftJson: jsonb("draft_json").$type<Record<string, any>>().notNull().default({}),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const supportThreads = pgTable("support_threads", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  telegramId: text("telegram_id").notNull(),
  customerName: text("customer_name").notNull().default("Mijoz"),
  customerUsername: text("customer_username"),
  status: text("status").notNull().default("open"), // open | closed
  unreadAdminCount: integer("unread_admin_count").notNull().default(0),
  lastMessagePreview: text("last_message_preview"),
  lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const supportMessages = pgTable("support_messages", {
  id: serial("id").primaryKey(),
  threadId: integer("thread_id")
    .references(() => supportThreads.id, { onDelete: "cascade" })
    .notNull(),
  senderType: text("sender_type").notNull().default("customer"), // customer | admin
  senderName: text("sender_name").notNull().default("Mijoz"),
  messageText: text("message_text"),
  photoUrl: text("photo_url"),
  telegramMessageId: text("telegram_message_id"),
  adminRelayMessageIdsJson: jsonb("admin_relay_message_ids_json")
    .$type<Array<{ adminChatId: string; messageId: number }>>()
    .notNull()
    .default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export interface AiCakeDraftPayload {
  cakeCategory: string;
  cakeShape: string;
  cakeSizeMode: "preset" | "custom";
  cakeHeightCm: number;
  cakeWidthCm: number;
  cakeSize: string;
  cakeFlavor: string;
  cakeFilling: string;
  cakeTopping: string;
  cakeSweetness: string;
  cakeOccasion: string;
  targetGender?: string;
  targetRecipient?: string;
  cakeInscription: string;
  inscriptionColor: string;
  birthdayExtras: string[];
  customCakePrompt: string;
  selectedAiModel: "black-forest-labs/FLUX.1-schnell" | "black-forest-labs/FLUX.1-dev" | "gpt-image-2.5-flare";
  customCakeImageUrl?: string | null;
}

export const aiCakeDrafts = pgTable("ai_cake_drafts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  title: text("title").notNull(),
  stepIndex: integer("step_index").notNull().default(0),
  payloadJson: jsonb("payload_json").$type<AiCakeDraftPayload>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const birthdayReminders = pgTable("birthday_reminders", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  friendName: text("friend_name").notNull(),
  relation: text("relation").notNull().default("Do'st"),
  birthDate: text("birth_date").notNull(),
  birthMonth: integer("birth_month").notNull(),
  birthDay: integer("birth_day").notNull(),
  notifyDaysBefore: integer("notify_days_before").notNull().default(3),
  notes: text("notes"),
  lastNotifiedYear: integer("last_notified_year"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const reviews = pgTable("reviews", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  orderId: integer("order_id")
    .references(() => orders.id, { onDelete: "cascade" })
    .notNull(),
  productId: integer("product_id").references(() => products.id, {
    onDelete: "set null",
  }),
  restaurantId: integer("restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  reviewerName: text("reviewer_name").notNull().default("Mijoz"),
  rating: integer("rating").notNull().default(5),
  comment: text("comment"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const partnerPayouts = pgTable("partner_payouts", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id")
    .references(() => restaurants.id, { onDelete: "cascade" })
    .notNull(),
  amount: integer("amount").notNull(),
  periodLabel: text("period_label").notNull(),
  paymentMethod: text("payment_method").notNull().default("Bank o'tkazmasi"),
  referenceNumber: text("reference_number"),
  note: text("note"),
  paidBy: text("paid_by").notNull().default("Admin"),
  paidAt: timestamp("paid_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const partnerApplications = pgTable("partner_applications", {
  id: serial("id").primaryKey(),
  applicationCode: text("application_code").notNull().unique(),
  businessName: text("business_name").notNull(),
  partnerCategory: text("partner_category").notNull().default("Pishiriqchi"), // Pishiriqchi | Restoran | Sexchi
  businessType: text("business_type").notNull().default("YaTT"), // YaTT | MChJ | Oilaviy
  legalName: text("legal_name").notNull(), // AES-256-GCM encrypted
  stirInn: text("stir_inn").notNull(), // AES-256-GCM encrypted
  mfo: text("mfo"), // AES-256-GCM encrypted
  bankAccount: text("bank_account"), // AES-256-GCM encrypted
  vatRate: integer("vat_rate").notNull().default(0),
  ownerName: text("owner_name").notNull(),
  phone: text("phone").notNull(), // AES-256-GCM encrypted
  telegramUsername: text("telegram_username"),
  telegramId: text("telegram_id"),
  cityAddress: text("city_address").notNull(),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  specialties: jsonb("specialties").$type<string[]>().notNull().default([]),
  description: text("description"),
  status: text("status").notNull().default("pending"), // pending | contacted | approved | rejected
  adminNote: text("admin_note"),
  createdRestaurantId: integer("created_restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  generatedSlug: text("generated_slug"),
  generatedPortalUrl: text("generated_portal_url"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const apiKeys = pgTable("api_keys", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  signingSecret: text("signing_secret"),
  name: text("name").notNull(),
  bundleId: text("bundle_id").notNull().default("uz.sweetmarket.app"),
  sha256Cert: text("sha256_cert"),
  enforceBundleId: boolean("enforce_bundle_id").notNull().default(false),
  requireSignature: boolean("require_signature").notNull().default(false),
  minAppVersionCode: integer("min_app_version_code").notNull().default(1),
  rateLimitPerMinute: integer("rate_limit_per_minute").notNull().default(120),
  allowedIps: text("allowed_ips"),
  allowedScopes: jsonb("allowed_scopes")
    .$type<string[]>()
    .notNull()
    .default(["catalog", "auth", "orders", "ai_cake", "profile", "reminders", "legal"]),
  requestCount: integer("request_count").notNull().default(0),
  lastUsedAt: timestamp("last_used_at"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const securityIncidents = pgTable("security_incidents", {
  id: serial("id").primaryKey(),
  incidentCode: text("incident_code").notNull().unique(),
  ipAddress: text("ip_address").notNull(),
  country: text("country").notNull().default("O'zbekiston"),
  region: text("region").notNull().default("Aniqlanmoqda"),
  city: text("city").notNull().default("Noma'lum"),
  isp: text("isp").notNull().default("Tarmoq provayderi"),
  timezone: text("timezone").notNull().default("Asia/Tashkent"),
  userAgent: text("user_agent"),
  targetSurface: text("target_surface").notNull().default("admin_login"),
  targetEndpoint: text("target_endpoint").notNull(),
  attemptedIdentifier: text("attempted_identifier"),
  attemptsCount: integer("attempts_count").notNull().default(5),
  severity: text("severity").notNull().default("critical"),
  status: text("status").notNull().default("blocked"), // blocked | unblocked | acknowledged
  isReadByAdmin: boolean("is_read_by_admin").notNull().default(false),
  evidenceJson: jsonb("evidence_json").$type<Record<string, any>>().notNull().default({}),
  blockedUntil: timestamp("blocked_until").notNull(),
  unblockedBy: text("unblocked_by"),
  unblockedAt: timestamp("unblocked_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const readyCakeEditRequests = pgTable("ready_cake_edit_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  productId: integer("product_id")
    .references(() => products.id, { onDelete: "cascade" })
    .notNull(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  recipientFor: text("recipient_for").notNull(),
  customInscription: text("custom_inscription"),
  flavorNote: text("flavor_note"),
  sizeWeightNote: text("size_weight_note"),
  changesRequested: text("changes_requested").notNull(),
  deliveryRequested: boolean("delivery_requested").notNull().default(true),
  deliveryAddress: text("delivery_address"),
  deliveryPhone: text("delivery_phone"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  quotedPrice: integer("quoted_price"),
  partnerPrepTime: text("partner_prep_time"),
  partnerNote: text("partner_note"),
  status: text("status").notNull().default("pending"), // pending | quoted | accepted | preparing | delivering | completed | rejected
  orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ============================================================
// SweetTeam Group Inc. — Executive Strategy & Team Workspace
// ============================================================

export const teamMembers = pgTable("team_members", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  title: text("title").notNull().default("Jamoa a'zosi"),
  department: text("department").notNull().default("Boshqaruv"),
  role: text("role").notNull().default("viewer"), // owner | strategist | manager | viewer
  avatarUrl: text("avatar_url"),
  bio: text("bio"),
  journalTitle: text("journal_title"),
  statusNote: text("status_note"),
  founderQuote: text("founder_quote"),
  websiteUrl: text("website_url"),
  instagramUrl: text("instagram_url"),
  linkedinUrl: text("linkedin_url"),
  youtubeUrl: text("youtube_url"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  isPublicProfile: boolean("is_public_profile").notNull().default(true),
  passwordHash: text("password_hash"),
  otpEnabled: boolean("otp_enabled").notNull().default(false),
  otpMethod: text("otp_method").notNull().default("telegram"), // telegram | totp | both
  totpSecret: text("totp_secret"),
  totpPendingSecret: text("totp_pending_secret"),
  otpCodeHash: text("otp_code_hash"),
  otpExpiresAt: timestamp("otp_expires_at"),
  otpPurpose: text("otp_purpose"), // login | recovery
  otpAttempts: integer("otp_attempts").notNull().default(0),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until"),
  telegramId: text("telegram_id").unique(),
  telegramUsername: text("telegram_username"),
  pendingTelegramUsername: text("pending_telegram_username"),
  telegramLinkCode: text("telegram_link_code").unique(),
  telegramLinkExpiresAt: timestamp("telegram_link_expires_at"),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamAuthSessions = pgTable("team_auth_sessions", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  sessionToken: text("session_token").notNull().unique(),
  memberId: integer("member_id").references(() => teamMembers.id, { onDelete: "cascade" }),
  telegramId: text("telegram_id"),
  telegramUsername: text("telegram_username"),
  firstName: text("first_name"),
  status: text("status").notNull().default("pending"), // pending | verified | expired | denied
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const teamGoals = pgTable("team_goals", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  quarter: text("quarter").notNull().default("2026 Q4"),
  department: text("department").notNull().default("Strategiya"),
  ownerMemberId: integer("owner_member_id").references(() => teamMembers.id, {
    onDelete: "set null",
  }),
  targetValue: doublePrecision("target_value").notNull().default(100),
  currentValue: doublePrecision("current_value").notNull().default(0),
  unit: text("unit").notNull().default("%"),
  status: text("status").notNull().default("on_track"), // planned | on_track | at_risk | completed | paused
  priority: text("priority").notNull().default("high"), // low | medium | high | critical
  dueDate: text("due_date"),
  createdBy: text("created_by").notNull().default("SweetTeam"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamTasks = pgTable("team_tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  goalId: integer("goal_id").references(() => teamGoals.id, { onDelete: "set null" }),
  assigneeMemberId: integer("assignee_member_id").references(() => teamMembers.id, {
    onDelete: "set null",
  }),
  department: text("department").notNull().default("Operatsiya"),
  status: text("status").notNull().default("todo"), // todo | in_progress | review | done
  priority: text("priority").notNull().default("medium"), // low | medium | high | critical
  dueDate: text("due_date"),
  isMilestone: boolean("is_milestone").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdBy: text("created_by").notNull().default("SweetTeam"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamPlans = pgTable("team_plans", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  summary: text("summary"),
  phase: text("phase").notNull().default("2026 Q4"),
  department: text("department").notNull().default("Strategiya"),
  ownerMemberId: integer("owner_member_id").references(() => teamMembers.id, {
    onDelete: "set null",
  }),
  goalId: integer("goal_id").references(() => teamGoals.id, { onDelete: "set null" }),
  startDate: text("start_date"),
  endDate: text("end_date"),
  status: text("status").notNull().default("planned"), // planned | active | completed | on_hold
  progressPercent: integer("progress_percent").notNull().default(0),
  createdBy: text("created_by").notNull().default("SweetTeam"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamCompanyProfile = pgTable("team_company_profile", {
  id: integer("id").primaryKey(),
  companyName: text("company_name").notNull().default("Wentric"),
  tagline: text("tagline")
    .notNull()
    .default("Raqamli tijorat va texnologik ekotizim bosh kompaniyasi"),
  domain: text("domain").notNull().default("wentric.uz"),
  description: text("description")
    .notNull()
    .default(
      "Wentric — zamonaviy raqamli xizmatlar, marketplace va texnologik mahsulotlarni birlashtiruvchi bosh kompaniya. SweetMarket ushbu ekotizimning asosiy bo'linmasi hisoblanadi."
    ),
  legalEntity: text("legal_entity"),
  logoUrl: text("logo_url").notNull().default("/assets/wentric-logo.jpg"),
  subsidiaryName: text("subsidiary_name").notNull().default("SweetMarket"),
  subsidiaryDomain: text("subsidiary_domain").notNull().default("sweetmarket.uz"),
  subsidiaryLogoUrl: text("subsidiary_logo_url")
    .notNull()
    .default("/assets/aistudio/sweetmarket_icon_trimmed.png"),
  headquarters: text("headquarters").notNull().default("Toshkent, O'zbekiston"),
  foundedYear: text("founded_year").notNull().default("2026"),
  instagramUrl: text("instagram_url"),
  telegramUrl: text("telegram_url"),
  linkedinUrl: text("linkedin_url"),
  youtubeUrl: text("youtube_url"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  contactAddress: text("contact_address"),
  workingHours: text("working_hours"),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamJournalEntries = pgTable("team_journal_entries", {
  id: serial("id").primaryKey(),
  memberId: integer("member_id").references(() => teamMembers.id, { onDelete: "cascade" }),
  authorUsername: text("author_username").notNull(),
  authorName: text("author_name").notNull(),
  authorDepartment: text("author_department").notNull().default("Boshqaruv"),
  authorRole: text("author_role").notNull().default("viewer"),
  title: text("title").notNull(),
  body: text("body").notNull(),
  entryDate: text("entry_date").notNull(),
  category: text("category").notNull().default("update"), // update | decision | blocker | idea | win
  visibility: text("visibility").notNull().default("team"), // team | private
  isPublic: boolean("is_public").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamTariffs = pgTable("team_tariffs", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  priceLabel: text("price_label").notNull(),
  billingNote: text("billing_note"),
  summary: text("summary"),
  featuresJson: jsonb("features_json").$type<string[]>().notNull().default([]),
  isFeatured: boolean("is_featured").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by").notNull().default("Wentric"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamAnnouncements = pgTable("team_announcements", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull().default("news"), // news | announcement | note
  title: text("title").notNull(),
  summary: text("summary"),
  body: text("body").notNull(),
  publishedDate: text("published_date").notNull(),
  isPinned: boolean("is_pinned").notNull().default(false),
  isPublished: boolean("is_published").notNull().default(true),
  authorMemberId: integer("author_member_id").references(() => teamMembers.id, {
    onDelete: "set null",
  }),
  authorUsername: text("author_username").notNull().default("wentric"),
  authorName: text("author_name").notNull().default("Wentric"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const teamInquiries = pgTable("team_inquiries", {
  id: serial("id").primaryKey(),
  fullName: text("full_name").notNull(),
  contact: text("contact").notNull(),
  subject: text("subject"),
  message: text("message").notNull(),
  targetMemberUsername: text("target_member_username"),
  status: text("status").notNull().default("new"), // new | read | replied
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const teamMemberBoxes = pgTable("team_member_boxes", {
  id: serial("id").primaryKey(),
  memberId: integer("member_id")
    .references(() => teamMembers.id, { onDelete: "cascade" })
    .notNull(),
  title: text("title").notNull(),
  category: text("category").notNull().default("Yo‘nalish"),
  body: text("body").notNull(),
  linkLabel: text("link_label"),
  linkUrl: text("link_url"),
  isVisible: boolean("is_visible").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ================= ADMIN MAIL WORKSPACE (RESEND) =================

export interface MailAttachmentMeta {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes?: number;
  contentDisposition?: string | null;
  contentId?: string | null;
  downloadUrl?: string | null;
}

export interface MailTagItem {
  name: string;
  value: string;
}

export const mailMessages = pgTable("mail_messages", {
  id: serial("id").primaryKey(),
  resendEmailId: text("resend_email_id").unique(),
  direction: text("direction").notNull().default("outbound"), // inbound | outbound
  folder: text("folder").notNull().default("inbox"), // inbox | sent | drafts | scheduled | archive | trash
  threadKey: text("thread_key").notNull(),
  messageIdHeader: text("message_id_header"),
  inReplyTo: text("in_reply_to"),
  referencesHeader: text("references_header"),
  fromEmail: text("from_email").notNull(),
  fromName: text("from_name"),
  toEmails: jsonb("to_emails").$type<string[]>().notNull().default([]),
  ccEmails: jsonb("cc_emails").$type<string[]>().notNull().default([]),
  bccEmails: jsonb("bcc_emails").$type<string[]>().notNull().default([]),
  replyToEmails: jsonb("reply_to_emails").$type<string[]>().notNull().default([]),
  subject: text("subject").notNull().default("(Mavzusiz)"),
  bodyText: text("body_text"),
  bodyHtml: text("body_html"),
  snippet: text("snippet"),
  attachmentsJson: jsonb("attachments_json").$type<MailAttachmentMeta[]>().notNull().default([]),
  tagsJson: jsonb("tags_json").$type<MailTagItem[]>().notNull().default([]),
  status: text("status").notNull().default("sent"),
  // received | draft | scheduled | queued | sent | delivered | delivery_delayed | bounced | complained | opened | clicked | failed | canceled
  scheduledAt: timestamp("scheduled_at"),
  isRead: boolean("is_read").notNull().default(false),
  isStarred: boolean("is_starred").notNull().default(false),
  labelsJson: jsonb("labels_json").$type<string[]>().notNull().default([]),
  lastEventAt: timestamp("last_event_at"),
  sentByAdmin: text("sent_by_admin"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const mailSenderAliases = pgTable("mail_sender_aliases", {
  id: serial("id").primaryKey(),
  displayName: text("display_name").notNull(),
  email: text("email").notNull().unique(),
  avatarUrl: text("avatar_url"),
  signatureHtml: text("signature_html"),
  isDefault: boolean("is_default").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const mailTemplates = pgTable("mail_templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull().default("Umumiy"),
  subject: text("subject").notNull(),
  bodyHtml: text("body_html").notNull(),
  bodyText: text("body_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const mailEvents = pgTable("mail_events", {
  id: serial("id").primaryKey(),
  messageId: integer("message_id").references(() => mailMessages.id, { onDelete: "cascade" }),
  resendEmailId: text("resend_email_id"),
  eventType: text("event_type").notNull(),
  summary: text("summary"),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull().default({}),
  occurredAt: timestamp("occurred_at").defaultNow().notNull(),
});

// ================= SWEETMAIL OAUTH 2.0 + MCP SERVER =================

export const mailOauthClients = pgTable("mail_oauth_clients", {
  id: serial("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientSecretHash: text("client_secret_hash"),
  clientName: text("client_name").notNull(),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull().default([]),
  grantTypes: jsonb("grant_types")
    .$type<string[]>()
    .notNull()
    .default(["authorization_code", "refresh_token"]),
  tokenEndpointAuthMethod: text("token_endpoint_auth_method").notNull().default("none"),
  scopes: text("scopes").notNull().default("mail:read mail:write contacts:read"),
  createdByAdmin: text("created_by_admin"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const mailOauthCodes = pgTable("mail_oauth_codes", {
  id: serial("id").primaryKey(),
  codeHash: text("code_hash").notNull().unique(),
  clientId: text("client_id").notNull(),
  userId: integer("user_id").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  scope: text("scope").notNull(),
  allowedMailboxes: jsonb("allowed_mailboxes").$type<string[]>().notNull().default([]),
  codeChallenge: text("code_challenge").notNull(),
  codeChallengeMethod: text("code_challenge_method").notNull().default("S256"),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const mailOauthTokens = pgTable("mail_oauth_tokens", {
  id: serial("id").primaryKey(),
  clientId: text("client_id").notNull(),
  clientName: text("client_name").notNull(),
  userId: integer("user_id").notNull(),
  scope: text("scope").notNull(),
  allowedMailboxes: jsonb("allowed_mailboxes").$type<string[]>().notNull().default([]),
  accessTokenHash: text("access_token_hash").notNull().unique(),
  refreshTokenHash: text("refresh_token_hash").unique(),
  accessExpiresAt: timestamp("access_expires_at").notNull(),
  refreshExpiresAt: timestamp("refresh_expires_at").notNull(),
  lastUsedAt: timestamp("last_used_at"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});


