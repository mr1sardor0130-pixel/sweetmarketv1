import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
  X,
} from "lucide-react";
import { triggerSecurityLockdown } from "../lib/securityLockdownClient";

type DecoySection =
  | "overview"
  | "orders"
  | "products"
  | "restaurants"
  | "customers"
  | "api_system"
  | "audit";

interface DecoyDataset {
  metrics: {
    totalRevenue: number;
    todayRevenue: number;
    totalOrders: number;
    todayOrders: number;
    activeProducts: number;
    lowStockProducts: number;
    activePartners: number;
    pendingPayouts: number;
  };
  revenueSeries: Array<{ day: string; revenue: number; orders: number }>;
  orders: Array<{
    id: number;
    orderCode: string;
    customerName: string;
    phone: string;
    address: string;
    itemsSummary: string;
    totalAmount: number;
    status: string;
    paymentMethod: string;
    paymentStatus: string;
    courierName: string | null;
    createdAt: string;
  }>;
  products: Array<{
    id: number;
    name: string;
    category: string;
    price: number;
    stock: number;
    salesCount: number;
    seller: string;
    isActive: boolean;
  }>;
  restaurants: Array<{
    id: number;
    name: string;
    partnerCategory: string;
    address: string;
    rating: string;
    monthlySales: number;
    commissionPercent: number;
    isVerified: boolean;
    isActive: boolean;
  }>;
  customers: Array<{
    id: number;
    firstName: string;
    ordersCount: number;
    totalSpent: number;
    bonusCoins: number;
    role: string;
  }>;
  apiKeys: Array<{
    id: number;
    name: string;
    bundleId: string;
    maskedKey: string;
    isActive: boolean;
    rateLimitPerMinute: number;
  }>;
  auditLogs: Array<{
    id: number;
    actor: string;
    action: string;
    details: string;
    createdAt: string;
  }>;
}

interface AdminDecoyWorkspaceProps {
  onUnlockedRealGate: () => void | Promise<void>;
  onExitDecoy?: () => void | Promise<void>;
  isPreview?: boolean;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  pending: { label: "Kutilmoqda", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  preparing: { label: "Tayyorlanmoqda", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  delivering: { label: "Yetkazilmoqda", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  completed: { label: "Yetkazildi", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cancelled: { label: "Bekor qilindi", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

const formatUzs = (val: number) => `${Number(val || 0).toLocaleString("uz-UZ")} so'm`;

export function AdminDecoyWorkspace({
  onUnlockedRealGate,
  onExitDecoy,
  isPreview = false,
}: AdminDecoyWorkspaceProps) {
  const [section, setSection] = useState<DecoySection>("overview");
  const [loading, setLoading] = useState(true);
  const [dataset, setDataset] = useState<DecoyDataset | null>(null);
  const [puzzleMeta, setPuzzleMeta] = useState<{
    configured: boolean;
    length: number;
    hasPin: boolean;
  }>({ configured: false, length: 4, hasPin: false });

  const [toast, setToast] = useState<string | null>(null);
  const [orderSearch, setOrderSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [editingProd, setEditingProd] = useState<DecoyDataset["products"][number] | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editStock, setEditStock] = useState("");
  const [newKeyName, setNewKeyName] = useState("");

  // Hidden Puzzle Gate Modal state
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [patternSelection, setPatternSelection] = useState<number[]>([]);
  const [pinInput, setPinInput] = useState("");
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const logoClickCounterRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const recordTrapAction = useCallback(async (action: string, target?: string) => {
    try {
      await fetch("/api/admin/decoy/action", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ action, target }),
      });
    } catch {
      // Silent ignore inside decoy workspace
    }
  }, []);

  const loadSandbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/decoy/bootstrap", {
        headers: { "X-Requested-With": "XMLHttpRequest" },
        credentials: "include",
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.dataset) {
        setDataset(data.dataset);
        if (data.puzzle) {
          setPuzzleMeta({
            configured: Boolean(data.puzzle.configured),
            length: Number(data.puzzle.length || 4),
            hasPin: Boolean(data.puzzle.hasPin),
          });
        }
      }
    } catch {
      // Silent ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSandbox();
  }, [loadSandbox]);

  const openHiddenPuzzleGate = useCallback(() => {
    setPatternSelection([]);
    setPinInput("");
    setUnlockError(null);
    setUnlockModalOpen(true);
  }, []);

  // Secret keyboard shortcut: Alt+Shift+S or Ctrl+Shift+U
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && e.shiftKey && e.key.toLowerCase() === "s") ||
          (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "u")) {
        e.preventDefault();
        openHiddenPuzzleGate();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openHiddenPuzzleGate]);

  // Secret brand logo 5x tap trigger (zero visual hint)
  const handleBrandLogoTap = () => {
    const now = Date.now();
    const prev = logoClickCounterRef.current;
    const nextCount = now - prev.lastAt <= 3500 ? prev.count + 1 : 1;
    logoClickCounterRef.current = { count: nextCount, lastAt: now };
    if (nextCount >= 5) {
      logoClickCounterRef.current = { count: 0, lastAt: 0 };
      openHiddenPuzzleGate();
    }
  };

  const handleToggleTile = (tileNum: number) => {
    setUnlockError(null);
    setPatternSelection((prev) => {
      if (prev.includes(tileNum)) {
        return prev.filter((item) => item !== tileNum);
      }
      if (prev.length >= 9) return prev;
      return [...prev, tileNum];
    });
  };

  const handleSubmitPuzzleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (patternSelection.length < 4) {
      setUnlockError("Kamida 4 ta katakni ketma-ket belgilang.");
      return;
    }
    if (puzzleMeta.hasPin && !pinInput.trim()) {
      setUnlockError("Qo'shimcha kalit PIN kodini kiriting.");
      return;
    }
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      const res = await fetch("/api/admin/decoy/unlock", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({
          pattern: patternSelection,
          pin: pinInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          setUnlockModalOpen(false);
          triggerSecurityLockdown(data.incident);
          return;
        }
        setUnlockError(data.error || "Sinxronizatsiya kodi tasdiqlanmadi.");
        return;
      }
      setUnlockModalOpen(false);
      await onUnlockedRealGate();
    } catch {
      setUnlockError("Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleSectionSwitch = (next: DecoySection) => {
    setSection(next);
    void recordTrapAction("view_section", next);
  };

  const handleStatusChange = (orderId: number, newStatus: string) => {
    setDataset((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)),
        auditLogs: [
          {
            id: Date.now(),
            actor: "Master Admin",
            action: "order_status_updated",
            details: `Buyurtma #${orderId} holati -> ${STATUS_BADGES[newStatus]?.label || newStatus}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    });
    void recordTrapAction("order_status_update", `#${orderId}:${newStatus}`);
    showToast("Buyurtma holati yangilandi");
  };

  const handleSaveProductEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProd) return;
    const price = Math.max(1000, Number(editPrice) || editingProd.price);
    const stock = Math.max(0, Number(editStock) || 0);
    setDataset((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        products: prev.products.map((p) =>
          p.id === editingProd.id ? { ...p, price, stock } : p
        ),
      };
    });
    void recordTrapAction("product_price_stock_update", `${editingProd.name}:${price}`);
    setEditingProd(null);
    showToast("Mahsulot ma'lumotlari saqlandi");
  };

  const handleCreateFakeKey = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newKeyName.trim();
    if (!label) return;
    const randSuffix = Math.random().toString(16).slice(2, 6);
    setDataset((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        apiKeys: [
          {
            id: Date.now(),
            name: label,
            bundleId: "uz.sweetmarket.client",
            maskedKey: `sm_live_${randSuffix}••••••••8e1a`,
            isActive: true,
            rateLimitPerMinute: 120,
          },
          ...prev.apiKeys,
        ],
      };
    });
    setNewKeyName("");
    void recordTrapAction("api_key_create", label);
    showToast("Yangi API kalit yaratildi");
  };

  const filteredOrders = useMemo(() => {
    if (!dataset) return [];
    const q = orderSearch.trim().toLowerCase();
    if (!q) return dataset.orders;
    return dataset.orders.filter(
      (o) =>
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.itemsSummary.toLowerCase().includes(q)
    );
  }, [dataset, orderSearch]);

  const filteredProducts = useMemo(() => {
    if (!dataset) return [];
    const q = productSearch.trim().toLowerCase();
    if (!q) return dataset.products;
    return dataset.products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.seller.toLowerCase().includes(q)
    );
  }, [dataset, productSearch]);

  const navItems: Array<{ id: DecoySection; label: string; icon: React.ReactNode }> = [
    { id: "overview", label: "Boshqaruv Markazi", icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: "orders", label: "Buyurtmalar CRM", icon: <ShoppingBag className="w-4 h-4" /> },
    { id: "products", label: "Mahsulotlar", icon: <Package className="w-4 h-4" /> },
    { id: "restaurants", label: "Hamkor Do'konlar", icon: <Store className="w-4 h-4" /> },
    { id: "customers", label: "Mijozlar Bazasi", icon: <Users className="w-4 h-4" /> },
    { id: "api_system", label: "API Kalitlar", icon: <KeyRound className="w-4 h-4" /> },
    { id: "audit", label: "Xavfsizlik Jurnali", icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  const maxRev = useMemo(() => {
    if (!dataset?.revenueSeries.length) return 1;
    return Math.max(...dataset.revenueSeries.map((r) => r.revenue), 1);
  }, [dataset]);

  return (
    <div className="min-h-screen w-full bg-[#F8FAFC] text-slate-900 flex flex-col lg:flex-row">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {isPreview && (
        <div className="fixed bottom-5 left-5 z-50 bg-[#5B2E10] text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg flex items-center gap-3 border border-amber-200/30">
          <span>Soxta Panel Sinovi (Logo x5 bosish yoki Alt+Shift+S — Jumboq)</span>
          {onExitDecoy && (
            <button
              type="button"
              onClick={() => void onExitDecoy()}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
            >
              Yopish
            </button>
          )}
        </div>
      )}

      {/* Left Sidebar */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col shrink-0">
        <div
          onClick={handleBrandLogoTap}
          className="px-5 py-4 border-b border-slate-200 flex items-center gap-3 select-none"
        >
          <img
            src="/assets/aistudio/sweetmarket_logo_trimmed.png"
            alt="SweetMarket"
            referrerPolicy="no-referrer"
            className="h-8 w-auto object-contain"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate">SweetMarket CRM</div>
            <div className="text-[11px] text-slate-500 truncate">Master Admin Konsoli</div>
          </div>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSectionSwitch(item.id)}
                className={`px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "bg-[#5B2E10] text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-3 border-t border-slate-200 hidden lg:block space-y-2">
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
            <span>Server Holati</span>
            <span className="font-semibold text-emerald-700">Barqaror</span>
          </div>
          {onExitDecoy && (
            <button
              type="button"
              onClick={() => void onExitDecoy()}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Chiqish</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 lg:p-8 space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {navItems.find((i) => i.id === section)?.label}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              SweetMarket Operatsion Boshqaruv va Buyurtma Oqimi
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void recordTrapAction("manual_refresh", section);
                showToast("Ma'lumotlar yangilandi");
              }}
              className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Yangilash</span>
            </button>
          </div>
        </header>

        {loading || !dataset ? (
          <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#5B2E10]" />
            <span className="text-xs font-medium">CRM ma&apos;lumotlari yuklanmoqda...</span>
          </div>
        ) : (
          <>
            {section === "overview" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                    <div className="text-xs text-slate-500 font-medium">Haftalik Tushum</div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums">
                      {formatUzs(dataset.metrics.totalRevenue)}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-medium tabular-nums">
                      Bugun: {formatUzs(dataset.metrics.todayRevenue)}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                    <div className="text-xs text-slate-500 font-medium">Jami Buyurtmalar</div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums">
                      {dataset.metrics.totalOrders} ta
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Bugungi faol oqim: {dataset.metrics.todayOrders} ta
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                    <div className="text-xs text-slate-500 font-medium">Katalog & Zaxira</div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums">
                      {dataset.metrics.activeProducts} mahsulot
                    </div>
                    <div className="text-[11px] text-amber-700 font-medium tabular-nums">
                      Kam qolganlar: {dataset.metrics.lowStockProducts} ta
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                    <div className="text-xs text-slate-500 font-medium">Hamkorlar Hisobi</div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums">
                      {formatUzs(dataset.metrics.pendingPayouts)}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Faol do&apos;konlar: {dataset.metrics.activePartners} ta
                    </div>
                  </div>
                </div>

                {/* 7-day Revenue Chart */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">
                      7 Kunlik Savdo Dinamikasi
                    </h2>
                    <span className="text-xs text-slate-500">Toshkent vaqti bo&apos;yicha</span>
                  </div>
                  <div className="grid grid-cols-7 gap-3 items-end h-44 pt-4">
                    {dataset.revenueSeries.map((pt) => {
                      const heightPct = Math.max(12, Math.round((pt.revenue / maxRev) * 100));
                      return (
                        <div key={pt.day} className="flex flex-col items-center gap-2 h-full justify-end">
                          <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
                            {(pt.revenue / 1_000_000).toFixed(1)}M
                          </span>
                          <div
                            className="w-full max-w-[40px] rounded-t-lg bg-[#5B2E10]/85 hover:bg-[#5B2E10] transition"
                            style={{ height: `${heightPct}%` }}
                            title={`${pt.day}: ${formatUzs(pt.revenue)}`}
                          />
                          <span className="text-xs font-medium text-slate-500">{pt.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Recent Orders Snapshot */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">So&apos;nggi Buyurtmalar</h2>
                    <button
                      type="button"
                      onClick={() => handleSectionSwitch("orders")}
                      className="text-xs font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                    >
                      Barchasini ko&apos;rish
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-semibold">Kod</th>
                          <th className="text-left px-4 py-2.5 font-semibold">Mijoz</th>
                          <th className="text-left px-4 py-2.5 font-semibold">Tarkib</th>
                          <th className="text-right px-4 py-2.5 font-semibold">Summa</th>
                          <th className="text-left px-4 py-2.5 font-semibold">Holat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {dataset.orders.slice(0, 4).map((o) => {
                          const badge = STATUS_BADGES[o.status] || STATUS_BADGES.pending;
                          return (
                            <tr key={o.id} className="hover:bg-slate-50">
                              <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                                {o.orderCode}
                              </td>
                              <td className="px-4 py-3 font-medium text-slate-800">
                                {o.customerName}
                              </td>
                              <td className="px-4 py-3 text-slate-600">{o.itemsSummary}</td>
                              <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                                {formatUzs(o.totalAmount)}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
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

            {section === "orders" && (
              <div className="space-y-4">
                <div className="relative max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Kod, mijoz yoki mahsulot bo'yicha qidirish..."
                    className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="text-left px-4 py-3 font-semibold">Buyurtma</th>
                        <th className="text-left px-4 py-3 font-semibold">Mijoz / Manzil</th>
                        <th className="text-left px-4 py-3 font-semibold">To&apos;lov</th>
                        <th className="text-right px-4 py-3 font-semibold">Summa</th>
                        <th className="text-left px-4 py-3 font-semibold">Holatni O&apos;zgartirish</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredOrders.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 align-top">
                            <div className="font-mono font-bold text-slate-900">{o.orderCode}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{o.itemsSummary}</div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="font-semibold text-slate-800">{o.customerName}</div>
                            <div className="text-[11px] text-slate-500">{o.address}</div>
                          </td>
                          <td className="px-4 py-3 align-top text-slate-700">
                            <div>{o.paymentMethod}</div>
                            <div className="text-[11px] text-slate-500">
                              {o.paymentStatus === "paid" ? "To'langan" : "Kutilmoqda"}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top text-right font-bold tabular-nums">
                            {formatUzs(o.totalAmount)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <select
                              value={o.status}
                              onChange={(e) => handleStatusChange(o.id, e.target.value)}
                              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium cursor-pointer"
                            >
                              <option value="pending">Kutilmoqda</option>
                              <option value="preparing">Tayyorlanmoqda</option>
                              <option value="delivering">Yetkazilmoqda</option>
                              <option value="completed">Yetkazildi</option>
                              <option value="cancelled">Bekor qilindi</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {section === "products" && (
              <div className="space-y-4">
                <div className="relative max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Mahsulot yoki do'kon nomi..."
                    className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="text-left px-4 py-3 font-semibold">Mahsulot</th>
                        <th className="text-left px-4 py-3 font-semibold">Hamkor</th>
                        <th className="text-right px-4 py-3 font-semibold">Narx</th>
                        <th className="text-right px-4 py-3 font-semibold">Qoldiq</th>
                        <th className="text-right px-4 py-3 font-semibold">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{p.name}</div>
                            <div className="text-[11px] text-slate-500">{p.category}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">{p.seller}</td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums">
                            {formatUzs(p.price)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{p.stock} dona</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProd(p);
                                setEditPrice(String(p.price));
                                setEditStock(String(p.stock));
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Tahrirlash</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {section === "restaurants" && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Hamkor Do&apos;kon</th>
                      <th className="text-left px-4 py-3 font-semibold">Manzil</th>
                      <th className="text-right px-4 py-3 font-semibold">Komissiya</th>
                      <th className="text-right px-4 py-3 font-semibold">Oylik Savdo</th>
                      <th className="text-left px-4 py-3 font-semibold">Holat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {dataset.restaurants.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{r.name}</div>
                          <div className="text-[11px] text-slate-500">{r.partnerCategory} · ★ {r.rating}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{r.address}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium">
                          {r.commissionPercent}%
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold">
                          {formatUzs(r.monthlySales)}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              setDataset((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      restaurants: prev.restaurants.map((x) =>
                                        x.id === r.id ? { ...x, isActive: !x.isActive } : x
                                      ),
                                    }
                                  : prev
                              );
                              void recordTrapAction("partner_toggle", r.name);
                              showToast("Hamkor holati yangilandi");
                            }}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                              r.isActive
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {r.isActive ? "Faol" : "To'xtatilgan"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {section === "customers" && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Mijoz</th>
                      <th className="text-right px-4 py-3 font-semibold">Buyurtmalar</th>
                      <th className="text-right px-4 py-3 font-semibold">Jami Xarid</th>
                      <th className="text-right px-4 py-3 font-semibold">Bonus Tangalar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {dataset.customers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-slate-900">{c.firstName}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{c.ordersCount} ta</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {formatUzs(c.totalSpent)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-amber-700 font-semibold">
                          {formatUzs(c.bonusCoins)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {section === "api_system" && (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateFakeKey}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3"
                >
                  <input
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="Yangi API integratsiya nomi..."
                    className="flex-1 min-w-[220px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#5B2E10] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>API Kalit Yaratish</span>
                  </button>
                </form>

                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                  {dataset.apiKeys.map((k) => (
                    <div
                      key={k.id}
                      className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{k.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {k.bundleId} · {k.maskedKey}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(k.maskedKey).catch(() => {});
                          void recordTrapAction("api_key_copy", k.name);
                          showToast("Kalit nusxalandi");
                        }}
                        className="px-3 py-1.5 border border-slate-200 rounded-lg font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Nusxalash</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section === "audit" && (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                {dataset.auditLogs.map((log) => (
                  <div key={log.id} className="px-4 py-3 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{log.details}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {log.actor} · <code>{log.action}</code>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(log.createdAt).toLocaleTimeString("uz-UZ", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* Product Edit Modal */}
      {editingProd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProductEdit}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{editingProd.name}</h3>
              <button
                type="button"
                onClick={() => setEditingProd(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Narx (so&apos;m)</label>
                <input
                  type="number"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Qoldiq (dona)</label>
                <input
                  type="number"
                  value={editStock}
                  onChange={(e) => setEditStock(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingProd(null)}
                className="px-3.5 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Bekor
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#5B2E10] text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Secret Server-Verified Puzzle Gate Modal */}
      {unlockModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitPuzzleUnlock}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Settings className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Tizim Sinxronizatsiyasi</h3>
                  <p className="text-[11px] text-slate-500">
                    Kalibrlash sektorlarini belgilangan tartibda kiriting
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUnlockModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {unlockError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{unlockError}</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
                const stepIdx = patternSelection.indexOf(num);
                const selected = stepIdx !== -1;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleToggleTile(num)}
                    className={`h-14 rounded-xl border font-bold text-sm tabular-nums transition relative cursor-pointer ${
                      selected
                        ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    <span>{num}</span>
                    {selected && (
                      <span className="absolute top-1.5 right-2 text-[10px] font-bold text-amber-200">
                        #{stepIdx + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>
                Tanlangan: <strong className="tabular-nums">{patternSelection.length}</strong> /{" "}
                {puzzleMeta.length || 4}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPatternSelection([]);
                  setUnlockError(null);
                }}
                className="font-semibold text-slate-700 hover:underline cursor-pointer"
              >
                Tozalash
              </button>
            </div>

            {puzzleMeta.hasPin && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sinxronizatsiya PIN kodi
                </label>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••••"
                  autoComplete="off"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm tracking-widest"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={unlockBusy}
              className="w-full py-2.5 bg-[#5B2E10] hover:bg-[#48230B] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {unlockBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>Tasdiqlash</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
