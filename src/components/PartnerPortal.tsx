import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  X,
} from "lucide-react";

type PartnerSection = "overview" | "products" | "quotes" | "orders" | "systems";

interface PartnerPortalProps {
  slug: string;
  onExitPortal: () => void;
}

const SECTION_TITLES: Record<PartnerSection, string> = {
  overview: "Brend & Statistika",
  products: "Mahsulotlar va Kategoriyalar",
  quotes: "AI Tort Arizalari",
  orders: "Buyurtmalar (Zakazlar)",
  systems: "Tizimlar va Ish Rejimi",
};

const ORDER_STATUS_META: Record<string, { label: string; colorClass: string }> = {
  pending: { label: "Kutilmoqda", colorClass: "text-amber-700 bg-amber-50 border-amber-200" },
  preparing: { label: "Tayyorlanmoqda", colorClass: "text-blue-700 bg-blue-50 border-blue-200" },
  delivering: { label: "Yo'lda", colorClass: "text-indigo-700 bg-indigo-50 border-indigo-200" },
  completed: { label: "Yetkazildi", colorClass: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  cancelled: { label: "Bekor qilindi", colorClass: "text-rose-700 bg-rose-50 border-rose-200" },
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

  // Brand & Logo Application form
  const [brandForm, setBrandForm] = useState({
    brandName: "",
    logoUrl: "",
    description: "",
    phone: "",
    address: "",
  });
  const [isSubmittingBrand, setIsSubmittingBrand] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Products & Categories state
  const [productSearch, setProductSearch] = useState("");
  const [productCatFilter, setProductCatFilter] = useState("Barchasi");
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
    isSpecialOffer: false,
    isActive: true,
  });

  // AI Cake Quote Inputs
  const [quotePrices, setQuotePrices] = useState<Record<number, string>>({});
  const [quotePreps, setQuotePreps] = useState<Record<number, string>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<number, string>>({});

  // Orders Filter
  const [orderFilter, setOrderFilter] = useState<"all" | "active" | "completed" | "cancelled">("all");

  // Systems Settings Form
  const [systemsForm, setSystemsForm] = useState({
    workingHours: "09:00 – 22:00",
    isAcceptingOrders: true,
    minOrderAmount: "50000",
    prepCapacity: "15",
    phone: "",
    address: "",
    specialtiesText: "",
  });

  const logoFileRef = useRef<HTMLInputElement | null>(null);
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
        specialtiesText: Array.isArray(data.restaurant.specialties)
          ? data.restaurant.specialties.join(", ")
          : "",
      });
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
        // Logged into a different restaurant cookie; load public login for requested slug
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
      showToast("Hamkor kabinetiga xush kelibsiz!");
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

  const uploadImage = async (file: File, purpose: "logo" | "product"): Promise<string | null> => {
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
      showToast(res.storedInBlob ? "Rasm Vercel Blob'ga yuklandi!" : "Rasm yuklandi!");
      return res.url;
    } catch (err: any) {
      showToast(err.message || "Rasmni yuklab bo'lmadi");
      return null;
    } finally {
      setIsUploadingImage(false);
    }
  };

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesCat = productCatFilter === "Barchasi" || p.category === productCatFilter;
      const q = productSearch.toLowerCase().trim();
      const matchesSearch = !q || String(p.name || "").toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [products, productCatFilter, productSearch]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderFilter === "active") return !["completed", "cancelled"].includes(o.status);
      if (orderFilter === "completed") return o.status === "completed";
      if (orderFilter === "cancelled") return o.status === "cancelled";
      return true;
    });
  }, [orders, orderFilter]);

  // Loading state
  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 flex items-center gap-3 text-sm text-slate-600">
          <RefreshCw className="w-4 h-4 animate-spin text-[#5B2E10]" />
          <span>Restoran kabineti yuklanmoqda...</span>
        </div>
      </div>
    );
  }

  // Slug not found state
  if (notFoundError) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 mx-auto flex items-center justify-center text-[#5B2E10]">
            <Store className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900">Sahifa topilmadi</h1>
            <p className="text-xs text-slate-500">{notFoundError}</p>
          </div>
          <button
            type="button"
            onClick={onExitPortal}
            className="w-full py-2.5 bg-[#5B2E10] text-white text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center justify-center gap-2"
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
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center items-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {publicInfo?.logoUrl ? (
                <img
                  src={publicInfo.logoUrl}
                  alt={publicInfo.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#5B2E10] text-white flex items-center justify-center font-bold shrink-0">
                  {String(publicInfo?.name || slug).slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-lg font-bold text-slate-900 truncate">
                    {publicInfo?.name || slug}
                  </h1>
                  {publicInfo?.isVerified && (
                    <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-slate-500 font-mono truncate">/{slug}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExitPortal}
              className="text-xs text-slate-500 hover:text-slate-900 font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Do&apos;kon</span>
            </button>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-1">
            <h2 className="text-sm font-bold text-slate-900">Restoran Hamkor Kabinetiga Kirish</h2>
            <p className="text-xs text-slate-500">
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
              <label className="block font-semibold text-slate-700 mb-1.5">Hamkor Login</label>
              <input
                required
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder="Masalan: zira_admin"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5B2E10] font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">Parol</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5B2E10]"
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
              className="w-full py-2.5 bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold rounded-lg transition cursor-pointer disabled:opacity-50"
            >
              {isLoggingIn ? "Tekshirilmoqda..." : "Kabinetni Ochish"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-full overflow-hidden bg-[#F8FAFC] text-slate-900 flex">
      {toast && (
        <div className="fixed top-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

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
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar (260px) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {restaurant.logoUrl ? (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-[#5B2E10] text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {String(restaurant.name || "R").slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-bold text-sm text-slate-900 truncate">
                    {restaurant.name}
                  </span>
                  {restaurant.isVerified && (
                    <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-400 truncate">/{restaurant.slug}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 text-slate-500"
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
                      ? "bg-[#5B2E10] text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                        active ? "bg-amber-300 text-[#5B2E10]" : "bg-slate-100 text-slate-700"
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

        <div className="p-4 border-t border-slate-200 space-y-2">
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between">
            <span className="font-semibold text-slate-700 truncate">
              {restaurant.isVerified ? "Tasdiqlangan ✓" : "Hamkor Kabinet"}
            </span>
            <span
              className={`font-semibold ${
                restaurant.isAcceptingOrders ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {restaurant.isAcceptingOrders ? "Ochiq" : "Yopiq"}
            </span>
          </div>
          <button
            type="button"
            onClick={onExitPortal}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>SweetMarket Do&apos;koniga O&apos;tish</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full px-3 py-2 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Chiqish</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header className="h-16 shrink-0 bg-white border-b border-slate-200 px-5 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menyu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 font-medium hidden sm:inline">
                {restaurant.name}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-bold text-slate-900 truncate">{SECTION_TITLES[section]}</h1>
              {restaurant.isVerified && (
                <span className="hidden md:inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                  <BadgeCheck className="w-4 h-4" />
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => refreshWorkspace(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Yangilash</span>
            </button>
            <button
              type="button"
              onClick={() => {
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
                  isSpecialOffer: false,
                  isActive: true,
                });
                setShowProductModal(true);
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Mahsulot Qo&apos;shish</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6">
          {/* 1. OVERVIEW & BRAND / LOGO APPLICATION */}
          {section === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: "Jami Savdo",
                    val: `${Number(stats.totalRevenue || 0).toLocaleString()} so'm`,
                    sub: `${stats.totalOrders || 0} ta buyurtma`,
                  },
                  {
                    label: "Faol Zakazlar",
                    val: String(stats.activeOrders || 0),
                    sub: "Tayyorlash & yetkazishda",
                  },
                  {
                    label: "AI Tort Arizalari",
                    val: String(stats.pendingQuotes || 0),
                    sub: `Jami ${quotes.length} ta ariza`,
                  },
                  {
                    label: "Joylangan Mahsulotlar",
                    val: String(stats.totalProducts || 0),
                    sub: `${stats.activeProducts || 0} tasi sotuvda faol`,
                  },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-medium text-slate-500">{k.label}</p>
                    <p className="text-lg font-bold text-slate-900 mt-1.5 tabular-nums truncate">
                      {k.val}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">{k.sub}</p>
                  </div>
                ))}
              </div>

              {/* Brand & Logo Verification Application */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        Restoran Brendi va Logotipi (Tasdiqlash Arizasi)
                      </h2>
                      {restaurant.isVerified && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                          <BadgeCheck className="w-4 h-4" />
                          <span>Tasdiqlangan ✓</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Brend nomi va logotipingizni yuboring — administrator tasdiqlashi bilan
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
                          : "bg-slate-50 text-slate-600 border-slate-200"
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
                      <div className="text-[11px] text-slate-500">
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
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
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
                      showToast("Brend va logotip arizasi Admin panelga yuborildi!");
                      await refreshWorkspace(true);
                    } catch (err: any) {
                      showToast(err.message);
                    } finally {
                      setIsSubmittingBrand(false);
                    }
                  }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs"
                >
                  <div className="lg:col-span-4 space-y-3">
                    <label className="block font-semibold text-slate-700">Restoran Logotipi</label>
                    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 flex flex-col items-center justify-center gap-3 text-center">
                      {brandForm.logoUrl ? (
                        <img
                          src={brandForm.logoUrl}
                          alt={brandForm.brandName || restaurant.name}
                          referrerPolicy="no-referrer"
                          className="w-28 h-28 rounded-2xl object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-28 h-28 rounded-2xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400">
                          <Store className="w-8 h-8" />
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={isUploadingImage}
                        onClick={() => logoFileRef.current?.click()}
                        className="w-full py-2 px-3 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{isUploadingImage ? "Yuklanmoqda..." : "Logotip Rasm Yuklash"}</span>
                      </button>
                      <input
                        type="text"
                        value={brandForm.logoUrl}
                        onChange={(e) => setBrandForm((p) => ({ ...p, logoUrl: e.target.value }))}
                        placeholder="Yoki rasm havolasi (https://...)"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-[11px]"
                      />
                    </div>
                  </div>

                  <div className="lg:col-span-8 space-y-3.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Rasmiy Brend Nomi
                      </label>
                      <input
                        required
                        value={brandForm.brandName}
                        onChange={(e) => setBrandForm((p) => ({ ...p, brandName: e.target.value }))}
                        placeholder="Masalan: Asalli Tortlar Studio"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Brend Tavsifi
                      </label>
                      <textarea
                        rows={2}
                        value={brandForm.description}
                        onChange={(e) =>
                          setBrandForm((p) => ({ ...p, description: e.target.value }))
                        }
                        placeholder="Qandolatxonangiz tarixi, tabiiy mahsulotlar va ustunliklar..."
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Telefon</label>
                        <input
                          value={brandForm.phone}
                          onChange={(e) => setBrandForm((p) => ({ ...p, phone: e.target.value }))}
                          placeholder="+998 90 123 45 67"
                          className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Manzil</label>
                        <input
                          value={brandForm.address}
                          onChange={(e) => setBrandForm((p) => ({ ...p, address: e.target.value }))}
                          placeholder="Toshkent sh., ..."
                          className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={isSubmittingBrand || isUploadingImage}
                        className="px-5 py-2.5 bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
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
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-700">Kategoriyalar:</span>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setProductCatFilter(cat.name)}
                      className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                        productCatFilter === cat.name
                          ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                          : "bg-slate-50 text-slate-700 border-slate-200"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setProductCatFilter("Barchasi")}
                    className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                      productCatFilter === "Barchasi"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    Barchasi
                  </button>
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
                    className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-slate-900 text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    + Kategoriya
                  </button>
                </form>
              </div>

              {/* Search Bar */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Mahsulot qidirish..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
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
                      isSpecialOffer: false,
                      isActive: true,
                    });
                    setShowProductModal(true);
                  }}
                  className="px-4 py-2 bg-[#5B2E10] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yangi Mahsulot Joylash</span>
                </button>
              </div>

              {/* Products Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Mahsulot</th>
                        <th className="px-4 py-3">Kategoriya</th>
                        <th className="px-4 py-3 text-right">Narx</th>
                        <th className="px-4 py-3 text-right">Ombor</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Amallar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredProducts.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                            Hali mahsulot joylanmagan. &quot;Yangi Mahsulot Joylash&quot; tugmasini bosing.
                          </td>
                        </tr>
                      ) : (
                        filteredProducts.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <img
                                  src={p.imageUrl}
                                  alt={p.name}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate max-w-[240px]">
                                    {p.name}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {p.weight} · {p.prepTime}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-700">{p.category}</td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                              {Number(p.price).toLocaleString()} so&apos;m
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                              {p.stock} ta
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
                                    : "bg-slate-100 text-slate-500 border-slate-200"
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
                                    className="px-2 py-1 rounded-md bg-slate-100 text-slate-600 font-semibold cursor-pointer"
                                  >
                                    Yo&apos;q
                                  </button>
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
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
                                        isSpecialOffer: Boolean(p.isSpecialOffer),
                                        isActive: p.isActive !== false,
                                      });
                                      setShowProductModal(true);
                                    }}
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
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
            </div>
          )}

          {/* 3. AI CAKE QUOTES (ARIZALAR) */}
          {section === "quotes" && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {quotes.length === 0 ? (
                <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
                  Hozircha sizning restoraningizga yuborilgan AI tort arizalari yo&apos;q.
                </div>
              ) : (
                quotes.map((q) => {
                  const defaultMid = Math.round(
                    ((Number(q.estimatedMinPrice || 180000) + Number(q.estimatedMaxPrice || 260000)) / 2) /
                      1000
                  ) * 1000;
                  return (
                    <div
                      key={q.id}
                      className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between text-xs"
                    >
                      <div>
                        <div className="h-44 bg-slate-100 relative">
                          {q.imageUrl ? (
                            <img
                              src={q.imageUrl}
                              alt={q.flavor}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400">
                              Rasm yo&apos;q
                            </div>
                          )}
                          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold">
                            #{q.id} · {q.quoteStatus}
                          </span>
                        </div>
                        <div className="p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-slate-900">
                              {q.flavor} · {q.size}
                            </h3>
                            <span className="font-mono text-amber-800 font-semibold tabular-nums">
                              ~{Number(q.estimatedMinPrice || 0).toLocaleString()}–
                              {Number(q.estimatedMaxPrice || 0).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-slate-500">
                            {q.topping} · {q.occasion}
                          </p>
                          {q.prompt && <p className="text-slate-600">{q.prompt}</p>}
                          <div className="text-[11px] text-slate-500">
                            Mijoz: {q.creatorName} {q.creatorPhone ? `(${q.creatorPhone})` : ""}
                          </div>
                        </div>
                      </div>

                      <div className="p-4 pt-2 border-t border-slate-100 space-y-2">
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
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                value={quotePrices[q.id] ?? String(defaultMid)}
                                onChange={(e) =>
                                  setQuotePrices((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                                placeholder="Narx (so'm)"
                                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
                              />
                              <input
                                type="text"
                                value={quotePreps[q.id] ?? "2–3 soat"}
                                onChange={(e) =>
                                  setQuotePreps((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                                placeholder="Tayyorlash vaqti"
                                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                              />
                            </div>
                            <input
                              type="text"
                              value={quoteNotes[q.id] ?? ""}
                              onChange={(e) =>
                                setQuoteNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              placeholder="Mijozga izoh..."
                              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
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
                                        ownerPrepTime: quotePreps[q.id] ?? "2–3 soat",
                                        ownerNote: quoteNotes[q.id] || undefined,
                                      }),
                                    });
                                    showToast("Narx belgilandi va mijozga xabar yuborildi!");
                                    await refreshWorkspace(true);
                                  } catch (err: any) {
                                    showToast(err.message);
                                  }
                                }}
                                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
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
          )}

          {/* 4. ORDERS (ZAKAZLAR) */}
          {section === "orders" && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {[
                    { id: "all", label: `Barchasi (${orders.length})` },
                    {
                      id: "active",
                      label: `Faol (${orders.filter((o) => !["completed", "cancelled"].includes(o.status)).length})`,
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
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Zakaz</th>
                        <th className="px-4 py-3">Mijoz</th>
                        <th className="px-4 py-3">Tarkibi</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Summa</th>
                        <th className="px-4 py-3 text-right">Boshqarish</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                            Mos buyurtmalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => {
                          const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                          return (
                            <tr key={ord.id} className="hover:bg-slate-50">
                              <td className="px-4 py-3">
                                <div className="font-mono font-bold text-slate-900">
                                  {ord.orderNumber}
                                </div>
                                <div className="text-[11px] text-slate-400 tabular-nums">
                                  {new Date(ord.createdAt).toLocaleString("uz-UZ")}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-800">{ord.customerName}</div>
                                <div className="text-[11px] text-slate-500">
                                  {ord.customerPhone || ord.deliveryAddress}
                                </div>
                              </td>
                              <td className="px-4 py-3 max-w-[240px]">
                                <div className="truncate text-slate-700">
                                  {(ord.itemsJson || [])
                                    .map((i: any) => `${i.name} ×${i.quantity}`)
                                    .join(", ")}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${st.colorClass}`}
                                >
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                                {Number(ord.totalAmount).toLocaleString()} so&apos;m
                              </td>
                              <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                                <select
                                  value={ord.status}
                                  onChange={async (e) => {
                                    try {
                                      await partnerFetch(
                                        `/api/partner/portal/orders/${ord.id}/status`,
                                        {
                                          method: "PATCH",
                                          body: JSON.stringify({ status: e.target.value }),
                                        }
                                      );
                                      showToast("Buyurtma holati yangilandi!");
                                      await refreshWorkspace(true);
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium cursor-pointer"
                                >
                                  {Object.entries(ORDER_STATUS_META).map(([k, v]) => (
                                    <option key={k} value={k}>
                                      {v.label}
                                    </option>
                                  ))}
                                </select>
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

          {/* 5. SYSTEMS & OPERATIONS (TIZIMLAR) */}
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
                        specialties: systemsForm.specialtiesText
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }),
                    });
                    showToast("Tizim sozlamalari saqlandi!");
                    await refreshWorkspace(true);
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <h2 className="text-sm font-bold text-slate-900">
                  Do&apos;kon Ish Rejimi va Buyurtma Tizimlari
                </h2>

                <label className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <div>
                    <div className="font-bold text-slate-800">Buyurtmalarni qabul qilish</div>
                    <div className="text-[11px] text-slate-500">
                      Yopilganda mijozlar vaqtincha buyurtma bera olmaydi
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={systemsForm.isAcceptingOrders}
                    onChange={(e) =>
                      setSystemsForm((p) => ({ ...p, isAcceptingOrders: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[#5B2E10]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ish vaqti</label>
                    <input
                      value={systemsForm.workingHours}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, workingHours: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Minimal buyurtma (so&apos;m)
                    </label>
                    <input
                      type="number"
                      value={systemsForm.minOrderAmount}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, minOrderAmount: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kunlik tort quvvati
                    </label>
                    <input
                      type="number"
                      value={systemsForm.prepCapacity}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, prepCapacity: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Aloqa telefoni</label>
                    <input
                      value={systemsForm.phone}
                      onChange={(e) => setSystemsForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ixtisoslik teglari (AI moslash uchun)
                  </label>
                  <input
                    value={systemsForm.specialtiesText}
                    onChange={(e) =>
                      setSystemsForm((p) => ({ ...p, specialtiesText: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#5B2E10] text-white font-semibold rounded-lg cursor-pointer"
                >
                  Sozlamalarni Saqlash
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">
                  Kabinet Havolasi va Cookie Sessiyasi
                </h2>
                <div className="space-y-2.5 text-slate-600">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <div className="text-[11px] text-slate-400">Shaxsiy kabinet havolasi</div>
                    <div className="font-mono font-semibold text-slate-900 break-all">
                      {typeof window !== "undefined" ? window.location.origin : ""}/{restaurant.slug}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="text-[11px] text-slate-400">Hamkor Login</div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">
                        {restaurant.loginUsername || "-"}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="text-[11px] text-slate-400">Oxirgi kirish vaqti</div>
                      <div className="font-mono text-slate-800 mt-0.5 tabular-nums">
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
          )}
        </main>
      </div>

      {/* ADD / EDIT PRODUCT MODAL */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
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
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingProduct ? "Mahsulotni Tahrirlash" : "Yangi Mahsulot Joylash"}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nomi</label>
                <input
                  required
                  value={prodForm.name}
                  onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Masalan: Pistali Medovik"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kategoriya</label>
                <select
                  value={prodForm.category}
                  onChange={(e) => setProdForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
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

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Narx (so&apos;m)</label>
                <input
                  required
                  type="number"
                  value={prodForm.price}
                  onChange={(e) => setProdForm((p) => ({ ...p, price: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Og&apos;irligi</label>
                <input
                  value={prodForm.weight}
                  onChange={(e) => setProdForm((p) => ({ ...p, weight: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ombor (dona)</label>
                <input
                  type="number"
                  value={prodForm.stock}
                  onChange={(e) => setProdForm((p) => ({ ...p, stock: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mahsulot Rasmi</label>
              <div className="flex items-center gap-2">
                <input
                  value={prodForm.imageUrl}
                  onChange={(e) => setProdForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  disabled={isUploadingImage}
                  onClick={() => productFileRef.current?.click()}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isUploadingImage ? "..." : "Yuklash"}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tavsif</label>
              <textarea
                rows={2}
                value={prodForm.description}
                onChange={(e) => setProdForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-5">
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={prodForm.isActive}
                  onChange={(e) => setProdForm((p) => ({ ...p, isActive: e.target.checked }))}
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
                />
                <span>Maxsus taklif</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 font-semibold text-white bg-[#5B2E10] rounded-lg cursor-pointer"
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
