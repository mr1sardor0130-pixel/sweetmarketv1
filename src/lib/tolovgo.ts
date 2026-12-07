export interface TolovGoCreateParams {
  amountUzs: number;
  orderNumber: string;
  note: string;
  callbackUrl: string;
  returnUrl: string;
}

export interface TolovGoCreateResult {
  configured: boolean;
  ok: boolean;
  tolovgoOrderId: string | null;
  payUrl: string | null;
  error?: string;
}

export interface TolovGoStatusResult {
  configured: boolean;
  ok: boolean;
  paid: boolean;
  status: string | null;
  amount: number | null;
  raw?: Record<string, unknown>;
  error?: string;
}

const TOLOVGO_BASE_URL = "https://pay.tolovgo.uz";

export function isTolovGoConfigured(): boolean {
  const key = (process.env.TOLOVGO_API_KEY || "").trim();
  return Boolean(key && key !== "MY_TOLOVGO_API_KEY");
}

function getTolovGoKey(): string {
  return (process.env.TOLOVGO_API_KEY || "").trim();
}

export async function createTolovGoPayment(
  params: TolovGoCreateParams
): Promise<TolovGoCreateResult> {
  if (!isTolovGoConfigured()) {
    return {
      configured: false,
      ok: false,
      tolovgoOrderId: null,
      payUrl: null,
      error: "TOLOVGO_API_KEY sozlanmagan.",
    };
  }

  const amount = Math.round(Number(params.amountUzs));
  if (!Number.isFinite(amount) || amount < 1000 || amount > 50_000_000) {
    return {
      configured: true,
      ok: false,
      tolovgoOrderId: null,
      payUrl: null,
      error: "TolovGo to'lov summasi 1,000 so'mdan 50,000,000 so'mgacha bo'lishi kerak.",
    };
  }
  const note = String(params.note || `SweetMarket ${params.orderNumber}`).trim().slice(0, 480);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);

    const response = await fetch(`${TOLOVGO_BASE_URL}/api/create`, {
      method: "POST",
      headers: {
        "X-Api-Key": getTolovGoKey(),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        amount,
        note,
        callback_url: params.callbackUrl,
        return_url: params.returnUrl,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const json: any = await response.json().catch(() => ({}));
    const rawPayUrl =
      typeof json?.pay_url === "string"
        ? json.pay_url
        : typeof json?.payUrl === "string"
        ? json.payUrl
        : typeof json?.url === "string"
        ? json.url
        : typeof json?.data?.pay_url === "string"
        ? json.data.pay_url
        : null;

    let payUrl: string | null = null;
    if (rawPayUrl) {
      try {
        const parsedPayUrl = new URL(rawPayUrl);
        if (parsedPayUrl.protocol === "https:") {
          payUrl = parsedPayUrl.toString();
        }
      } catch {
        payUrl = null;
      }
    }

    const tolovgoOrderId =
      json?.order_id != null
        ? String(json.order_id)
        : json?.id != null
        ? String(json.id)
        : json?.uuid != null
        ? String(json.uuid)
        : json?.data?.order_id != null
        ? String(json.data.order_id)
        : json?.data?.id != null
        ? String(json.data.id)
        : null;

    if (!response.ok || !payUrl) {
      return {
        configured: true,
        ok: false,
        tolovgoOrderId,
        payUrl: null,
        error:
          json?.message ||
          json?.error ||
          `TolovGo to'lov havolasini yaratishda xatolik (HTTP ${response.status})`,
      };
    }

    return {
      configured: true,
      ok: true,
      tolovgoOrderId,
      payUrl,
    };
  } catch (err: any) {
    return {
      configured: true,
      ok: false,
      tolovgoOrderId: null,
      payUrl: null,
      error: err?.message || "TolovGo serveriga ulanib bo'lmadi.",
    };
  }
}

export async function checkTolovGoPaymentStatus(
  tolovgoOrderId: string
): Promise<TolovGoStatusResult> {
  if (!isTolovGoConfigured()) {
    return {
      configured: false,
      ok: false,
      paid: false,
      status: null,
      amount: null,
      error: "TOLOVGO_API_KEY sozlanmagan.",
    };
  }

  const cleanId = String(tolovgoOrderId || "").trim();
  if (!cleanId) {
    return {
      configured: true,
      ok: false,
      paid: false,
      status: null,
      amount: null,
      error: "TolovGo order ID ko'rsatilmagan.",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(
      `${TOLOVGO_BASE_URL}/api/status/${encodeURIComponent(cleanId)}`,
      {
        method: "GET",
        headers: {
          "X-Api-Key": getTolovGoKey(),
          Accept: "application/json",
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    const json: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        configured: true,
        ok: false,
        paid: false,
        status: null,
        amount: null,
        error: json?.message || json?.error || `TolovGo status HTTP ${response.status}`,
      };
    }

    const rawStatus = String(
      json?.status ?? json?.state ?? json?.data?.status ?? ""
    )
      .trim()
      .toLowerCase();
    const paid =
      rawStatus === "paid" ||
      rawStatus === "completed" ||
      rawStatus === "success" ||
      Boolean(json?.paid === true);
    const amountRaw = Number(json?.amount ?? json?.data?.amount ?? NaN);

    return {
      configured: true,
      ok: true,
      paid,
      status: rawStatus || null,
      amount: Number.isFinite(amountRaw) ? amountRaw : null,
      raw: json,
    };
  } catch (err: any) {
    return {
      configured: true,
      ok: false,
      paid: false,
      status: null,
      amount: null,
      error: err?.message || "TolovGo statusini tekshirib bo'lmadi.",
    };
  }
}
