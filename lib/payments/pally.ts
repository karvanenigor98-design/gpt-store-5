import crypto from "crypto";

import { getServerSiteOriginBySlug } from "@/lib/app-url";
import { detectEgressIp, pallyHttpPost } from "@/lib/payments/pally-http";

const PALLY_REQUEST_TIMEOUT_MS = 20_000;
const DEFAULT_PALLY_API_URL = "https://pally.info/api/v1";

/** Частая ошибка в Vercel: PALLY_API_URL=https://api.pally.info/v1 — хост не резолвится. */
export function normalizePallyApiUrl(raw?: string): string {
  const trimmed = (raw ?? DEFAULT_PALLY_API_URL).trim().replace(/\/$/, "");
  if (!trimmed) return DEFAULT_PALLY_API_URL;

  if (/api\.pally\.info/i.test(trimmed)) {
    return DEFAULT_PALLY_API_URL;
  }

  try {
    const u = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    if (u.hostname === "pally.info" && !u.pathname.startsWith("/api")) {
      return DEFAULT_PALLY_API_URL;
    }
    return `${u.origin}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return DEFAULT_PALLY_API_URL;
  }
}

function pallyApiUrlCandidates(): string[] {
  const primary = normalizePallyApiUrl(process.env.PALLY_API_URL);
  const urls = [primary];
  if (primary !== DEFAULT_PALLY_API_URL) urls.push(DEFAULT_PALLY_API_URL);
  return urls;
}

export type PallyStoreSlug = "gpt-store" | "subs-store";

/** GPT: PALLY_SHOP_ID / PALLY_SHOP_ID_GPT. Spotify: PALLY_SHOP_ID_SUBS, иначе GPT shop. */
export function resolvePallyShopId(site: PallyStoreSlug = "gpt-store"): string {
  if (site === "subs-store") {
    return (
      process.env.PALLY_SHOP_ID_SUBS?.trim() ||
      process.env.PALLY_SHOP_ID_SPOTIFY?.trim() ||
      process.env.PALLY_SHOP_ID?.trim() ||
      process.env.PALLY_SHOP_ID_GPT?.trim() ||
      ""
    );
  }
  return (
    process.env.PALLY_SHOP_ID?.trim() ||
    process.env.PALLY_SHOP_ID_GPT?.trim() ||
    ""
  );
}

function resolveGptPallyShopId(): string {
  return (
    process.env.PALLY_SHOP_ID?.trim() ||
    process.env.PALLY_SHOP_ID_GPT?.trim() ||
    ""
  );
}

function isPallyShopInactiveError(message: string | null): boolean {
  return Boolean(message && /неактивн/i.test(message));
}

function getPallyConfig(site: PallyStoreSlug = "gpt-store") {
  return {
    shopId: resolvePallyShopId(site),
    secretKey: process.env.PALLY_SECRET_KEY ?? "",
    apiUrls: pallyApiUrlCandidates(),
    testMode: process.env.PALLY_TEST_MODE === "true",
  };
}

/** URL success/fail как в кабинете Pally (без ?order= — иначе api:error.url_not_allowed). */
export function buildPallyRedirectUrls(
  appUrl: string,
  site: PallyStoreSlug = "gpt-store",
): { successUrl: string; failUrl: string } {
  const base = appUrl.replace(/\/$/, "");
  if (site === "subs-store") {
    return {
      successUrl: `${base}/checkout/success?site=subs-store`,
      failUrl: `${base}/checkout/fail?site=subs-store`,
    };
  }
  return {
    successUrl: `${base}/checkout/success`,
    failUrl: `${base}/checkout/fail`,
  };
}

export type PallyBillUrlSet = {
  successUrl?: string;
  failUrl?: string;
  webhookUrl?: string;
};

export function buildPallyBillUrlCandidates(
  appUrl: string,
  site: PallyStoreSlug = "gpt-store",
): PallyBillUrlSet[] {
  const base = appUrl.replace(/\/$/, "");
  const webhookUrl = `${base}/api/payments/pally/webhook`;
  const primary = buildPallyRedirectUrls(base, site);

  const candidates: PallyBillUrlSet[] = [{ ...primary, webhookUrl }];

  if (site === "subs-store") {
    candidates.push({
      successUrl: `${base}/checkout/success`,
      failUrl: `${base}/checkout/fail`,
      webhookUrl,
    });
  }

  // Кабинет уже содержит Success/Fail/Result — без URL в bill/create Pally их подставит.
  candidates.push({});

  const seen = new Set<string>();
  return candidates.filter((c) => {
    const key = `${c.successUrl ?? ""}|${c.failUrl ?? ""}|${c.webhookUrl ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Ссылки для кабинета Pally → «Ссылки» (должны совпадать с bill/create). */
export function getPallyCabinetUrls(site: PallyStoreSlug): {
  shopUrl: string;
  successUrl: string;
  failUrl: string;
  resultUrl: string;
} {
  const slug = site === "subs-store" ? "subs-store" : "gpt-store";
  const origin = getServerSiteOriginBySlug(slug).replace(/\/$/, "");
  const { successUrl, failUrl } = buildPallyRedirectUrls(origin, site);
  return {
    shopUrl: `${origin}/`,
    successUrl,
    failUrl,
    resultUrl: `${origin}/api/payments/pally/webhook`,
  };
}

export interface CreatePallyPaymentParams {
  orderId: string;
  amount: number;
  description: string;
  webhookUrl: string;
  /** Должны совпадать с «Ссылки» в кабинете Pally для этого shop_id. */
  successUrl: string;
  failUrl: string;
  customerEmail?: string;
  /** Какой магазин Pally (разные shop_id, один API-токен). */
  site?: PallyStoreSlug;
}

export interface PallyPaymentResult {
  paymentId: string;
  paymentUrl: string;
  status: string;
}

function buildSign(shopId: string, secretKey: string, orderId: string, amount: number): string {
  const signString = `${shopId}:${orderId}:${amount}:${secretKey}`;
  return crypto.createHash("md5").update(signString).digest("hex");
}

function sanitizePallyBillBody(body: Record<string, unknown>): Record<string, unknown> {
  const out = { ...body };
  // Pally: если передать payment_method — показывается только один способ оплаты.
  delete out.payment_method;
  delete out.paymentMethod;
  return out;
}

function resolvePaymentUrl(data: Record<string, unknown>): string {
  const nested =
    data.data && typeof data.data === "object" && !Array.isArray(data.data)
      ? (data.data as Record<string, unknown>)
      : null;

  /** Страница выбора (СБП + карта). link_url — прямой deeplink на один метод. */
  const pageUrls = [
    data.link_page_url,
    nested?.link_page_url,
    data.page_url,
    nested?.page_url,
    data.payment_page_url,
    nested?.payment_page_url,
  ];

  for (const value of pageUrls) {
    if (typeof value === "string" && value.startsWith("http")) return value;
  }

  const directUrls = [
    data.link_url,
    data.payment_url,
    data.url,
    data.redirect_url,
    data.link,
    data.bill_url,
    nested?.link_url,
    nested?.payment_url,
    nested?.url,
    nested?.link,
    nested?.bill_url,
    nested?.redirect_url,
  ];

  for (const value of directUrls) {
    if (typeof value === "string" && value.startsWith("http")) return value;
  }

  return "";
}

function extractDeniedIp(data: Record<string, unknown>): string | null {
  const errors = data.errors;
  if (errors && typeof errors === "object" && !Array.isArray(errors)) {
    const ip = (errors as Record<string, unknown>).ip;
    if (typeof ip === "string" && /^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip;
  }
  const msg = String(data.message ?? "");
  const m = msg.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
  return m?.[1] ?? null;
}

function extractPallyFieldErrors(data: Record<string, unknown>): string | null {
  const errors = data.errors;
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) return null;
  const parts: string[] = [];
  for (const messages of Object.values(errors as Record<string, unknown>)) {
    const list = Array.isArray(messages) ? messages : [messages];
    for (const msg of list) {
      if (typeof msg === "string" && msg.trim()) parts.push(msg.trim());
    }
  }
  return parts.length ? parts.join(" ") : null;
}

async function formatPallyError(
  data: Record<string, unknown>,
  status: number,
): Promise<string> {
  const message = String(data.message ?? data.error ?? "").trim();
  if (message.includes("ip_access_denied")) {
    const deniedIp = extractDeniedIp(data) ?? (await detectEgressIp());
    const ipHint = deniedIp ? ` IP: ${deniedIp}.` : "";
    return (
      "Pally: IP сервера не в белом списке." +
      ipHint +
      " В кабинете Pally → магазин Spotify → IP Whitelist: отключите фильтр по IP " +
      "или добавьте этот IP (у Vercel IP меняются — проще отключить фильтр)."
    );
  }
  if (message.includes("url_not_allowed")) {
    return (
      "Pally: URL оплаты не совпадает с настройками магазина (url_not_allowed). " +
      "В кабинете Pally → магазин → «Ссылки» укажите те же success/fail/webhook, что в docs/PALLY-MANUAL-ONLY.md " +
      "(без лишних ?order= в Success/Fail)."
    );
  }
  const fieldErrors = extractPallyFieldErrors(data);
  if (fieldErrors) {
    if (/неактивн/i.test(fieldErrors)) {
      return "Pally: магазин неактивен.";
    }
    return `Pally: ${fieldErrors}`;
  }
  if (message) return `Pally: ${message}`;
  return `Pally API ошибка (HTTP ${status})`;
}

async function postBillCreate(
  apiUrl: string,
  shopId: string,
  secretKey: string,
  body: Record<string, unknown>,
): Promise<{ response: Response; data: Record<string, unknown>; endpoint: string }> {
  const endpoint = `${apiUrl.replace(/\/$/, "")}/bill/create`;
  const response = await pallyHttpPost(apiUrl, "/bill/create", {
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${secretKey}`,
      "User-Agent": "GPT-STORE/1.0",
    },
    body: JSON.stringify(sanitizePallyBillBody(body)),
  });

  const text = await response.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Pally API: неожиданный ответ (${response.status})`);
  }

  return { response, data, endpoint };
}

async function createPallyBillWithShop(params: {
  shopId: string;
  secretKey: string;
  apiUrls: string[];
  testMode: boolean;
  site: PallyStoreSlug;
  orderId: string;
  amount: number;
  description: string;
  customerEmail?: string;
  billUrlSets: PallyBillUrlSet[];
}): Promise<
  | { ok: true; result: PallyPaymentResult }
  | { ok: false; lastApiError: string | null; networkErrors: string[] }
> {
  const sign = buildSign(params.shopId, params.secretKey, params.orderId, params.amount);
  const networkErrors: string[] = [];
  let lastApiError: string | null = null;

  for (const urls of params.billUrlSets) {
    const body: Record<string, unknown> = {
      shop_id: params.shopId,
      order_id: params.orderId,
      amount: params.amount,
      currency: "RUB",
      desc: params.description,
      email: params.customerEmail,
      sign,
      test: params.testMode ? 1 : 0,
      site_slug: params.site,
      site: params.site,
    };
    if (urls.successUrl) body.success_url = urls.successUrl;
    if (urls.failUrl) body.fail_url = urls.failUrl;
    if (urls.webhookUrl) {
      body.webhook_url = urls.webhookUrl;
      body.result_url = urls.webhookUrl;
    }

    for (const apiUrl of params.apiUrls) {
      try {
        const { response, data } = await postBillCreate(
          apiUrl,
          params.shopId,
          params.secretKey,
          body,
        );

        const paymentUrl = resolvePaymentUrl(data);
        const successFlag = data.success;
        const success =
          successFlag === true ||
          successFlag === "true" ||
          successFlag === 1 ||
          successFlag === "1" ||
          Boolean(paymentUrl);

        if (!response.ok || !success || !paymentUrl) {
          const errText = await formatPallyError(data, response.status);
          lastApiError = errText;
          if (/url_not_allowed/i.test(errText)) {
            break;
          }
          continue;
        }

        const nested =
          data.data && typeof data.data === "object" && !Array.isArray(data.data)
            ? (data.data as Record<string, unknown>)
            : null;

        return {
          ok: true,
          result: {
            paymentId: String(
              data.payment_id ?? data.id ?? nested?.payment_id ?? nested?.id ?? params.orderId,
            ),
            paymentUrl,
            status: String(data.status ?? nested?.status ?? "pending"),
          },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const cause =
          err instanceof Error && err.cause && typeof err.cause === "object" && "code" in err.cause
            ? String((err.cause as { code?: string }).code ?? "")
            : "";
        if (cause === "ENOTFOUND" || /fetch failed|timeout|ECONNREFUSED/i.test(message)) {
          networkErrors.push(`${apiUrl}/bill/create`);
          continue;
        }
        if (message.startsWith("Pally API:") || message.startsWith("Pally:")) {
          lastApiError = message;
          if (/url_not_allowed/i.test(message)) {
            break;
          }
          continue;
        }
        throw err instanceof Error ? err : new Error("Ошибка сети при обращении к Pally");
      }
    }
  }

  return { ok: false, lastApiError, networkErrors };
}

function billUrlSetsForSite(
  params: CreatePallyPaymentParams,
  site: PallyStoreSlug,
): PallyBillUrlSet[] {
  const extractedBase = params.successUrl.replace(/\/checkout\/success.*$/, "");
  const canonicalBase =
    site === "subs-store" ? "https://spotify-store.ru" : "https://gptplus-store.ru";
  const pallyBase =
    /vercel\.app|localhost|127\.0\.0\.1/i.test(extractedBase) ||
    (site === "gpt-store" && /www\.gptplus-store\.ru/i.test(extractedBase)) ||
    (site === "subs-store" && /www\.spotify-store\.ru/i.test(extractedBase))
      ? canonicalBase
      : extractedBase || canonicalBase;
  const urlCandidates = buildPallyBillUrlCandidates(pallyBase, site);
  if (urlCandidates.length > 0) return urlCandidates;
  return [
    {
      successUrl: params.successUrl,
      failUrl: params.failUrl,
      webhookUrl: params.webhookUrl,
    },
    {},
  ];
}

export async function createPallyPayment(
  params: CreatePallyPaymentParams,
): Promise<PallyPaymentResult> {
  const site = params.site ?? "gpt-store";
  const config = getPallyConfig(site);
  if (!config.shopId || !config.secretKey) {
    const shopHint =
      site === "subs-store"
        ? "PALLY_SHOP_ID_SUBS (Spotify) и PALLY_SECRET_KEY"
        : "PALLY_SHOP_ID (GPT) и PALLY_SECRET_KEY";
    throw new Error(`Pally не настроен: добавьте ${shopHint} в переменные окружения`);
  }

  const primary = await createPallyBillWithShop({
    shopId: config.shopId,
    secretKey: config.secretKey,
    apiUrls: config.apiUrls,
    testMode: config.testMode,
    site,
    orderId: params.orderId,
    amount: params.amount,
    description: params.description,
    customerEmail: params.customerEmail,
    billUrlSets: billUrlSetsForSite(params, site),
  });
  if (primary.ok) return primary.result;

  const gptShopId = resolveGptPallyShopId();
  if (
    site === "subs-store" &&
    isPallyShopInactiveError(primary.lastApiError) &&
    gptShopId &&
    gptShopId !== config.shopId
  ) {
    const fallback = await createPallyBillWithShop({
      shopId: gptShopId,
      secretKey: config.secretKey,
      apiUrls: config.apiUrls,
      testMode: config.testMode,
      site,
      orderId: params.orderId,
      amount: params.amount,
      description: params.description,
      customerEmail: params.customerEmail,
      billUrlSets: buildPallyBillUrlCandidates("https://gptplus-store.ru", "gpt-store"),
    });
    if (fallback.ok) return fallback.result;
    if (fallback.lastApiError) throw new Error(fallback.lastApiError);
  }

  if (primary.lastApiError) throw new Error(primary.lastApiError);

  throw new Error(
    `Не удалось связаться с Pally (${primary.networkErrors.join(" → ")}). ` +
      `В Vercel укажите PALLY_API_URL=${DEFAULT_PALLY_API_URL} (не api.pally.info).`,
  );
}

async function postPallyJson(
  apiUrl: string,
  path: string,
  secretKey: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const response = await pallyHttpPost(apiUrl, path, {
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${secretKey}`,
      "User-Agent": "GPT-STORE/1.0",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  try {
    const data = JSON.parse(text) as Record<string, unknown>;
    return { ok: response.ok, data };
  } catch {
    return { ok: false, data: {} };
  }
}

/** Статус счёта в Pally (fallback, если webhook не дошёл). */
export async function fetchPallyBillStatus(params: {
  site: PallyStoreSlug;
  orderId: string;
  amount: number;
}): Promise<string | null> {
  const config = getPallyConfig(params.site);
  if (!config.secretKey) return null;

  const shopIds = [...new Set([config.shopId, resolveGptPallyShopId()].filter(Boolean))];
  if (shopIds.length === 0) return null;

  const amountCandidates = new Set<number>();
  if (params.amount > 0) {
    amountCandidates.add(params.amount);
    amountCandidates.add(Math.round(params.amount * 100) / 100);
  }

  for (const shopId of shopIds) {
    for (const amount of amountCandidates) {
      const sign = buildSign(shopId, config.secretKey, params.orderId, amount);
      const payload = {
        shop_id: shopId,
        order_id: params.orderId,
        amount,
        sign,
      };

      for (const apiUrl of config.apiUrls) {
        for (const path of ["/bill/status", "/bill/info"]) {
          const { ok, data } = await postPallyJson(apiUrl, path, config.secretKey, payload);
          if (!ok) continue;
          const raw = String(data.status ?? data.payment_status ?? "").toLowerCase();
          if (raw) return raw;
          const nested =
            data.data && typeof data.data === "object" && !Array.isArray(data.data)
              ? (data.data as Record<string, unknown>)
              : null;
          if (nested?.status) return String(nested.status).toLowerCase();
        }
      }
    }
  }

  return null;
}

export function mapPallyStatus(pallyStatus: string): string {
  const map: Record<string, string> = {
    paid: "paid",
    success: "paid",
    completed: "paid",
    1: "paid",
    failed: "failed",
    cancelled: "failed",
    cancel: "failed",
    refunded: "refunded",
    pending: "pending",
    created: "pending",
    0: "pending",
  };
  return map[String(pallyStatus).toLowerCase()] ?? "pending";
}
