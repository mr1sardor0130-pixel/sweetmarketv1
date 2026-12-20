import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Flame,
  Gift,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Shield,
  Sparkles,
  Store,
  Tag,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";

type MarketingSection =
  | "overview"
  | "products"
  | "banners"
  | "promos"
  | "audience"
  | "team";

interface MarketingPanelProps {
  onExitMarketing: () => void;
  onOpenAdmin?: () => void;
  initialStorefrontToken?: string | null;
}

const MARKETING_TOKEN_KEY = "sweetmarket_marketing_token";

function formatUZS(val: unknown): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "0 so'm";
  return `${Math.round(num).toLocaleString("ru-RU")} so'm`;
}

function formatCompactUZS(val: unknown): string {
  const num = Number(val || 0);
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)} mlrd`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)} mln`;
  if (num >= 1_000) return `${Math.round(num / 1_000)} ming`;
  return String(Math.round(num));
}

export default function MarketingPanel({
  onExitMarketing,
  onOpenAdmin,
  initialStorefrontToken,
}: MarketingPanelProps) {
  const [token, setToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(MARKETING_TOKEN_KEY);
    } catch {
      return null;
    }
  });

  const [authStatus, setAuthStatus] = useState<any>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loginMode, setLoginMode] = useState<"staff" | "admin">("staff");
  const [staffUsernameInput, setStaffUsernameInput] = useState("");
  const [staffPasswordInput, setStaffPasswordInput] = useState("");
  const [adminPasscodeInput, setAdminPasscodeInput] = useState("");
  const [adminTelegramIdInput, setAdminTelegramIdInput] = useState("");
  const [adminTotpInput, setAdminTotpInput] = useState("");
  const [needsTotp, setNeedsTotp] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [section, setSection] = useState<MarketingSection>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [periodDays, setPeriodDays] = useState<7 | 30 | 90 | 365>(30);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashboard, setDashboard] = useState<any>(null);
  const [dashError, setDashError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [hoverDayIdx, setHoverDayIdx] = useState<number | null>(null);

  // Products Matrix Filter State
  const [prodSearch, setProdSearch] = useState("");
  const [prodCategory, setProdCategory] = useState("all");
  const [prodShopId, setProdShopId] = useState<string>("all");
  const [prodFilterFlag, setProdFilterFlag] = useState<
    "all" | "active" | "special" | "zero_sales" | "low_stock" | "draft"
  >("all");
  const [prodSort, setProdSort] = useState<
    "sales_desc" | "revenue_desc" | "favs_desc" | "price_desc" | "stock_asc"
  >("sales_desc");

  // Merchandising Edit Drawer
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editStock, setEditStock] = useState("");
  const [editWeight, setEditWeight] = useState("");
  const [editPrepTime, setEditPrepTime] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editGender, setEditGender] = useState("unisex");
  const [editRecipients, setEditRecipients] = useState<string[]>(["all"]);
  const [editSpecialOffer, setEditSpecialOffer] = useState(false);
  const [editActive, setEditActive] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);

  // SMM Copy & QR Modal
  const [smmProduct, setSmmProduct] = useState<any | null>(null);
  const [smmTone, setSmmTone] = useState<"telegram" | "instagram" | "promo">("telegram");
  const [smmPromoCode, setSmmPromoCode] = useState("");
  const [smmLoading, setSmmLoading] = useState(false);
  const [smmResult, setSmmResult] = useState<{
    productUrl: string;
    qrDataUrl: string;
    copyText: string;
    usedAi: boolean;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Banners State
  const [bannerTitle, setBannerTitle] = useState("");
  const [bannerSubtitle, setBannerSubtitle] = useState("");
  const [bannerDiscountLabel, setBannerDiscountLabel] = useState("Maxsus Taklif");
  const [bannerCtaText, setBannerCtaText] = useState("Katalogga o'tish");
  const [bannerPromoCode, setBannerPromoCode] = useState("");
  const [bannerImageUrl, setBannerImageUrl] = useState("");
  const [bannerSortOrder, setBannerSortOrder] = useState("0");
  const [uploadingBannerImg, setUploadingBannerImg] = useState(false);
  const [savingBanner, setSavingBanner] = useState(false);

  // Promos State
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoTitleInput, setPromoTitleInput] = useState("");
  const [promoTypeInput, setPromoTypeInput] = useState<"percent" | "fixed" | "bonus_coins">("percent");
  const [promoValueInput, setPromoValueInput] = useState("15");
  const [promoMinOrderInput, setPromoMinOrderInput] = useState("100000");
  const [promoMaxUsesInput, setPromoMaxUsesInput] = useState("100");
  const [promoExpiresInput, setPromoExpiresInput] = useState("");
  const [savingPromo, setSavingPromo] = useState(false);

  // Telegram Campaign Broadcast State
  const [campSegment, setCampSegment] = useState<
    "promo_subscribers" | "zero_orders" | "repeat_buyers" | "test_self"
  >("promo_subscribers");
  const [campTitle, setCampTitle] = useState("");
  const [campMessage, setCampMessage] = useState("");
  const [campPromoCode, setCampPromoCode] = useState("");
  const [campProductId, setCampProductId] = useState("");
  const [campTargetCount, setCampTargetCount] = useState<number | null>(null);
  const [campSending, setCampSending] = useState(false);

  // Team Management (Admin only)
  const [teamMode, setTeamMode] = useState<"new" | "existing">("new");
  const [teamUserId, setTeamUserId] = useState("");
  const [teamFirstName, setTeamFirstName] = useState("");
  const [teamLastName, setTeamLastName] = useState("");
  const [teamStaffUsername, setTeamStaffUsername] = useState("");
  const [teamPassword, setTeamPassword] = useState("");
  const [teamRole, setTeamRole] = useState<"marketer" | "manager">("marketer");
  const [savingTeam, setSavingTeam] = useState(false);
  const [resetMemberId, setResetMemberId] = useState<number | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState("");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3600);
  }, []);

  const persistToken = useCallback((nextToken: string | null) => {
    setToken(nextToken);
    if (typeof window === "undefined") return;
    try {
      if (nextToken) window.localStorage.setItem(MARKETING_TOKEN_KEY, nextToken);
      else window.localStorage.removeItem(MARKETING_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const apiFetch = useCallback(
    async (path: string, opts: RequestInit = {}) => {
      const headers = new Headers(opts.headers || {});
      if (!headers.has("X-Requested-With")) {
        headers.set("X-Requested-With", "XMLHttpRequest");
      }
      if (!headers.has("Content-Type") && opts.body) {
        headers.set("Content-Type", "application/json");
      }
      const authTok = token || initialStorefrontToken;
      if (authTok && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${authTok}`);
      }
      const res = await fetch(path, {
        ...opts,
        headers,
        credentials: "include",
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setAuthenticated(false);
        }
        throw new Error(data.error || `Xatolik (${res.status})`);
      }
      return data;
    },
    [token, initialStorefrontToken]
  );

  const loadDashboard = useCallback(
    async (daysArg = periodDays) => {
      setLoadingDash(true);
      setDashError(null);
      try {
        const data = await apiFetch(`/api/marketing/dashboard?days=${daysArg}`);
        setDashboard(data);
        setAuthenticated(true);
      } catch (err: any) {
        setDashError(err.message || "Ma'lumotlarni yuklab bo'lmadi.");
        setAuthError(err.message);
      } finally {
        setLoadingDash(false);
      }
    },
    [apiFetch, periodDays]
  );

  const checkStatus = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const headers: Record<string, string> = {};
      const authTok = token || initialStorefrontToken;
      if (authTok) headers.Authorization = `Bearer ${authTok}`;
      const res = await fetch("/api/marketing/auth/status", {
        headers,
        credentials: "include",
      });
      const status = await res.json();
      setAuthStatus(status);

      if (status.authenticated) {
        await loadDashboard(periodDays);
      } else if (status.eligibleForInstantEntry) {
        // Auto-exchange existing Admin / Marketer storefront or admin cookie cleanly
        const exRes = await fetch("/api/marketing/auth/telegram-exchange", {
          method: "POST",
          headers,
          credentials: "include",
        });
        if (exRes.ok) {
          const exData = await exRes.json();
          if (exData.token) persistToken(exData.token);
          await loadDashboard(periodDays);
        }
      }
    } catch {
      // show login
    } finally {
      setCheckingAuth(false);
    }
  }, [token, initialStorefrontToken, periodDays, loadDashboard, persistToken]);

  useEffect(() => {
    checkStatus();
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoggingIn(true);
    try {
      const body =
        loginMode === "staff"
          ? {
              mode: "staff",
              username: staffUsernameInput.trim(),
              password: staffPasswordInput,
            }
          : {
              mode: "admin",
              passcode: adminPasscodeInput,
              adminTelegramId: adminTelegramIdInput.trim(),
              totpCode: adminTotpInput.trim(),
            };
      const res = await fetch("/api/marketing/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requiresTotp) setNeedsTotp(true);
        setAuthError(data.error || "Kirish rad etildi.");
        return;
      }
      if (data.token) persistToken(data.token);
      setAuthenticated(true);
      await loadDashboard(periodDays);
    } catch (err: any) {
      setAuthError(err.message || "Tarmoq xatoligi.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleInstantExchange = async () => {
    setAuthError(null);
    setLoggingIn(true);
    try {
      const data = await apiFetch("/api/marketing/auth/telegram-exchange", { method: "POST" });
      if (data.token) persistToken(data.token);
      setAuthenticated(true);
      await loadDashboard(periodDays);
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/marketing/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      // ignore
    }
    persistToken(null);
    setAuthenticated(false);
    setDashboard(null);
  };

  const copyTextToClipboard = async (val: string, fieldKey: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(fieldKey);
      showToast("Nusxalandi!");
      setTimeout(() => setCopiedField((prev) => (prev === fieldKey ? null : prev)), 2000);
    } catch {
      showToast("Nusxalab bo'lmadi.");
    }
  };

  // Filtered Products for Merchandising Matrix
  const filteredProducts = useMemo(() => {
    const list = Array.isArray(dashboard?.products) ? [...dashboard.products] : [];
    const q = prodSearch.trim().toLowerCase();

    const filtered = list.filter((p) => {
      if (prodCategory !== "all" && p.category !== prodCategory) return false;
      if (prodShopId !== "all" && String(p.restaurantId || "") !== prodShopId) return false;
      if (prodFilterFlag === "active" && (!p.isActive || p.isDraft)) return false;
      if (prodFilterFlag === "special" && !p.isSpecialOffer) return false;
      if (prodFilterFlag === "zero_sales" && p.unitsSold > 0) return false;
      if (prodFilterFlag === "low_stock" && (p.stock > 5 || !p.isActive)) return false;
      if (prodFilterFlag === "draft" && p.isActive && !p.isDraft) return false;
      if (q) {
        const hay = `${p.name} ${p.slug} ${p.seller} ${p.category} ${(p.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (prodSort === "revenue_desc") return b.actualRevenue - a.actualRevenue;
      if (prodSort === "favs_desc") return b.favoritesCount - a.favoritesCount;
      if (prodSort === "price_desc") return b.price - a.price;
      if (prodSort === "stock_asc") return a.stock - b.stock;
      return b.unitsSold - a.unitsSold || b.actualRevenue - a.actualRevenue;
    });

    return filtered;
  }, [dashboard?.products, prodSearch, prodCategory, prodShopId, prodFilterFlag, prodSort]);

  const topSellingProducts = useMemo(() => {
    const list = Array.isArray(dashboard?.products) ? [...dashboard.products] : [];
    return list
      .filter((p) => p.isActive)
      .sort((a, b) => b.unitsSold - a.unitsSold || b.actualRevenue - a.actualRevenue || b.favoritesCount - a.favoritesCount)
      .slice(0, 8);
  }, [dashboard?.products]);

  const boostCandidateProducts = useMemo(() => {
    const list = Array.isArray(dashboard?.products) ? [...dashboard.products] : [];
    return list
      .filter(
        (p) =>
          p.isActive &&
          !p.isDraft &&
          (p.unitsSold === 0 || (p.favoritesCount >= 1 && p.unitsSold < 3) || p.stock <= 5)
      )
      .sort((a, b) => b.favoritesCount - a.favoritesCount || a.unitsSold - b.unitsSold)
      .slice(0, 8);
  }, [dashboard?.products]);

  const openEditDrawer = (p: any) => {
    setEditingProduct(p);
    setEditName(p.name || "");
    setEditCategory(p.category || "");
    setEditPrice(String(p.price || 0));
    setEditStock(String(p.stock || 0));
    setEditWeight(p.weight || "1.0 kg");
    setEditPrepTime(p.prepTime || "40 daqiqa");
    setEditDescription(p.description || "");
    setEditTags(Array.isArray(p.tags) ? p.tags.join(", ") : "");
    setEditGender(p.targetGender || "unisex");
    setEditRecipients(Array.isArray(p.targetRecipients) && p.targetRecipients.length ? p.targetRecipients : ["all"]);
    setEditSpecialOffer(Boolean(p.isSpecialOffer));
    setEditActive(Boolean(p.isActive));
  };

  const quickToggleProductFlag = async (p: any, field: "isSpecialOffer" | "isActive") => {
    try {
      const nextVal = !p[field];
      await apiFetch(`/api/marketing/products/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({ [field]: nextVal }),
      });
      setDashboard((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          products: prev.products.map((item: any) =>
            item.id === p.id ? { ...item, [field]: nextVal } : item
          ),
        };
      });
      showToast(
        field === "isSpecialOffer"
          ? nextVal
            ? `${p.name} maxsus taklifga qo'shildi!`
            : `${p.name} maxsus taklifdan olindi.`
          : nextVal
          ? `${p.name} vitrinada faollashtirildi.`
          : `${p.name} vitrinadan yashirildi.`
      );
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const saveProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setSavingProduct(true);
    try {
      await apiFetch(`/api/marketing/products/${editingProduct.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          category: editCategory.trim(),
          price: Number(editPrice),
          stock: Number(editStock),
          weight: editWeight.trim(),
          prepTime: editPrepTime.trim(),
          description: editDescription.trim(),
          tags: editTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          targetGender: editGender,
          targetRecipients: editRecipients,
          isSpecialOffer: editSpecialOffer,
          isActive: editActive,
        }),
      });
      setEditingProduct(null);
      showToast("Mahsulot merchandising ma'lumotlari saqlandi!");
      await loadDashboard(periodDays);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSavingProduct(false);
    }
  };

  const openSmmStudio = async (
    p: any,
    toneArg: "telegram" | "instagram" | "promo" = "telegram",
    promoArg = ""
  ) => {
    setSmmProduct(p);
    setSmmTone(toneArg);
    setSmmPromoCode(promoArg);
    setSmmLoading(true);
    try {
      const res = await apiFetch(`/api/marketing/products/${p.id}/smm-copy`, {
        method: "POST",
        body: JSON.stringify({ tone: toneArg, promoCode: promoArg || null }),
      });
      setSmmResult(res);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSmmLoading(false);
    }
  };

  const handleBannerFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBannerImg(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch("/api/marketing/upload-banner", {
        method: "POST",
        body: JSON.stringify({
          dataBase64: dataUrl,
          contentType: file.type || "image/jpeg",
          originalName: file.name,
        }),
      });
      setBannerImageUrl(res.url);
      showToast("Banner rasmi yuklandi!");
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setUploadingBannerImg(false);
      e.target.value = "";
    }
  };

  const createBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBanner(true);
    try {
      await apiFetch("/api/marketing/banners", {
        method: "POST",
        body: JSON.stringify({
          title: bannerTitle.trim(),
          subtitle: bannerSubtitle.trim(),
          discountLabel: bannerDiscountLabel.trim(),
          ctaText: bannerCtaText.trim(),
          promoCode: bannerPromoCode.trim() || null,
          imageUrl: bannerImageUrl.trim(),
          sortOrder: Number(bannerSortOrder || 0),
        }),
      });
      setBannerTitle("");
      setBannerSubtitle("");
      setBannerPromoCode("");
      setBannerImageUrl("");
      showToast("Yangi Hero Banner qo'shildi!");
      await loadDashboard(periodDays);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSavingBanner(false);
    }
  };

  const createPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPromo(true);
    try {
      await apiFetch("/api/marketing/promos", {
        method: "POST",
        body: JSON.stringify({
          code: promoCodeInput.trim().toUpperCase(),
          title: promoTitleInput.trim(),
          discountType: promoTypeInput,
          value: Number(promoValueInput),
          minOrderAmount: Number(promoMinOrderInput || 0),
          maxUses: Number(promoMaxUsesInput || 100),
          expiresAt: promoExpiresInput || null,
        }),
      });
      setPromoCodeInput("");
      setPromoTitleInput("");
      setPromoExpiresInput("");
      showToast("Yangi promokod faollashtirildi!");
      await loadDashboard(periodDays);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSavingPromo(false);
    }
  };

  const checkCampaignDryRun = async (seg = campSegment) => {
    try {
      const res = await apiFetch("/api/marketing/campaigns/telegram-broadcast", {
        method: "POST",
        body: JSON.stringify({ segment: seg, dryRun: true }),
      });
      setCampTargetCount(Number(res.totalTargeted || 0));
    } catch {
      setCampTargetCount(null);
    }
  };

  useEffect(() => {
    if (authenticated && section === "audience") {
      checkCampaignDryRun(campSegment);
    }
  }, [authenticated, section, campSegment]);

  const sendCampaignBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setCampSending(true);
    try {
      const res = await apiFetch("/api/marketing/campaigns/telegram-broadcast", {
        method: "POST",
        body: JSON.stringify({
          segment: campSegment,
          title: campTitle.trim(),
          message: campMessage.trim(),
          promoCode: campPromoCode.trim() || null,
          productId: campProductId ? Number(campProductId) : null,
        }),
      });
      showToast(`Kampaniya yuborildi: ${res.sentCount} / ${res.totalTargeted} ta obunachiga!`);
      setCampTitle("");
      setCampMessage("");
      await loadDashboard(periodDays);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setCampSending(false);
    }
  };

  const createOrAssignTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTeam(true);
    try {
      await apiFetch("/api/marketing/team", {
        method: "POST",
        body: JSON.stringify(
          teamMode === "existing"
            ? {
                userId: Number(teamUserId),
                staffUsername: teamStaffUsername.trim() || undefined,
                password: teamPassword || undefined,
                role: teamRole,
              }
            : {
                firstName: teamFirstName.trim(),
                lastName: teamLastName.trim() || undefined,
                staffUsername: teamStaffUsername.trim(),
                password: teamPassword,
                role: teamRole,
              }
        ),
      });
      setTeamUserId("");
      setTeamFirstName("");
      setTeamLastName("");
      setTeamStaffUsername("");
      setTeamPassword("");
      showToast("Marketing jamoa a'zosi muvaffaqiyatli qo'shildi!");
      await loadDashboard(periodDays);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSavingTeam(false);
    }
  };

  const viewerIsAdmin = Boolean(dashboard?.viewer?.isAdmin);
  const kpis = dashboard?.kpis || {};
  const dailySeries: Array<{
    date: string;
    label: string;
    ordersCount: number;
    revenue: number;
    unitsSold: number;
    promoOrdersCount: number;
  }> = dashboard?.dailySeries || [];

  const maxDailyRev = useMemo(
    () => Math.max(1, ...dailySeries.map((d) => Number(d.revenue || 0))),
    [dailySeries]
  );

  // =========================================================================
  // RENDER: LOADING / AUTH GATE
  // =========================================================================
  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 w-full max-w-sm text-center space-y-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center mx-auto">
            <BarChart3 className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900">Marketing Hub yuklanmoqda...</p>
          <p className="text-xs text-slate-500">Sessiya va huquqlar tekshirilmoqda</p>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#0F172A] flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                  SweetMarket Growth Hub
                </h1>
                <p className="text-xs text-slate-500">
                  Marketingchi &amp; Administrator Boshqaruv Paneli
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExitMarketing}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
            >
              Saytga
            </button>
          </div>

          {authStatus?.eligibleForInstantEntry && (
            <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-3">
              <div className="flex items-center gap-2 text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-xs font-semibold">
                  Sizning Telegram / Admin hisobingizda ruxsat tasdiqlangan ({authStatus.role})
                </span>
              </div>
              <button
                type="button"
                onClick={handleInstantExchange}
                disabled={loggingIn}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition disabled:opacity-60"
              >
                {loggingIn ? "Kirilmoqda..." : "1-Bosishda Marketing Panelni Ochish"}
              </button>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setLoginMode("staff");
                setAuthError(null);
              }}
              className={`py-2 rounded-md text-xs font-semibold transition cursor-pointer ${
                loginMode === "staff"
                  ? "bg-white text-slate-900 border border-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Marketingchi Kirishi
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode("admin");
                setAuthError(null);
              }}
              className={`py-2 rounded-md text-xs font-semibold transition cursor-pointer ${
                loginMode === "admin"
                  ? "bg-white text-slate-900 border border-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Admin Kirishi
            </button>
          </div>

          {authStatus && authStatus.dbConnected === false && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium leading-relaxed">
              Ma&apos;lumotlar bazasi ulanmagan. Marketing dashboard demo ma&apos;lumot ko&apos;rsatmaydi — faqat real bazadagi ma&apos;lumotlar bilan ishlaydi.
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
              {authError}
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            {loginMode === "staff" ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Marketing Login (Username)
                  </label>
                  <input
                    type="text"
                    required
                    value={staffUsernameInput}
                    onChange={(e) => setStaffUsernameInput(e.target.value)}
                    placeholder="masalan: madina_smm"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Parol
                  </label>
                  <input
                    type="password"
                    required
                    value={staffPasswordInput}
                    onChange={(e) => setStaffPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </>
            ) : (
              <>
                {authStatus?.envAdminIdConfigured && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Admin Telegram ID
                    </label>
                    <input
                      type="text"
                      value={adminTelegramIdInput}
                      onChange={(e) => setAdminTelegramIdInput(e.target.value)}
                      placeholder="Telegram raqamli ID"
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Admin Passcode / Parol
                  </label>
                  <input
                    type="password"
                    required
                    value={adminPasscodeInput}
                    onChange={(e) => setAdminPasscodeInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                {(needsTotp || authStatus?.totpEnabled || authStatus?.loginOtpEnabled) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {authStatus?.loginOtpMethod === "telegram"
                        ? "Telegram OTP Kodi (6 xonali)"
                        : authStatus?.loginOtpMethod === "both"
                        ? "2FA / Telegram OTP Kodi"
                        : "2FA Authenticator Kodi"}
                    </label>
                    <input
                      type="text"
                      value={adminTotpInput}
                      onChange={(e) => setAdminTotpInput(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{loggingIn ? "Tekshirilmoqda..." : "Marketing Panelga Kirish"}</span>
            </button>
          </form>

          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            Marketingchi loginlari Admin tomonidan yaratiladi. Telegram orqali kirgan Marketingchi va Adminlar sayt profilidan ham 1-bosishda kira oladi.
          </p>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: GIANT MARKETING SAAS DASHBOARD
  // =========================================================================
  const navItems: Array<{
    id: MarketingSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    adminOnly?: boolean;
  }> = [
    { id: "overview", label: "Umumiy Analitika", icon: LayoutDashboard },
    { id: "products", label: "Mahsulotlar & Vitrina", icon: Package, badge: kpis.zeroSalesProducts || 0 },
    { id: "banners", label: "Hero Bannerlar", icon: ImageIcon, badge: kpis.activeBannersCount || 0 },
    { id: "promos", label: "Promokodlar & Aksiyalar", icon: Tag, badge: kpis.activePromosCount || 0 },
    { id: "audience", label: "Auditoriya & Telegram", icon: Megaphone },
    { id: "team", label: "Marketing Jamoasi", icon: Users, adminOnly: true },
  ];

  const activeNavLabel = navItems.find((n) => n.id === section)?.label || "Dashboard";

  return (
    <div
      className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col lg:flex-row"
      style={{ fontFamily: "'Plus Jakarta Sans', 'DM Sans', sans-serif" }}
    >
      {toast && (
        <div className="fixed top-4 right-4 z-[80] bg-slate-900 text-white px-4 py-2.5 rounded-lg border border-slate-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-slate-950/50 z-40 lg:hidden"
        />
      )}

      {/* 260px Workspace Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[260px] shrink-0 bg-[#0F172A] text-slate-200 border-r border-slate-800 flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="p-5 space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">SweetMarket</div>
                <div className="text-[11px] font-medium text-slate-400 truncate">Growth &amp; Product Hub</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="space-y-1">
            {navItems
              .filter((item) => !item.adminOnly || viewerIsAdmin)
              .map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-lg text-[13px] font-medium flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-amber-500 text-slate-950 font-semibold"
                        : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === "number" && item.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums ${
                          active ? "bg-slate-950/15 text-slate-950" : "bg-slate-800 text-slate-300"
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

        <div className="p-4 border-t border-slate-800 space-y-2">
          <div className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-200 truncate">
              {viewerIsAdmin ? (
                <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Megaphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate">
                {dashboard?.viewer?.isMasterAdmin
                  ? "Master Admin"
                  : viewerIsAdmin
                  ? "Administrator"
                  : "Marketingchi"}
              </span>
            </span>
            <span className="text-[11px] font-mono text-emerald-400 uppercase">
              {dashboard?.viewer?.role || "marketer"}
            </span>
          </div>

          {viewerIsAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-200 text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              <span>Admin CRM Panel</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExitMarketing}
            className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-800/40 hover:bg-slate-800 text-slate-200 text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Do&apos;kon Vitrinasiga</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full px-3 py-2 rounded-lg text-rose-400 hover:bg-rose-950/40 text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Chiqish</span>
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Period + Primary CTA on Right */}
        <header className="h-16 sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menyu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                SweetMarket Marketing
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              {([7, 30, 90, 365] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setPeriodDays(d);
                    loadDashboard(d);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums cursor-pointer whitespace-nowrap transition ${
                    periodDays === d
                      ? "bg-white text-slate-900 border border-slate-200 font-semibold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {d === 365 ? "1 yil" : `${d} kun`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadDashboard(periodDays)}
              disabled={loadingDash}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDash ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Yangilash</span>
            </button>

            <button
              type="button"
              onClick={() => setSection("audience")}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Telegram Kampaniya</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto space-y-6">
          {dashError && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-rose-800 font-medium">{dashError}</div>
              <button
                type="button"
                onClick={() => loadDashboard(periodDays)}
                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer"
              >
                Qayta yuklash
              </button>
            </div>
          )}

          {/* =============================================================== */}
          {/* 1. OVERVIEW: GIANT PRODUCT & GROWTH ANALYTICS                    */}
          {/* =============================================================== */}
          {section === "overview" && (
            <div className="space-y-6">
              {/* 6-Metric KPI Strip (Single Elevation, Tabular Numerals) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>Davr Tushumi ({periodDays}k)</span>
                    <BarChart3 className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {formatCompactUZS(kpis.periodRevenue)}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span
                      className={`font-semibold inline-flex items-center gap-0.5 ${
                        Number(kpis.revenueDeltaPct || 0) >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {Number(kpis.revenueDeltaPct || 0) >= 0 ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      {Number(kpis.revenueDeltaPct || 0) >= 0 ? "+" : ""}
                      {kpis.revenueDeltaPct || 0}%
                    </span>
                    <span className="text-slate-400">Jami: {formatCompactUZS(kpis.totalRevenue)}</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>Sotilgan Mahsulotlar</span>
                    <Package className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {Number(kpis.totalUnitsSold || 0).toLocaleString()} ta
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>Davr: {kpis.periodUnitsSold || 0} ta</span>
                    <span>{kpis.totalOrders || 0} buyurtma</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>Katalog Holati</span>
                    <Layers className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {kpis.activeProducts || 0}{" "}
                    <span className="text-sm font-normal text-slate-400">/ {kpis.totalProducts || 0}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-amber-600 font-semibold">
                      🔥 {kpis.specialOfferProducts || 0} aksiya
                    </span>
                    <span className="text-slate-500">{kpis.zeroSalesProducts || 0} sotilmagan</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>O&apos;rtacha Chek (AOV)</span>
                    <Award className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {formatCompactUZS(kpis.avgOrderValue)}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>Sevimlilarda: {kpis.totalFavoritesCount || 0}</span>
                    <span>{kpis.totalReviewsCount || 0} sharh</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>Promokod Ta&apos;siri</span>
                    <Gift className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {kpis.promoRedemptionsCount || 0} marta
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-emerald-600 font-semibold">
                      {kpis.activePromosCount || 0} faol kod
                    </span>
                    <span className="text-slate-500">{formatCompactUZS(kpis.totalPromoDiscountGiven)}</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>Telegram Auditoriya</span>
                    <Users className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {kpis.promoOptInSubscribersCount || 0}{" "}
                    <span className="text-sm font-normal text-slate-400">/ {kpis.telegramSubscribersCount || 0}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>Promo obuna</span>
                    <span>🎂 {kpis.upcomingBirthdaysCount || 0} tug&apos;ilgan kun</span>
                  </div>
                </div>
              </div>

              {/* Revenue Trend Chart + Category Share */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                {/* 30-day Daily Revenue Chart */}
                <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Kunlik Savdo va Buyurtmalar Dinamikasi
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Oxirgi {dailySeries.length} kunlik real buyurtma tushumi (bekor qilinganlardan tashqari)
                      </p>
                    </div>
                    {hoverDayIdx !== null && dailySeries[hoverDayIdx] ? (
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-bold text-slate-900">
                          {dailySeries[hoverDayIdx].date} · {formatUZS(dailySeries[hoverDayIdx].revenue)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {dailySeries[hoverDayIdx].ordersCount} buyurtma · {dailySeries[hoverDayIdx].unitsSold} dona
                        </div>
                      </div>
                    ) : (
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-bold text-slate-900">
                          {formatUZS(kpis.periodRevenue)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {kpis.periodOrdersCount || 0} ta buyurtma
                        </div>
                      </div>
                    )}
                  </div>

                  {dailySeries.length === 0 || dailySeries.every((d) => d.revenue === 0 && d.ordersCount === 0) ? (
                    <div className="h-56 flex flex-col items-center justify-center text-center px-4">
                      <BarChart3 className="w-7 h-7 text-slate-300 mb-2" />
                      <p className="text-xs font-semibold text-slate-700">
                        Tanlangan davrda real buyurtmalar hali qayd etilmagan
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Mijozlar buyurtma berishi bilan kunlik tushum va dona statistikasi avtomatik aks etadi
                      </p>
                    </div>
                  ) : (
                    <div className="pt-6">
                      <div className="h-52 flex items-end gap-1.5 sm:gap-2">
                        {dailySeries.map((day, idx) => {
                          const hPct = day.revenue > 0 ? Math.max(6, Math.round((day.revenue / maxDailyRev) * 100)) : 2;
                          const isHovered = hoverDayIdx === idx;
                          return (
                            <div
                              key={day.date}
                              onMouseEnter={() => setHoverDayIdx(idx)}
                              onMouseLeave={() => setHoverDayIdx(null)}
                              className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                            >
                              <div
                                style={{ height: `${hPct}%` }}
                                className={`w-full rounded-t transition-colors ${
                                  day.revenue === 0
                                    ? "bg-slate-100"
                                    : isHovered
                                    ? "bg-amber-500"
                                    : "bg-slate-800 group-hover:bg-amber-500"
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                        <span>{dailySeries[0]?.label}</span>
                        <span>{dailySeries[Math.floor(dailySeries.length / 2)]?.label}</span>
                        <span>{dailySeries[dailySeries.length - 1]?.label}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Category Revenue Breakdown */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Kategoriyalar Ulushi</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Katalog bo&apos;yicha sotuv taqsimoti</p>
                    </div>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {(dashboard?.categoryBreakdown || []).length} toifa
                    </span>
                  </div>
                  <div className="mt-4 space-y-3.5 overflow-y-auto max-h-64 pr-1">
                    {(dashboard?.categoryBreakdown || []).length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-400">
                        Kategoriyalar topilmadi
                      </div>
                    ) : (
                      (dashboard?.categoryBreakdown || []).slice(0, 8).map((cat: any) => (
                        <div key={cat.name} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold text-slate-800 truncate">{cat.name}</span>
                            <span className="font-mono text-slate-600 tabular-nums shrink-0">
                              {cat.sharePct}% · {formatCompactUZS(cat.revenue)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              style={{ width: `${cat.revenue > 0 ? Math.max(cat.sharePct, 4) : 0}%` }}
                              className="h-full bg-slate-900 rounded-full"
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                            <span>{cat.activeCount} faol mahsulot</span>
                            <span>{cat.unitsSold} dona sotilgan</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Dual Product Action Panels: Top Performers + Turbo-Boost Candidates */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {/* Top 8 Best-Sellers */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">TOP-8 Eng Ko&apos;p Sotilgan Mahsulotlar</h2>
                      <p className="text-xs text-slate-500">Katalog lokomotivlari va eng yuqori tushum</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection("products")}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-950 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>Barchasi</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {topSellingProducts.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">Mahsulotlar topilmadi</div>
                    ) : (
                      topSellingProducts.map((p: any, idx: number) => (
                        <div
                          key={p.id}
                          className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-5 text-xs font-mono font-bold text-slate-400 tabular-nums shrink-0">
                              #{idx + 1}
                            </span>
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">{p.name}</div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {p.seller} · {p.category}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-4 shrink-0">
                            <div className="text-right font-mono tabular-nums">
                              <div className="text-xs font-bold text-slate-900">
                                {p.unitsSold} ta
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatCompactUZS(p.actualRevenue)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openSmmStudio(p)}
                              title="SMM Post & QR Yaratish"
                              className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Boost Candidates (Zero Sales / High Favorites / Low Stock) */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Boost &amp; Reklama Tavsiya Qilinadigan Mahsulotlar
                      </h2>
                      <p className="text-xs text-slate-500">
                        Sotilmagan, sevimlilarda kutilayotgan yoki qoldig&apos;i tugayotgan tovarlar
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProdFilterFlag("zero_sales");
                        setSection("products");
                      }}
                      className="text-xs font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap cursor-pointer"
                    >
                      Sotilmaganlar
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {boostCandidateProducts.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        Barcha faol mahsulotlar barqaror sotilmoqda!
                      </div>
                    ) : (
                      boostCandidateProducts.map((p: any) => (
                        <div
                          key={p.id}
                          className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">{p.name}</div>
                              <div className="text-[11px] font-mono tabular-nums flex items-center gap-2 text-slate-500">
                                {p.unitsSold === 0 && (
                                  <span className="text-amber-700 font-semibold">0 sotuv</span>
                                )}
                                {p.stock <= 5 && (
                                  <span className="text-rose-600 font-semibold">Qoldiq: {p.stock}</span>
                                )}
                                {p.favoritesCount > 0 && (
                                  <span className="text-slate-600">❤ {p.favoritesCount}</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => quickToggleProductFlag(p, "isSpecialOffer")}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                                p.isSpecialOffer
                                  ? "bg-amber-50 text-amber-800 border-amber-300"
                                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                              }`}
                            >
                              {p.isSpecialOffer ? "Aksiyada" : "Aksiyaga"}
                            </button>
                            <button
                              type="button"
                              onClick={() => openSmmStudio(p, "promo")}
                              className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              SMM Post
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Partner Shops Marketing Leaderboard */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Hamkor Do&apos;konlar Samaradorligi</h2>
                    <p className="text-xs text-slate-500">
                      Har bir qandolatxona va restoranning katalogdagi ulushi hamda reklama havolasi
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="px-5 py-2.5">Do&apos;kon</th>
                        <th className="px-4 py-2.5">Toifa</th>
                        <th className="px-4 py-2.5 text-right">Faol Tovarlar</th>
                        <th className="px-4 py-2.5 text-right">Aksiyalar</th>
                        <th className="px-4 py-2.5 text-right">Sotilgan Dona</th>
                        <th className="px-4 py-2.5 text-right">Tushum</th>
                        <th className="px-5 py-2.5 text-right">Reklama Havola</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {(dashboard?.shopLeaderboard || []).map((shop: any) => {
                        const storeUrl = `${dashboard?.origin || ""}/partner-store/${shop.slug}`;
                        return (
                          <tr key={shop.id} className="hover:bg-slate-50/80 h-11">
                            <td className="px-5 py-2 font-semibold text-slate-900">
                              <div className="flex items-center gap-2.5">
                                {shop.logoUrl ? (
                                  <img
                                    src={shop.logoUrl}
                                    alt={shop.name}
                                    className="w-7 h-7 rounded-md object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                    <Store className="w-3.5 h-3.5 text-slate-400" />
                                  </div>
                                )}
                                <span className="truncate max-w-[200px]">{shop.name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-2 text-slate-600">{shop.partnerCategory}</td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                              {shop.activeProductCount} / {shop.productCount}
                            </td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums text-amber-700 font-semibold">
                              {shop.specialOfferCount}
                            </td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {shop.unitsSold}
                            </td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatUZS(shop.revenue)}
                            </td>
                            <td className="px-5 py-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => copyTextToClipboard(storeUrl, `shop-${shop.id}`)}
                                className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{copiedField === `shop-${shop.id}` ? "Nusxalandi" : "Havola"}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* 2. PRODUCTS & MERCHANDISING MATRIX                              */}
          {/* =============================================================== */}
          {section === "products" && (
            <div className="space-y-4">
              {/* Filter Toolbar */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Mahsulot nomi, teglar, do'kon bo'yicha qidirish..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <select
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
                >
                  <option value="all">Barcha kategoriyalar</option>
                  {(dashboard?.categories || []).map((c: any) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={prodShopId}
                  onChange={(e) => setProdShopId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
                >
                  <option value="all">Barcha do&apos;konlar</option>
                  {(dashboard?.shopLeaderboard || []).map((s: any) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  value={prodFilterFlag}
                  onChange={(e) => setProdFilterFlag(e.target.value as any)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
                >
                  <option value="all">Holat: Barchasi</option>
                  <option value="active">Faol vitrinada</option>
                  <option value="special">🔥 Maxsus takliflar</option>
                  <option value="zero_sales">Sotilmagan (0 ta)</option>
                  <option value="low_stock">Qoldiq kam (≤5)</option>
                  <option value="draft">Yashirin / Qoralama</option>
                </select>

                <select
                  value={prodSort}
                  onChange={(e) => setProdSort(e.target.value as any)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
                >
                  <option value="sales_desc">Saralash: Ko&apos;p sotilgan</option>
                  <option value="revenue_desc">Saralash: Yuqori tushum</option>
                  <option value="favs_desc">Saralash: Sevimlilar</option>
                  <option value="price_desc">Saralash: Narxi yuqori</option>
                  <option value="stock_asc">Saralash: Qoldiq kam</option>
                </select>
              </div>

              {/* High-Density Product Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    Topildi: <strong className="text-slate-900">{filteredProducts.length}</strong> ta mahsulot
                  </span>
                  <span>SMM post, QR havola va aksiya vitrinasini shu yerdan boshqaring</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="px-5 py-2.5">Mahsulot</th>
                        <th className="px-4 py-2.5">Do&apos;kon / Toifa</th>
                        <th className="px-4 py-2.5 text-right">Narx</th>
                        <th className="px-4 py-2.5 text-right">Qoldiq</th>
                        <th className="px-4 py-2.5 text-right">Sotuv / Tushum</th>
                        <th className="px-4 py-2.5 text-center">Sevimli</th>
                        <th className="px-4 py-2.5 text-center">Maxsus Taklif</th>
                        <th className="px-4 py-2.5 text-center">Vitrina</th>
                        <th className="px-5 py-2.5 text-right">Marketing Amallari</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredProducts.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-5 py-12 text-center text-slate-500">
                            Qidiruv yoki filtr bo&apos;yicha mahsulot topilmadi.
                          </td>
                        </tr>
                      ) : (
                        filteredProducts.map((p: any) => (
                          <tr key={p.id} className="hover:bg-slate-50/80 transition">
                            <td className="px-5 py-2.5">
                              <div className="flex items-center gap-3 min-w-[210px]">
                                <img
                                  src={p.imageUrl}
                                  alt={p.name}
                                  className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate max-w-[230px]">
                                    {p.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400 truncate max-w-[230px]">
                                    #{p.id} · {p.weight}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="font-medium text-slate-800 truncate max-w-[160px]">{p.seller}</div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[160px]">{p.category}</div>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-semibold text-slate-900">{formatUZS(p.price)}</div>
                              {viewerIsAdmin && p.partnerPrice ? (
                                <div className="text-[10px] text-slate-400">
                                  Hamkor: {formatUZS(p.partnerPrice)}
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              <span
                                className={`font-semibold ${
                                  p.stock <= 0
                                    ? "text-rose-600"
                                    : p.stock <= 5
                                    ? "text-amber-600"
                                    : "text-slate-700"
                                }`}
                              >
                                {p.stock}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-semibold text-slate-900">{p.unitsSold} ta</div>
                              <div className="text-[11px] text-slate-500">
                                {formatCompactUZS(p.actualRevenue)}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-center font-mono tabular-nums text-slate-700">
                              <span className="inline-flex items-center gap-1">
                                <Heart className="w-3 h-3 text-rose-500" />
                                {p.favoritesCount}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => quickToggleProductFlag(p, "isSpecialOffer")}
                                className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                                  p.isSpecialOffer
                                    ? "bg-amber-50 border-amber-300 text-amber-800"
                                    : "bg-white border-slate-200 text-slate-500 hover:text-slate-900"
                                }`}
                              >
                                <span className="inline-flex items-center gap-1">
                                  <Flame className="w-3 h-3" />
                                  {p.isSpecialOffer ? "Aksiyada" : "Oddiy"}
                                </span>
                              </button>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => quickToggleProductFlag(p, "isActive")}
                                className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                                  p.isActive && !p.isDraft
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                    : "bg-slate-100 border-slate-200 text-slate-600"
                                }`}
                              >
                                {p.isActive && !p.isDraft ? "Faol" : "Yashirin"}
                              </button>
                            </td>
                            <td className="px-5 py-2.5 text-right whitespace-nowrap space-x-1.5">
                              <button
                                type="button"
                                onClick={() => openEditDrawer(p)}
                                className="px-2.5 py-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Tahrirlash</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openSmmStudio(p)}
                                className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <QrCode className="w-3 h-3" />
                                <span>SMM &amp; QR</span>
                              </button>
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

          {/* =============================================================== */}
          {/* 3. HERO BANNERS STUDIO                                          */}
          {/* =============================================================== */}
          {section === "banners" && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <form
                onSubmit={createBanner}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
              >
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Yangi Hero Banner Qo&apos;shish</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Bosh sahifa karuselida ko&apos;rinadigan reklama bannerlari
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sarlavha</label>
                  <input
                    type="text"
                    required
                    value={bannerTitle}
                    onChange={(e) => setBannerTitle(e.target.value)}
                    placeholder="masalan: Bahorgi Bayram Tortlariga -20%"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tavsif matni</label>
                  <input
                    type="text"
                    required
                    value={bannerSubtitle}
                    onChange={(e) => setBannerSubtitle(e.target.value)}
                    placeholder="300 mingdan oshgan buyurtmalarga bepul yetkazish"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Chegirma yorlig&apos;i</label>
                    <input
                      type="text"
                      value={bannerDiscountLabel}
                      onChange={(e) => setBannerDiscountLabel(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tugma matni</label>
                    <input
                      type="text"
                      value={bannerCtaText}
                      onChange={(e) => setBannerCtaText(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Bog&apos;langan Promokod</label>
                    <input
                      type="text"
                      value={bannerPromoCode}
                      onChange={(e) => setBannerPromoCode(e.target.value.toUpperCase())}
                      placeholder="BAHOR20"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tartib raqami</label>
                    <input
                      type="number"
                      min={0}
                      value={bannerSortOrder}
                      onChange={(e) => setBannerSortOrder(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Banner Rasmi URL</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={bannerImageUrl}
                      onChange={(e) => setBannerImageUrl(e.target.value)}
                      placeholder="https://... yoki rasm yuklang"
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                    <label className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingBannerImg ? "..." : "Yuklash"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBannerFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingBanner}
                  className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  <span>{savingBanner ? "Saqlanmoqda..." : "Bannerni Chop Etish"}</span>
                </button>
              </form>

              <div className="xl:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 self-start">
                {(dashboard?.banners || []).map((b: any) => (
                  <div
                    key={b.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="relative h-40 bg-slate-900">
                      <img
                        src={b.imageUrl}
                        alt={b.title}
                        className="w-full h-full object-cover opacity-80"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent p-4 flex flex-col justify-end text-white">
                        <div className="text-[11px] font-semibold text-amber-300">
                          {b.discountLabel}
                          {b.promoCode ? ` · ${b.promoCode}` : ""}
                        </div>
                        <div className="text-sm font-bold leading-snug">{b.title}</div>
                        <div className="text-xs text-slate-200 line-clamp-1">{b.subtitle}</div>
                      </div>
                    </div>
                    <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-500 tabular-nums">
                        Tartib: #{b.sortOrder} · {b.ctaText}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/marketing/banners/${b.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ isActive: !b.isActive }),
                              });
                              await loadDashboard(periodDays);
                            } catch (err: any) {
                              showToast(err?.message || "Bannerni yangilab bo'lmadi.");
                            }
                          }}
                          className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                            b.isActive
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                              : "bg-slate-100 border-slate-200 text-slate-600"
                          }`}
                        >
                          {b.isActive ? "Faol" : "O'chiq"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/marketing/banners/${b.id}`, { method: "DELETE" });
                              setDashboard((prev: any) =>
                                prev
                                  ? { ...prev, banners: (prev.banners || []).filter((x: any) => x.id !== b.id) }
                                  : prev
                              );
                              showToast("Banner o'chirildi.");
                              await loadDashboard(periodDays);
                            } catch (err: any) {
                              showToast(err?.message || "Bannerni o'chirib bo'lmadi.");
                            }
                          }}
                          className="p-1.5 rounded border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* 4. PROMO CODES & CAMPAIGNS                                      */}
          {/* =============================================================== */}
          {section === "promos" && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <form
                onSubmit={createPromo}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
              >
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Yangi Promokod Yaratish</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Foiz, qat&apos;iy summa yoki bonus tangali aksiyalar
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Promokod</label>
                  <input
                    type="text"
                    required
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                    placeholder="SWEET20"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Aksiya Nomi</label>
                  <input
                    type="text"
                    required
                    value={promoTitleInput}
                    onChange={(e) => setPromoTitleInput(e.target.value)}
                    placeholder="Yangi mijozlar uchun -20%"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Turi</label>
                    <select
                      value={promoTypeInput}
                      onChange={(e) => setPromoTypeInput(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="percent">Foiz (%)</option>
                      <option value="fixed">Summa (so&apos;m)</option>
                      <option value="bonus_coins">Bonus tanga</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Qiymati</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={promoValueInput}
                      onChange={(e) => setPromoValueInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Minimal xarid</label>
                    <input
                      type="number"
                      min={0}
                      value={promoMinOrderInput}
                      onChange={(e) => setPromoMinOrderInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Maksimal limit</label>
                    <input
                      type="number"
                      min={1}
                      value={promoMaxUsesInput}
                      onChange={(e) => setPromoMaxUsesInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Amal qilish muddati (ixtiyoriy)</label>
                  <input
                    type="date"
                    value={promoExpiresInput}
                    onChange={(e) => setPromoExpiresInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPromo}
                  className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingPromo ? "Yaratilmoqda..." : "Promokodni Faollashtirish"}
                </button>
              </form>

              <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden self-start">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="px-5 py-2.5">Kod &amp; Tavsif</th>
                        <th className="px-4 py-2.5 text-right">Chegirma</th>
                        <th className="px-4 py-2.5 text-right">Min. Buyurtma</th>
                        <th className="px-4 py-2.5">Foydalanish</th>
                        <th className="px-4 py-2.5 text-center">Holat</th>
                        <th className="px-5 py-2.5 text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {(dashboard?.promos || []).map((pr: any) => {
                        const pct = pr.maxUses > 0 ? Math.min(100, Math.round((pr.redemptionsCount / pr.maxUses) * 100)) : 0;
                        return (
                          <tr key={pr.id} className="hover:bg-slate-50/80">
                            <td className="px-5 py-3">
                              <div className="font-mono font-bold text-slate-900">{pr.code}</div>
                              <div className="text-[11px] text-slate-500">{pr.title}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {pr.discountType === "percent"
                                ? `${pr.value}%`
                                : pr.discountType === "fixed"
                                ? formatUZS(pr.value)
                                : `+${pr.value.toLocaleString()} tanga`}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                              {formatUZS(pr.minOrderAmount)}
                            </td>
                            <td className="px-4 py-3 min-w-[140px]">
                              <div className="flex justify-between text-[11px] font-mono tabular-nums mb-1">
                                <span>
                                  {pr.redemptionsCount} / {pr.maxUses}
                                </span>
                                <span>{pct}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div style={{ width: `${pct}%` }} className="h-full bg-slate-900 rounded-full" />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/marketing/promos/${pr.id}`, {
                                      method: "PATCH",
                                      body: JSON.stringify({ isActive: !pr.isActive }),
                                    });
                                    await loadDashboard(periodDays);
                                  } catch (err: any) {
                                    showToast(err?.message || "Promokodni yangilab bo'lmadi.");
                                  }
                                }}
                                className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                                  pr.isActive
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                    : "bg-slate-100 border-slate-200 text-slate-600"
                                }`}
                              >
                                {pr.isActive ? "Faol" : "To'xtatilgan"}
                              </button>
                            </td>
                            <td className="px-5 py-3 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/marketing/promos/${pr.id}`, { method: "DELETE" });
                                    setDashboard((prev: any) =>
                                      prev
                                        ? {
                                            ...prev,
                                            promos: (prev.promos || []).filter((x: any) => x.id !== pr.id),
                                          }
                                        : prev
                                    );
                                    showToast("Promokod o'chirildi.");
                                    await loadDashboard(periodDays);
                                  } catch (err: any) {
                                    showToast(err?.message || "Promokodni o'chirib bo'lmadi.");
                                  }
                                }}
                                className="p-1.5 rounded border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* 5. AUDIENCE INSIGHTS & TELEGRAM CAMPAIGN STUDIO                 */}
          {/* =============================================================== */}
          {section === "audience" && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              {/* Left: Audience Segments & Insights */}
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">Mijoz Segmentlari</h2>
                  <div className="divide-y divide-slate-100 text-xs">
                    <div className="py-2.5 flex justify-between">
                      <span className="text-slate-600">Promo obunachilar (Telegram)</span>
                      <strong className="font-mono tabular-nums text-slate-900">
                        {dashboard?.audience?.promoOptInSubscribersCount || 0} ta
                      </strong>
                    </div>
                    <div className="py-2.5 flex justify-between">
                      <span className="text-slate-600">Hali buyurtma bermaganlar</span>
                      <strong className="font-mono tabular-nums text-amber-700">
                        {dashboard?.audience?.zeroOrderCustomersCount || 0} ta
                      </strong>
                    </div>
                    <div className="py-2.5 flex justify-between">
                      <span className="text-slate-600">Qayta xaridorlar (2+ buyurtma)</span>
                      <strong className="font-mono tabular-nums text-emerald-700">
                        {dashboard?.audience?.repeatBuyersCount || 0} ta
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Mijozlar Sevimli Ta&apos;mlari</h3>
                  <div className="space-y-2">
                    {(dashboard?.audience?.topFlavors || []).length === 0 ? (
                      <p className="text-xs text-slate-400">Ma&apos;lumot yig&apos;ilmoqda</p>
                    ) : (
                      (dashboard?.audience?.topFlavors || []).map((fl: any) => (
                        <div key={fl.name} className="flex items-center justify-between text-xs">
                          <span className="text-slate-700">{fl.name}</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">{fl.count}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">Yaqin Tug&apos;ilgan Kunlar (30k)</h3>
                    <Calendar className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {(dashboard?.audience?.upcomingBirthdays || []).length === 0 ? (
                      <p className="text-xs text-slate-400">Yaqin kunlarda eslatmalar yo&apos;q</p>
                    ) : (
                      (dashboard?.audience?.upcomingBirthdays || []).map((b: any) => (
                        <div key={b.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                          <div>
                            <div className="font-semibold text-slate-800">{b.friendName}</div>
                            <div className="text-[11px] text-slate-500">{b.relation || "Yaqin inson"}</div>
                          </div>
                          <span className="font-mono font-semibold text-amber-700 tabular-nums">
                            {b.daysLeft === 0 ? "Bugun!" : `${b.daysLeft} kundan so'ng`}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Telegram Campaign Studio + Audit Trail */}
              <div className="xl:col-span-2 space-y-6">
                <form
                  onSubmit={sendCampaignBroadcast}
                  className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Telegram Bot Kampaniya &amp; Aksiya Yuborish
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Segmentlangan mijozlarga rasm, promokod va to&apos;g&apos;ridan-to&apos;g&apos;ri ilova tugmasi bilan xabar yuboring
                      </p>
                    </div>
                    {campTargetCount !== null && (
                      <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-800 tabular-nums">
                        Qamrov: {campTargetCount} ta obunachi
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Auditoriya Segmenti</label>
                      <select
                        value={campSegment}
                        onChange={(e) => setCampSegment(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                      >
                        <option value="promo_subscribers">Barcha Promo Obunachilar</option>
                        <option value="zero_orders">Buyurtma bermaganlar (Yangi)</option>
                        <option value="repeat_buyers">Doimiy xaridorlar (2+)</option>
                        <option value="test_self">Test (Faqat o&apos;zimga yuborish)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Biriktiriladigan Mahsulot</label>
                      <select
                        value={campProductId}
                        onChange={(e) => setCampProductId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                      >
                        <option value="">Umumiy katalog havolasi</option>
                        {(dashboard?.products || []).slice(0, 60).map((p: any) => (
                          <option key={p.id} value={String(p.id)}>
                            {p.name} ({formatCompactUZS(p.price)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Promokod (ixtiyoriy)</label>
                      <select
                        value={campPromoCode}
                        onChange={(e) => setCampPromoCode(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                      >
                        <option value="">Promokodsiz</option>
                        {(dashboard?.promos || [])
                          .filter((pr: any) => pr.isActive)
                          .map((pr: any) => (
                            <option key={pr.id} value={pr.code}>
                              {pr.code} — {pr.title}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kampaniya Sarlavhasi</label>
                    <input
                      type="text"
                      value={campTitle}
                      onChange={(e) => setCampTitle(e.target.value)}
                      placeholder="masalan: Dam olish kunlari maxsus shirinliklar aksiyasi!"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Xabar Matni</label>
                    <textarea
                      required
                      rows={4}
                      value={campMessage}
                      onChange={(e) => setCampMessage(e.target.value)}
                      placeholder="Mijozlarni jalb qiluvchi aksiya matnini yozing..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="submit"
                      disabled={campSending}
                      className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{campSending ? "Yuborilmoqda..." : "Telegram Orqali Yuborish"}</span>
                    </button>
                  </div>
                </form>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">So&apos;nggi Marketing Harakatlari</h3>
                  <div className="divide-y divide-slate-100 text-xs">
                    {(dashboard?.audience?.recentCampaignLogs || []).length === 0 ? (
                      <p className="text-slate-400 py-3">Hozircha harakatlar qayd etilmagan</p>
                    ) : (
                      (dashboard?.audience?.recentCampaignLogs || []).map((log: any) => (
                        <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800">{log.actor}</span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-slate-600">{log.details || log.action}</span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                            {new Date(log.createdAt).toLocaleString("ru-RU", {
                              day: "2-digit",
                              month: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* 6. TEAM CREDENTIALS (ADMIN ONLY)                                */}
          {/* =============================================================== */}
          {section === "team" && viewerIsAdmin && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <form
                onSubmit={createOrAssignTeamMember}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
              >
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Marketingchi Qo&apos;shish</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Marketing panelga kiruvchi xodim uchun login/parol yarating yoki mavjud Telegram mijozni tayinlang
                  </p>
                </div>

                <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setTeamMode("new")}
                    className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                      teamMode === "new" ? "bg-white text-slate-900 border border-slate-200" : "text-slate-600"
                    }`}
                  >
                    Yangi Hisob
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeamMode("existing")}
                    className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                      teamMode === "existing" ? "bg-white text-slate-900 border border-slate-200" : "text-slate-600"
                    }`}
                  >
                    Mavjud Mijoz
                  </button>
                </div>

                {teamMode === "existing" ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Foydalanuvchi Tanlang</label>
                    <select
                      required
                      value={teamUserId}
                      onChange={(e) => setTeamUserId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="">Tanlang...</option>
                      {(dashboard?.assignableUsers || []).map((u: any) => (
                        <option key={u.id} value={String(u.id)}>
                          {u.firstName} {u.lastName || ""} {u.telegramUsername ? `(@${u.telegramUsername})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Ism</label>
                      <input
                        type="text"
                        required
                        value={teamFirstName}
                        onChange={(e) => setTeamFirstName(e.target.value)}
                        placeholder="Madina"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Familiya</label>
                      <input
                        type="text"
                        value={teamLastName}
                        onChange={(e) => setTeamLastName(e.target.value)}
                        placeholder="Karimova"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Veb Kirish Logini (username)
                  </label>
                  <input
                    type="text"
                    required={teamMode === "new"}
                    value={teamStaffUsername}
                    onChange={(e) => setTeamStaffUsername(e.target.value)}
                    placeholder="madina_smm"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Parol (kamida 6 belgi)
                  </label>
                  <input
                    type="password"
                    required={teamMode === "new"}
                    minLength={6}
                    value={teamPassword}
                    onChange={(e) => setTeamPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Lavozim</label>
                  <select
                    value={teamRole}
                    onChange={(e) => setTeamRole(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="marketer">Marketingchi (Faqat Marketing Panel)</option>
                    <option value="manager">Menejer (Admin + Marketing)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={savingTeam}
                  className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{savingTeam ? "Saqlanmoqda..." : "Jamoaga Qo'shish"}</span>
                </button>
              </form>

              <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden self-start">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Marketing va Boshqaruv Jamoasi</h2>
                    <p className="text-xs text-slate-500">
                      /marketing havolasiga kirish huquqiga ega barcha xodimlar
                    </p>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {(dashboard?.team || []).map((m: any) => (
                    <div key={m.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {m.firstName} {m.lastName || ""}
                          {m.isMasterAdmin && (
                            <span className="ml-2 font-mono text-[10px] text-amber-700 font-bold">
                              MASTER ADMIN
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          Rol: {m.role} · Login: {m.staffUsername || "yo'q"} ·{" "}
                          {m.telegramUsername ? `@${m.telegramUsername}` : m.telegramId ? `TG:${m.telegramId}` : "Veb hisob"}
                        </div>
                      </div>

                      {m.role !== "admin" && !m.isMasterAdmin && (
                        <div className="flex items-center gap-2">
                          {resetMemberId === m.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="password"
                                minLength={6}
                                value={resetPasswordInput}
                                onChange={(e) => setResetPasswordInput(e.target.value)}
                                placeholder="Yangi parol"
                                className="px-2.5 py-1 rounded border border-slate-300 text-xs w-32"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  if (resetPasswordInput.length < 6) {
                                    showToast("Parol kamida 6 ta belgi bo'lishi kerak.");
                                    return;
                                  }
                                  await apiFetch(`/api/marketing/team/${m.id}`, {
                                    method: "PATCH",
                                    body: JSON.stringify({ password: resetPasswordInput }),
                                  });
                                  setResetMemberId(null);
                                  setResetPasswordInput("");
                                  showToast("Parol yangilandi!");
                                }}
                                className="px-2.5 py-1 rounded bg-slate-900 text-white font-semibold cursor-pointer"
                              >
                                Saqlash
                              </button>
                              <button
                                type="button"
                                onClick={() => setResetMemberId(null)}
                                className="px-2 py-1 rounded border border-slate-200 text-slate-600 cursor-pointer"
                              >
                                Bekor
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetMemberId(m.id);
                                  setResetPasswordInput("");
                                }}
                                className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
                              >
                                Parol o&apos;zgartirish
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/marketing/team/${m.id}`, {
                                    method: "PATCH",
                                    body: JSON.stringify({ role: "customer" }),
                                  });
                                  showToast(`${m.firstName} roldan bo'shatildi.`);
                                  await loadDashboard(periodDays);
                                }}
                                className="px-2.5 py-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 font-medium cursor-pointer"
                              >
                                Ruxsatni olish
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* =================================================================== */}
      {/* SLIDE-OVER PRODUCT MERCHANDISING EDITOR                             */}
      {/* =================================================================== */}
      {editingProduct && (
        <div className="fixed inset-0 z-[70] bg-slate-950/50 flex justify-end">
          <div className="w-full max-w-lg bg-white h-full overflow-y-auto p-6 space-y-5 border-l border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Mahsulot Merchandising Tahriri</h3>
                <p className="text-xs text-slate-500">#{editingProduct.id} · {editingProduct.seller}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={saveProductEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nomi</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kategoriya</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    {(dashboard?.categories || []).map((c: any) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sotuv Narxi (so&apos;m)</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Qoldiq (stock)</label>
                  <input
                    type="number"
                    min={0}
                    value={editStock}
                    onChange={(e) => setEditStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vazn / O&apos;lcham</label>
                  <input
                    type="text"
                    value={editWeight}
                    onChange={(e) => setEditWeight(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tayyorlash vaqti</label>
                  <input
                    type="text"
                    value={editPrepTime}
                    onChange={(e) => setEditPrepTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Sotuv Tavsifi (SEO / Vitrina)</label>
                <textarea
                  rows={4}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Teglar (vergul bilan ajrating)
                </label>
                <input
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  placeholder="tugilgan kun, shokoladli, bento, tezkor"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Auditoriya Jinsi</label>
                  <select
                    value={editGender}
                    onChange={(e) => setEditGender(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="unisex">Barcha uchun (Unisex)</option>
                    <option value="female">Ayollar / Qizlar</option>
                    <option value="male">Erkaklar / Yigitlar</option>
                    <option value="kids">Bolalar</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vitrina Holati</label>
                  <div className="flex flex-col gap-2 pt-1 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editActive}
                        onChange={(e) => setEditActive(e.target.checked)}
                      />
                      <span>Sayt vitrinasida faol</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer text-amber-800 font-medium">
                      <input
                        type="checkbox"
                        checked={editSpecialOffer}
                        onChange={(e) => setEditSpecialOffer(e.target.checked)}
                      />
                      <span>Maxsus takliflar (🔥)</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingProduct ? "Saqlanmoqda..." : "O'zgarishlarni Saqlash"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SMM POST & QR GENERATOR MODAL                                       */}
      {/* =================================================================== */}
      {smmProduct && (
        <div className="fixed inset-0 z-[70] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={smmProduct.imageUrl}
                  alt={smmProduct.name}
                  className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    SMM Post &amp; QR Studiyasi: {smmProduct.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {formatUZS(smmProduct.price)} · {smmProduct.seller}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSmmProduct(null);
                  setSmmResult(null);
                }}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Post Formati</label>
                <div className="grid grid-cols-3 p-1 rounded-lg bg-slate-100 border border-slate-200 text-xs">
                  {(["telegram", "instagram", "promo"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => openSmmStudio(smmProduct, t, smmPromoCode)}
                      className={`py-1.5 rounded font-semibold capitalize cursor-pointer ${
                        smmTone === t ? "bg-white text-slate-900 border border-slate-200" : "text-slate-600"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Promokod biriktirish</label>
                <select
                  value={smmPromoCode}
                  onChange={(e) => openSmmStudio(smmProduct, smmTone, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                >
                  <option value="">Promokodsiz</option>
                  {(dashboard?.promos || [])
                    .filter((pr: any) => pr.isActive)
                    .map((pr: any) => (
                      <option key={pr.id} value={pr.code}>
                        {pr.code} ({pr.title})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {smmLoading ? (
              <div className="py-12 text-center text-xs text-slate-500">
                SMM matni va QR kodi tayyorlanmoqda...
              </div>
            ) : smmResult ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center gap-3 text-center">
                  <img
                    src={smmResult.qrDataUrl}
                    alt="QR Code"
                    className="w-40 h-40 rounded-lg border border-slate-200 bg-white p-1"
                  />
                  <a
                    href={smmResult.qrDataUrl}
                    download={`sweetmarket-qr-${smmProduct.id}.png`}
                    className="w-full py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>QR Yuklab Olish</span>
                  </a>
                </div>

                <div className="md:col-span-2 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Kuzatuv Havolasi (UTM)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={smmResult.productUrl}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => copyTextToClipboard(smmResult.productUrl, "smm-url")}
                        className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedField === "smm-url" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>Nusxa</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700">
                        Tayyor Post Matni
                      </label>
                      {smmResult.usedAi && (
                        <span className="text-[11px] font-medium text-amber-700 inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3" /> AI bilan yozilgan
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={8}
                      value={smmResult.copyText}
                      onChange={(e) =>
                        setSmmResult((prev) => (prev ? { ...prev, copyText: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-xs leading-relaxed"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openSmmStudio(smmProduct, smmTone, smmPromoCode)}
                      className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Qayta Generatsiya</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyTextToClipboard(smmResult.copyText, "smm-copy")}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Post Matnini Nusxalash</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
