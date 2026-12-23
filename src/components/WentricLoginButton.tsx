import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";

export interface WentricAuthPayload {
  user: any;
  canAccessAdmin?: boolean;
  canAccessMarketing?: boolean;
  isMasterAdmin?: boolean;
}

interface WentricLoginButtonProps {
  variant?: "desktop-card" | "mobile-card" | "modal-button";
  onSuccess: (payload: WentricAuthPayload) => void;
  onError?: (message: string) => void;
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export const WentricLoginButton: React.FC<WentricLoginButtonProps> = ({
  variant = "desktop-card",
  onSuccess,
  onError,
}) => {
  const [connecting, setConnecting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const syncWentricSession = async () => {
    try {
      const statusRes = await fetch("/api/auth/wentric/status", {
        credentials: "include",
      });
      if (!statusRes.ok) return false;
      const data = await statusRes.json();
      if (data?.connected && data?.user) {
        onSuccess({
          user: data.user,
          canAccessAdmin: Boolean(data.canAccessAdmin),
          canAccessMarketing: Boolean(data.canAccessMarketing),
          isMasterAdmin: Boolean(data.isMasterAdmin),
        });
        return true;
      }
    } catch {
      // Ignore transient close check error
    }
    return false;
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        void syncWentricSession();
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        onError?.(String(event.data?.error || "Wentric orqali kirishda xatolik yuz berdi."));
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      stopPolling();
    };
  }, [onSuccess, onError]);

  const handleConnect = async () => {
    if (connecting) return;
    setConnecting(true);
    try {
      const res = await fetch("/api/auth/wentric/url", {
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || "Wentric avtorizatsiya havolasini olib bo'lmadi.");
      }

      const popup = window.open(
        String(data.url),
        "wentric_oauth_popup",
        "width=520,height=680"
      );
      if (!popup) {
        setConnecting(false);
        onError?.("Brauzerda qalqib chiquvchi oynalarga (popup) ruxsat bering.");
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await syncWentricSession();
      }, 500);
    } catch (err: any) {
      setConnecting(false);
      onError?.(err?.message || "Wentric orqali kirishda xatolik yuz berdi.");
    }
  };

  if (variant === "modal-button") {
    return (
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="w-full py-3 bg-[#1E1410] hover:bg-[#2F2019] text-white font-bold text-xs rounded-2xl shadow-sm transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
      >
        {connecting ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <img
            src="/assets/wentric-logo.jpg"
            alt="Wentric"
            className="w-4 h-4 rounded object-cover"
          />
        )}
        <span>{connecting ? "Wentric ochilmoqda..." : "Wentric ID orqali kirish"}</span>
      </button>
    );
  }

  if (variant === "mobile-card") {
    return (
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="w-full p-3.5 rounded-2xl bg-[#1E1410] hover:bg-[#2F2019] text-white shadow-md flex items-center justify-between cursor-pointer active:scale-[0.99] transition disabled:opacity-60"
      >
        <div className="flex items-center gap-3 text-left">
          <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0 overflow-hidden">
            {connecting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <img
                src="/assets/wentric-logo.jpg"
                alt="Wentric"
                className="w-7 h-7 rounded-lg object-cover"
              />
            )}
          </div>
          <div>
            <h4 className="text-xs font-extrabold">Wentric ID orqali kirish</h4>
            <p className="text-[10px] text-amber-100/80">
              {connecting ? "Avtorizatsiya oynasi kutilmoqda..." : "Yagona Wentric hisobingiz bilan kiring"}
            </p>
          </div>
        </div>
        <span className="text-[10px] font-extrabold bg-amber-100 text-[#1E1410] px-3 py-1 rounded-full shrink-0">
          {connecting ? "..." : "Kirish"}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleConnect}
      disabled={connecting}
      className="w-full p-4 rounded-2xl bg-[#1E1410] hover:bg-[#2F2019] text-white flex items-center justify-between cursor-pointer transition disabled:opacity-60"
    >
      <div className="flex items-center gap-3 text-left">
        {connecting ? (
          <Loader2 className="w-5 h-5 animate-spin shrink-0" />
        ) : (
          <img
            src="/assets/wentric-logo.jpg"
            alt="Wentric"
            className="w-7 h-7 rounded-lg object-cover shrink-0 border border-white/15"
          />
        )}
        <div>
          <p className="text-[14px] font-bold">Wentric ID orqali kirish</p>
          <p className="text-[12px] text-amber-100/80">
            {connecting ? "Avtorizatsiya oynasi kutilmoqda..." : "Yagona Wentric hisobingiz bilan tezkor kirish"}
          </p>
        </div>
      </div>
      <ArrowRight className="w-4 h-4 shrink-0" />
    </button>
  );
};
