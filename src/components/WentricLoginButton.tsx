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
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const mountedRef = useRef(true);
  const syncingRef = useRef(false);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const syncWentricSession = async (): Promise<boolean> => {
    if (syncingRef.current) return false;
    syncingRef.current = true;
    try {
      const statusRes = await fetch("/api/auth/wentric/status", {
        credentials: "include",
        cache: "no-store",
      });
      if (!statusRes.ok) return false;
      const data = await statusRes.json();
      if (data?.connected && data?.user) {
        stopPolling();
        try {
          if (popupRef.current && !popupRef.current.closed) {
            popupRef.current.close();
          }
        } catch {
          // Ignore cross-origin close restrictions
        }
        popupRef.current = null;
        if (mountedRef.current) setConnecting(false);
        onSuccessRef.current({
          user: data.user,
          canAccessAdmin: Boolean(data.canAccessAdmin),
          canAccessMarketing: Boolean(data.canAccessMarketing),
          isMasterAdmin: Boolean(data.isMasterAdmin),
        });
        return true;
      }
    } catch {
      // Ignore transient check errors
    } finally {
      syncingRef.current = false;
    }
    return false;
  };

  useEffect(() => {
    mountedRef.current = true;
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        if (mountedRef.current) setConnecting(false);
        void syncWentricSession();
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        if (mountedRef.current) setConnecting(false);
        onErrorRef.current?.(
          String(event.data?.error || "Wentric orqali kirishda xatolik yuz berdi.")
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("message", handleMessage);
      stopPolling();
    };
  }, []);

  const handleConnect = async () => {
    if (connecting) return;
    setConnecting(true);
    try {
      const res = await fetch("/api/auth/wentric/url", {
        credentials: "include",
        cache: "no-store",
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
        onErrorRef.current?.("Brauzerda qalqib chiquvchi oynalarga (popup) ruxsat bering.");
        return;
      }

      popupRef.current = popup;
      stopPolling();
      let ticks = 0;
      const startedAt = Date.now();
      pollTimerRef.current = window.setInterval(async () => {
        ticks += 1;
        let isClosed = false;
        try {
          isClosed = Boolean(popup.closed);
        } catch {
          isClosed = false;
        }
        if (isClosed) {
          stopPolling();
          popupRef.current = null;
          if (mountedRef.current) setConnecting(false);
          await syncWentricSession();
          return;
        }
        // Fallback status check every ~2.1s in case COOP/domain hop severs window.opener
        if (ticks % 3 === 0) {
          await syncWentricSession();
        }
        // Safety timeout after 3 minutes so button can never remain stuck forever
        if (Date.now() - startedAt > 3 * 60 * 1000) {
          stopPolling();
          popupRef.current = null;
          if (mountedRef.current) setConnecting(false);
        }
      }, 700);
    } catch (err: any) {
      setConnecting(false);
      onErrorRef.current?.(err?.message || "Wentric orqali kirishda xatolik yuz berdi.");
    }
  };

  const WENTRIC_LOGO_SRC = "/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg";

  if (variant === "modal-button") {
    return (
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="w-full py-3 px-4 bg-[#0A0A0C] hover:bg-[#17171A] border border-white/10 text-white font-bold text-xs rounded-2xl shadow-sm transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2.5"
      >
        <span className="w-5 h-5 rounded-md bg-black ring-1 ring-white/15 overflow-hidden flex items-center justify-center shrink-0">
          {connecting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
          ) : (
            <img
              src={WENTRIC_LOGO_SRC}
              alt="Wentric"
              className="w-full h-full object-cover scale-125"
            />
          )}
        </span>
        <span className="tracking-tight">
          {connecting ? "Wentric ochilmoqda..." : "Wentric ID orqali kirish"}
        </span>
      </button>
    );
  }

  if (variant === "mobile-card") {
    return (
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="w-full p-3.5 rounded-2xl bg-[#0A0A0C] hover:bg-[#17171A] border border-white/10 text-white shadow-md flex items-center justify-between gap-3 cursor-pointer active:scale-[0.99] transition disabled:opacity-60"
      >
        <div className="flex items-center gap-3 text-left min-w-0">
          <div className="w-10 h-10 rounded-xl bg-black ring-1 ring-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-inner">
            {connecting ? (
              <Loader2 className="w-4 h-4 animate-spin text-white" />
            ) : (
              <img
                src={WENTRIC_LOGO_SRC}
                alt="Wentric"
                className="w-full h-full object-cover scale-125"
              />
            )}
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-extrabold tracking-tight text-white truncate">
              Wentric ID orqali kirish
            </h4>
            <p className="text-[10px] text-zinc-400 truncate">
              {connecting ? "Avtorizatsiya oynasi kutilmoqda..." : "Yagona Wentric hisobingiz bilan kiring"}
            </p>
          </div>
        </div>
        <span className="text-[10px] font-extrabold bg-white text-[#0A0A0C] px-3 py-1.5 rounded-full shrink-0">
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
      className="group w-full p-4 rounded-2xl bg-[#0A0A0C] hover:bg-[#17171A] border border-white/10 text-white shadow-sm flex items-center justify-between gap-3 cursor-pointer transition disabled:opacity-60"
    >
      <div className="flex items-center gap-3.5 text-left min-w-0">
        <div className="w-10 h-10 rounded-xl bg-black ring-1 ring-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-inner">
          {connecting ? (
            <Loader2 className="w-4 h-4 animate-spin text-white" />
          ) : (
            <img
              src={WENTRIC_LOGO_SRC}
              alt="Wentric"
              className="w-full h-full object-cover scale-125"
            />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-[14px] font-bold tracking-tight text-white truncate">
            Wentric ID orqali kirish
          </p>
          <p className="text-[12px] text-zinc-400 truncate">
            {connecting ? "Avtorizatsiya oynasi kutilmoqda..." : "Yagona Wentric hisobingiz bilan tezkor kirish"}
          </p>
        </div>
      </div>
      <ArrowRight className="w-4 h-4 text-zinc-300 group-hover:translate-x-0.5 group-hover:text-white transition shrink-0" />
    </button>
  );
};
