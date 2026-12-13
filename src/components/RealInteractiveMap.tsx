import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Compass, ExternalLink, Loader2, MapPin, Navigation, Search } from "lucide-react";

interface LocationSelection {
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

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

const DEFAULT_TASHKENT_LAT = 41.2995;
const DEFAULT_TASHKENT_LNG = 69.2401;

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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const notifyChange = (coords: LocationSelection) => {
    onChange?.(coords);
    onSelectLocation?.(coords);
  };
  const onChangeRef = useRef(notifyChange);
  onChangeRef.current = notifyChange;

  const hasValidCoords =
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    typeof longitude === "number" &&
    Number.isFinite(longitude);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([]);
  const [geoLoading, setGeoLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initialLat = hasValidCoords ? Number(latitude) : DEFAULT_TASHKENT_LAT;
    const initialLng = hasValidCoords ? Number(longitude) : DEFAULT_TASHKENT_LNG;

    const map = L.map(el, {
      center: [initialLat, initialLng],
      zoom: hasValidCoords ? 15 : 12,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      maxZoom: 19,
      subdomains: "abcd",
    }).addTo(map);

    const marker = L.marker([initialLat, initialLng], {
      icon: createBrandPinIcon(mode === "pick"),
      draggable: mode === "pick",
    });

    if (hasValidCoords || mode === "pick") {
      marker.addTo(map);
    }

    if (mode === "pick") {
      map.on("click", (e: L.LeafletMouseEvent) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        if (!map.hasLayer(marker)) {
          marker.addTo(map);
        }
        marker.setLatLng([lat, lng]);
        onChangeRef.current?.({ latitude: lat, longitude: lng });
      });

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        const lat = Number(pos.lat.toFixed(6));
        const lng = Number(pos.lng.toFixed(6));
        onChangeRef.current({ latitude: lat, longitude: lng });
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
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
    };
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    if (hasValidCoords) {
      const lat = Number(latitude);
      const lng = Number(longitude);
      if (!map.hasLayer(marker)) {
        marker.addTo(map);
      }
      const cur = marker.getLatLng();
      if (Math.abs(cur.lat - lat) > 0.00001 || Math.abs(cur.lng - lng) > 0.00001) {
        marker.setLatLng([lat, lng]);
        map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
      }
    }
  }, [latitude, longitude, hasValidCoords]);

  const handleSearchAddress = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    setMapError(null);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=uz&limit=5&q=${encodeURIComponent(q)}`,
        {
          headers: { Accept: "application/json" },
        }
      );
      if (!resp.ok) throw new Error("Qidiruv javobi olmadi");
      const data = (await resp.json()) as NominatimResult[];
      setSearchResults(Array.isArray(data) ? data : []);
      if (!data.length) {
        setMapError("Bunday manzil topilmadi. Xaritadan qo'lda belgilab oling.");
      }
    } catch {
      setMapError("Xarita qidiruvida xatolik yuz berdi. Nuqtani xaritadan bosib belgilang.");
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (item: NominatimResult) => {
    const lat = Number(Number(item.lat).toFixed(6));
    const lng = Number(Number(item.lon).toFixed(6));
    setSearchResults([]);
    setMapError(null);
    if (mapRef.current && markerRef.current) {
      if (!mapRef.current.hasLayer(markerRef.current)) {
        markerRef.current.addTo(mapRef.current);
      }
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.setView([lat, lng], 16, { animate: true });
    }
    notifyChange({
      latitude: lat,
      longitude: lng,
      resolvedAddress: item.display_name,
      address: item.display_name,
    });
  };

  const handleLocateGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setMapError("Brauzeringizda GPS lokatsiya qo'llab-quvvatlanmaydi.");
      return;
    }
    setGeoLoading(true);
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLoading(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (mapRef.current && markerRef.current) {
          if (!mapRef.current.hasLayer(markerRef.current)) {
            markerRef.current.addTo(mapRef.current);
          }
          markerRef.current.setLatLng([lat, lng]);
          mapRef.current.setView([lat, lng], 16, { animate: true });
        }
        notifyChange({ latitude: lat, longitude: lng });
      },
      () => {
        setGeoLoading(false);
        setMapError("GPS ruxsati berilmadi. Xaritani bosib yoki manzil qidirib nuqtani belgilang.");
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const coordLat = hasValidCoords ? Number(latitude).toFixed(6) : null;
  const coordLng = hasValidCoords ? Number(longitude).toFixed(6) : null;
  const googleMapsUrl =
    coordLat && coordLng ? `https://maps.google.com/?q=${coordLat},${coordLng}` : null;
  const yandexMapsUrl =
    coordLat && coordLng ? `https://yandex.uz/maps/?pt=${coordLng},${coordLat}&z=16&l=map` : null;

  return (
    <div className="rounded-2xl border border-[#EFE3D7] bg-[#FFFAF5] overflow-hidden shadow-sm">
      <div className="px-4 py-3 border-b border-[#EFE3D7] flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#5B2E10] text-white flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#2A1406]">
              {title || label || (mode === "pick" ? "Xaritadan aniq joylashuvni belgilash" : "Do'kon lokatsiyasi (Xarita)")}
            </p>
            <p className="text-[11px] text-[#7A5C48]">
              {coordLat && coordLng
                ? `Koordinata: ${coordLat}, ${coordLng}`
                : mode === "pick"
                ? "Xaritani bosing, marker sudrang yoki manzil qidiring"
                : "Hamkor xarita nuqtasini hali belgilamagan"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "pick" && (
            <button
              type="button"
              onClick={handleLocateGps}
              disabled={geoLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5B2E10] text-white text-xs font-bold hover:bg-[#432009] transition-colors disabled:opacity-60"
            >
              {geoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
              Mening joylashuvim (GPS)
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
              disabled={searching || searchQuery.trim().length < 2}
              className="px-3.5 py-2 rounded-xl bg-[#EFE4D8] text-[#3B1E0B] text-xs font-bold hover:bg-[#E2D0BC] transition-colors disabled:opacity-50"
            >
              {searching ? "Qidirilmoqda..." : "Qidirish"}
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="rounded-xl border border-[#E6D6C7] bg-white divide-y divide-[#F4ECE3] max-h-40 overflow-y-auto">
              {searchResults.map((item) => (
                <button
                  key={item.place_id}
                  type="button"
                  onClick={() => handlePickResult(item)}
                  className="w-full text-left px-3 py-2 text-xs text-[#3B1E0B] hover:bg-[#FFF6EB] transition-colors flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#5B2E10] shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{item.display_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={`relative w-full ${heightClass} bg-[#F5ECE2]`}>
        <div ref={containerRef} className="w-full h-full z-0" />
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

