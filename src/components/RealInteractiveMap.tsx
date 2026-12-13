import React, { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  AdvancedMarker,
  APILoadingStatus,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import { Compass, ExternalLink, Layers, Loader2, MapPin, Navigation, Search } from "lucide-react";
import {
  isGoogleMapsQuotaError,
  useGoogleMapsHealth,
} from "./GoogleMapsAppProvider";

export interface LocationSelection {
  latitude: number;
  longitude: number;
  resolvedAddress?: string;
  address?: string;
}

interface RealInteractiveMapProps {
  latitude?: number | null;
  longitude?: number | null;
  onChange?: (coords: LocationSelection) => void;
  onSelectLocation?: (coords: LocationSelection) => void;
  mode?: "pick" | "view";
  title?: string;
  label?: string;
  addressNote?: string | null;
  heightClass?: string;
}

interface FreeSearchResult {
  id: string;
  displayName: string;
  lat: number;
  lng: number;
}

interface GooglePlaceInstance {
  location?: { lat: () => number; lng: () => number } | null;
  viewport?: Parameters<NonNullable<ReturnType<typeof useMap>>["fitBounds"]>[0] | null;
  displayName?: string | null;
  formattedAddress?: string | null;
  fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
}

interface GoogleAutocompleteSuggestionItem {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => GooglePlaceInstance;
  } | null;
}

const DEFAULT_TASHKENT_LAT = 41.2995;
const DEFAULT_TASHKENT_LNG = 69.2401;

type FreeTileLayerKind = "osm" | "voyager" | "satellite";

function createBrandPinIcon(draggableHint: boolean) {
  return L.divIcon({
    className: "sweetmarket-map-pin",
    iconSize: [38, 46],
    iconAnchor: [19, 44],
    html: `
      <div style="position:relative;width:38px;height:46px;display:flex;align-items:center;justify-content:center;cursor:${
        draggableHint ? "grab" : "pointer"
      };">
        <svg width="38" height="46" viewBox="0 0 38 46" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 6px 10px rgba(42,20,6,0.34));">
          <path d="M19 1C9.06 1 1 9.06 1 19C1 31.8 19 45 19 45C19 45 37 31.8 37 19C37 9.06 28.94 1 19 1Z" fill="#5B2E10" stroke="#FFF9F3" stroke-width="2.5"/>
          <circle cx="19" cy="18" r="7" fill="#FDE68A"/>
          <circle cx="19" cy="18" r="3" fill="#5B2E10"/>
        </svg>
      </div>
    `,
  });
}

async function freeReverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=uz`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };
    const addr = json?.address || {};
    const compact = [
      addr.city || addr.town || addr.state || "",
      addr.suburb || addr.neighbourhood || addr.county || "",
      addr.road || "",
      addr.house_number || "",
    ]
      .filter(Boolean)
      .join(", ");
    return compact || json?.display_name || null;
  } catch {
    return null;
  }
}

async function freeForwardSearch(query: string): Promise<FreeSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  // Primary free autocomplete/geocoding via Photon (OSM-backed, fast & multilingual)
  try {
    const photonResp = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${DEFAULT_TASHKENT_LAT}&lon=${DEFAULT_TASHKENT_LNG}&limit=6`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (photonResp.ok) {
      const photonData = (await photonResp.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            name?: string;
            street?: string;
            housenumber?: string;
            district?: string;
            city?: string;
            countrycode?: string;
          };
        }>;
      };
      const items = (photonData.features || [])
        .filter((f) => {
          const cc = (f.properties?.countrycode || "").toUpperCase();
          return !cc || cc === "UZ";
        })
        .map((f, idx) => {
          const coords = f.geometry?.coordinates;
          const p = f.properties || {};
          const parts = [
            p.name,
            p.street ? [p.street, p.housenumber].filter(Boolean).join(" ") : "",
            p.district,
            p.city,
          ].filter(Boolean);
          const uniqueParts = Array.from(new Set(parts));
          return coords && coords.length === 2
            ? {
                id: `photon-${p.osm_id || idx}-${coords[1]}-${coords[0]}`,
                displayName: uniqueParts.join(", ") || q,
                lat: Number(coords[1].toFixed(6)),
                lng: Number(coords[0].toFixed(6)),
              }
            : null;
        })
        .filter((item): item is FreeSearchResult => item !== null);
      if (items.length > 0) return items;
    }
  } catch {
    // Fall through to Nominatim
  }

  // Fallback to Nominatim
  const resp = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&countrycodes=uz&limit=6&accept-language=uz&q=${encodeURIComponent(
      q
    )}`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!resp.ok) return [];
  const data = (await resp.json()) as Array<{
    place_id: number;
    display_name: string;
    lat: string;
    lon: string;
  }>;
  return (Array.isArray(data) ? data : []).map((item) => ({
    id: `nom-${item.place_id}`,
    displayName: item.display_name,
    lat: Number(Number(item.lat).toFixed(6)),
    lng: Number(Number(item.lon).toFixed(6)),
  }));
}

// Helper to smoothly sync camera when external coordinates change (e.g., district chips / GPS)
const GoogleMapCameraSync: React.FC<{ lat: number; lng: number; hasValidCoords: boolean }> = ({
  lat,
  lng,
  hasValidCoords,
}) => {
  const map = useMap();
  const prevRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!map || !hasValidCoords) return;
    const prev = prevRef.current;
    if (!prev || Math.abs(prev.lat - lat) > 0.00002 || Math.abs(prev.lng - lng) > 0.00002) {
      map.panTo({ lat, lng });
      const currentZoom = map.getZoom() ?? 12;
      if (currentZoom < 15) {
        map.setZoom(16);
      }
      prevRef.current = { lat, lng };
    }
  }, [map, lat, lng, hasValidCoords]);

  return null;
};

interface GoogleMapsEngineProps {
  mode: "pick" | "view";
  hasValidCoords: boolean;
  latNum: number;
  lngNum: number;
  heightClass: string;
  label?: string;
  notifyLocation: (coords: LocationSelection) => void;
  onFallbackToFree: () => void;
  setMapError: (msg: string | null) => void;
  externalGeoLoading: boolean;
  onRequestGps: () => void;
}

const GoogleMapsEngine: React.FC<GoogleMapsEngineProps> = ({
  mode,
  hasValidCoords,
  latNum,
  lngNum,
  heightClass,
  label,
  notifyLocation,
  onFallbackToFree,
  setMapError,
  externalGeoLoading,
  onRequestGps,
}) => {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary("places");
  const geocodingLib = useMapsLibrary("geocoding");
  const googleMap = useMap();
  const { markQuotaExceeded } = useGoogleMapsHealth();

  const [mapType, setMapType] = useState<"roadmap" | "hybrid">("roadmap");
  const [searchQuery, setSearchQuery] = useState("");
  const [googleSuggestions, setGoogleSuggestions] = useState<
    GoogleAutocompleteSuggestionItem[]
  >([]);
  const [freeSuggestions, setFreeSuggestions] = useState<FreeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const sessionTokenRef = useRef<unknown>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const notifyRef = useRef(notifyLocation);
  notifyRef.current = notifyLocation;

  useEffect(() => {
    if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
      onFallbackToFree();
    }
  }, [apiStatus, onFallbackToFree]);

  const reverseGeocodeAndEmit = useCallback(
    async (lat: number, lng: number) => {
      let resolved: string | null = null;
      if (geocodingLib) {
        try {
          const geocoder = new geocodingLib.Geocoder();
          const response = await geocoder.geocode({
            location: { lat, lng },
            fulfillOnZeroResults: true,
          });
          resolved = response.results?.[0]?.formatted_address || null;
        } catch (err) {
          if (isGoogleMapsQuotaError(err)) {
            markQuotaExceeded();
          }
        }
      }
      if (!resolved) {
        resolved = await freeReverseGeocode(lat, lng);
      }
      notifyRef.current({
        latitude: lat,
        longitude: lng,
        resolvedAddress: resolved || undefined,
        address: resolved || undefined,
      });
    },
    [geocodingLib, markQuotaExceeded]
  );

  // Debounced Places (New) Autocomplete with fallback to free Photon/Nominatim
  const trimmedQuery = searchQuery.trim();
  useEffect(() => {
    if (mode !== "pick") return;
    if (trimmedQuery.length < 2) {
      lastFetchedKeyRef.current = null;
      setGoogleSuggestions([]);
      setFreeSuggestions([]);
      setSearching(false);
      return;
    }

    const requestKey = `gmap::${trimmedQuery}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(async () => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      setSearching(true);
      setMapError(null);

      if (placesLib) {
        try {
          const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
          if (!sessionTokenRef.current) {
            sessionTokenRef.current = new AutocompleteSessionToken();
          }
          const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmedQuery,
            sessionToken: sessionTokenRef.current,
            includedRegionCodes: ["uz"],
            language: "uz",
            locationBias: {
              center: { lat: latNum, lng: lngNum },
              radius: 30000,
            },
          });
          if (cancelled) return;
          completed = true;
          if (res.suggestions && res.suggestions.length > 0) {
            setGoogleSuggestions(res.suggestions);
            setFreeSuggestions([]);
            setSearching(false);
            return;
          }
        } catch (err) {
          if (cancelled) return;
          if (isGoogleMapsQuotaError(err)) {
            markQuotaExceeded();
            return;
          }
          // Non-quota Places error -> gracefully fall back to free OSM search below
        }
      }

      try {
        const freeItems = await freeForwardSearch(trimmedQuery);
        if (cancelled) return;
        completed = true;
        setGoogleSuggestions([]);
        setFreeSuggestions(freeItems);
      } catch {
        if (cancelled) return;
        completed = true;
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setSearching(false);
      }
    };
  }, [mode, trimmedQuery, placesLib, latNum, lngNum, markQuotaExceeded, setMapError]);

  const handleManualSearchClick = async () => {
    if (trimmedQuery.length < 2) return;
    setSearching(true);
    setMapError(null);
    try {
      const items = await freeForwardSearch(trimmedQuery);
      setGoogleSuggestions([]);
      setFreeSuggestions(items);
      if (!items.length) {
        setMapError("Bunday manzil topilmadi. Xaritadan qo'lda belgilab oling.");
      }
    } catch {
      setMapError("Qidiruvda xatolik yuz berdi. Nuqtani xaritadan bosib belgilang.");
    } finally {
      setSearching(false);
    }
  };

  const handlePickGoogleSuggestion = async (
    suggestion: GoogleAutocompleteSuggestionItem
  ) => {
    const pred = suggestion.placePrediction;
    if (!pred) return;
    const place = pred.toPlace();
    try {
      await place.fetchFields({
        fields: ["displayName", "formattedAddress", "location", "viewport"],
      });
      const loc = place.location;
      if (loc) {
        const lat = Number(loc.lat().toFixed(6));
        const lng = Number(loc.lng().toFixed(6));
        const resolved =
          [place.displayName, place.formattedAddress].filter(Boolean).join(" — ") ||
          pred.text.text;
        if (googleMap) {
          if (place.viewport) {
            googleMap.fitBounds(place.viewport);
          } else {
            googleMap.panTo({ lat, lng });
            googleMap.setZoom(16);
          }
        }
        setGoogleSuggestions([]);
        setFreeSuggestions([]);
        setSearchQuery(pred.text.text);
        notifyRef.current({
          latitude: lat,
          longitude: lng,
          resolvedAddress: resolved,
          address: resolved,
        });
      }
      sessionTokenRef.current = null;
    } catch (err) {
      if (isGoogleMapsQuotaError(err)) {
        markQuotaExceeded();
      }
    }
  };

  const handlePickFreeSuggestion = (item: FreeSearchResult) => {
    setFreeSuggestions([]);
    setGoogleSuggestions([]);
    setSearchQuery(item.displayName);
    if (googleMap) {
      googleMap.panTo({ lat: item.lat, lng: item.lng });
      googleMap.setZoom(16);
    }
    notifyRef.current({
      latitude: item.lat,
      longitude: item.lng,
      resolvedAddress: item.displayName,
      address: item.displayName,
    });
  };

  return (
    <>
      {mode === "pick" && (
        <div className="px-4 py-2.5 bg-[#FFFBF7] border-b border-[#EFE3D7] space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#8B6A55] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleManualSearchClick();
                  }
                }}
                placeholder="Ko'cha, bino, metro yoki mo'ljalni yozing..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DFCFC0] bg-white text-xs text-[#2A1406] placeholder:text-[#9A7E6A] focus:outline-none focus:border-[#5B2E10]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleManualSearchClick()}
              disabled={searching || trimmedQuery.length < 2}
              className="px-3.5 py-2 rounded-xl bg-[#EFE4D8] text-[#3B1E0B] text-xs font-bold hover:bg-[#E2D0BC] transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              {searching ? "Qidirilmoqda..." : "Qidirish"}
            </button>
          </div>

          {(googleSuggestions.length > 0 || freeSuggestions.length > 0) && (
            <div className="rounded-xl border border-[#E6D6C7] bg-white divide-y divide-[#F4ECE3] max-h-44 overflow-y-auto shadow-sm">
              {googleSuggestions.map((s) => {
                const pred = s.placePrediction;
                if (!pred) return null;
                return (
                  <button
                    key={pred.placeId || pred.text.text}
                    type="button"
                    onClick={() => void handlePickGoogleSuggestion(s)}
                    className="w-full text-left px-3 py-2 text-xs text-[#3B1E0B] hover:bg-[#FFF6EB] transition-colors flex items-start gap-2 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#5B2E10] shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{pred.text.text}</span>
                  </button>
                );
              })}
              {freeSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickFreeSuggestion(item)}
                  className="w-full text-left px-3 py-2 text-xs text-[#3B1E0B] hover:bg-[#FFF6EB] transition-colors flex items-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#5B2E10] shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{item.displayName}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={`relative w-full ${heightClass} bg-[#F5ECE2]`}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          mapTypeId={mapType}
          defaultCenter={{ lat: latNum, lng: lngNum }}
          defaultZoom={hasValidCoords ? 16 : 12}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          zoomControl={true}
          internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
          style={{ width: "100%", height: "100%" }}
          onClick={(ev: MapMouseEvent) => {
            if (mode !== "pick" || !ev.detail.latLng) return;
            const lat = Number(ev.detail.latLng.lat.toFixed(6));
            const lng = Number(ev.detail.latLng.lng.toFixed(6));
            void reverseGeocodeAndEmit(lat, lng);
          }}
        >
          <GoogleMapCameraSync lat={latNum} lng={lngNum} hasValidCoords={hasValidCoords} />

          {(hasValidCoords || mode === "pick") && (
            <AdvancedMarker
              position={{ lat: latNum, lng: lngNum }}
              draggable={mode === "pick"}
              title={label || "Tanlangan joylashuv"}
              onDragEnd={(ev) => {
                if (mode !== "pick" || !ev.latLng) return;
                const lat = Number(ev.latLng.lat().toFixed(6));
                const lng = Number(ev.latLng.lng().toFixed(6));
                void reverseGeocodeAndEmit(lat, lng);
              }}
            >
              <Pin
                background="#5B2E10"
                borderColor="#FFF9F3"
                glyphColor="#FDE68A"
                scale={1.15}
              />
            </AdvancedMarker>
          )}
        </GoogleMap>

        {/* Map Layer Toggle (Xarita / Sun'iy yo'ldosh) */}
        <div className="absolute top-2.5 left-2.5 z-10 inline-flex rounded-xl bg-white/95 backdrop-blur-sm border border-[#DECBB7] p-0.5 shadow-sm">
          <button
            type="button"
            onClick={() => setMapType("roadmap")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
              mapType === "roadmap"
                ? "bg-[#5B2E10] text-white"
                : "text-[#4A250C] hover:bg-[#F5ECE2]"
            }`}
          >
            Xarita
          </button>
          <button
            type="button"
            onClick={() => setMapType("hybrid")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
              mapType === "hybrid"
                ? "bg-[#5B2E10] text-white"
                : "text-[#4A250C] hover:bg-[#F5ECE2]"
            }`}
          >
            Sun&apos;iy yo&apos;ldosh
          </button>
        </div>

        {/* Floating GPS shortcut on bottom-left */}
        {mode === "pick" && (
          <button
            type="button"
            onClick={onRequestGps}
            disabled={externalGeoLoading}
            className="absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 backdrop-blur-sm border border-[#DECBB7] text-[#3B1B0B] text-[11px] font-bold shadow-md hover:bg-[#FFF6EB] cursor-pointer disabled:opacity-60"
          >
            {externalGeoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5B2E10]" />
            ) : (
              <Compass className="w-3.5 h-3.5 text-[#5B2E10]" />
            )}
            <span>Mening joylashuvim</span>
          </button>
        )}

        {mode === "view" && !hasValidCoords && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#2A1406]/10 backdrop-blur-[1px] text-center p-4 pointer-events-none">
            <div className="bg-white/95 border border-[#E6D6C7] rounded-2xl px-4 py-3 shadow-sm max-w-xs">
              <MapPin className="w-5 h-5 text-[#5B2E10] mx-auto mb-1" />
              <p className="text-xs font-bold text-[#2A1406]">Aniq xarita nuqtasi hali biriktirilmagan</p>
              <p className="text-[11px] text-[#7A5C48] mt-0.5">
                Hamkor kabineti yoki Telegram bot orqali xarita lokatsiyasini ulashi mumkin.
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

interface FreeLeafletEngineProps {
  mode: "pick" | "view";
  hasValidCoords: boolean;
  latNum: number;
  lngNum: number;
  heightClass: string;
  notifyLocation: (coords: LocationSelection) => void;
  setMapError: (msg: string | null) => void;
  externalGeoLoading: boolean;
  onRequestGps: () => void;
}

const FreeLeafletEngine: React.FC<FreeLeafletEngineProps> = ({
  mode,
  hasValidCoords,
  latNum,
  lngNum,
  heightClass,
  notifyLocation,
  setMapError,
  externalGeoLoading,
  onRequestGps,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const notifyRef = useRef(notifyLocation);
  notifyRef.current = notifyLocation;

  const [layerKind, setLayerKind] = useState<FreeTileLayerKind>("osm");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<FreeSearchResult[]>([]);

  const applyTileLayer = useCallback((map: L.Map, kind: FreeTileLayerKind) => {
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    let layer: L.TileLayer;
    if (kind === "satellite") {
      layer = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 19 }
      );
    } else if (kind === "voyager") {
      layer = L.tileLayer(
        "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
        { maxZoom: 19, subdomains: "abcd" }
      );
    } else {
      layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
      });
    }
    layer.addTo(map);
    tileLayerRef.current = layer;
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [latNum, lngNum],
      zoom: hasValidCoords ? 16 : 12,
      zoomControl: true,
      attributionControl: false,
    });

    applyTileLayer(map, layerKind);

    const marker = L.marker([latNum, lngNum], {
      icon: createBrandPinIcon(mode === "pick"),
      draggable: mode === "pick",
    });

    if (hasValidCoords || mode === "pick") {
      marker.addTo(map);
    }

    if (mode === "pick") {
      map.on("click", async (e: L.LeafletMouseEvent) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        if (!map.hasLayer(marker)) {
          marker.addTo(map);
        }
        marker.setLatLng([lat, lng]);
        const resolved = await freeReverseGeocode(lat, lng);
        notifyRef.current({
          latitude: lat,
          longitude: lng,
          resolvedAddress: resolved || undefined,
          address: resolved || undefined,
        });
      });

      marker.on("dragend", async () => {
        const pos = marker.getLatLng();
        const lat = Number(pos.lat.toFixed(6));
        const lng = Number(pos.lng.toFixed(6));
        const resolved = await freeReverseGeocode(lat, lng);
        notifyRef.current({
          latitude: lat,
          longitude: lng,
          resolvedAddress: resolved || undefined,
          address: resolved || undefined,
        });
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    resizeObserver?.observe(el);

    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 420);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      tileLayerRef.current = null;
    };
  }, [mode, applyTileLayer]);

  useEffect(() => {
    if (mapRef.current) {
      applyTileLayer(mapRef.current, layerKind);
    }
  }, [layerKind, applyTileLayer]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !hasValidCoords) return;

    if (!map.hasLayer(marker)) {
      marker.addTo(map);
    }
    const cur = marker.getLatLng();
    if (Math.abs(cur.lat - latNum) > 0.00001 || Math.abs(cur.lng - lngNum) > 0.00001) {
      marker.setLatLng([latNum, lngNum]);
      map.setView([latNum, lngNum], Math.max(map.getZoom(), 15), { animate: true });
    }
  }, [latNum, lngNum, hasValidCoords]);

  // Live debounced free autocomplete
  const trimmedQuery = searchQuery.trim();
  useEffect(() => {
    if (mode !== "pick") return;
    if (trimmedQuery.length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const items = await freeForwardSearch(trimmedQuery);
        if (!cancelled) setSearchResults(items);
      } catch {
        // Ignore live autocomplete transient failures
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, trimmedQuery]);

  const handleSearchAddress = async () => {
    if (trimmedQuery.length < 2) return;
    setSearching(true);
    setMapError(null);
    try {
      const items = await freeForwardSearch(trimmedQuery);
      setSearchResults(items);
      if (!items.length) {
        setMapError("Bunday manzil topilmadi. Xaritadan qo'lda belgilab oling.");
      }
    } catch {
      setMapError("Xarita qidiruvida xatolik yuz berdi. Nuqtani xaritadan bosib belgilang.");
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (item: FreeSearchResult) => {
    setSearchResults([]);
    setSearchQuery(item.displayName);
    setMapError(null);
    if (mapRef.current && markerRef.current) {
      if (!mapRef.current.hasLayer(markerRef.current)) {
        markerRef.current.addTo(mapRef.current);
      }
      markerRef.current.setLatLng([item.lat, item.lng]);
      mapRef.current.setView([item.lat, item.lng], 16, { animate: true });
    }
    notifyRef.current({
      latitude: item.lat,
      longitude: item.lng,
      resolvedAddress: item.displayName,
      address: item.displayName,
    });
  };

  return (
    <>
      {mode === "pick" && (
        <div className="px-4 py-2.5 bg-[#FFFBF7] border-b border-[#EFE3D7] space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#8B6A55] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSearchAddress();
                  }
                }}
                placeholder="Ko'cha, tuman yoki mo'ljalni yozing (masalan: Chilonzor 5)"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DFCFC0] bg-white text-xs text-[#2A1406] placeholder:text-[#9A7E6A] focus:outline-none focus:border-[#5B2E10]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleSearchAddress()}
              disabled={searching || trimmedQuery.length < 2}
              className="px-3.5 py-2 rounded-xl bg-[#EFE4D8] text-[#3B1E0B] text-xs font-bold hover:bg-[#E2D0BC] transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              {searching ? "Qidirilmoqda..." : "Qidirish"}
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="rounded-xl border border-[#E6D6C7] bg-white divide-y divide-[#F4ECE3] max-h-40 overflow-y-auto shadow-sm">
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickResult(item)}
                  className="w-full text-left px-3 py-2 text-xs text-[#3B1E0B] hover:bg-[#FFF6EB] transition-colors flex items-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#5B2E10] shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{item.displayName}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={`relative w-full ${heightClass} bg-[#F5ECE2]`}>
        <div ref={containerRef} className="w-full h-full z-0" />

        {/* Free Tile Layer Switcher */}
        <div className="absolute top-2.5 right-2.5 z-[400] inline-flex items-center rounded-xl bg-white/95 backdrop-blur-sm border border-[#DECBB7] p-0.5 shadow-sm">
          <Layers className="w-3.5 h-3.5 text-[#6E5647] mx-1.5 hidden sm:block" />
          {(
            [
              { id: "osm", text: "Batafsil" },
              { id: "voyager", text: "Yengil" },
              { id: "satellite", text: "Sun'iy yo'ldosh" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLayerKind(opt.id)}
              className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
                layerKind === opt.id
                  ? "bg-[#5B2E10] text-white"
                  : "text-[#4A250C] hover:bg-[#F5ECE2]"
              }`}
            >
              {opt.text}
            </button>
          ))}
        </div>

        {mode === "pick" && (
          <button
            type="button"
            onClick={onRequestGps}
            disabled={externalGeoLoading}
            className="absolute bottom-2.5 left-2.5 z-[400] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 backdrop-blur-sm border border-[#DECBB7] text-[#3B1B0B] text-[11px] font-bold shadow-md hover:bg-[#FFF6EB] cursor-pointer disabled:opacity-60"
          >
            {externalGeoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5B2E10]" />
            ) : (
              <Compass className="w-3.5 h-3.5 text-[#5B2E10]" />
            )}
            <span>Mening joylashuvim</span>
          </button>
        )}

        {mode === "view" && !hasValidCoords && (
          <div className="absolute inset-0 z-[400] flex flex-col items-center justify-center bg-[#2A1406]/10 backdrop-blur-[1px] text-center p-4 pointer-events-none">
            <div className="bg-white/95 border border-[#E6D6C7] rounded-2xl px-4 py-3 shadow-sm max-w-xs">
              <MapPin className="w-5 h-5 text-[#5B2E10] mx-auto mb-1" />
              <p className="text-xs font-bold text-[#2A1406]">Aniq xarita nuqtasi hali biriktirilmagan</p>
              <p className="text-[11px] text-[#7A5C48] mt-0.5">
                Hamkor kabineti yoki Telegram bot orqali xarita lokatsiyasini ulashi mumkin.
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export const RealInteractiveMap: React.FC<RealInteractiveMapProps> = ({
  latitude,
  longitude,
  onChange,
  onSelectLocation,
  mode = "pick",
  title,
  label,
  addressNote,
  heightClass = "h-[280px]",
}) => {
  const { hasApiKey, quotaExceeded } = useGoogleMapsHealth();
  const [forceFreeEngine, setForceFreeEngine] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const hasValidCoords =
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    typeof longitude === "number" &&
    Number.isFinite(longitude);

  const latNum = hasValidCoords ? Number(latitude) : DEFAULT_TASHKENT_LAT;
  const lngNum = hasValidCoords ? Number(longitude) : DEFAULT_TASHKENT_LNG;

  const notifyLocation = useCallback(
    (coords: LocationSelection) => {
      onChange?.(coords);
      onSelectLocation?.(coords);
    },
    [onChange, onSelectLocation]
  );

  const handleLocateGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setMapError("Brauzeringizda GPS lokatsiya qo'llab-quvvatlanmaydi.");
      return;
    }
    setGeoLoading(true);
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const resolved = await freeReverseGeocode(lat, lng);
        setGeoLoading(false);
        notifyLocation({
          latitude: lat,
          longitude: lng,
          resolvedAddress: resolved || undefined,
          address: resolved || undefined,
        });
      },
      () => {
        setGeoLoading(false);
        setMapError("GPS ruxsati berilmadi. Xaritani bosib yoki manzil qidirib nuqtani belgilang.");
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  }, [notifyLocation]);

  const useGoogleEngine = hasApiKey && !quotaExceeded && !forceFreeEngine;

  const coordLat = hasValidCoords ? Number(latitude).toFixed(6) : null;
  const coordLng = hasValidCoords ? Number(longitude).toFixed(6) : null;
  const googleMapsUrl =
    coordLat && coordLng ? `https://maps.google.com/?q=${coordLat},${coordLng}` : null;
  const yandexMapsUrl =
    coordLat && coordLng ? `https://yandex.uz/maps/?pt=${coordLng},${coordLat}&z=16&l=map` : null;

  return (
    <div className="rounded-2xl border border-[#EFE3D7] bg-[#FFFAF5] overflow-hidden shadow-sm">
      <div className="px-4 py-3 border-b border-[#EFE3D7] flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#5B2E10] text-white flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#2A1406] truncate">
              {title ||
                label ||
                (mode === "pick"
                  ? "Xaritadan aniq joylashuvni belgilash"
                  : "Do'kon lokatsiyasi (Xarita)")}
            </p>
            <p className="text-[11px] text-[#7A5C48] truncate">
              {coordLat && coordLng
                ? `Koordinata: ${coordLat}, ${coordLng}`
                : mode === "pick"
                ? "Xaritani bosing, pinni sudrang yoki manzil qidiring"
                : "Hamkor xarita nuqtasini hali belgilamagan"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasApiKey && !quotaExceeded && (
            <button
              type="button"
              onClick={() => setForceFreeEngine((v) => !v)}
              className="px-2.5 py-1.5 rounded-xl bg-[#FAF4ED] border border-[#E5D5C5] text-[#5B2E10] text-[11px] font-bold hover:bg-[#EFE4D8] transition-colors cursor-pointer"
            >
              {useGoogleEngine ? "OSM Xarita" : "Google Xarita"}
            </button>
          )}
          {mode === "pick" && (
            <button
              type="button"
              onClick={handleLocateGps}
              disabled={geoLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5B2E10] text-white text-xs font-bold hover:bg-[#432009] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {geoLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Compass className="w-3.5 h-3.5" />
              )}
              GPS
            </button>
          )}
          {googleMapsUrl && (
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F4ECE3] text-[#4A250C] text-xs font-bold hover:bg-[#EADBC9] transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" />
              Google Maps
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {yandexMapsUrl && (
            <a
              href={yandexMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FFF3CD] text-[#6B4E00] text-xs font-bold hover:bg-[#FFE69C] transition-colors"
            >
              Yandex Xarita
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {useGoogleEngine ? (
        <GoogleMapsEngine
          mode={mode}
          hasValidCoords={hasValidCoords}
          latNum={latNum}
          lngNum={lngNum}
          heightClass={heightClass}
          label={label || title}
          notifyLocation={notifyLocation}
          onFallbackToFree={() => setForceFreeEngine(true)}
          setMapError={setMapError}
          externalGeoLoading={geoLoading}
          onRequestGps={handleLocateGps}
        />
      ) : (
        <FreeLeafletEngine
          mode={mode}
          hasValidCoords={hasValidCoords}
          latNum={latNum}
          lngNum={lngNum}
          heightClass={heightClass}
          notifyLocation={notifyLocation}
          setMapError={setMapError}
          externalGeoLoading={geoLoading}
          onRequestGps={handleLocateGps}
        />
      )}

      {(addressNote || mapError) && (
        <div className="px-4 py-2.5 bg-white border-t border-[#EFE3D7] space-y-1">
          {addressNote && (
            <p className="text-xs text-[#4A250C]">
              <span className="font-bold">Manzil izohi:</span> {addressNote}
            </p>
          )}
          {mapError && <p className="text-xs text-rose-700 font-medium">{mapError}</p>}
        </div>
      )}
    </div>
  );
};

export default RealInteractiveMap;
