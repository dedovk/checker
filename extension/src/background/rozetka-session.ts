const TOKEN_KEY = "rozetkaGreenApiToken";
const MAX_TOKEN_LENGTH = 8_192;

/** Stores a Rozetka token only for the current browser session. */
export async function storeRozetkaToken(token: string | null, senderUrl: string | undefined): Promise<void> {
  if (!isTrustedRozetkaUrl(senderUrl)) {
    throw new Error("Токен Rozetka відхилено: недовірене джерело");
  }
  const normalized = token?.trim() || null;
  if (normalized && normalized.length > MAX_TOKEN_LENGTH) {
    throw new Error("Токен Rozetka має некоректну довжину");
  }
  if (normalized) {
    await chrome.storage.session.set({ [TOKEN_KEY]: normalized });
  } else {
    await chrome.storage.session.remove(TOKEN_KEY);
  }
}

export async function readRozetkaToken(): Promise<string | null> {
  const stored = await chrome.storage.session.get(TOKEN_KEY);
  const token = stored[TOKEN_KEY];
  return typeof token === "string" && token.trim() ? token.trim() : null;
}

export async function clearRozetkaToken(): Promise<void> {
  await chrome.storage.session.remove(TOKEN_KEY);
}

export function isTrustedRozetkaUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (
      url.hostname === "seller.rozetka.com.ua"
      || url.hostname.endsWith(".seller.rozetka.com.ua")
      || url.hostname === "marketplace.rozetka.com.ua"
    );
  } catch {
    return false;
  }
}
