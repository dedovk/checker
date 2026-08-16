import { loadSettings } from "../shared/settings";
import type {
  BackgroundRequest,
  BackgroundResponse,
  CheckResponse,
  EnabledServices
} from "../shared/types";
import { normalizeUkrainianPhone } from "../shared/phone";
import type { ExtensionSettings } from "../shared/types";
import {
  clearCachePrefix,
  hashedCacheKey,
  readCache,
  type TimedCacheEntry,
  writeCache
} from "../shared/storage-cache";
import { checkRozetkaGreenApi } from "../shared/rozetka-green-api";
import { clearRozetkaToken, readRozetkaToken, storeRozetkaToken } from "./rozetka-session";
import {
  backendFailureResponse,
  hasPartialResult,
  IntegrationError,
  unexpectedGreenFailure
} from "./result-composer";
import { SingleFlight } from "../shared/single-flight";

const REQUEST_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_KEY_PREFIX = "buyerCheckCache:";

const sessionCache = new Map<string, TimedCacheEntry<CheckResponse>>();
const inFlightChecks = new SingleFlight<CheckResponse>();

chrome.runtime.onInstalled.addListener(() => {
  sessionCache.clear();
  void clearPersistentCache();
});

chrome.runtime.onMessage.addListener(
  (
    message: BackgroundRequest,
    sender,
    sendResponse: (response: BackgroundResponse) => void
  ) => {
    handleMessage(message, sender).then(sendResponse).catch((error: unknown) => {
      sendResponse({ ok: false, error: normalizeError(error), code: errorCode(error) });
    });
    return true;
  }
);

async function handleMessage(
  message: BackgroundRequest,
  sender: chrome.runtime.MessageSender
): Promise<BackgroundResponse> {
  if (message.type === "SYNC_ROZETKA_TOKEN") {
    await storeRozetkaToken(message.token, sender.url ?? sender.tab?.url);
    return { ok: true, data: { status: "ok" } };
  }

  const settings = await loadSettings();

  if (message.type === "HEALTH") {
    requireLocalToken(settings.localToken);
    const data = await requestJson(`${settings.backendUrl}/v1/health`, settings.localToken, {
      method: "GET"
    });
    return { ok: true, data };
  }

  if (message.type === "SAVE_API_KEYS") {
    requireLocalToken(settings.localToken);
    const data = await requestJson(
      `${settings.backendUrl}/v1/settings/api-keys`,
      settings.localToken,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blackpost_api_key: message.blackpostApiKey || undefined,
          blackbox_api_key: message.blackboxApiKey || undefined
        })
      }
    );
    sessionCache.clear();
    await clearPersistentCache();
    return { ok: true, data };
  }

  const data = await handleBuyerCheck(message, settings);
  return { ok: true, data };
}

async function handleBuyerCheck(
  message: Extract<BackgroundRequest, { type: "CHECK_BUYER" }>,
  settings: ExtensionSettings
): Promise<CheckResponse> {
  const services = message.services ?? { blackbox: true, blackpost: true, rozetka: true };
  const cacheKey = await persistentCacheKey(message.phone, services);
  const cached = sessionCache.get(cacheKey);
  if (!message.force && cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, cached: true };
  }
  if (!message.force) {
    const persisted = await readPersistentCache(cacheKey);
    if (persisted) {
      sessionCache.set(cacheKey, persisted);
      return { ...persisted.data, cached: true };
    }
  }

  if (message.force) return performBuyerCheck(message, settings, services, cacheKey);
  return inFlightChecks.run(
    cacheKey,
    () => performBuyerCheck(message, settings, services, cacheKey)
  );
}

async function performBuyerCheck(
  message: Extract<BackgroundRequest, { type: "CHECK_BUYER" }>,
  settings: ExtensionSettings,
  services: EnabledServices,
  cacheKey: string
): Promise<CheckResponse> {
  const backendPromise = settings.localToken
    ? requestJson<CheckResponse>(`${settings.backendUrl}/v1/check`, settings.localToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      phone: message.phone,
      force: message.force === true,
      services
    })
  })
    : Promise.reject(new IntegrationError(
      "BACKEND_NOT_CONFIGURED",
      "Відкрийте налаштування extension і введіть локальний токен",
      null,
      false
    ));
  const greenPromise = services.rozetka
    ? readRozetkaToken().then((token) => checkRozetkaGreenApi(message.phone, token, message.force === true))
    : Promise.resolve(undefined);

  const [backendState, greenState] = await Promise.allSettled([backendPromise, greenPromise]);
  const data = backendState.status === "fulfilled"
    ? { ...backendState.value }
    : backendFailureResponse(message.phone, services, toIntegrationError(backendState.reason));
  const greenResult = greenState.status === "fulfilled"
    ? greenState.value
    : unexpectedGreenFailure();
  if (greenResult) {
    data.rozetka_green_api = greenResult;
    if (greenResult.status === "unauthorized") await clearRozetkaToken();
  }
  data.partial = hasPartialResult(data, services);

  if (isCacheable(data)) {
    const entry = { expiresAt: Date.now() + CACHE_TTL_MS, data: { ...data, cached: false } };
    sessionCache.set(cacheKey, entry);
    await writeCache(cacheKey, entry);
  }
  return data;
}

async function requestJson<T>(
  url: string,
  token: string,
  init: RequestInit
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
      headers: {
        ...init.headers,
        Authorization: `Bearer ${token}`
      }
    });
    const payload = await parseJson(response);
    if (!response.ok && response.status !== 207) {
      const detail = isRecord(payload) && typeof payload.detail === "string"
        ? payload.detail
        : `Локальний backend повернув HTTP ${response.status}`;
      throw new IntegrationError(
        `BACKEND_HTTP_${response.status}`,
        detail,
        response.status,
        response.status === 429 || response.status >= 500
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof IntegrationError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new IntegrationError("BACKEND_TIMEOUT", "Локальний backend не відповів вчасно", null, true);
    }
    if (error instanceof TypeError) {
      throw new IntegrationError(
        "BACKEND_UNAVAILABLE",
        "Локальний backend не запущений або недоступний",
        null,
        true
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new IntegrationError(
      "BACKEND_INVALID_RESPONSE",
      "Локальний backend повернув некоректну відповідь",
      response.status,
      true
    );
  }
}

async function persistentCacheKey(
  phone: string,
  services: { blackbox: boolean; blackpost: boolean; rozetka: boolean }
): Promise<string> {
  const normalized = normalizeUkrainianPhone(phone) ?? phone.replace(/\D/g, "");
  return hashedCacheKey(
    CACHE_KEY_PREFIX,
    `${normalized}:${services.blackbox ? 1 : 0}${services.blackpost ? 1 : 0}${services.rozetka ? 1 : 0}`
  );
}

async function readPersistentCache(key: string): Promise<TimedCacheEntry<CheckResponse> | null> {
  return readCache(key, isCacheableCheckResponse);
}

function isCacheable(data: CheckResponse): boolean {
  const stableStatuses = new Set(["found", "not_found", "not_configured"]);
  const backendStable = stableStatuses.has(data.blackpost.status) && stableStatuses.has(data.blackbox.status);
  const greenStable = !data.rozetka_green_api
    || data.rozetka_green_api.status === "found"
    || data.rozetka_green_api.status === "not_found";
  return backendStable && greenStable;
}

async function clearPersistentCache(): Promise<void> {
  await clearCachePrefix(CACHE_KEY_PREFIX);
}

function normalizeError(error: unknown): string {
  return error instanceof Error ? error.message : "Невідома помилка";
}

function errorCode(error: unknown): string | undefined {
  return error instanceof IntegrationError ? error.code : undefined;
}

function requireLocalToken(token: string): void {
  if (!token) {
    throw new IntegrationError(
      "BACKEND_NOT_CONFIGURED",
      "Відкрийте налаштування extension і введіть локальний токен"
    );
  }
}

function toIntegrationError(error: unknown): IntegrationError {
  return error instanceof IntegrationError
    ? error
    : new IntegrationError("BACKEND_UNEXPECTED_ERROR", "Неочікувана помилка локального backend", null, true);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCheckResponse(value: unknown): value is CheckResponse {
  if (!isRecord(value) || !isRecord(value.blackbox) || !isRecord(value.blackpost)) return false;
  return typeof value.phone_masked === "string"
    && typeof value.blackbox.status === "string"
    && typeof value.blackpost.status === "string";
}

function isCacheableCheckResponse(value: unknown): value is CheckResponse {
  return isCheckResponse(value) && isCacheable(value);
}
