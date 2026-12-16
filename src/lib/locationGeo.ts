export interface CoordsPair {
  latitude: number;
  longitude: number;
}

interface LandmarkZone {
  label: string;
  district: string;
  lat: number;
  lng: number;
}

const TASHKENT_ZONES: LandmarkZone[] = [
  { label: "Amir Temur xiyoboni", district: "Yunusobod / Markaz", lat: 41.3111, lng: 69.2797 },
  { label: "Tashkent City", district: "Shayxontohur tumani", lat: 41.3156, lng: 69.2485 },
  { label: "Chilonzor (Novza)", district: "Chilonzor tumani", lat: 41.2858, lng: 69.2232 },
  { label: "Yunusobod (Mega Planet)", district: "Yunusobod tumani", lat: 41.3665, lng: 69.2932 },
  { label: "Buyuk Ipak Yo'li", district: "Mirzo Ulug'bek tumani", lat: 41.3264, lng: 69.3282 },
  { label: "Oybek / Yakkasaroy", district: "Yakkasaroy tumani", lat: 41.2935, lng: 69.2739 },
  { label: "Sergeli markazi", district: "Sergeli tumani", lat: 41.2442, lng: 69.2225 },
  { label: "Chorsu / Beruniy", district: "Olmazor tumani", lat: 41.3292, lng: 69.2339 },
  { label: "Qo'yliq / Bektemir", district: "Bektemir tumani", lat: 41.2398, lng: 69.3351 },
  { label: "Uchtepa (Farhod)", district: "Uchtepa tumani", lat: 41.2949, lng: 69.1806 },
  { label: "Yashnobod (Tuzel)", district: "Yashnobod tumani", lat: 41.2925, lng: 69.3422 },
];

export function isValidLatLng(lat: unknown, lon: unknown): boolean {
  const nLat = Number(lat);
  const nLon = Number(lon);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLon)) return false;
  if (nLat < -90 || nLat > 90 || nLon < -180 || nLon > 180) return false;
  if (Math.abs(nLat) < 0.0001 && Math.abs(nLon) < 0.0001) return false;
  return true;
}

export function buildGoogleMapsUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}`;
}

export function buildYandexMapsUrl(lat: number, lon: number): string {
  return `https://yandex.com/maps/?pt=${lon.toFixed(6)},${lat.toFixed(6)}&z=16&l=map`;
}

export function extractCoordsFromAddress(address?: string | null): CoordsPair | null {
  if (!address || typeof address !== "string") return null;
  const bracketMatch = address.match(/\[(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)\]/);
  if (bracketMatch && isValidLatLng(bracketMatch[1], bracketMatch[2])) {
    return {
      latitude: Number(bracketMatch[1]),
      longitude: Number(bracketMatch[2]),
    };
  }
  const gpsMatch = address.match(/GPS\s*\(\s*(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)\s*\)/i);
  if (gpsMatch && isValidLatLng(gpsMatch[1], gpsMatch[2])) {
    return {
      latitude: Number(gpsMatch[1]),
      longitude: Number(gpsMatch[2]),
    };
  }
  return null;
}

export function findNearestTashkentDistrict(lat: number, lon: number): LandmarkZone {
  let best = TASHKENT_ZONES[0];
  let bestDist = Infinity;
  for (const z of TASHKENT_ZONES) {
    const d = (z.lat - lat) ** 2 + (z.lng - lon) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = z;
    }
  }
  return best;
}

export async function reverseGeocodeUzbekCoords(
  lat: number,
  lon: number
): Promise<{
  formattedAddress: string;
  district: string;
  source: "google" | "nominatim" | "fallback";
}> {
  const nearest = findNearestTashkentDistrict(lat, lon);
  const coordTag = `[${lat.toFixed(5)}, ${lon.toFixed(5)}]`;

  // 1. Try server-side Google Geocoding API if configured
  const googleKey =
    (process.env.GOOGLE_MAPS_SERVER_KEY || "").trim() ||
    (process.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();

  if (googleKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lon}&language=uz&key=${encodeURIComponent(
        googleKey
      )}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
      if (res.ok) {
        const json = (await res.json()) as {
          status?: string;
          results?: Array<{ formatted_address?: string }>;
        };
        const formatted = json?.results?.[0]?.formatted_address?.trim();
        if (json?.status === "OK" && formatted) {
          const clean = formatted
            .replace(/,\s*Oʻzbekiston$/i, "")
            .replace(/,\s*Uzbekistan$/i, "")
            .trim();
          return {
            formattedAddress: `${clean} ${coordTag}`.slice(0, 200),
            district: nearest.district,
            source: "google",
          };
        }
      }
    } catch {
      // Fall through cleanly to OpenStreetMap Nominatim
    }
  }

  // 2. Try free OpenStreetMap Nominatim reverse geocoding
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=uz,ru`;
    const res = await fetch(nomUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "SweetMarket-Delivery/1.0 (https://sweetmarket.uz)",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };
      const addr = json?.address || {};
      const city = addr.city || addr.town || addr.state || "";
      const district = addr.city_district || addr.suburb || addr.neighbourhood || addr.county || "";
      const road = [addr.road || addr.pedestrian || addr.residential || "", addr.house_number || ""]
        .filter(Boolean)
        .join(" ")
        .trim();

      const compact = [city, district, road].filter(Boolean).join(", ");
      const bestText = (compact || json?.display_name || "").trim();
      if (bestText) {
        return {
          formattedAddress: `${bestText.slice(0, 165)} ${coordTag}`.slice(0, 200),
          district: district || nearest.district,
          source: "nominatim",
        };
      }
    }
  } catch {
    // Fall through cleanly to local Tashkent zone fallback
  }

  // 3. Deterministic offline fallback
  return {
    formattedAddress: `Toshkent sh., ${nearest.district} (${nearest.label} yaqini) ${coordTag}`.slice(
      0,
      200
    ),
    district: nearest.district,
    source: "fallback",
  };
}
