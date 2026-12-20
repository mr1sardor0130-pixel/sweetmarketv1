export interface Product {
  id: string;
  slug?: string;
  name: string;
  category: string;
  price: number;
  rating: number;
  image: string;
  galleryImages?: string[];
  seller: string;
  weight?: string;
  prepTime?: string;
  description?: string;
  tags?: string[];
  stock?: number;
  salesCount?: number;
  restaurantId?: number | null;
  sellerVerified?: boolean;
  sellerLogoUrl?: string | null;
  sellerSlug?: string | null;
  isSpecialOffer?: boolean;
  targetGender?: string;
  targetRecipients?: string[];
}

export interface CategoryItem {
  id: number;
  slug: string;
  name: string;
  description?: string | null;
}

export interface BannerItem {
  id: number;
  title: string;
  subtitle?: string | null;
  discountLabel?: string | null;
  ctaText?: string | null;
  hasPromo?: boolean;
  imageUrl?: string | null;
}

export interface StoreSettingsData {
  storeName: string;
  tagline: string;
  supportPhone: string;
  workingHours: string;
  freeDeliveryThreshold: number;
  deliveryFee: number;
  expressDeliveryFee: number;
  standardDeliveryFee: number;
  slowDeliveryFee: number;
  serviceFeePercent: number;
  serviceFeeMax: number;
  cashbackPercent: number;
  pickupBonusAmount: number;
  scheduledDeliveryFee: number;
  readyCakeMinMinutes: number;
  selfDeliveryMinHours: number;
  selfDeliveryStandardHoursMax: number;
  selfDeliveryMaxDays: number;
  selfDeliveryTimeSlots: string[];
  aiImageModel: string;
  privacyPolicyText?: string | null;
  publicOfferText?: string | null;
  legalUpdatedAt?: string | null;
  platformPaused?: boolean;
  platformPauseMessage?: string | null;
  platformPausedAt?: string | null;
  sellerDomain?: string | null;
  sellerDomainEnabled?: boolean;
  sellerDomainTargetMode?: string | null;
  sellerDomainStatus?: string | null;
  cabinetDomain?: string | null;
  cabinetDomainEnabled?: boolean;
  cabinetDomainStatus?: string | null;
}

export interface PartnerRestaurant {
  id: number;
  slug: string;
  name: string;
  partnerCategory?: string | null;
  description?: string | null;
  address: string;
  phone?: string | null;
  logoUrl?: string | null;
  bannerImageUrl?: string | null;
  isVerified?: boolean;
  workingHours?: string;
  isAcceptingOrders?: boolean;
  minOrderAmount?: number;
  pickupAddressNote?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationUpdatedAt?: string | null;
  selfDeliveryEnabled?: boolean;
  customDeliveryHoursMin?: number;
  acceptsCustomAiCakes?: boolean;
  specialties: string[];
  rating: string;
  customDomain?: string | null;
  customDomainTargetMode?: string | null;
  customDomainStatus?: string | null;
  isActive: boolean;
}

export interface AiCakeRecord {
  id?: number;
  flavor: string;
  size: string;
  heightCm?: number | null;
  widthCm?: number | null;
  cakeShape?: string | null;
  filling?: string | null;
  sweetnessLevel?: string | null;
  topping: string;
  cakeCategory?: string;
  targetGender?: string;
  targetRecipient?: string;
  occasion?: string;
  prompt?: string | null;
  inscriptionText?: string | null;
  inscriptionColor?: string | null;
  birthdayExtras?: string[];
  aiModel?: string;
  aiDescription?: string;
  imageUrl?: string | null;
  referenceImageUrl?: string | null;
  price: number;
  estimatedMinPrice?: number;
  estimatedMaxPrice?: number;
  matchedRestaurantId?: number | null;
  matchedRestaurantName?: string | null;
  aiMatchReason?: string | null;
  ownerQuotedPrice?: number | null;
  ownerPrepTime?: string | null;
  ownerNote?: string | null;
  quoteStatus?: string;
  quotedAt?: string | null;
  createdAt?: string;
}

export interface MediaFileRecord {
  id: number;
  userId?: number | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  blobUrl: string;
  blobPathname: string;
  purpose: string;
  createdAt?: string;
}

export interface ActiveCheckoutPromo {
  token: string;
  label: string;
}

export interface CartEntry {
  id: string;
  productId?: number | null;
  aiCakeId?: number | null;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderEntry {
  id: string;
  orderNumber: string;
  restaurantId?: number | null;
  summary: string;
  totalAmount: number;
  status: string;
  rawStatus: string;
  dateLabel: string;
  image: string;
  deliveryAddress: string;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  deliverySpeed?: string;
  scheduledDeliveryAt?: string | null;
  pickupBonusAwarded?: number;
  paymentMethod: string;
  paymentStatus?: string;
  tolovgoOrderId?: string | null;
  tolovgoPayUrl?: string | null;
  cakeInscription?: string | null;
  birthdayExtras?: string[];
  birthdayExtrasTotal?: number;
  phone?: string | null;
  items: { name: string; quantity: number; unitPrice: number; image?: string }[];
}

export interface ReviewRecord {
  id: number;
  orderId?: number | null;
  productId?: number | null;
  restaurantId?: number | null;
  userId: number;
  rating: number;
  comment?: string | null;
  authorName?: string;
  createdAt?: string;
}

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
  selectedAiModel:
    | "black-forest-labs/FLUX.1-schnell"
    | "black-forest-labs/FLUX.1-dev"
    | "gpt-image-2.5-flare";
  customCakeImageUrl?: string | null;
}

export interface AiCakeDraftRecord {
  id: number;
  userId: number;
  title: string;
  stepIndex: number;
  payloadJson: AiCakeDraftPayload;
  updatedAt?: string;
  createdAt?: string;
}

export interface BirthdayReminderRecord {
  id: number;
  userId: number;
  friendName: string;
  relation: string;
  birthDate: string;
  birthMonth: number;
  birthDay: number;
  notifyDaysBefore: number;
  notes?: string | null;
  createdAt?: string;
}

export interface ReadyCakeEditRequestRecord {
  id: number;
  userId: number;
  productId: number;
  productName?: string | null;
  productImage?: string | null;
  productBasePrice?: number | null;
  restaurantId?: number | null;
  restaurantName?: string | null;
  recipientFor: string;
  customInscription?: string | null;
  flavorNote?: string | null;
  sizeWeightNote?: string | null;
  changesRequested: string;
  deliveryRequested: boolean;
  deliveryAddress?: string | null;
  deliveryPhone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  quotedPrice?: number | null;
  partnerPrepTime?: string | null;
  partnerNote?: string | null;
  status: string;
  orderId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}


