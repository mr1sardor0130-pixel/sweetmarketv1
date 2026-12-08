import React, { useEffect, useRef, useState } from "react";
import { Check, Crosshair, Loader2, MapPin, Navigation, X } from "lucide-react";

interface DeliveryAddressMapModalProps {
  isOpen: boolean;
  initialAddress: string;
  onClose: () => void;
  onSave: (formattedAddress: string) => Promise<void> | void;
}

interface LandmarkPreset {
  id: string;
  label: string;
  district: string;
  lat: number;
  lng: number;
}

const TASHKENT_BOUNDS = {
  minLat: 41.235,
  maxLat: 41.375,
  minLng: 69.18,
  maxLng: 69.365,
};

const TASHKENT_LANDMARKS: LandmarkPreset[] = [
  { id: "amir_temur", label: "Amir Temur xiyoboni", district: "Yunusobod / Markaz", lat: 41.3111, lng: 69.2797 },
  { id: "tashkent_city", label: "Tashkent City", district: "Shayxontohur", lat: 41.3156, lng: 69.2485 },
  { id: "chilonzor", label: "Chilonzor (Novza)", district: "Chilonzor tumani", lat: 41.2858, lng: 69.2232 },
  { id: "yunusobod", label: "Yunusobod (Mega)", district: "Yunusobod tumani", lat: 41.3665, lng: 69.2932 },
  { id: "mirzo", label: "Buyuk Ipak Yo'li", district: "Mirzo Ulug'bek", lat: 41.3264, lng: 69.3282 },
  { id: "yakkasaroy", label: "Oybek / Yakkasaroy", district: "Yakkasaroy tumani", lat: 41.2935, lng: 69.2739 },
  { id: "sergeli", label: "Sergeli markazi", district: "Sergeli tumani", lat: 41.2442, lng: 69.2225 },
  { id: "olmaz", label: "Chorsu / Beruniy", district: "Olmazor tumani", lat: 41.3292, lng: 69.2339 },
];

function clampCoord(lat: number, lng: number) {
  return {
    lat: Math.max(TASHKENT_BOUNDS.minLat, Math.min(TASHKENT_BOUNDS.maxLat, lat)),
    lng: Math.max(TASHKENT_BOUNDS.minLng, Math.min(TASHKENT_BOUNDS.maxLng, lng)),
  };
}

function latLngToPercent(lat: number, lng: number) {
  const c = clampCoord(lat, lng);
  const x = ((c.lng - TASHKENT_BOUNDS.minLng) / (TASHKENT_BOUNDS.maxLng - TASHKENT_BOUNDS.minLng)) * 100;
  const y = (1 - (c.lat - TASHKENT_BOUNDS.minLat) / (TASHKENT_BOUNDS.maxLat - TASHKENT_BOUNDS.minLat)) * 100;
  return {
    x: Math.max(4, Math.min(96, x)),
    y: Math.max(6, Math.min(94, y)),
  };
}

function findNearestLandmark(lat: number, lng: number): LandmarkPreset {
  let best = TASHKENT_LANDMARKS[0];
  let bestDist = Infinity;
  for (const lm of TASHKENT_LANDMARKS) {
    const d = (lm.lat - lat) ** 2 + (lm.lng - lng) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = lm;
    }
  }
  return best;
}

export default function DeliveryAddressMapModal({
  isOpen,
  initialAddress,
  onClose,
  onSave,
}: DeliveryAddressMapModalProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const [pinLat, setPinLat] = useState<number>(41.3111);
  const [pinLng, setPinLng] = useState<number>(69.2797);
  const [streetAddress, setStreetAddress] = useState<string>(initialAddress);
  const [entranceFloor, setEntranceFloor] = useState<string>("");
  const [landmarkNote, setLandmarkNote] = useState<string>("");
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const coordMatch = initialAddress.match(/\[(\d{2}\.\d+),\s*(\d{2}\.\d+)\]/);
    if (coordMatch) {
      const parsedLat = Number(coordMatch[1]);
      const parsedLng = Number(coordMatch[2]);
      if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
        setPinLat(parsedLat);
        setPinLng(parsedLng);
      }
    }
    const cleaned = initialAddress.replace(/\s*\[\d{2}\.\d+,\s*\d{2}\.\d+\]\s*$/, "").trim();
    setStreetAddress(cleaned || "Toshkent sh., Amir Temur xiyoboni");
    setGpsStatus(null);
  }, [isOpen, initialAddress]);

  if (!isOpen) return null;

  const pinPos = latLngToPercent(pinLat, pinLng);
  const nearest = findNearestLandmark(pinLat, pinLng);

  const handleMapTap = (clientX: number, clientY: number) => {
    const box = mapRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    const rx = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const ry = Math.max(0, Math.min(1, (clientY - box.top) / box.height));
    const nextLng = TASHKENT_BOUNDS.minLng + rx * (TASHKENT_BOUNDS.maxLng - TASHKENT_BOUNDS.minLng);
    const nextLat = TASHKENT_BOUNDS.maxLat - ry * (TASHKENT_BOUNDS.maxLat - TASHKENT_BOUNDS.minLat);
    const roundedLat = Number(nextLat.toFixed(4));
    const roundedLng = Number(nextLng.toFixed(4));
    setPinLat(roundedLat);
    setPinLng(roundedLng);
    const nearLm = findNearestLandmark(roundedLat, roundedLng);
    setStreetAddress(`Toshkent sh., ${nearLm.district}, ${nearLm.label} hududi`);
    setGpsStatus(`Nuqta belgilandi: ${nearLm.label}`);
  };

  const handleSelectPreset = (lm: LandmarkPreset) => {
    setPinLat(lm.lat);
    setPinLng(lm.lng);
    setStreetAddress(`Toshkent sh., ${lm.district}, ${lm.label}`);
    setGpsStatus(`${lm.label} tanlandi`);
  };

  const handleUseCurrentGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Qurilmangizda GPS qo'llab-quvvatlanmaydi — xaritadan nuqta tanlang.");
      return;
    }
    setIsLocating(true);
    setGpsStatus("Joylashuv aniqlanmoqda...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setPinLat(lat);
        setPinLng(lng);
        try {
          const r = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=uz`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (r.ok) {
            const json: any = await r.json();
            const addr = json?.address || {};
            const parts = [
              addr.city || addr.town || addr.state || "Toshkent sh.",
              addr.suburb || addr.neighbourhood || addr.county || "",
              addr.road || "",
              addr.house_number || "",
            ].filter(Boolean);
            if (parts.length > 0) {
              setStreetAddress(parts.join(", "));
              setGpsStatus("GPS joylashuv muvaffaqiyatli aniqlandi!");
              setIsLocating(false);
              return;
            }
          }
        } catch {
          // Graceful local fallback below
        }
        const nearLm = findNearestLandmark(lat, lng);
        setStreetAddress(`Toshkent sh., ${nearLm.district} (${nearLm.label} yaqinida)`);
        setGpsStatus("GPS koordinatasi belgilandi!");
        setIsLocating(false);
      },
      () => {
        setGpsStatus("GPS ruxsati berilmadi. Xaritaga bosib aniq nuqtani tanlang.");
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 }
    );
  };

  const composedAddress = [
    streetAddress.trim(),
    entranceFloor.trim(),
    landmarkNote.trim() ? `Mo'ljal: ${landmarkNote.trim()}` : "",
  ]
    .filter(Boolean)
    .join(", ")
    .concat(` [${pinLat.toFixed(4)}, ${pinLng.toFixed(4)}]`)
    .slice(0, 220);

  const handleConfirm = async () => {
    if (!streetAddress.trim()) {
      setGpsStatus("Iltimos, ko'cha yoki hudud nomini kiriting.");
      return;
    }
    setIsSaving(true);
    try {
      await onSave(composedAddress);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
      <div className="bg-white w-full sm:max-w-xl rounded-t-[28px] sm:rounded-[28px] p-4 sm:p-6 shadow-2xl animate-slideUp border border-amber-100 max-h-[92vh] overflow-y-auto no-scrollbar space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-gray-900 truncate">
                Yetkazish manzili va Xarita nuqtasi
              </h3>
              <p className="text-[11px] text-[#6E5647] truncate">
                Xaritaga bosing yoki GPS tugmasi orqali joylashuvingizni belgilang
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-700 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* District Quick Chips (1-line horizontal scroll) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {TASHKENT_LANDMARKS.map((lm) => {
            const active =
              Math.abs(pinLat - lm.lat) < 0.004 && Math.abs(pinLng - lm.lng) < 0.004;
            return (
              <button
                key={lm.id}
                type="button"
                onClick={() => handleSelectPreset(lm)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-bold border whitespace-nowrap shrink-0 cursor-pointer transition ${
                  active
                    ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                    : "bg-[#FAF6F0] text-[#3B1B0B] border-[#E6DACB] hover:bg-[#F3ECE2]"
                }`}
              >
                {lm.label}
              </button>
            );
          })}
        </div>

        {/* Interactive Tashkent Vector Map Pad */}
        <div className="space-y-2">
          <div
            ref={mapRef}
            onClick={(e) => handleMapTap(e.clientX, e.clientY)}
            role="button"
            tabIndex={0}
            aria-label="Xaritada nuqta tanlash"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                handleSelectPreset(nearest);
              }
            }}
            className="relative h-52 sm:h-60 w-full rounded-2xl overflow-hidden border border-[#DECBB7] bg-[#F5EFE6] cursor-crosshair select-none shadow-inner"
          >
            {/* Editorial Street & River Grid SVG */}
            <svg
              viewBox="0 0 400 240"
              className="absolute inset-0 w-full h-full pointer-events-none"
              preserveAspectRatio="none"
            >
              {/* Park / green zones */}
              <ellipse cx="135" cy="95" rx="34" ry="20" fill="#DDE8D5" opacity="0.7" />
              <ellipse cx="265" cy="70" rx="28" ry="18" fill="#DDE8D5" opacity="0.65" />
              <ellipse cx="195" cy="170" rx="30" ry="16" fill="#DDE8D5" opacity="0.6" />
              {/* Anhor & Salar canals */}
              <path
                d="M 180 0 Q 170 75, 195 130 T 145 240"
                fill="none"
                stroke="#B8D4E3"
                strokeWidth="7"
              />
              {/* Ring Road & Major Avenues */}
              <ellipse
                cx="205"
                cy="118"
                rx="155"
                ry="95"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="5"
              />
              <line x1="0" y1="110" x2="400" y2="115" stroke="#FFFFFF" strokeWidth="4" />
              <line x1="210" y1="0" x2="215" y2="240" stroke="#FFFFFF" strokeWidth="4" />
              <line x1="65" y1="220" x2="345" y2="35" stroke="#FFFFFF" strokeWidth="3.5" />
              <line x1="55" y1="45" x2="340" y2="210" stroke="#FFFFFF" strokeWidth="2.5" />
              {/* Subtle secondary street grid */}
              <g stroke="#E6DDD0" strokeWidth="1">
                <line x1="0" y1="60" x2="400" y2="60" />
                <line x1="0" y1="165" x2="400" y2="165" />
                <line x1="100" y1="0" x2="100" y2="240" />
                <line x1="300" y1="0" x2="300" y2="240" />
              </g>
            </svg>

            {/* District Dots */}
            {TASHKENT_LANDMARKS.map((lm) => {
              const p = latLngToPercent(lm.lat, lm.lng);
              return (
                <button
                  key={lm.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectPreset(lm);
                  }}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-white/90 border border-[#D8C5B0] text-[9.5px] font-bold text-[#4B2510] shadow-xs hover:bg-[#5B2E10] hover:text-white transition cursor-pointer whitespace-nowrap"
                >
                  {lm.label.split(" ")[0]}
                </button>
              );
            })}

            {/* Active Dropped Pin */}
            <div
              style={{ left: `${pinPos.x}%`, top: `${pinPos.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-full pointer-events-none transition-all duration-200 flex flex-col items-center"
            >
              <div className="px-2 py-0.5 rounded-md bg-[#23140B] text-white text-[10px] font-bold mb-1 shadow-md whitespace-nowrap tabular-nums">
                {pinLat.toFixed(4)}, {pinLng.toFixed(4)}
              </div>
              <div className="w-8 h-8 rounded-full bg-[#6F3A17] text-white border-2 border-white shadow-lg flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="w-2.5 h-1 rounded-full bg-black/30 mt-0.5" />
            </div>

            {/* GPS Button Overlay */}
            <button
              type="button"
              disabled={isLocating}
              onClick={(e) => {
                e.stopPropagation();
                handleUseCurrentGps();
              }}
              className="absolute bottom-2.5 right-2.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#DECBB7] text-[#3B1B0B] text-[11px] font-bold inline-flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isLocating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6F3A17]" />
              ) : (
                <Crosshair className="w-3.5 h-3.5 text-[#6F3A17]" />
              )}
              <span>{isLocating ? "Aniqlanmoqda..." : "Mening joylashuvim"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E5647] px-0.5">
            <span className="inline-flex items-center gap-1 font-semibold text-[#4B2510]">
              <Navigation className="w-3 h-3 shrink-0" />
              <span>Eng yaqin hudud: {nearest.district}</span>
            </span>
            {gpsStatus && <span className="text-emerald-700 font-semibold">{gpsStatus}</span>}
          </div>
        </div>

        {/* Exact Address Input Fields */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1">
              Ko&apos;cha, uy yoki kvartal
            </label>
            <input
              type="text"
              value={streetAddress}
              onChange={(e) => setStreetAddress(e.target.value)}
              placeholder="Masalan: Chilonzor 9-kvartal, 14-uy"
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3 py-2.5 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#5B2E10]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#5D473A] mb-1">
                Pod&apos;ezd / Qavat / Xonadon
              </label>
              <input
                type="text"
                value={entranceFloor}
                onChange={(e) => setEntranceFloor(e.target.value)}
                placeholder="Masalan: 2-pod'ezd, 4-qavat, 18-xonadon"
                className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-medium text-gray-900 focus:outline-none focus:border-[#5B2E10]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#5D473A] mb-1">
                Mo&apos;ljal (ixtiyoriy)
              </label>
              <input
                type="text"
                value={landmarkNote}
                onChange={(e) => setLandmarkNote(e.target.value)}
                placeholder="Masalan: Korzinka ro'parasi"
                className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-medium text-gray-900 focus:outline-none focus:border-[#5B2E10]"
              />
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-[#FAF6F0] border border-[#E6DACB] text-[11px] text-[#4B2510]">
            <span className="font-bold">Saqlanadigan manzil: </span>
            <span className="tabular-nums">{composedAddress}</span>
          </div>
        </div>

        {/* Save Button */}
        <button
          type="button"
          disabled={isSaving}
          onClick={handleConfirm}
          className="w-full min-h-[46px] py-3 bg-[#6F3A17] hover:bg-[#5B2E10] text-white font-bold text-xs sm:text-sm rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>Manzil va Nuqtani Saqlash</span>
        </button>
      </div>
    </div>
  );
}
