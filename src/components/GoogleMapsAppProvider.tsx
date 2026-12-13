import React, { createContext, useContext, useEffect, useState } from "react";
import { APIProvider } from "@vis.gl/react-google-maps";

interface GoogleMapsHealthContextValue {
  hasApiKey: boolean;
  quotaExceeded: boolean;
  markQuotaExceeded: () => void;
}

const GoogleMapsHealthContext = createContext<GoogleMapsHealthContextValue>({
  hasApiKey: false,
  quotaExceeded: false,
  markQuotaExceeded: () => {},
});

export function useGoogleMapsHealth(): GoogleMapsHealthContextValue {
  return useContext(GoogleMapsHealthContext);
}

export function isGoogleMapsQuotaError(err: unknown): boolean {
  if (!err) return false;
  const raw =
    typeof err === "string"
      ? err
      : err instanceof Error
      ? `${err.name} ${err.message}`
      : JSON.stringify(err);
  const upper = raw.toUpperCase();
  return (
    upper.includes("RESOURCE_EXHAUSTED") ||
    upper.includes("OVER_QUERY_LIMIT") ||
    upper.includes("OVERQUOTAMAPERROR") ||
    upper.includes("QUOTAEXCEEDEDERROR") ||
    upper.includes("429")
  );
}

export function dispatchGoogleMapsQuotaExceeded(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
  }
}

export const GoogleMapsAppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  const hasApiKey = apiKey.length > 0;
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(false);

  useEffect(() => {
    const onQuotaExceeded = () => {
      setQuotaExceeded(true);
    };
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () => {
      window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
    };
  }, []);

  const contextValue: GoogleMapsHealthContextValue = {
    hasApiKey,
    quotaExceeded,
    markQuotaExceeded: () => {
      setQuotaExceeded(true);
      dispatchGoogleMapsQuotaExceeded();
    },
  };

  if (!hasApiKey) {
    return (
      <GoogleMapsHealthContext.Provider value={contextValue}>
        {children}
      </GoogleMapsHealthContext.Provider>
    );
  }

  return (
    <GoogleMapsHealthContext.Provider value={contextValue}>
      <APIProvider
        apiKey={apiKey}
        libraries={["marker", "places", "geocoding"]}
        language="uz"
        region="UZ"
        onError={(err) => {
          if (isGoogleMapsQuotaError(err)) {
            dispatchGoogleMapsQuotaExceeded();
          }
        }}
      >
        {children}
      </APIProvider>
    </GoogleMapsHealthContext.Provider>
  );
};
