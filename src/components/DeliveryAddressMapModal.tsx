import React, { useEffect, useState } from "react";
import { Check, Loader2, MapPin, Navigation, X } from "lucide-react";
import RealInteractiveMap from "./RealInteractiveMap";

interface DeliveryAddressMapModalProps {
  isOpen: boolean;
  initialAddress: string;
  initialLatitude?: number | null;
  initialLongitude?: number | null;
  botUsername?: string | null;
  onClose: () => void;
  onSave: (
    formattedAddress: string,
    coords?: { latitude: number; longitude: number }
  ) => Promise<void> | void;
}

interface LandmarkPreset {
  id: string;
  label: string;
  district: string;
  lat: number;
  lng: number;
}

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
  initialLatitude,
  initialLongitude,
  botUsername,
  onClose,
  onSave,
}: DeliveryAddressMapModalProps) {
  const [pinLat, setPinLat] = useState<number>(41.3111);
  const [pinLng, setPinLng] = useState<number>(69.2797);
  const [streetAddress, setStreetAddress] = useState<string>(initialAddress);
  const [entranceFloor, setEntranceFloor] = useState<string>("");
  const [landmarkNote, setLandmarkNote] = useState<string>("");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (
      initialLatitude != null &&
      initialLongitude != null &&
      Number.isFinite(Number(initialLatitude)) &&
      Number.isFinite(Number(initialLongitude)) &&
      Math.abs(Number(initialLatitude)) > 0.0001
    ) {
      setPinLat(Number(initialLatitude));
      setPinLng(Number(initialLongitude));
    } else {
      const coordMatch = initialAddress.match(/\[(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)\]/);
      if (coordMatch) {
        const parsedLat = Number(coordMatch[1]);
        const parsedLng = Number(coordMatch[2]);
        if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
          setPinLat(parsedLat);
          setPinLng(parsedLng);
        }
      }
    }
    const cleaned = initialAddress.replace(/\s*\[-?\d{1,3}\.\d+,\s*-?\d{1,3}\.\d+\]\s*$/, "").trim();
    const isDefaultPlaceholder =
      cleaned === "Toshkent sh., Amir Temur ko'chasi 15-uy" ||
      cleaned === "Toshkent sh., Amir Temur xiyoboni";
    setStreetAddress(
      isDefaultPlaceholder && initialLatitude == null && initialLongitude == null
        ? ""
        : cleaned
    );
    setStatusNote(null);
    setGpsError(null);
  }, [isOpen, initialAddress, initialLatitude, initialLongitude]);

  const handleQuickGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Brauzeringizda GPS aniqlash qo‘llab-quvvatlanmaydi.");
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    setStatusNote(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setPinLat(lat);
        setPinLng(lng);
        try {
          const resp = await fetch(`/api/location/reverse?lat=${lat}&lng=${lng}`);
          if (resp.ok) {
            const data = (await resp.json()) as { formattedAddress?: string; district?: string };
            const cleanAddr = String(data.formattedAddress || "")
              .replace(/\s*\[-?\d{1,3}\.\d+,\s*-?\d{1,3}\.\d+\]\s*$/, "")
              .trim();
            if (cleanAddr) {
              setStreetAddress(cleanAddr.slice(0, 140));
            }
            setStatusNote(`GPS aniqlandi ✓ (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
          } else {
            setStatusNote(`GPS nuqta belgilandi ✓ (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
          }
        } catch {
          setStatusNote(`GPS nuqta belgilandi ✓ (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsLoading(false);
        setGpsError("GPS ruxsati berilmadi. Brauzer ruxsatini yoqing yoki xaritadan nuqta tanlang.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  if (!isOpen) return null;

  const nearest = findNearestLandmark(pinLat, pinLng);

  const handleSelectPreset = (lm: LandmarkPreset) => {
    setPinLat(lm.lat);
    setPinLng(lm.lng);
    setStreetAddress(`Toshkent sh., ${lm.district}, ${lm.label}`);
    setStatusNote(`${lm.label} tanlandi`);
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
      setStatusNote("Iltimos, ko'cha yoki hudud nomini kiriting.");
      return;
    }
    setIsSaving(true);
    try {
      await onSave(composedAddress, { latitude: pinLat, longitude: pinLng });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
      <div className="bg-white w-full sm:max-w-2xl rounded-t-[28px] sm:rounded-[28px] p-4 sm:p-6 shadow-2xl animate-slideUp border border-amber-100 max-h-[92vh] overflow-y-auto no-scrollbar space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-gray-900 truncate">
                Yetkazish manzili va Real Xarita
              </h3>
              <p className="text-[11px] text-[#6E5647] truncate">
                Manzil qidiring, xaritaga bosing yoki GPS orqali aniq nuqtani belgilang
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

        {/* One-Tap GPS Button */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={gpsLoading}
            onClick={handleQuickGps}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition shadow-xs"
          >
            {gpsLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
            <span>{gpsLoading ? "GPS aniqlanmoqda..." : "Hozirgi GPS joylashuvimni aniqlash"}</span>
          </button>
          {gpsError && (
            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {gpsError}
            </p>
          )}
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

        {/* Real Interactive Map (Google Maps + Free OpenStreetMap/Satellite Fallback) */}
        <div className="space-y-2">
          <RealInteractiveMap
            mode="pick"
            heightClass="h-[250px] sm:h-[280px]"
            latitude={pinLat}
            longitude={pinLng}
            title="Yetkazish nuqtasini tanlang"
            onSelectLocation={({ latitude, longitude, resolvedAddress, address }) => {
              setPinLat(latitude);
              setPinLng(longitude);
              const nextAddr = (resolvedAddress || address || "").trim();
              if (nextAddr) {
                setStreetAddress(nextAddr.slice(0, 140));
                setStatusNote("Manzil xaritadan avtomatik aniqlandi ✓");
              } else {
                const nearLm = findNearestLandmark(latitude, longitude);
                setStatusNote(`Nuqta belgilandi: ${nearLm.district}`);
              }
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E5647] px-0.5">
            <span className="inline-flex items-center gap-1 font-semibold text-[#4B2510]">
              <Navigation className="w-3 h-3 shrink-0" />
              <span>Eng yaqin hudud: {nearest.district}</span>
            </span>
            {statusNote && <span className="text-emerald-700 font-semibold">{statusNote}</span>}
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

        {botUsername && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F0E7DB] text-[11px] text-[#5D473A]">
            <span>Telegram chatida lokatsiya tashlab ham belgilash mumkin:</span>
            <a
              href={`https://t.me/${botUsername}?start=address`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE2] border border-[#E0D2C1] font-bold text-[#5B2E10] inline-flex items-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>@{botUsername} orqali GPS yuborish</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
