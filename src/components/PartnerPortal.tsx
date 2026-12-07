import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Gift,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  List,
  LogOut,
  MapPin,
  Menu,
  Minus,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { toSafeHref, toSafeTelHref } from "../lib/safeUrl";

type PartnerSection = "overview" | "products" | "quotes" | "orders" | "systems";

interface PartnerPortalProps {
  slug: string;
  onExitPortal: () => void;
}

interface AdminDeliveryStandard {
  pickupBonusAmount: number;
  scheduledDeliveryFee: number;
  readyCakeMinMinutes?: number;
  selfDeliveryMinHours: number;
  selfDeliveryStandardHoursMax: number;
  selfDeliveryMaxDays: number;
  selfDeliveryTimeSlots: string[];
}

const SECTION_TITLES: Record<PartnerSection, string> = {
  overview: "Brend & Statistika",
  products: "Mahsulotlar va Kategoriyalar",
  quotes: "AI Tort Arizalari",
  orders: "Buyurtmalar (Zakazlar)",
  systems: "Tizimlar va Yetkazish",
};

const ORDER_STATUS_META: Record<string, { label: string; colorClass: string }> = {
  pending: { label: "Kutilmoqda", colorClass: "text-amber-800 bg-amber-50 border-amber-200" },
  preparing: { label: "Tayyorlanmoqda", colorClass: "text-blue-800 bg-blue-50 border-blue-200" },
  delivering: { label: "Yo'lda", colorClass: "text-indigo-800 bg-indigo-50 border-indigo-200" },
  completed: { label: "Yetkazildi", colorClass: "text-emerald-800 bg-emerald-50 border-emerald-200" },
  cancelled: { label: "Bekor qilindi", colorClass: "text-rose-800 bg-rose-50 border-rose-200" },
};

const DELIVERY_SPEED_LABELS: Record<string, string> = {
  fast: "Tez (Ekspress)",
  medium: "O'rtacha (Standart)",
  slow: "Loob (Rejali)",
  scheduled: "O'zimiz yetkazamiz",
  pickup: "O'zim olib ketaman",
};

const DEFAULT_ADMIN_STANDARD: AdminDeliveryStandard = {
  pickupBonusAmount: 3400,
  scheduledDeliveryFee: 12000,
  readyCakeMinMinutes: 45,
  selfDeliveryMinHours: 3,
  selfDeliveryStandardHoursMax: 24,
  selfDeliveryMaxDays: 10,
  selfDeliveryTimeSlots: [
    "09:00 – 12:00",
    "12:00 – 15:00",
    "15:00 – 18:00",
    "18:00 – 21:00",
    "21:00 – 23:00",
  ],
};

export default function PartnerPortal({ slug, onExitPortal }: PartnerPortalProps) {
  const [partnerToken, setPartnerToken] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);

  const [publicInfo, setPublicInfo] = useState<any | null>(null);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);

  // Login form state
  const [loginInput, setLoginInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Workspace data
  const [section, setSection] = useState<PartnerSection>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [restaurant, setRestaurant] = useState<any | null>(null);
  const [stats, setStats] = useState<any>({});
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [adminStandard, setAdminStandard] = useState<AdminDeliveryStandard>(DEFAULT_ADMIN_STANDARD);

  // Brand, Logo & Banner Application form
  const [brandForm, setBrandForm] = useState({
    brandName: "",
    logoUrl: "",
    bannerImageUrl: "",
    description: "",
    phone: "",
    address: "",
  });
  const [isSubmittingBrand, setIsSubmittingBrand] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Products & Categories state
  const [productSearch, setProductSearch] = useState("");
  const [productCatFilter, setProductCatFilter] = useState("Barchasi");
  const [productViewMode, setProductViewMode] = useState<"table" | "grid">("table");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [prodForm, setProdForm] = useState({
    name: "",
    category: "Tortlar",
    price: "150000",
    weight: "1.0 kg",
    prepTime: "45 daqiqa",
    stock: "20",
    imageUrl: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
    description: "",
    tagsText: "Halol, Yangi pishirilgan",
    isSpecialOffer: false,
    isActive: true,
  });

  // AI Cake Quote Filters & Inputs
  const [quoteFilter, setQuoteFilter] = useState<"all" | "pending_quote" | "quoted" | "rejected">("all");
  const [quotePrices, setQuotePrices] = useState<Record<number, string>>({});
  const [quotePreps, setQuotePreps] = useState<Record<number, string>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<number, string>>({});

  // Orders Filter & Detail Drawer
  const [orderFilter, setOrderFilter] = useState<
    "all" | "active" | "pickup" | "scheduled" | "completed" | "cancelled"
  >("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [orderCourierInput, setOrderCourierInput] = useState("");
  const [orderStatusInput, setOrderStatusInput] = useState("pending");
  const [savingOrderModal, setSavingOrderModal] = useState(false);

  // Systems Settings Form
  const [systemsForm, setSystemsForm] = useState({
    workingHours: "09:00 – 22:00",
    isAcceptingOrders: true,
    minOrderAmount: "50000",
    prepCapacity: "15",
    phone: "",
    address: "",
    pickupAddressNote: "",
    selfDeliveryEnabled: true,
    customDeliveryHoursMin: "3",
    specialtiesText: "",
  });

  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);
  const productFileRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const partnerFetch = async (url: string, options: RequestInit = {}) => {
    const headers: Record<string, string> = {
      "X-Requested-With": "XMLHttpRequest",
      ...(options.headers as Record<string, string>),
    };
    if (partnerToken) {
      headers.Authorization = `Bearer ${partnerToken}`;
    }
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(url, { ...options, headers, credentials: "include" });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      setAuthenticated(false);
      setPartnerToken(null);
      throw new Error(data.error || "Sessiya muddati tugagan. Qayta kiring.");
    }
    if (!res.ok) {
      throw new Error(data.error || "So'rovda xatolik yuz berdi.");
    }
    return data;
  };

  const applyWorkspaceData = (data: any) => {
    if (data.restaurant) {
      setRestaurant(data.restaurant);
      setBrandForm({
        brandName: data.restaurant.pendingBrandName || data.restaurant.name || "",
        logoUrl: data.restaurant.pendingLogoUrl || data.restaurant.logoUrl || "",
        bannerImageUrl: data.restaurant.bannerImageUrl || "",
        description: data.restaurant.pendingDescription ?? data.restaurant.description ?? "",
        phone: data.restaurant.phone || "",
        address: data.restaurant.address || "",
      });
      setSystemsForm({
        workingHours: data.restaurant.workingHours || "09:00 – 22:00",
        isAcceptingOrders: data.restaurant.isAcceptingOrders !== false,
        minOrderAmount: String(data.restaurant.minOrderAmount ?? 50000),
        prepCapacity: String(data.restaurant.prepCapacity ?? 15),
        phone: data.restaurant.phone || "",
        address: data.restaurant.address || "",
        pickupAddressNote: data.restaurant.pickupAddressNote || "",
        selfDeliveryEnabled: data.restaurant.selfDeliveryEnabled !== false,
        customDeliveryHoursMin: String(data.restaurant.customDeliveryHoursMin ?? 3),
        specialtiesText: Array.isArray(data.restaurant.specialties)
          ? data.restaurant.specialties.join(", ")
          : "",
      });
    }
    if (data.adminDeliveryStandard) {
      setAdminStandard(data.adminDeliveryStandard);
    }
    setStats(data.stats || {});
    setProducts(Array.isArray(data.products) ? data.products : []);
    setCategories(Array.isArray(data.categories) ? data.categories : []);
    setQuotes(Array.isArray(data.quotes) ? data.quotes : []);
    setOrders(Array.isArray(data.orders) ? data.orders : []);
  };

  const refreshWorkspace = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await partnerFetch("/api/partner/portal/me");
      if (data.restaurant?.slug && data.restaurant.slug.toLowerCase() !== slug.toLowerCase()) {
        setAuthenticated(false);
        return;
      }
      applyWorkspaceData(data);
      setAuthenticated(true);
    } catch {
      setAuthenticated(false);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      setCheckingSession(true);
      setNotFoundError(null);
      try {
        const pubRes = await fetch(`/api/partner/portal/public/${encodeURIComponent(slug)}`, {
          credentials: "include",
        });
        const pubData = await pubRes.json().catch(() => ({}));
        if (!pubRes.ok) {
          if (!cancelled) setNotFoundError(pubData.error || "Restoran sahifasi topilmadi.");
          return;
        }
        if (!cancelled) setPublicInfo(pubData.restaurant);

        const meRes = await fetch("/api/partner/portal/me", {
          headers: { "X-Requested-With": "XMLHttpRequest" },
          credentials: "include",
        });
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.restaurant?.slug?.toLowerCase() === slug.toLowerCase()) {
            if (!cancelled) {
              applyWorkspaceData(meData);
              setAuthenticated(true);
            }
          }
        }
      } catch {
        if (!cancelled) setNotFoundError("Server bilan aloqa o'rnatib bo'lmadi.");
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    };
    boot();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsLoggingIn(true);
    try {
      const res = await fetch("/api/partner/portal/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({
          slug,
          login: loginInput.trim(),
          password: passwordInput,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Login yoki parol noto'g'ri.");
        return;
      }
      setPartnerToken(data.token);
      setPasswordInput("");
      const meRes = await fetch("/api/partner/portal/me", {
        headers: {
          "X-Requested-With": "XMLHttpRequest",
          Authorization: `Bearer ${data.token}`,
        },
        credentials: "include",
      });
      if (meRes.ok) {
        applyWorkspaceData(await meRes.json());
      }
      setAuthenticated(true);
      showToast("Do'kon kabinetiga xush kelibsiz!");
    } catch {
      setLoginError("Serverga ulanib bo'lmadi.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/partner/portal/logout", {
      method: "POST",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      credentials: "include",
    }).catch(() => {});
    setPartnerToken(null);
    setAuthenticated(false);
    setRestaurant(null);
  };

  const uploadImage = async (
    file: File,
    purpose: "logo" | "banner" | "product"
  ): Promise<string | null> => {
    if (!file.type.startsWith("image/")) {
      showToast("Faqat rasm fayli tanlang");
      return null;
    }
    if (file.size > 4.5 * 1024 * 1024) {
      showToast("Rasm hajmi 4.5 MB dan oshmasligi kerak");
      return null;
    }
    setIsUploadingImage(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
        reader.readAsDataURL(file);
      });
      const res = await partnerFetch("/api/partner/portal/upload-image", {
        method: "POST",
        body: JSON.stringify({
          dataBase64,
          contentType: file.type,
          originalName: file.name,
          purpose,
        }),
      });
      showToast(res.storedInBlob ? "Rasm bulut xotiraga yuklandi!" : "Rasm yuklandi!");
      return res.url;
    } catch (err: any) {
      showToast(err.message || "Rasmni yuklab bo'lmadi");
      return null;
    } finally {
      setIsUploadingImage(false);
    }
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setProdForm({
      name: "",
      category: categories[0]?.name || "Tortlar",
      price: "150000",
      weight: "1.0 kg",
      prepTime: "45 daqiqa",
      stock: "20",
      imageUrl: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      description: "",
      tagsText: "Halol, Yangi pishirilgan",
      isSpecialOffer: false,
      isActive: true,
    });
    setShowProductModal(true);
  };

  const openEditProductModal = (p: any) => {
    setEditingProduct(p);
    setProdForm({
      name: p.name || "",
      category: p.category || "Tortlar",
      price: String(p.price || 150000),
      weight: p.weight || "1.0 kg",
      prepTime: p.prepTime || "45 daqiqa",
      stock: String(p.stock ?? 20),
      imageUrl: p.imageUrl || "",
      description: p.description || "",
      tagsText: Array.isArray(p.tags) ? p.tags.join(", ") : "Halol, Yangi pishirilgan",
      isSpecialOffer: Boolean(p.isSpecialOffer),
      isActive: p.isActive !== false,
    });
    setShowProductModal(true);
  };

  const updateQuickStock = async (prod: any, delta: number) => {
    const nextStock = Math.max(0, Number(prod.stock ?? 0) + delta);
    try {
      await partnerFetch(`/api/partner/portal/products/${prod.id}`, {
        method: "PATCH",
        body: JSON.stringify({ stock: nextStock }),
      });
      setProducts((prev) => prev.map((item) => (item.id === prod.id ? { ...item, stock: nextStock } : item)));
      showToast(`${prod.name}: ombor ${nextStock} ta`);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const toggleQuickAcceptingOrders = async () => {
    if (!restaurant) return;
    const nextVal = !(restaurant.isAcceptingOrders !== false);
    try {
      const res = await partnerFetch("/api/partner/portal/systems", {
        method: "PATCH",
        body: JSON.stringify({ isAcceptingOrders: nextVal }),
      });
      if (res.restaurant) {
        setRestaurant(res.restaurant);
        setSystemsForm((p) => ({ ...p, isAcceptingOrders: nextVal }));
      }
      showToast(nextVal ? "Do'kon buyurtmalar uchun ochildi" : "Do'kon vaqtincha yopildi");
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const copyCourierDispatch = (ord: any) => {
    const itemsLine = (ord.itemsJson || [])
      .map((i: any) => `• ${i.name} × ${i.quantity}`)
      .join("\n");
    const text = [
      `📦 Buyurtma: ${ord.orderNumber}`,
      `🏪 Do'kon: ${restaurant?.name || slug}`,
      `👤 Mijoz: ${ord.customerName} (${ord.customerPhone || "Raqamsiz"})`,
      `🚚 Usul: ${DELIVERY_SPEED_LABELS[ord.deliverySpeed] || ord.deliverySpeed || "Standart"}`,
      ord.scheduledDeliveryAt ? `📅 Vaqt: ${ord.scheduledDeliveryAt}` : null,
      ord.deliverySpeed === "pickup"
        ? `📍 Olib ketish punkti: ${restaurant?.pickupAddressNote || restaurant?.address || "-"}`
        : `📍 Manzil: ${ord.deliveryAddress}`,
      ord.courierName ? `🛵 Kuryer: ${ord.courierName}` : null,
      itemsLine ? `\nTarkibi:\n${itemsLine}` : null,
      `\n💰 Summa: ${Number(ord.totalAmount || 0).toLocaleString()} so'm (${ord.paymentMethod || "Payme"})`,
    ]
      .filter(Boolean)
      .join("\n");
    navigator.clipboard?.writeText(text);
    showToast("Kuryer va mijoz ma'lumoti nusxalandi!");
  };

  const portalUrl =
    typeof window !== "undefined" ? `${window.location.origin}/${restaurant?.slug || slug}` : `/${slug}`;

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesCat = productCatFilter === "Barchasi" || p.category === productCatFilter;
      const q = productSearch.toLowerCase().trim();
      const matchesSearch = !q || String(p.name || "").toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [products, productCatFilter, productSearch]);

  const filteredQuotes = useMemo(() => {
    return quotes.filter((q) => {
      if (quoteFilter === "all") return true;
      return q.quoteStatus === quoteFilter;
    });
  }, [quotes, quoteFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.toLowerCase().trim();
    return orders.filter((o) => {
      const matchesSearch =
        !q ||
        String(o.orderNumber || "").toLowerCase().includes(q) ||
        String(o.customerName || "").toLowerCase().includes(q) ||
        String(o.customerPhone || "").toLowerCase().includes(q) ||
        String(o.deliveryAddress || "").toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (orderFilter === "active") return !["completed", "cancelled"].includes(o.status);
      if (orderFilter === "pickup") return o.deliverySpeed === "pickup";
      if (orderFilter === "scheduled") return o.deliverySpeed === "scheduled";
      if (orderFilter === "completed") return o.status === "completed";
      if (orderFilter === "cancelled") return o.status === "cancelled";
      return true;
    });
  }, [orders, orderFilter, orderSearch]);

  const lowStockCount = useMemo(
    () => products.filter((p) => Number(p.stock ?? 0) <= 3 && p.isActive).length,
    [products]
  );

  const avgOrderAmount = useMemo(() => {
    const valid = orders.filter((o) => o.status !== "cancelled");
    if (!valid.length) return 0;
    const sum = valid.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);
    return Math.round(sum / valid.length);
  }, [orders]);

  // Loading state
  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E6DFD6] rounded-xl px-6 py-5 flex items-center gap-3 text-sm text-[#4B2510]">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>Do&apos;kon kabineti yuklanmoqda...</span>
        </div>
      </div>
    );
  }

  // Slug not found state
  if (notFoundError) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E6DFD6] rounded-2xl max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 mx-auto flex items-center justify-center text-[#4B2510]">
            <Store className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-[#23140B]">Sahifa topilmadi</h1>
            <p className="text-xs text-[#6E5647]">{notFoundError}</p>
          </div>
          <button
            type="button"
            onClick={onExitPortal}
            className="w-full py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>SweetMarket Asosiy Do&apos;koniga Qaytish</span>
          </button>
        </div>
      </div>
    );
  }

  // Partner Login Gate
  if (!authenticated || !restaurant) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col justify-center items-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#E6DFD6] rounded-2xl overflow-hidden shadow-xs">
          {publicInfo?.bannerImageUrl && (
            <div className="h-28 w-full bg-[#3D1C07] relative overflow-hidden">
              <img
                src={publicInfo.bannerImageUrl}
                alt={publicInfo.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-85"
              />
            </div>
          )}
          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {publicInfo?.logoUrl ? (
                  <img
                    src={publicInfo.logoUrl}
                    alt={publicInfo.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-[#E6DFD6] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#4B2510] text-white flex items-center justify-center font-bold shrink-0">
                    {String(publicInfo?.name || slug).slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-lg font-bold text-[#23140B] truncate">
                      {publicInfo?.name || slug}
                    </h1>
                    {publicInfo?.isVerified && (
                      <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[#8A6D5B] font-mono truncate">/{slug}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onExitPortal}
                className="text-xs text-[#6E5647] hover:text-[#23140B] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Do&apos;kon</span>
              </button>
            </div>

            <div className="border-t border-[#F0EAE2] pt-4 space-y-1">
              <h2 className="text-sm font-bold text-[#23140B]">Do&apos;kon Hamkor Kabinetiga Kirish</h2>
              <p className="text-xs text-[#6E5647]">
                Admin tomonidan berilgan login va parolni kiriting. Sessiya xavfsiz cookie orqali saqlanadi.
              </p>
            </div>

            {!publicInfo?.hasLoginConfigured && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                Bu restoran uchun hali Admin paneldan login va parol yaratilmagan. Administratorga murojaat qiling.
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1.5">Hamkor Login</label>
                <input
                  required
                  value={loginInput}
                  onChange={(e) => setLoginInput(e.target.value)}
                  placeholder="Masalan: zira_admin"
                  className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4B2510] font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1.5">Parol</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3.5 py-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4B2510]"
                  />
                </div>
              </div>

              {loginError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg transition cursor-pointer disabled:opacity-50"
              >
                {isLoggingIn ? "Tekshirilmoqda..." : "Kabinetni Ochish"}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-full overflow-hidden bg-[#FAF8F5] text-[#23140B] flex">
      {toast && (
        <div className="fixed top-5 right-5 z-50 bg-[#23140B] text-white px-4 py-2.5 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2 border border-[#4B2510]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={logoFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadImage(f, "logo");
            if (url) setBrandForm((p) => ({ ...p, logoUrl: url }));
          }
          e.target.value = "";
        }}
      />
      <input
        ref={bannerFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadImage(f, "banner");
            if (url) setBrandForm((p) => ({ ...p, bannerImageUrl: url }));
          }
          e.target.value = "";
        }}
      />
      <input
        ref={productFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadImage(f, "product");
            if (url) setProdForm((p) => ({ ...p, imageUrl: url }));
          }
          e.target.value = "";
        }}
      />

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-[#23140B]/40 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar (260px) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-white border-r border-[#E6DFD6] flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          <div className="h-16 px-4 border-b border-[#E6DFD6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {restaurant.logoUrl ? (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-[#4B2510] text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {String(restaurant.name || "R").slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-bold text-sm text-[#23140B] truncate">
                    {restaurant.name}
                  </span>
                  {restaurant.isVerified && (
                    <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  )}
                </div>
                <div className="text-[11px] font-mono text-[#8A6D5B] truncate">/{restaurant.slug}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 text-[#6E5647]"
              aria-label="Yopish"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {[
              { id: "overview", label: "Brend & Statistika", icon: LayoutDashboard, badge: 0 },
              { id: "products", label: "Mahsulotlar", icon: Package, badge: products.length },
              {
                id: "quotes",
                label: "AI Tort Arizalari",
                icon: Sparkles,
                badge: Number(stats.pendingQuotes || 0),
              },
              {
                id: "orders",
                label: "Zakazlar",
                icon: ShoppingBag,
                badge: Number(stats.activeOrders || 0),
              },
              { id: "systems", label: "Tizimlar", icon: Settings, badge: 0 },
            ].map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id as PartnerSection);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 rounded-lg text-[13px] font-medium flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-[#4B2510] text-white"
                      : "text-[#5D473A] hover:bg-[#FAF6F0] hover:text-[#23140B]"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                        active ? "bg-amber-300 text-[#3B1B0B]" : "bg-[#F4ECE2] text-[#4B2510]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#E6DFD6] space-y-2">
          <div className="px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] text-[11px] flex items-center justify-between">
            <span className="font-semibold text-[#5D473A] truncate">
              {restaurant.isVerified ? "Tasdiqlangan ✓" : "Do'kon Kabineti"}
            </span>
            <button
              type="button"
              onClick={toggleQuickAcceptingOrders}
              className={`font-bold cursor-pointer ${
                restaurant.isAcceptingOrders ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {restaurant.isAcceptingOrders ? "Ochiq" : "Yopiq"}
            </button>
          </div>
          <button
            type="button"
            onClick={onExitPortal}
            className="w-full px-3 py-2 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] hover:bg-[#F4ECE2] text-[#3B1B0B] text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>SweetMarket Do&apos;koniga O&apos;tish</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full px-3 py-2 rounded-lg text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Chiqish</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header className="h-16 shrink-0 bg-white border-b border-[#E6DFD6] px-5 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menyu"
              className="lg:hidden p-2 rounded-lg border border-[#E6DFD6] text-[#5D473A]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#8A6D5B] font-medium hidden sm:inline">
                {restaurant.name}
              </span>
              <span className="text-[#D8C9B8] hidden sm:inline">/</span>
              <h1 className="font-bold text-[#23140B] truncate">{SECTION_TITLES[section]}</h1>
              {restaurant.isVerified && (
                <BadgeCheck className="w-4 h-4 text-sky-600 hidden md:inline shrink-0" />
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleQuickAcceptingOrders}
              className={`hidden sm:inline-flex px-3 py-2 text-xs font-semibold rounded-lg border items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                restaurant.isAcceptingOrders
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                  : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              <span>{restaurant.isAcceptingOrders ? "Zakazlar: Ochiq" : "Zakazlar: Yopiq"}</span>
            </button>
            <button
              type="button"
              onClick={() => refreshWorkspace(false)}
              className="px-3 py-2 text-xs font-semibold text-[#3B1B0B] bg-white border border-[#E6DFD6] hover:bg-[#FAF6F0] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Yangilash</span>
            </button>
            <button
              type="button"
              onClick={openNewProductModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#4B2510] hover:bg-[#3B1B0B] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Mahsulot Qo&apos;shish</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6">
          {/* 1. OVERVIEW, STOREFRONT PREVIEW & BRAND/LOGO/BANNER APPLICATION */}
          {section === "overview" && (
            <div className="space-y-6">
              {/* Storefront Cover Banner & Brand Identity Preview Card */}
              <div className="bg-white border border-[#E6DFD6] rounded-2xl overflow-hidden">
                <div className="h-32 sm:h-40 w-full bg-[#3D1C07] relative overflow-hidden">
                  {restaurant.bannerImageUrl || brandForm.bannerImageUrl ? (
                    <img
                      src={brandForm.bannerImageUrl || restaurant.bannerImageUrl}
                      alt={restaurant.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-85"
                    />
                  ) : (
                    <img
                      src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
                      alt={restaurant.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-55"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#23140B]/75 via-[#23140B]/20 to-transparent pointer-events-none" />
                  <div className="absolute bottom-3 right-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(portalUrl);
                        showToast("Do'kon kabinet havolasi nusxalandi!");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/95 hover:bg-white text-[#23140B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Havolani nusxalash</span>
                    </button>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 flex flex-wrap items-end justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="-mt-12 relative z-10 w-20 h-20 rounded-2xl border-4 border-white bg-[#FAF8F5] overflow-hidden shadow-sm shrink-0">
                      {restaurant.logoUrl ? (
                        <img
                          src={restaurant.logoUrl}
                          alt={restaurant.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#4B2510] text-white flex items-center justify-center font-bold text-lg">
                          {String(restaurant.name || "R").slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-lg font-bold text-[#23140B] truncate">
                          {restaurant.name}
                        </h2>
                        {restaurant.isVerified && (
                          <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[#6E5647] truncate">
                        {restaurant.address || "Manzil kiritilmagan"} · {restaurant.workingHours || "09:00 – 22:00"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="px-3 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] tabular-nums">
                      <span className="text-[#8A6D5B]">O&apos;zimiz yetkazish: </span>
                      <span className="font-bold text-[#23140B]">
                        {adminStandard.selfDeliveryMinHours}–{adminStandard.selfDeliveryStandardHoursMax} soat / {adminStandard.selfDeliveryMaxDays} kun
                      </span>
                    </div>
                    {adminStandard.pickupBonusAmount > 0 && (
                      <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold tabular-nums">
                        Olib ketish bonusi: +{adminStandard.pickupBonusAmount.toLocaleString()} so&apos;m
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 4 KPI Cards (Strictly Real Data) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: "Jami Savdo",
                    val: `${Number(stats.totalRevenue || 0).toLocaleString()} so'm`,
                    sub: avgOrderAmount > 0
                      ? `O'rtacha chek: ${avgOrderAmount.toLocaleString()} so'm`
                      : `${stats.totalOrders || 0} ta buyurtma`,
                  },
                  {
                    label: "Faol Zakazlar",
                    val: String(stats.activeOrders || 0),
                    sub: `${orders.filter((o) => o.deliverySpeed === "pickup").length} ta olib ketish · ${orders.filter((o) => o.deliverySpeed === "scheduled").length} ta vaqtli`,
                  },
                  {
                    label: "AI Tort Arizalari",
                    val: String(stats.pendingQuotes || 0),
                    sub: `Jami ${quotes.length} ta ariza`,
                  },
                  {
                    label: "Katalog Mahsulotlari",
                    val: `${stats.activeProducts || 0} / ${stats.totalProducts || 0}`,
                    sub: lowStockCount > 0
                      ? `${lowStockCount} ta mahsulot omborida kam qoldi`
                      : "Barcha faol mahsulotlar yetarli",
                  },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-[#E6DFD6] rounded-xl p-4">
                    <p className="text-xs font-medium text-[#6E5647]">{k.label}</p>
                    <p className="text-lg font-bold text-[#23140B] mt-1.5 tabular-nums truncate">
                      {k.val}
                    </p>
                    <p className="text-[11px] text-[#8A6D5B] mt-1 tabular-nums truncate">{k.sub}</p>
                  </div>
                ))}
              </div>

              {/* Recent Orders & Top Catalog Split */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#23140B]">So&apos;nggi Zakazlar</h3>
                    <button
                      type="button"
                      onClick={() => setSection("orders")}
                      className="text-xs font-semibold text-[#4B2510] hover:underline cursor-pointer"
                    >
                      Barchasi ({orders.length})
                    </button>
                  </div>
                  {orders.length === 0 ? (
                    <p className="text-xs text-[#8A6D5B] py-6 text-center">Hozircha buyurtmalar yo&apos;q.</p>
                  ) : (
                    <div className="divide-y divide-[#F0EAE2] text-xs">
                      {orders.slice(0, 5).map((ord) => {
                        const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                        return (
                          <button
                            key={ord.id}
                            type="button"
                            onClick={() => {
                              setSelectedOrder(ord);
                              setOrderCourierInput(ord.courierName || "");
                              setOrderStatusInput(ord.status || "pending");
                            }}
                            className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF8F5] px-2 -mx-2 rounded-lg transition cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-[#23140B]">
                                {ord.orderNumber} · <span className="font-sans font-semibold">{ord.customerName}</span>
                              </div>
                              <div className="text-[11px] text-[#6E5647] truncate">
                                {ord.scheduledDeliveryAt
                                  ? `Vaqt: ${ord.scheduledDeliveryAt}`
                                  : DELIVERY_SPEED_LABELS[ord.deliverySpeed] || "Standart"}
                              </div>
                            </div>
                            <div className="text-right shrink-0 space-y-0.5">
                              <div className="font-mono font-bold text-[#23140B] tabular-nums">
                                {Number(ord.totalAmount).toLocaleString()} so&apos;m
                              </div>
                              <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${st.colorClass}`}>
                                {st.label}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#23140B]">Katalog va Ombor Holati</h3>
                    <button
                      type="button"
                      onClick={() => setSection("products")}
                      className="text-xs font-semibold text-[#4B2510] hover:underline cursor-pointer"
                    >
                      Boshqarish ({products.length})
                    </button>
                  </div>
                  {products.length === 0 ? (
                    <p className="text-xs text-[#8A6D5B] py-6 text-center">Mahsulot qo&apos;shing.</p>
                  ) : (
                    <div className="divide-y divide-[#F0EAE2] text-xs">
                      {products.slice(0, 5).map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#23140B] truncate">{p.name}</div>
                              <div className="text-[11px] text-[#8A6D5B]">{p.category} · {p.weight}</div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <div className="font-mono font-bold text-[#23140B]">
                              {Number(p.price).toLocaleString()} so&apos;m
                            </div>
                            <div className={`text-[11px] font-semibold ${Number(p.stock) <= 3 ? "text-rose-600" : "text-emerald-700"}`}>
                              Ombor: {p.stock} ta
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Brand, Logo & Banner Verification Application */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F0EAE2] pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-[#23140B]">
                        Restoran Brendi, Logotipi va Muqova Banneri
                      </h2>
                      {restaurant.isVerified && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                          <BadgeCheck className="w-4 h-4" />
                          <span>Tasdiqlangan ✓</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6E5647]">
                      Brend nomi, logotip va do&apos;kon bannerini yuboring — administrator tasdiqlashi bilan
                      do&apos;konda rasmiy galochka (✓) belgisi chiqadi.
                    </p>
                  </div>

                  <div className="text-xs text-right space-y-1 tabular-nums">
                    <div
                      className={`inline-block px-2.5 py-1 rounded-md border font-semibold ${
                        restaurant.brandStatus === "approved"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : restaurant.brandStatus === "pending"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : restaurant.brandStatus === "rejected"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-[#FAF8F5] text-[#6E5647] border-[#E6DFD6]"
                      }`}
                    >
                      {restaurant.brandStatus === "approved"
                        ? "Tasdiqlangan ✓"
                        : restaurant.brandStatus === "pending"
                        ? "Tasdiq Kutilmoqda"
                        : restaurant.brandStatus === "rejected"
                        ? "Qayta yuborish kerak"
                        : "Ariza yuborilmagan"}
                    </div>
                    {restaurant.brandSubmittedAt && (
                      <div className="text-[11px] text-[#6E5647]">
                        Yuborilgan: {new Date(restaurant.brandSubmittedAt).toLocaleString("uz-UZ")}
                      </div>
                    )}
                    {restaurant.brandReviewedAt && (
                      <div className="text-[11px] text-emerald-700">
                        Tasdiqlangan: {new Date(restaurant.brandReviewedAt).toLocaleString("uz-UZ")}
                      </div>
                    )}
                  </div>
                </div>

                {restaurant.brandReviewNote && (
                  <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] text-xs text-[#3B1B0B]">
                    <span className="font-semibold">Admin izohi:</span> {restaurant.brandReviewNote}
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setIsSubmittingBrand(true);
                    try {
                      await partnerFetch("/api/partner/portal/brand", {
                        method: "POST",
                        body: JSON.stringify(brandForm),
                      });
                      showToast("Brend, logotip va banner arizasi Admin panelga yuborildi!");
                      await refreshWorkspace(true);
                    } catch (err: any) {
                      showToast(err.message);
                    } finally {
                      setIsSubmittingBrand(false);
                    }
                  }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs"
                >
                  <div className="lg:col-span-4 space-y-4">
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1.5">Restoran Logotipi</label>
                      <div className="border border-[#E6DFD6] rounded-xl p-4 bg-[#FAF8F5] flex flex-col items-center justify-center gap-3 text-center">
                        {brandForm.logoUrl ? (
                          <img
                            src={brandForm.logoUrl}
                            alt={brandForm.brandName || restaurant.name}
                            referrerPolicy="no-referrer"
                            className="w-24 h-24 rounded-2xl object-cover border border-[#E6DFD6]"
                          />
                        ) : (
                          <div className="w-24 h-24 rounded-2xl bg-white border border-dashed border-[#D8C9B8] flex items-center justify-center text-[#8A6D5B]">
                            <Store className="w-7 h-7" />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={isUploadingImage}
                          onClick={() => logoFileRef.current?.click()}
                          className="w-full py-2 px-3 bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] rounded-lg font-semibold text-[#23140B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{isUploadingImage ? "Yuklanmoqda..." : "Logotip Yuklash"}</span>
                        </button>
                        <input
                          type="text"
                          value={brandForm.logoUrl}
                          onChange={(e) => setBrandForm((p) => ({ ...p, logoUrl: e.target.value }))}
                          placeholder="Yoki rasm havolasi (https://...)"
                          className="w-full px-2.5 py-1.5 bg-white border border-[#E6DFD6] rounded-md text-[11px]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1.5">Muqova Banneri (Cover)</label>
                      <div className="border border-[#E6DFD6] rounded-xl p-3 bg-[#FAF8F5] space-y-2">
                        <button
                          type="button"
                          disabled={isUploadingImage}
                          onClick={() => bannerFileRef.current?.click()}
                          className="w-full py-2 px-3 bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] rounded-lg font-semibold text-[#23140B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{isUploadingImage ? "Yuklanmoqda..." : "Banner Rasmi Yuklash"}</span>
                        </button>
                        <input
                          type="text"
                          value={brandForm.bannerImageUrl}
                          onChange={(e) => setBrandForm((p) => ({ ...p, bannerImageUrl: e.target.value }))}
                          placeholder="Yoki banner havolasi (https://...)"
                          className="w-full px-2.5 py-1.5 bg-white border border-[#E6DFD6] rounded-md text-[11px]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-8 space-y-3.5">
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Rasmiy Brend Nomi
                      </label>
                      <input
                        required
                        value={brandForm.brandName}
                        onChange={(e) => setBrandForm((p) => ({ ...p, brandName: e.target.value }))}
                        placeholder="Masalan: Asalli Tortlar Studio"
                        className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Brend Tavsifi
                      </label>
                      <textarea
                        rows={3}
                        value={brandForm.description}
                        onChange={(e) =>
                          setBrandForm((p) => ({ ...p, description: e.target.value }))
                        }
                        placeholder="Qandolatxonangiz tarixi, tabiiy mahsulotlar va ustunliklar..."
                        className="w-full px-3.5 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-[#3B1B0B] mb-1">Telefon</label>
                        <input
                          value={brandForm.phone}
                          onChange={(e) => setBrandForm((p) => ({ ...p, phone: e.target.value }))}
                          placeholder="+998 90 123 45 67"
                          className="w-full px-3.5 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#3B1B0B] mb-1">Manzil</label>
                        <input
                          value={brandForm.address}
                          onChange={(e) => setBrandForm((p) => ({ ...p, address: e.target.value }))}
                          placeholder="Toshkent sh., ..."
                          className="w-full px-3.5 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={isSubmittingBrand || isUploadingImage}
                        className="px-5 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        {isSubmittingBrand
                          ? "Yuborilmoqda..."
                          : "Brend va Logotipni Tasdiqlashga Yuborish"}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 2. PRODUCTS & CATEGORIES MANAGEMENT */}
          {section === "products" && (
            <div className="space-y-5">
              {/* Inline Category Addition */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#3B1B0B]">Kategoriyalar:</span>
                  <button
                    type="button"
                    onClick={() => setProductCatFilter("Barchasi")}
                    className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                      productCatFilter === "Barchasi"
                        ? "bg-[#23140B] text-white border-[#23140B]"
                        : "bg-[#FAF8F5] text-[#5D473A] border-[#E6DFD6]"
                    }`}
                  >
                    Barchasi
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setProductCatFilter(cat.name)}
                      className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                        productCatFilter === cat.name
                          ? "bg-[#4B2510] text-white border-[#4B2510]"
                          : "bg-[#FAF8F5] text-[#5D473A] border-[#E6DFD6]"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCategoryName.trim()) return;
                    try {
                      await partnerFetch("/api/partner/portal/categories", {
                        method: "POST",
                        body: JSON.stringify({ name: newCategoryName.trim() }),
                      });
                      setNewCategoryName("");
                      showToast("Kategoriya qo'shildi!");
                      await refreshWorkspace(true);
                    } catch (err: any) {
                      showToast(err.message);
                    }
                  }}
                  className="flex items-center gap-2 text-xs"
                >
                  <input
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Yangi kategoriya..."
                    className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-[#23140B] text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    + Kategoriya
                  </button>
                </form>
              </div>

              {/* Search, View Switcher & Add Button */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Mahsulot qidirish..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center p-1 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setProductViewMode("table")}
                      className={`p-1.5 rounded-md cursor-pointer ${
                        productViewMode === "table" ? "bg-white text-[#4B2510] shadow-xs" : "text-[#8A6D5B]"
                      }`}
                      aria-label="Jadval ko'rinishi"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductViewMode("grid")}
                      className={`p-1.5 rounded-md cursor-pointer ${
                        productViewMode === "grid" ? "bg-white text-[#4B2510] shadow-xs" : "text-[#8A6D5B]"
                      }`}
                      aria-label="Kartochka ko'rinishi"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={openNewProductModal}
                    className="px-4 py-2 bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Yangi Mahsulot Joylash</span>
                  </button>
                </div>
              </div>

              {productViewMode === "table" ? (
                <div className="bg-white border border-[#E6DFD6] rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF8F5] border-b border-[#E6DFD6] text-[#6E5647] font-semibold">
                        <tr>
                          <th className="px-4 py-3">Mahsulot</th>
                          <th className="px-4 py-3">Kategoriya</th>
                          <th className="px-4 py-3 text-right">Narx</th>
                          <th className="px-4 py-3 text-center">Ombor</th>
                          <th className="px-4 py-3">Holat</th>
                          <th className="px-4 py-3 text-right">Amallar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EAE2]">
                        {filteredProducts.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-10 text-center text-[#8A6D5B]">
                              Hali mahsulot joylanmagan. &quot;Yangi Mahsulot Joylash&quot; tugmasini bosing.
                            </td>
                          </tr>
                        ) : (
                          filteredProducts.map((p) => (
                            <tr key={p.id} className="hover:bg-[#FAF8F5]">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  <img
                                    src={p.imageUrl}
                                    alt={p.name}
                                    referrerPolicy="no-referrer"
                                    className="w-10 h-10 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-[#23140B] truncate max-w-[240px]">
                                      {p.name}
                                    </div>
                                    <div className="text-[11px] text-[#8A6D5B]">
                                      {p.weight} · {p.prepTime}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-[#5D473A]">{p.category}</td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-[#23140B] tabular-nums">
                                {Number(p.price).toLocaleString()} so&apos;m
                              </td>
                              <td className="px-4 py-3">
                                <div className="inline-flex items-center justify-center gap-1 mx-auto w-full">
                                  <button
                                    type="button"
                                    onClick={() => updateQuickStock(p, -1)}
                                    className="w-6 h-6 rounded border border-[#E6DFD6] bg-white hover:bg-[#F4ECE2] flex items-center justify-center cursor-pointer"
                                    aria-label="Kamaytirish"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="w-10 text-center font-mono font-bold tabular-nums">
                                    {p.stock}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateQuickStock(p, 1)}
                                    className="w-6 h-6 rounded border border-[#E6DFD6] bg-white hover:bg-[#F4ECE2] flex items-center justify-center cursor-pointer"
                                    aria-label="Ko'paytirish"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                      method: "PATCH",
                                      body: JSON.stringify({ isActive: !p.isActive }),
                                    });
                                    await refreshWorkspace(true);
                                  }}
                                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                                    p.isActive
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-[#FAF8F5] text-[#8A6D5B] border-[#E6DFD6]"
                                  }`}
                                >
                                  {p.isActive ? "Sotuvda" : "Yashirin"}
                                </button>
                              </td>
                              <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                                {confirmDeleteId === p.id ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                            method: "DELETE",
                                          });
                                          setConfirmDeleteId(null);
                                          showToast("Mahsulot o'chirildi");
                                          await refreshWorkspace(true);
                                        } catch (err: any) {
                                          showToast(err.message);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold cursor-pointer"
                                    >
                                      Tasdiqlash
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 rounded-md bg-[#FAF8F5] border border-[#E6DFD6] text-[#5D473A] font-semibold cursor-pointer"
                                    >
                                      Yo&apos;q
                                    </button>
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditProductModal(p)}
                                      className="p-1.5 rounded-lg border border-[#E6DFD6] text-[#5D473A] hover:bg-[#FAF6F0] cursor-pointer"
                                      aria-label="Tahrirlash"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(p.id)}
                                      className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>O&apos;chirish</span>
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      className="bg-white border border-[#E6DFD6] rounded-xl overflow-hidden flex flex-col justify-between text-xs"
                    >
                      <div>
                        <div className="h-40 bg-[#F4ECE2] relative">
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-bold text-[#23140B]">{p.name}</h3>
                            <span className="font-mono font-bold text-[#4B2510] tabular-nums shrink-0">
                              {Number(p.price).toLocaleString()} so&apos;m
                            </span>
                          </div>
                          <p className="text-[#6E5647]">
                            {p.category} · {p.weight} · {p.prepTime}
                          </p>
                        </div>
                      </div>
                      <div className="p-4 pt-2 border-t border-[#F0EAE2] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQuickStock(p, -1)}
                            className="w-7 h-7 rounded-md border border-[#E6DFD6] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono font-bold tabular-nums px-1">{p.stock} ta</span>
                          <button
                            type="button"
                            onClick={() => updateQuickStock(p, 1)}
                            className="w-7 h-7 rounded-md border border-[#E6DFD6] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditProductModal(p)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#E6DFD6] hover:bg-[#FAF6F0] font-semibold cursor-pointer"
                          >
                            Tahrirlash
                          </button>
                          {confirmDeleteId === p.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                  method: "DELETE",
                                });
                                setConfirmDeleteId(null);
                                showToast("Mahsulot o'chirildi");
                                await refreshWorkspace(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                            >
                              Tasdiq
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              aria-label="O'chirish"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. AI CAKE QUOTES (ARIZALAR) */}
          {section === "quotes" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-3 flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  {
                    id: "pending_quote",
                    label: `Kutilmoqda (${quotes.filter((q) => q.quoteStatus === "pending_quote").length})`,
                  },
                  {
                    id: "quoted",
                    label: `Narx berilgan (${quotes.filter((q) => q.quoteStatus === "quoted").length})`,
                  },
                  {
                    id: "rejected",
                    label: `Rad etilgan (${quotes.filter((q) => q.quoteStatus === "rejected").length})`,
                  },
                  { id: "all", label: `Barchasi (${quotes.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setQuoteFilter(tab.id as any)}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      quoteFilter === tab.id
                        ? "bg-[#4B2510] text-white"
                        : "text-[#5D473A] hover:bg-[#FAF6F0]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredQuotes.length === 0 ? (
                  <div className="col-span-full bg-white border border-[#E6DFD6] rounded-xl p-10 text-center text-xs text-[#8A6D5B]">
                    Tanlangan bo&apos;limda AI tort arizalari yo&apos;q.
                  </div>
                ) : (
                  filteredQuotes.map((q) => {
                    const minEst = Number(q.estimatedMinPrice || 180000);
                    const maxEst = Number(q.estimatedMaxPrice || 260000);
                    const defaultMid = Math.round(((minEst + maxEst) / 2) / 1000) * 1000;
                    return (
                      <div
                        key={q.id}
                        className="bg-white border border-[#E6DFD6] rounded-xl overflow-hidden flex flex-col justify-between text-xs"
                      >
                        <div>
                          <div className="h-44 bg-[#F4ECE2] relative">
                            {q.imageUrl ? (
                              <img
                                src={q.imageUrl}
                                alt={q.flavor}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#8A6D5B]">
                                Rasm yo&apos;q
                              </div>
                            )}
                            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#23140B]/85 text-white text-[10px] font-bold">
                              #{q.id} · {q.quoteStatus}
                            </span>
                          </div>
                          <div className="p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-[#23140B]">
                                {q.flavor} · {q.size}
                              </h3>
                              <span className="font-mono text-[#4B2510] font-semibold tabular-nums">
                                ~{minEst.toLocaleString()}–{maxEst.toLocaleString()}
                              </span>
                            </div>
                            <p className="text-[#6E5647]">
                              {q.topping} · {q.occasion}
                            </p>
                            {q.prompt && <p className="text-[#3B1B0B]">{q.prompt}</p>}
                            {toSafeHref(q.referenceImageUrl) && (
                              <div className="p-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg flex items-center gap-2.5">
                                <img
                                  src={toSafeHref(q.referenceImageUrl)!}
                                  alt="Mijoz namunasi"
                                  referrerPolicy="no-referrer"
                                  className="w-11 h-11 rounded-md object-cover border border-[#E6DFD6] shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-semibold text-[#23140B]">
                                    Mijoz yuklagan namuna
                                  </div>
                                  <a
                                    href={toSafeHref(q.referenceImageUrl)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B2510] hover:underline"
                                  >
                                    <span>To&apos;liq ochish</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              </div>
                            )}
                            <div className="text-[11px] text-[#8A6D5B]">
                              Mijoz: {q.creatorName} {q.creatorPhone ? `(${q.creatorPhone})` : ""}
                            </div>
                          </div>
                        </div>

                        <div className="p-4 pt-2 border-t border-[#F0EAE2] space-y-2.5">
                          {q.quoteStatus === "quoted" && q.ownerQuotedPrice ? (
                            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg font-semibold text-emerald-800 flex items-center justify-between">
                              <span>Tasdiqlangan narx:</span>
                              <span className="font-mono tabular-nums">
                                {Number(q.ownerQuotedPrice).toLocaleString()} so&apos;m
                              </span>
                            </div>
                          ) : q.quoteStatus === "rejected" ? (
                            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-semibold">
                              Rad etilgan
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap gap-1.5">
                                {[
                                  { label: "Pastki", val: minEst },
                                  { label: "O'rtacha", val: defaultMid },
                                  { label: "Yuqori", val: maxEst },
                                ].map((preset) => (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() =>
                                      setQuotePrices((prev) => ({ ...prev, [q.id]: String(preset.val) }))
                                    }
                                    className="px-2 py-1 rounded border border-[#E6DFD6] bg-[#FAF8F5] hover:bg-[#F4ECE2] text-[10.5px] font-semibold tabular-nums cursor-pointer"
                                  >
                                    {preset.label}: {preset.val.toLocaleString()}
                                  </button>
                                ))}
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="number"
                                  value={quotePrices[q.id] ?? String(defaultMid)}
                                  onChange={(e) =>
                                    setQuotePrices((prev) => ({ ...prev, [q.id]: e.target.value }))
                                  }
                                  placeholder="Narx (so'm)"
                                  className="px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono font-bold"
                                />
                                <input
                                  type="text"
                                  value={quotePreps[q.id] ?? "3–4 soat"}
                                  onChange={(e) =>
                                    setQuotePreps((prev) => ({ ...prev, [q.id]: e.target.value }))
                                  }
                                  placeholder="Tayyorlash vaqti"
                                  className="px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                                />
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {["3 soat", "4–6 soat", "1 kun", "2 kun"].map((t) => (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => setQuotePreps((prev) => ({ ...prev, [q.id]: t }))}
                                    className="px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#E6DFD6] text-[10px] font-medium cursor-pointer"
                                  >
                                    {t}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="text"
                                value={quoteNotes[q.id] ?? ""}
                                onChange={(e) =>
                                  setQuoteNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                                placeholder="Mijozga izoh..."
                                className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await partnerFetch(`/api/partner/portal/quotes/${q.id}/quote`, {
                                        method: "POST",
                                        body: JSON.stringify({
                                          action: "quote",
                                          quotedPrice: Number(quotePrices[q.id] ?? defaultMid),
                                          ownerPrepTime: quotePreps[q.id] ?? "3–4 soat",
                                          ownerNote: quoteNotes[q.id] || undefined,
                                        }),
                                      });
                                      showToast("Narx belgilandi va mijozga xabar yuborildi!");
                                      await refreshWorkspace(true);
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="flex-1 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
                                >
                                  Narxni Tasdiqlash
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await partnerFetch(`/api/partner/portal/quotes/${q.id}/quote`, {
                                        method: "POST",
                                        body: JSON.stringify({
                                          action: "reject",
                                          ownerNote: quoteNotes[q.id] || undefined,
                                        }),
                                      });
                                      showToast("Ariza rad etildi");
                                      await refreshWorkspace(true);
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="px-3 py-2 bg-rose-50 text-rose-700 font-semibold rounded-lg cursor-pointer"
                                >
                                  Rad
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* 4. ORDERS (ZAKAZLAR) */}
          {section === "orders" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                  {[
                    { id: "all", label: `Barchasi (${orders.length})` },
                    {
                      id: "active",
                      label: `Faol (${orders.filter((o) => !["completed", "cancelled"].includes(o.status)).length})`,
                    },
                    {
                      id: "pickup",
                      label: `Olib ketish (${orders.filter((o) => o.deliverySpeed === "pickup").length})`,
                    },
                    {
                      id: "scheduled",
                      label: `Vaqtli (${orders.filter((o) => o.deliverySpeed === "scheduled").length})`,
                    },
                    {
                      id: "completed",
                      label: `Yetkazildi (${orders.filter((o) => o.status === "completed").length})`,
                    },
                    {
                      id: "cancelled",
                      label: `Bekor (${orders.filter((o) => o.status === "cancelled").length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOrderFilter(tab.id as any)}
                      className={`px-3 py-1.5 font-semibold rounded-md cursor-pointer ${
                        orderFilter === tab.id
                          ? "bg-white text-[#4B2510] shadow-xs"
                          : "text-[#6E5647] hover:text-[#23140B]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Buyurtma #, mijoz, telefon..."
                    className="w-full pl-8 pr-3 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>
              </div>

              <div className="bg-white border border-[#E6DFD6] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF8F5] border-b border-[#E6DFD6] text-[#6E5647] font-semibold">
                      <tr>
                        <th className="px-4 py-3">Zakaz</th>
                        <th className="px-4 py-3">Mijoz &amp; Yetkazish</th>
                        <th className="px-4 py-3">Tarkibi</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Summa</th>
                        <th className="px-4 py-3 text-right">Boshqarish</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE2]">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-[#8A6D5B]">
                            Mos buyurtmalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => {
                          const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                          return (
                            <tr key={ord.id} className="hover:bg-[#FAF8F5]">
                              <td className="px-4 py-3">
                                <div className="font-mono font-bold text-[#23140B]">
                                  {ord.orderNumber}
                                </div>
                                <div className="text-[11px] text-[#8A6D5B] tabular-nums">
                                  {new Date(ord.createdAt).toLocaleString("uz-UZ")}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-[#23140B]">{ord.customerName}</div>
                                <div className="text-[11px] text-[#6E5647] truncate max-w-[220px]">
                                  {ord.customerPhone || ord.deliveryAddress}
                                </div>
                                {ord.deliverySpeed === "pickup" && (
                                  <div className="text-[10.5px] font-semibold text-emerald-700 mt-0.5">
                                    O&apos;zim olib ketaman
                                    {Number(ord.pickupBonusAwarded || 0) > 0
                                      ? ` (+${Number(ord.pickupBonusAwarded).toLocaleString()} sovg'a)`
                                      : ""}
                                  </div>
                                )}
                                {ord.scheduledDeliveryAt && (
                                  <div className="text-[10.5px] font-semibold text-amber-800 mt-0.5 tabular-nums">
                                    Vaqt: {ord.scheduledDeliveryAt}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 max-w-[220px]">
                                <div className="truncate text-[#3B1B0B]">
                                  {(ord.itemsJson || [])
                                    .map((i: any) => `${i.name} ×${i.quantity}`)
                                    .join(", ")}
                                </div>
                                {ord.courierName && (
                                  <div className="text-[10.5px] text-[#8A6D5B] mt-0.5">
                                    Kuryer: {ord.courierName}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${st.colorClass}`}
                                >
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-[#23140B] tabular-nums">
                                {Number(ord.totalAmount).toLocaleString()} so&apos;m
                              </td>
                              <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => copyCourierDispatch(ord)}
                                  title="Kuryer uchun nusxalash"
                                  className="p-1.5 rounded-lg border border-[#E6DFD6] text-[#5D473A] hover:bg-[#F4ECE2] cursor-pointer inline-flex items-center"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedOrder(ord);
                                    setOrderCourierInput(ord.courierName || "");
                                    setOrderStatusInput(ord.status || "pending");
                                  }}
                                  className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F4ECE2] border border-[#E6DFD6] rounded-lg text-xs font-semibold text-[#3B1B0B] cursor-pointer"
                                >
                                  Batafsil
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 5. SYSTEMS, PICKUP POINT & ADMIN DELIVERY STANDARD (TIZIMLAR) */}
          {section === "systems" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await partnerFetch("/api/partner/portal/systems", {
                      method: "PATCH",
                      body: JSON.stringify({
                        workingHours: systemsForm.workingHours,
                        isAcceptingOrders: systemsForm.isAcceptingOrders,
                        minOrderAmount: Number(systemsForm.minOrderAmount || 0),
                        prepCapacity: Number(systemsForm.prepCapacity || 15),
                        phone: systemsForm.phone,
                        address: systemsForm.address,
                        pickupAddressNote: systemsForm.pickupAddressNote,
                        selfDeliveryEnabled: systemsForm.selfDeliveryEnabled,
                        customDeliveryHoursMin: Number(systemsForm.customDeliveryHoursMin || 3),
                        specialties: systemsForm.specialtiesText
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }),
                    });
                    showToast("Tizim va yetkazish sozlamalari saqlandi!");
                    await refreshWorkspace(true);
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
                className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4"
              >
                <h2 className="text-sm font-bold text-[#23140B]">
                  Do&apos;kon Ish Rejimi, Olib Ketish va Yetkazish
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer">
                    <div>
                      <div className="font-bold text-[#23140B]">Zakazlarni qabul qilish</div>
                      <div className="text-[11px] text-[#6E5647]">
                        Yopilganda zakaz to&apos;xtatiladi
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={systemsForm.isAcceptingOrders}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, isAcceptingOrders: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#4B2510]"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer">
                    <div>
                      <div className="font-bold text-[#23140B]">O&apos;zimiz yetkazib beramiz</div>
                      <div className="text-[11px] text-[#6E5647]">
                        Vaqtli yetkazish xizmati yoqilgan
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={systemsForm.selfDeliveryEnabled}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, selfDeliveryEnabled: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#4B2510]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Ish vaqti</label>
                    <input
                      value={systemsForm.workingHours}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, workingHours: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Minimal buyurtma (so&apos;m)
                    </label>
                    <input
                      type="number"
                      value={systemsForm.minOrderAmount}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, minOrderAmount: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Kunlik quvvat
                    </label>
                    <input
                      type="number"
                      value={systemsForm.prepCapacity}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, prepCapacity: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Min tayyorlash (soat)
                    </label>
                    <input
                      type="number"
                      min={adminStandard.selfDeliveryMinHours}
                      max={Math.max(24, adminStandard.selfDeliveryMaxDays * 24)}
                      value={systemsForm.customDeliveryHoursMin}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, customDeliveryHoursMin: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Aloqa telefoni</label>
                    <input
                      value={systemsForm.phone}
                      onChange={(e) => setSystemsForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1">
                    O&apos;zim olib ketaman punkti / Mo&apos;ljal
                  </label>
                  <input
                    value={systemsForm.pickupAddressNote}
                    onChange={(e) =>
                      setSystemsForm((p) => ({ ...p, pickupAddressNote: e.target.value }))
                    }
                    placeholder="Masalan: Chilonzor metro yonida, 1-qavat qandolatxona"
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1">
                    Ixtisoslik teglari (AI moslash uchun)
                  </label>
                  <input
                    value={systemsForm.specialtiesText}
                    onChange={(e) =>
                      setSystemsForm((p) => ({ ...p, specialtiesText: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer"
                >
                  Sozlamalarni Saqlash
                </button>
              </form>

              <div className="space-y-6">
                {/* Admin Delivery Standard Card */}
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#4B2510]" />
                    <h2 className="text-sm font-bold text-[#23140B]">
                      Yetkazish va Olib Ketish Standarti (Admin tomonidan belgilangan)
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3 tabular-nums">
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                      <div className="text-[11px] text-[#8A6D5B]">Tayyor tort / Maxsus AI tort</div>
                      <div className="font-bold text-[#23140B] mt-0.5">
                        {adminStandard.readyCakeMinMinutes ?? 45} daqiqa / {adminStandard.selfDeliveryMinHours}–{adminStandard.selfDeliveryStandardHoursMax} soat
                      </div>
                    </div>
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                      <div className="text-[11px] text-[#8A6D5B]">Oldindan zakaz (max)</div>
                      <div className="font-bold text-[#23140B] mt-0.5">
                        {adminStandard.selfDeliveryMaxDays} kungacha
                      </div>
                    </div>
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                      <div className="text-[11px] text-[#8A6D5B]">Vaqtli yetkazish tarifi</div>
                      <div className="font-bold text-[#23140B] mt-0.5">
                        {adminStandard.scheduledDeliveryFee.toLocaleString()} so&apos;m
                      </div>
                    </div>
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <div className="text-[11px] text-emerald-700">Mijozga olib ketish bonusi</div>
                      <div className="font-bold text-emerald-900 mt-0.5">
                        +{adminStandard.pickupBonusAmount.toLocaleString()} so&apos;m sovg&apos;a
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#6E5647]">
                    Faol vaqt oraliqlari:{" "}
                    <span className="font-semibold text-[#23140B] tabular-nums">
                      {adminStandard.selfDeliveryTimeSlots.join(" · ")}
                    </span>
                  </div>
                </div>

                {/* Session & Portal Link Card */}
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4">
                  <h2 className="text-sm font-bold text-[#23140B]">
                    Kabinet Havolasi va Cookie Sessiyasi
                  </h2>
                  <div className="space-y-2.5 text-[#5D473A]">
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#8A6D5B]">Shaxsiy kabinet havolasi</div>
                        <div className="font-mono font-semibold text-[#23140B] truncate">
                          {portalUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(portalUrl);
                          showToast("Kabinet havolasi nusxalandi!");
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Nusxa</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                        <div className="text-[11px] text-[#8A6D5B]">Hamkor Login</div>
                        <div className="font-mono font-bold text-[#23140B] mt-0.5">
                          {restaurant.loginUsername || "-"}
                        </div>
                      </div>
                      <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                        <div className="text-[11px] text-[#8A6D5B]">Oxirgi kirish vaqti</div>
                        <div className="font-mono text-[#23140B] mt-0.5 tabular-nums">
                          {restaurant.lastLoginAt
                            ? new Date(restaurant.lastLoginAt).toLocaleString("uz-UZ")
                            : "Hozir"}
                        </div>
                      </div>
                    </div>
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>
                        Kirish sessiyasi xavfsiz HttpOnly cookie orqali himoyalangan (14 kun saqlanadi).
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ORDER DETAIL DRAWER / MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-[#23140B]/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E6DFD6] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-start justify-between border-b border-[#F0EAE2] pb-3 gap-3">
              <div>
                <h3 className="text-base font-bold text-[#23140B] font-mono">
                  {selectedOrder.orderNumber}
                </h3>
                <p className="text-[#6E5647] mt-0.5">
                  {selectedOrder.customerName} ·{" "}
                  {selectedOrder.customerPhone && toSafeTelHref(selectedOrder.customerPhone) ? (
                    <a
                      href={toSafeTelHref(selectedOrder.customerPhone)!}
                      className="text-[#4B2510] font-semibold underline"
                    >
                      {selectedOrder.customerPhone}
                    </a>
                  ) : (
                    selectedOrder.customerPhone || "Telefon kiritilmagan"
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyCourierDispatch(selectedOrder)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Kuryer matni</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] text-[#6E5647] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-[#FAF8F5] border border-[#E6DFD6] rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-[#3B1B0B]">
                <span className="font-semibold flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5" />
                  {DELIVERY_SPEED_LABELS[selectedOrder.deliverySpeed] || "Standart yetkazish"}
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {selectedOrder.paymentMethod || "Payme"}
                </span>
              </div>
              {selectedOrder.scheduledDeliveryAt && (
                <div className="flex items-center gap-1.5 text-amber-800 font-semibold tabular-nums">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>Belgilangan vaqt: {selectedOrder.scheduledDeliveryAt}</span>
                </div>
              )}
              {Number(selectedOrder.pickupBonusAwarded || 0) > 0 && (
                <div className="flex items-center gap-1.5 text-emerald-700 font-semibold tabular-nums">
                  <Gift className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Mijozga &quot;O&apos;zim olib ketaman&quot; bonusi berildi: +
                    {Number(selectedOrder.pickupBonusAwarded).toLocaleString()} so&apos;m
                  </span>
                </div>
              )}
              <div className="flex items-start gap-1.5 text-[#5D473A]">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{selectedOrder.deliveryAddress}</span>
              </div>
              {selectedOrder.customerNote && (
                <div className="text-[#3B1B0B] bg-white border border-[#E6DFD6] rounded-lg px-2.5 py-1.5">
                  <span className="font-semibold">Mijoz izohi:</span> {selectedOrder.customerNote}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[#3B1B0B]">Buyurtma tarkibi:</p>
              <div className="bg-[#FAF8F5] border border-[#E6DFD6] rounded-xl p-3 space-y-1.5">
                {(selectedOrder.itemsJson || []).map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {it.name} × {it.quantity}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {(Number(it.unitPrice) * Number(it.quantity)).toLocaleString()} so&apos;m
                    </span>
                  </div>
                ))}
                <div className="border-t border-[#E6DFD6] pt-2 flex justify-between font-bold text-[#23140B] text-sm">
                  <span>Jami</span>
                  <span className="font-mono tabular-nums">
                    {Number(selectedOrder.totalAmount).toLocaleString()} so&apos;m
                  </span>
                </div>
              </div>
            </div>

            {Array.isArray(selectedOrder.attachmentsJson) &&
              selectedOrder.attachmentsJson.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-[#3B1B0B]">
                    Mijoz biriktirgan fayllar ({selectedOrder.attachmentsJson.length}):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedOrder.attachmentsJson.map((att: any, idx: number) => {
                      const safeUrl =
                        typeof att?.url === "string" &&
                        (att.url.startsWith("https://") || att.url.startsWith("http://"))
                          ? att.url
                          : "";
                      const isPdf =
                        att?.mimeType === "application/pdf" ||
                        safeUrl.toLowerCase().endsWith(".pdf");
                      return (
                        <div
                          key={`${att?.url || idx}-${idx}`}
                          className="p-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-xl flex items-center gap-2.5"
                        >
                          {isPdf || !safeUrl ? (
                            <div className="w-11 h-11 rounded-lg bg-[#EFE4D6] text-[#4B2510] flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                          ) : (
                            <img
                              src={safeUrl}
                              alt={att?.fileName || "Biriktirilgan rasm"}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[#23140B] truncate">
                              {att?.fileName || `Fayl #${idx + 1}`}
                            </div>
                            <div className="text-[10px] text-[#8A6D5B]">
                              {att?.source === "ai_cake"
                                ? "AI tort dizayni"
                                : "Mijoz fayli"}
                            </div>
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B2510] hover:underline mt-0.5"
                              >
                                <span>{isPdf ? "PDF ochish" : "To'liq ko'rish"}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Holatni o&apos;zgartirish</label>
                <select
                  value={orderStatusInput}
                  onChange={(e) => setOrderStatusInput(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-medium"
                >
                  {Object.entries(ORDER_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Kuryer ismi / telefoni</label>
                <input
                  value={orderCourierInput}
                  onChange={(e) => setOrderCourierInput(e.target.value)}
                  placeholder="Masalan: Jasur (+99890...)"
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {selectedOrder.customerPhone && toSafeTelHref(selectedOrder.customerPhone) && (
                <a
                  href={toSafeTelHref(selectedOrder.customerPhone)!}
                  className="px-3 py-2 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] text-[#3B1B0B] font-semibold inline-flex items-center gap-1.5 mr-auto"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Qo&apos;ng&apos;iroq</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 font-semibold text-[#5D473A] bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer"
              >
                Yopish
              </button>
              <button
                type="button"
                disabled={savingOrderModal}
                onClick={async () => {
                  setSavingOrderModal(true);
                  try {
                    await partnerFetch(`/api/partner/portal/orders/${selectedOrder.id}/status`, {
                      method: "PATCH",
                      body: JSON.stringify({
                        status: orderStatusInput,
                        courierName: orderCourierInput.trim() || undefined,
                      }),
                    });
                    showToast("Buyurtma ma'lumoti yangilandi!");
                    setSelectedOrder(null);
                    await refreshWorkspace(true);
                  } catch (err: any) {
                    showToast(err.message);
                  } finally {
                    setSavingOrderModal(false);
                  }
                }}
                className="px-4 py-2 font-semibold text-white bg-[#4B2510] hover:bg-[#3B1B0B] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingOrderModal ? "Saqlanmoqda..." : "Saqlash"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT PRODUCT MODAL */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-[#23140B]/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const payload = {
                  name: prodForm.name,
                  category: prodForm.category,
                  price: Number(prodForm.price),
                  weight: prodForm.weight,
                  prepTime: prodForm.prepTime,
                  stock: Number(prodForm.stock),
                  imageUrl: prodForm.imageUrl,
                  description: prodForm.description,
                  tags: prodForm.tagsText
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                  isSpecialOffer: prodForm.isSpecialOffer,
                  isActive: prodForm.isActive,
                };
                if (editingProduct) {
                  await partnerFetch(`/api/partner/portal/products/${editingProduct.id}`, {
                    method: "PATCH",
                    body: JSON.stringify(payload),
                  });
                  showToast("Mahsulot yangilandi!");
                } else {
                  await partnerFetch("/api/partner/portal/products", {
                    method: "POST",
                    body: JSON.stringify(payload),
                  });
                  showToast("Yangi mahsulot katalogga joylandi!");
                }
                setShowProductModal(false);
                await refreshWorkspace(true);
              } catch (err: any) {
                showToast(err.message);
              }
            }}
            className="bg-white border border-[#E6DFD6] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#F0EAE2] pb-3">
              <h3 className="text-base font-bold text-[#23140B]">
                {editingProduct ? "Mahsulotni Tahrirlash" : "Yangi Mahsulot Joylash"}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="p-1.5 rounded-lg bg-[#FAF8F5] text-[#6E5647] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Nomi</label>
                <input
                  required
                  value={prodForm.name}
                  onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Masalan: Pistali Medovik"
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Kategoriya</label>
                <select
                  value={prodForm.category}
                  onChange={(e) => setProdForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                >
                  {(categories.length
                    ? categories.map((c) => c.name)
                    : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"]
                  ).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Narx (so&apos;m)</label>
                <input
                  required
                  type="number"
                  value={prodForm.price}
                  onChange={(e) => setProdForm((p) => ({ ...p, price: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Og&apos;irligi</label>
                <input
                  value={prodForm.weight}
                  onChange={(e) => setProdForm((p) => ({ ...p, weight: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Tayyorlash</label>
                <input
                  value={prodForm.prepTime}
                  onChange={(e) => setProdForm((p) => ({ ...p, prepTime: e.target.value }))}
                  placeholder="45 daqiqa"
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Ombor</label>
                <input
                  type="number"
                  value={prodForm.stock}
                  onChange={(e) => setProdForm((p) => ({ ...p, stock: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#3B1B0B] mb-1">Mahsulot Rasmi</label>
              <div className="flex items-center gap-2">
                {prodForm.imageUrl && (
                  <img
                    src={prodForm.imageUrl}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                  />
                )}
                <input
                  value={prodForm.imageUrl}
                  onChange={(e) => setProdForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  className="flex-1 px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                />
                <button
                  type="button"
                  disabled={isUploadingImage}
                  onClick={() => productFileRef.current?.click()}
                  className="px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isUploadingImage ? "..." : "Yuklash"}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#3B1B0B] mb-1">Teglar (vergul bilan)</label>
              <input
                value={prodForm.tagsText}
                onChange={(e) => setProdForm((p) => ({ ...p, tagsText: e.target.value }))}
                placeholder="Halol, Yangi pishirilgan"
                className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#3B1B0B] mb-1">Tavsif</label>
              <textarea
                rows={2}
                value={prodForm.description}
                onChange={(e) => setProdForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
              />
            </div>

            <div className="flex items-center gap-5">
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={prodForm.isActive}
                  onChange={(e) => setProdForm((p) => ({ ...p, isActive: e.target.checked }))}
                  className="accent-[#4B2510]"
                />
                <span>Katalogda faol</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={prodForm.isSpecialOffer}
                  onChange={(e) =>
                    setProdForm((p) => ({ ...p, isSpecialOffer: e.target.checked }))
                  }
                  className="accent-[#4B2510]"
                />
                <span>Maxsus taklif</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="px-4 py-2 font-semibold text-[#5D473A] bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 font-semibold text-white bg-[#4B2510] hover:bg-[#3B1B0B] rounded-lg cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
