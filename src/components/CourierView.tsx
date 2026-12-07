import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Package,
  Phone,
  RefreshCw,
  ShieldAlert,
  Store,
  Truck,
} from "lucide-react";

interface CourierOrder {
  id: number;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  totalAmount: number;
  deliverySpeed: string;
  deliveryAddress: string;
  scheduledDeliveryAt?: string | null;
  courierName?: string | null;
  customerName: string;
  customerPhone?: string | null;
  restaurantName: string;
  restaurantAddress: string;
  restaurantPhone?: string | null;
  itemsJson?: Array<{ name: string; quantity: number; unitPrice: number }>;
  createdAt: string;
}

export const CourierView: React.FC<{ onExitCourier?: () => void }> = ({ onExitCourier }) => {
  const [orders, setOrders] = useState<CourierOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<"active" | "delivering" | "completed">("active");
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [markCodPaid, setMarkCodPaid] = useState<Record<number, boolean>>({});

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/courier/orders", { credentials: "include" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Kuryer buyurtmalarini yuklab bo'lmadi.");
      }
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch (err: any) {
      setErrorMsg(err.message || "Xatolik yuz berdi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (order: CourierOrder, nextStatus: "delivering" | "completed") => {
    setUpdatingId(order.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/courier/orders/${order.id}/status`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          markCashPaid: Boolean(markCodPaid[order.id]),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Holatni yangilab bo'lmadi.");
      await loadOrders();
    } catch (err: any) {
      setErrorMsg(err.message || "Xatolik yuz berdi.");
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (filter === "active") return ["pending", "preparing", "delivering"].includes(o.status);
    if (filter === "delivering") return o.status === "delivering";
    return o.status === "completed";
  });

  const activeCount = orders.filter((o) => ["pending", "preparing", "delivering"].includes(o.status)).length;
  const deliveringCount = orders.filter((o) => o.status === "delivering").length;
  const completedCount = orders.filter((o) => o.status === "completed").length;

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#23140B]">
      <header className="sticky top-0 z-20 border-b border-[#E6DCD0] bg-white/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-center gap-3">
            <a
              href="/"
              onClick={(e) => {
                if (onExitCourier) {
                  e.preventDefault();
                  onExitCourier();
                }
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] text-[#4B2510]"
              aria-label="Orqaga"
            >
              <ArrowLeft className="h-4 w-4" />
            </a>
            <div>
              <h1
                className="text-lg font-bold text-[#4B2510]"
                style={{ fontFamily: "'Fraunces', serif" }}
              >
                Kuryer Kabineti
              </h1>
              <p className="text-[11px] font-medium text-[#7B6251]">
                Jonli yetkazib berish marshrutlari
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadOrders}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3 py-2 text-xs font-bold text-[#4B2510]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Yangilash
          </button>
        </div>

        <div className="mx-auto mt-3 grid max-w-3xl grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setFilter("active")}
            className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
              filter === "active"
                ? "bg-[#4B2510] text-white"
                : "bg-[#FAF6F0] text-[#5A4232]"
            }`}
          >
            Faol ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter("delivering")}
            className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
              filter === "delivering"
                ? "bg-[#4B2510] text-white"
                : "bg-[#FAF6F0] text-[#5A4232]"
            }`}
          >
            Yo'lda ({deliveringCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter("completed")}
            className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
              filter === "completed"
                ? "bg-[#4B2510] text-white"
                : "bg-[#FAF6F0] text-[#5A4232]"
            }`}
          >
            Yetkazildi ({completedCount})
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        {errorMsg && (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">{errorMsg}</p>
              <p className="mt-1 text-xs">
                Bu bo'limga kirish uchun hisobingizga Kuryer yoki Admin huquqi biriktirilgan
                bo'lishi kerak.
              </p>
              <a
                href="/"
                className="mt-2 inline-block text-xs font-bold underline"
              >
                Bosh sahifada tizimga kirish
              </a>
            </div>
          </div>
        )}

        {!loading && !errorMsg && filteredOrders.length === 0 && (
          <div className="rounded-3xl border border-[#E6DCD0] bg-white p-10 text-center">
            <Truck className="mx-auto h-10 w-10 text-[#A88F7B]" />
            <p className="mt-3 text-base font-bold text-[#23140B]">
              Hozircha bu bo'limda buyurtmalar yo'q
            </p>
            <p className="mt-1 text-xs text-[#6E5645]">
              Yangi buyurtmalar paydo bo'lganda shu yerda ko'rinadi.
            </p>
          </div>
        )}

        {filteredOrders.map((ord) => {
          const isUpdating = updatingId === ord.id;
          const isPickup = ord.deliverySpeed === "pickup";
          const isCash = (ord.paymentMethod || "").toLowerCase().includes("naqd");
          return (
            <div
              key={ord.id}
              className="rounded-3xl border border-[#DFD3C5] bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1E9DF] pb-3">
                <div>
                  <span className="font-mono text-base font-bold text-[#4B2510]">
                    {ord.orderNumber}
                  </span>
                  <span className="ml-2 text-xs text-[#7B6251]">
                    {new Date(ord.createdAt).toLocaleTimeString("uz-UZ", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <span className="rounded-lg bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#4B2510]">
                  {ord.status === "pending"
                    ? "Qabul qilingan"
                    : ord.status === "preparing"
                    ? "Tayyorlanmoqda"
                    : ord.status === "delivering"
                    ? "Yo'lda 🚚"
                    : "Yetkazildi ✅"}
                </span>
              </div>

              <div className="mt-3 space-y-2.5 text-xs text-[#4A372B]">
                <div className="flex items-start gap-2">
                  <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#8E5B37]" />
                  <div>
                    <span className="font-bold text-[#23140B]">Olish joyi:</span>{" "}
                    {ord.restaurantName} ({ord.restaurantAddress})
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <span className="font-bold text-[#23140B]">
                      {isPickup ? "Olib ketish:" : "Yetkazish manzili:"}
                    </span>{" "}
                    {ord.deliveryAddress}
                    {ord.scheduledDeliveryAt && (
                      <span className="ml-1.5 inline-flex items-center gap-1 font-semibold text-[#4B2510]">
                        <Clock className="h-3 w-3" /> {ord.scheduledDeliveryAt}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[#FAF6F0] px-3 py-2">
                  <div>
                    <p className="font-bold text-[#23140B]">{ord.customerName}</p>
                    <p className="text-[11px] text-[#6E5645]">
                      {ord.paymentMethod} •{" "}
                      {ord.paymentStatus === "paid" ? "To'langan ✓" : "To'lov kutilmoqda"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-bold tabular-nums text-[#4B2510]">
                      {Number(ord.totalAmount || 0).toLocaleString()} so'm
                    </p>
                    {ord.customerPhone && (
                      <a
                        href={`tel:${ord.customerPhone.replace(/\s+/g, "")}`}
                        className="mt-0.5 inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {ord.customerPhone}
                      </a>
                    )}
                  </div>
                </div>

                {Array.isArray(ord.itemsJson) && ord.itemsJson.length > 0 && (
                  <div className="flex items-start gap-2 pt-1 text-[11px] text-[#6E5645]">
                    <Package className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {ord.itemsJson.map((it) => `${it.name} ×${it.quantity}`).join(", ")}
                    </span>
                  </div>
                )}
              </div>

              {ord.status !== "completed" && (
                <div className="mt-4 space-y-2.5 border-t border-[#F1E9DF] pt-3">
                  {isCash && ord.paymentStatus !== "paid" && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#4B2510]">
                      <input
                        type="checkbox"
                        checked={Boolean(markCodPaid[ord.id])}
                        onChange={(e) =>
                          setMarkCodPaid((prev) => ({ ...prev, [ord.id]: e.target.checked }))
                        }
                        className="h-4 w-4 accent-[#4B2510]"
                      />
                      Naqd to'lov qabul qilindi (to'langan deb belgilash)
                    </label>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {ord.status !== "delivering" && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleStatusChange(ord, "delivering")}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#4B2510] bg-white px-4 py-2.5 text-xs font-bold text-[#4B2510] hover:bg-[#FAF6F0] disabled:opacity-50"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Yo'lga chiqdim
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleStatusChange(ord, "completed")}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Yetkazildi
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </main>
    </div>
  );
};

export default CourierView;
