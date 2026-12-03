import { useEffect, useState } from "react";

export interface AdaptiveViewportState {
  width: number;
  height: number;
  isMobile: boolean;
  isDesktop: boolean;
  isCompactHeight: boolean;
  isNarrowPhone: boolean;
  isKeyboardOpen: boolean;
}

export function useAdaptiveViewport(): AdaptiveViewportState {
  const [state, setState] = useState<AdaptiveViewportState>(() => {
    const width = typeof window !== "undefined" ? window.innerWidth : 420;
    const height =
      typeof window !== "undefined"
        ? (window.visualViewport?.height ?? window.innerHeight)
        : 844;
    return {
      width,
      height,
      isMobile: width < 640,
      isDesktop: width >= 1024,
      isCompactHeight: height < 700,
      isNarrowPhone: width < 365,
      isKeyboardOpen: false,
    };
  });

  useEffect(() => {
    let rafId = 0;

    const updateViewport = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const vv = window.visualViewport;
        const width = Math.round(vv?.width ?? window.innerWidth);
        const height = Math.round(vv?.height ?? window.innerHeight);
        const isMobile = window.innerWidth < 640;
        const isDesktop = window.innerWidth >= 1024;
        const isCompactHeight = height < 700;
        const isNarrowPhone = width < 365;
        const isKeyboardOpen =
          isMobile && vv ? vv.height < window.innerHeight * 0.76 : false;

        const root = document.documentElement;
        root.style.setProperty("--app-vh", `${height}px`);
        root.style.setProperty("--app-vw", `${width}px`);

        // Keep layout crisp without horizontal expansion on ultra-compact phones
        const uiScale = width < 350 ? Math.max(0.88, width / 360) : 1;
        root.style.setProperty("--ui-scale", uiScale.toFixed(3));

        // Prevent iOS Safari / Android Chrome from drifting the fixed app shell
        if (isMobile && (window.scrollX !== 0 || window.scrollY !== 0)) {
          window.scrollTo(0, 0);
        }

        setState({
          width,
          height,
          isMobile,
          isDesktop,
          isCompactHeight,
          isNarrowPhone,
          isKeyboardOpen,
        });
      });
    };

    updateViewport();

    window.addEventListener("resize", updateViewport, { passive: true });
    window.addEventListener("orientationchange", updateViewport, { passive: true });
    window.visualViewport?.addEventListener("resize", updateViewport, { passive: true });
    window.visualViewport?.addEventListener("scroll", updateViewport, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateViewport);
      window.removeEventListener("orientationchange", updateViewport);
      window.visualViewport?.removeEventListener("resize", updateViewport);
      window.visualViewport?.removeEventListener("scroll", updateViewport);
    };
  }, []);

  return state;
}
