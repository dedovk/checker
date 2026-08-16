import { toLocalPhone } from "./phone";
import { hashedCacheKey, readCache, writeCache } from "./storage-cache";
import type { RozetkaGreenResult, ServiceStatus } from "./types";

const ENDPOINT = "https://api.greenapi.com.ua/clientrating/1.0.0";
const CACHE_PREFIX = "rozetkaGreenCache:";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

const BUYER_RATING_QUERY = `
  query GetBuyerRating($phone: String!) {
    clientRating(filter: {phone: {eq: $phone}}) {
      phone
      riskStatus
      buyoutPercent
      like
      dislike
      feedbacks {
        complaint
        count
      }
    }
  }
`;

/** Checks a buyer through Rozetka Green API using a transient seller-session token. */
export async function checkRozetkaGreenApi(
  phone: string,
  token: string | null,
  force = false
): Promise<RozetkaGreenResult> {
  const localPhone = normalizeGreenApiPhone(phone);
  if (!localPhone) {
    return emptyResult("error", "Некоректний номер для рейтингу Rozetka", {
      errorCode: "INVALID_PHONE",
      retryable: false
    });
  }

  const cacheKey = await hashedCacheKey(CACHE_PREFIX, localPhone);
  if (!force) {
    const cached = await getCached(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  if (!token) {
    return emptyResult("not_configured", "Відкрийте авторизований кабінет Rozetka для перевірки рейтингу", {
      errorCode: "ROZETKA_SESSION_REQUIRED",
      retryable: false
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Authorization": token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ query: BUYER_RATING_QUERY, variables: { phone: localPhone } }),
      credentials: "omit",
      signal: controller.signal
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return emptyResult("unavailable", "Green API Rozetka не відповів вчасно", {
        errorCode: "TIMEOUT",
        retryable: true
      });
    }
    return emptyResult("unavailable", "Green API Rozetka тимчасово недоступний", {
      errorCode: "NETWORK_ERROR",
      retryable: true
    });
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 401 || response.status === 403) {
    return emptyResult("unauthorized", "Сесія Green API Rozetka недійсна. Оновіть сторінку кабінету", {
      httpStatus: response.status,
      retryable: false
    });
  }
  if (response.status === 429) {
    return emptyResult("rate_limited", "Green API Rozetka тимчасово обмежив запити", {
      httpStatus: 429,
      retryable: true
    });
  }
  if (!response.ok) {
    return emptyResult(
      response.status >= 500 ? "unavailable" : "error",
      "Green API Rozetka повернув HTTP-помилку",
      { httpStatus: response.status, retryable: response.status >= 500 }
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return emptyResult("invalid_response", "Green API Rozetka повернув невідому відповідь", {
      errorCode: "INVALID_RESPONSE",
      retryable: true
    });
  }

  const graphQlError = extractGraphQlError(payload);
  if (graphQlError) {
    return emptyResult(graphQlError.status, graphQlError.message, {
      errorCode: graphQlError.code,
      retryable: graphQlError.retryable
    });
  }

  const ratingPayload = extractRating(payload);
  if (!ratingPayload.valid) {
    return emptyResult("invalid_response", "Green API Rozetka повернув невідому відповідь", {
      errorCode: "INVALID_RESPONSE",
      retryable: true
    });
  }
  if (!ratingPayload.rating) {
    const result = emptyResult("not_found", "Даних про покупця в Rozetka не знайдено");
    await setCached(cacheKey, result);
    return result;
  }

  const rating = ratingPayload.rating;
  const feedbacks = Array.isArray(rating.feedbacks) ? rating.feedbacks : [];
  const result: RozetkaGreenResult = {
    status: "found",
    message: "Рейтинг покупця Rozetka отримано",
    error_code: null,
    http_status: null,
    retryable: null,
    buyout_percent: optionalNumber(rating.buyoutPercent),
    likes: optionalNumber(rating.like),
    dislikes: optionalNumber(rating.dislike),
    parcels_with_refusal: feedbackCount(feedbacks, "canceled"),
    not_picked_up_parcels: feedbackCount(feedbacks, "unpicked"),
    risk_status: optionalString(rating.riskStatus)
  };
  await setCached(cacheKey, result);
  return result;
}

export function normalizeGreenApiPhone(phone: string): string | null {
  return toLocalPhone(phone);
}

interface ErrorOptions {
  errorCode?: string;
  httpStatus?: number;
  retryable?: boolean;
}

function extractGraphQlError(
  payload: unknown
): { status: ServiceStatus; code: string; message: string; retryable: boolean } | null {
  if (!isRecord(payload) || !Array.isArray(payload.errors) || !payload.errors.length) return null;
  const first = payload.errors[0];
  if (!isRecord(first)) {
    return {
      status: "error",
      code: "GRAPHQL_ERROR",
      message: "Green API Rozetka повернув GraphQL-помилку",
      retryable: false
    };
  }
  const extensions = isRecord(first.extensions) ? first.extensions : null;
  const rawCode = extensions?.code;
  const code = typeof rawCode === "string" || typeof rawCode === "number"
    ? String(rawCode).slice(0, 120)
    : "GRAPHQL_ERROR";
  const status = classifyGraphQlStatus(code);
  return {
    status,
    code,
    message: "Green API Rozetka повернув GraphQL-помилку",
    retryable: status === "rate_limited" || status === "unavailable"
  };
}

function classifyGraphQlStatus(code: string): ServiceStatus {
  if (/UNAUTHENTICATED|UNAUTHORIZED|FORBIDDEN/i.test(code)) return "unauthorized";
  if (/RATE.?LIMIT/i.test(code)) return "rate_limited";
  if (/TIMEOUT|INTERNAL|UNAVAILABLE/i.test(code)) return "unavailable";
  return "error";
}

function extractRating(payload: unknown): { valid: boolean; rating: Record<string, unknown> | null } {
  if (!isRecord(payload) || !isRecord(payload.data) || !("clientRating" in payload.data)) {
    return { valid: false, rating: null };
  }
  const rating = payload.data.clientRating;
  if (rating === null) return { valid: true, rating: null };
  return isRecord(rating) ? { valid: true, rating } : { valid: false, rating: null };
}

function feedbackCount(feedbacks: unknown[], complaint: string): number | null {
  for (const item of feedbacks) {
    if (!isRecord(item)) continue;
    if (item.complaint === complaint) return optionalNumber(item.count);
  }
  return null;
}

function optionalNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return value != null && Number.isFinite(number) ? number : null;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function emptyResult(
  status: RozetkaGreenResult["status"],
  message: string,
  options: ErrorOptions = {}
): RozetkaGreenResult {
  return {
    status,
    message,
    error_code: options.errorCode ?? null,
    http_status: options.httpStatus ?? null,
    retryable: options.retryable ?? null,
    buyout_percent: null,
    likes: null,
    dislikes: null,
    parcels_with_refusal: null,
    not_picked_up_parcels: null,
    risk_status: null
  };
}

async function getCached(key: string): Promise<RozetkaGreenResult | null> {
  return (await readCache(key, isRozetkaGreenResult))?.data ?? null;
}

async function setCached(key: string, result: RozetkaGreenResult): Promise<void> {
  await writeCache(key, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
}

function isRozetkaGreenResult(value: unknown): value is RozetkaGreenResult {
  return Boolean(
    isRecord(value)
    && typeof value.status === "string"
    && typeof value.message === "string"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
