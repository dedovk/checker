import type { ExtensionSettings } from "./types";

export const DEFAULT_SETTINGS: ExtensionSettings = {
  backendUrl: "http://127.0.0.1:8765",
  localToken: "",
  automaticCheck: true,
  blackboxEnabled: true,
  blackpostEnabled: true,
  rozetkaEnabled: true
};

export async function loadSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get({
    backendUrl: DEFAULT_SETTINGS.backendUrl,
    localToken: DEFAULT_SETTINGS.localToken,
    automaticCheck: DEFAULT_SETTINGS.automaticCheck,
    blackboxEnabled: DEFAULT_SETTINGS.blackboxEnabled,
    blackpostEnabled: DEFAULT_SETTINGS.blackpostEnabled,
    rozetkaEnabled: DEFAULT_SETTINGS.rozetkaEnabled
  });
  return {
    backendUrl: sanitizeBackendUrl(String(stored.backendUrl ?? DEFAULT_SETTINGS.backendUrl)),
    localToken: String(stored.localToken ?? "").trim(),
    automaticCheck: stored.automaticCheck !== false,
    blackboxEnabled: stored.blackboxEnabled !== false,
    blackpostEnabled: stored.blackpostEnabled !== false,
    rozetkaEnabled: stored.rozetkaEnabled !== false
  };
}

export function sanitizeBackendUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  return trimmed || DEFAULT_SETTINGS.backendUrl;
}
