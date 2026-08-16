import { DEFAULT_SETTINGS, loadSettings, sanitizeBackendUrl } from "../shared/settings";
import type { BackgroundResponse } from "../shared/types";

const form = document.querySelector<HTMLFormElement>("#settings-form")!;
const backendUrlInput = document.querySelector<HTMLInputElement>("#backend-url")!;
const localTokenInput = document.querySelector<HTMLInputElement>("#local-token")!;
const automaticCheckInput = document.querySelector<HTMLInputElement>("#automatic-check")!;
const blackboxEnabledInput = document.querySelector<HTMLInputElement>("#blackbox-enabled")!;
const blackpostEnabledInput = document.querySelector<HTMLInputElement>("#blackpost-enabled")!;
const rozetkaEnabledInput = document.querySelector<HTMLInputElement>("#rozetka-enabled")!;
const statusElement = document.querySelector<HTMLDivElement>("#status")!;
const testButton = document.querySelector<HTMLButtonElement>("#test")!;
const apiKeysForm = document.querySelector<HTMLFormElement>("#api-keys-form")!;
const blackpostApiKeyInput = document.querySelector<HTMLInputElement>("#blackpost-api-key")!;
const blackboxApiKeyInput = document.querySelector<HTMLInputElement>("#blackbox-api-key")!;

void restore();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await save();
  setStatus("Налаштування збережено", true);
});

testButton.addEventListener("click", async () => {
  await save();
  setStatus("Перевіряємо з’єднання…", true);
  try {
    const response = (await chrome.runtime.sendMessage({ type: "HEALTH" })) as BackgroundResponse;
    if (!response.ok) throw new Error(response.error);
    setStatus("Локальний backend працює", true);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Backend недоступний", false);
  }
});

apiKeysForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await save();

  const blackpostApiKey = blackpostApiKeyInput.value.trim();
  const blackboxApiKey = blackboxApiKeyInput.value.trim();
  if (!blackpostApiKey && !blackboxApiKey) {
    setStatus("Введіть хоча б один API-ключ", false);
    return;
  }

  setStatus("Зберігаємо API-ключі…", true);
  try {
    const response = (await chrome.runtime.sendMessage({
      type: "SAVE_API_KEYS",
      blackpostApiKey: blackpostApiKey || undefined,
      blackboxApiKey: blackboxApiKey || undefined
    })) as BackgroundResponse;
    if (!response.ok) throw new Error(response.error);
    blackpostApiKeyInput.value = "";
    blackboxApiKeyInput.value = "";
    setStatus("API-ключі збережено й застосовано", true);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Не вдалося зберегти API-ключі", false);
  }
});

async function restore(): Promise<void> {
  const settings = await loadSettings();
  backendUrlInput.value = settings.backendUrl || DEFAULT_SETTINGS.backendUrl;
  localTokenInput.value = settings.localToken;
  automaticCheckInput.checked = settings.automaticCheck;
  blackboxEnabledInput.checked = settings.blackboxEnabled;
  blackpostEnabledInput.checked = settings.blackpostEnabled;
  rozetkaEnabledInput.checked = settings.rozetkaEnabled;
}

async function save(): Promise<void> {
  await chrome.storage.local.set({
    backendUrl: sanitizeBackendUrl(backendUrlInput.value),
    localToken: localTokenInput.value.trim(),
    automaticCheck: automaticCheckInput.checked,
    blackboxEnabled: blackboxEnabledInput.checked,
    blackpostEnabled: blackpostEnabledInput.checked,
    rozetkaEnabled: rozetkaEnabledInput.checked
  });
}

function setStatus(message: string, ok: boolean): void {
  statusElement.textContent = message;
  statusElement.className = ok ? "ok" : "error";
}
