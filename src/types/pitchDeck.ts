export type PitchSlideTheme = "editorial" | "obsidian" | "cocoa" | "slate";

export type PitchSlideLayout =
  | "cover"
  | "kpis"
  | "chart"
  | "table"
  | "bullets"
  | "split"
  | "market"
  | "forecast"
  | "comparison"
  | "blank";

export type PitchCanvasElementType = "text" | "metric" | "note" | "divider";

export interface PitchCanvasElement {
  id: string;
  type: PitchCanvasElementType;
  x: number; // percentage 0..95
  y: number; // percentage 0..92
  w: number; // percentage 8..96
  label?: string;
  text: string;
  fontSize?: number; // px relative to 960px base slide width
  bold?: boolean;
  align?: "left" | "center" | "right";
  color?: string;
  bgColor?: string;
}

export interface PitchMetricItem {
  label: string;
  value: string;
  note?: string;
}

export interface PitchChartBar {
  label: string;
  value: number;
  displayValue: string;
  secondary?: string;
}

export interface PitchTableData {
  headers: string[];
  rows: string[][];
}

export interface PitchMarketTier {
  code: "TAM" | "SAM" | "SOM";
  title: string;
  valuePrimary: string;
  valueSecondary: string;
  shareLabel?: string;
  description: string;
}

export interface PitchMarketSizing {
  tam: PitchMarketTier;
  sam: PitchMarketTier;
  som: PitchMarketTier;
  methodologyNote: string;
}

export interface PitchSlide {
  id: string;
  sectionLabel: string;
  title: string;
  subtitle: string;
  layout: PitchSlideLayout;
  theme: PitchSlideTheme;
  accentColor: string;
  backgroundImage?: string;
  overlayOpacity?: number; // 0.15 .. 0.92
  metrics: PitchMetricItem[];
  bullets: string[];
  chartTitle?: string;
  chartBars: PitchChartBar[];
  table: PitchTableData;
  marketSizing?: PitchMarketSizing;
  notes: string;
  status: "tayyor" | "jarayonda" | "reja";
  elements: PitchCanvasElement[];
}

export interface PitchDeckContact {
  websiteUrl: string;
  partnerUrl: string;
  cabinetUrl: string;
  companyName: string;
  founderName: string;
  phone: string;
  email: string;
  telegramHandle: string;
  telegramUrl: string;
  instagramUrl: string;
  address: string;
  workingHours: string;
}

export interface PitchDeckSnapshot {
  generatedAt: string;
  storeName: string;
  tagline: string;
  contact: PitchDeckContact;
  financials: {
    totalRevenue: number;
    completedRevenue: number;
    totalOrders: number;
    completedOrders: number;
    activeOrders: number;
    cancelledOrders: number;
    avgOrderValue: number;
    totalPromoDiscount: number;
    monthlySeries: Array<{
      month: string;
      label: string;
      revenue: number;
      orders: number;
    }>;
    statusBreakdown: Record<string, number>;
  };
  marketplace: {
    totalRestaurants: number;
    activeRestaurants: number;
    verifiedRestaurants: number;
    pendingApplications: number;
    approvedApplications: number;
    totalProducts: number;
    activeProducts: number;
    categoriesCount: number;
    categoryBreakdown: Array<{
      category: string;
      count: number;
      salesValue: number;
      sharePercent: number;
    }>;
    topRestaurants: Array<{
      name: string;
      category: string;
      rating: string;
      productsCount: number;
      isVerified: boolean;
    }>;
    topProducts: Array<{
      name: string;
      category: string;
      seller: string;
      price: number;
      salesCount: number;
    }>;
  };
  customers: {
    totalUsers: number;
    telegramUsers: number;
    telegramRatePercent: number;
    aiCakesCount: number;
    reviewsCount: number;
    avgRating: number;
    activePromos: number;
    promoRedemptions: number;
  };
  organization: {
    teamMembersCount: number;
    tariffs: Array<{
      name: string;
      priceLabel: string;
      billingNote: string | null;
      summary: string | null;
    }>;
  };
}

export type PitchPublishMode = "slides" | "pdf";

export interface PitchDeckPublishInfo {
  isPublished: boolean;
  publishMode: PitchPublishMode;
  publishedTitle: string | null;
  publishedPdfUrl: string | null;
  publishedPdfName: string | null;
  allowDownload: boolean;
  showNotes: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  publicViews: number;
  publicPath: "/pitch";
}

export interface PitchDeckResponse {
  snapshot: PitchDeckSnapshot;
  deck: {
    title: string;
    slides: PitchSlide[];
    updatedAt: string | null;
    updatedBy: string | null;
    isCustomSaved: boolean;
    publish: PitchDeckPublishInfo;
  };
}

export interface PublicPitchDeckResponse {
  ok: true;
  mode: PitchPublishMode;
  title: string;
  storeName: string;
  contact: PitchDeckContact;
  slides: PitchSlide[];
  pdfUrl: string | null;
  pdfName: string | null;
  allowDownload: boolean;
  showNotes: boolean;
  publishedAt: string | null;
}

