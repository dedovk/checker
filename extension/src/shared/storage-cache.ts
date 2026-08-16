export interface TimedCacheEntry<T> {
  expiresAt: number;
  data: T;
}

const MAX_CACHE_ENTRIES = 500;

export async function hashedCacheKey(prefix: string, value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const hash = Array.from(
    new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");
  return `${prefix}${hash}`;
}

export async function readCache<T>(
  key: string,
  isValid: (value: unknown) => value is T
): Promise<TimedCacheEntry<T> | null> {
  try {
    const stored = await chrome.storage.session.get(key);
    const entry = stored[key] as Partial<TimedCacheEntry<unknown>> | undefined;
    if (
      !entry
      || typeof entry.expiresAt !== "number"
      || entry.expiresAt <= Date.now()
      || !isValid(entry.data)
    ) {
      if (entry) await chrome.storage.session.remove(key);
      return null;
    }
    return { expiresAt: entry.expiresAt, data: entry.data };
  } catch {
    return null;
  }
}

export async function writeCache<T>(key: string, entry: TimedCacheEntry<T>): Promise<void> {
  try {
    await chrome.storage.session.set({ [key]: entry });
    await pruneCache();
  } catch {
    // Cache failures must never break a successful buyer check.
  }
}

export async function clearCachePrefix(prefix: string): Promise<void> {
  try {
    const stored = await chrome.storage.session.get(null);
    const keys = Object.keys(stored).filter((key) => key.startsWith(prefix));
    if (keys.length) await chrome.storage.session.remove(keys);
  } catch {
    // Cache cleanup is best-effort.
  }
}

async function pruneCache(): Promise<void> {
  const stored = await chrome.storage.session.get(null);
  const now = Date.now();
  const entries = Object.entries(stored)
    .filter((entry): entry is [string, TimedCacheEntry<unknown>] => isTimedCacheEntry(entry[1]));
  const expired = entries.filter(([, entry]) => entry.expiresAt <= now).map(([key]) => key);
  const active = entries
    .filter(([, entry]) => entry.expiresAt > now)
    .sort((left, right) => left[1].expiresAt - right[1].expiresAt);
  const overflow = active.slice(0, Math.max(0, active.length - MAX_CACHE_ENTRIES)).map(([key]) => key);
  const keys = [...expired, ...overflow];
  if (keys.length) await chrome.storage.session.remove(keys);
}

function isTimedCacheEntry(value: unknown): value is TimedCacheEntry<unknown> {
  return Boolean(
    value
    && typeof value === "object"
    && typeof (value as { expiresAt?: unknown }).expiresAt === "number"
    && "data" in value
  );
}
