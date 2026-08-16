import { loadSettings } from "../shared/settings";
import type { BackgroundResponse, BuyerContact, CheckResponse, ExtensionSettings } from "../shared/types";
import { BuyerCheckOverlay, type BuyerCheckView } from "../overlay/overlay";
import type { MarketplaceAdapter } from "./marketplace-adapter";
import { PromAdapter } from "./prom-adapter";
import { RozetkaAdapter } from "./rozetka-adapter";
import { syncRozetkaGreenApiToken } from "./rozetka-token-sync";
import { maskUkrainianPhone, normalizeUkrainianPhone } from "../shared/phone";

const adapter = selectAdapter();
if (adapter) bootstrap(adapter);

const TOKEN_SYNC_INTERVAL_MS = 60_000;

function selectAdapter(): MarketplaceAdapter | null {
  const adapters: MarketplaceAdapter[] = [new PromAdapter(), new RozetkaAdapter()];
  return adapters.find((candidate) => candidate.matchesCurrentPage()) ?? null;
}

function bootstrap(selectedAdapter: MarketplaceAdapter): void {
  const overlay = new BuyerCheckOverlay();
  let lastIdentity = "";
  let lastContactsSignature = "";
  let running = false;
  let debounceTimer: number | undefined;
  let intervalId: number | undefined;
  let tokenSyncIntervalId: number | undefined;
  let stopped = false;
  let enabled = true;

  overlay.onRefresh(() => void evaluate(true));

  async function evaluate(force = false): Promise<void> {
    if (running || stopped) return;
    let settings: Awaited<ReturnType<typeof loadSettings>>;
    try {
      settings = await loadSettings();
    } catch (error) {
      if (isInvalidatedContext(error)) shutdown();
      return;
    }
    enabled = settings.automaticCheck;
    if (!enabled) {
      overlay.hide();
      return;
    }

    const identity = selectedAdapter.pageIdentity();
    const contacts = deduplicateContacts(selectedAdapter.findContacts());
    const contactsSignature = contacts.map((contact) => `${contact.role}:${normalizeUkrainianPhone(contact.phone)}`).join("|");
    if (!force && identity === lastIdentity && contactsSignature === lastContactsSignature) return;

    lastIdentity = identity;
    lastContactsSignature = contactsSignature;

    if (!contacts.length) {
      if (selectedAdapter.shouldOfferManualCheck()) {
        overlay.renderMissingPhone((manualPhone) => void checkContacts([
          { role: "buyer", label: "Покупець", phone: manualPhone }
        ], true, settings));
      } else {
        overlay.hide();
      }
      return;
    }
    await checkContacts(contacts, force, settings);
  }

  async function checkContacts(contacts: BuyerContact[], force: boolean, settings: ExtensionSettings): Promise<void> {
    running = true;
    overlay.renderLoading(contacts.map((contact) => ({
      label: contact.label,
      maskedPhone: maskUkrainianPhone(contact.phone)
    })));
    try {
      const views = await Promise.all(contacts.map((contact) => checkContact(contact, force, settings)));
      if (!enabled) return;
      overlay.renderResults(views, {
        blackbox: settings.blackboxEnabled,
        blackpost: settings.blackpostEnabled,
        rozetka: settings.rozetkaEnabled
      });
    } catch (error) {
      if (enabled) overlay.renderError(error instanceof Error ? error.message : "Не вдалося виконати перевірку");
    } finally {
      running = false;
    }
  }

  async function checkContact(
    contact: BuyerContact,
    force: boolean,
    settings: Awaited<ReturnType<typeof loadSettings>>
  ): Promise<BuyerCheckView> {
    try {
      const response = await chrome.runtime.sendMessage({
        type: "CHECK_BUYER",
        phone: contact.phone,
        force,
        services: {
          blackbox: settings.blackboxEnabled,
          blackpost: settings.blackpostEnabled,
          rozetka: settings.rozetkaEnabled
        }
      }) as BackgroundResponse<CheckResponse>;
      if (!response.ok) return { contact, error: response.error };

      return { contact, result: response.data };
    } catch (error) {
      return {
        contact,
        error: error instanceof Error ? error.message : "Не вдалося виконати перевірку"
      };
    }
  }

  const scheduleEvaluation = (): void => {
    clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => void evaluate(), 400);
  };

  const observer = new MutationObserver(scheduleEvaluation);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  intervalId = window.setInterval(scheduleEvaluation, 1_000);
  const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, areaName: string): void => {
    if (areaName !== "local") return;
    if (changes.automaticCheck) enabled = changes.automaticCheck.newValue !== false;
    if (!enabled) {
      overlay.hide();
      return;
    }
    lastIdentity = "";
    lastContactsSignature = "";
    void evaluate();
  };
  chrome.storage.onChanged.addListener(onStorageChanged);
  if (selectedAdapter.marketplace === "rozetka") {
    void syncRozetkaTokenSafely().finally(() => void evaluate());
    tokenSyncIntervalId = window.setInterval(() => void syncRozetkaTokenSafely(), TOKEN_SYNC_INTERVAL_MS);
  } else {
    void evaluate();
  }

  async function syncRozetkaTokenSafely(): Promise<void> {
    try {
      await syncRozetkaGreenApiToken();
    } catch (error) {
      if (isInvalidatedContext(error)) shutdown();
    }
  }

  function shutdown(): void {
    stopped = true;
    observer.disconnect();
    clearTimeout(debounceTimer);
    if (intervalId != null) clearInterval(intervalId);
    if (tokenSyncIntervalId != null) clearInterval(tokenSyncIntervalId);
    chrome.storage.onChanged.removeListener(onStorageChanged);
    overlay.hide();
  }
}

function deduplicateContacts(contacts: BuyerContact[]): BuyerContact[] {
  const unique = new Map<string, BuyerContact>();
  for (const contact of contacts) {
    const normalized = normalizeUkrainianPhone(contact.phone);
    if (!normalized) continue;
    const existing = unique.get(normalized);
    if (existing) {
      unique.set(normalized, {
        role: "buyer",
        label: "Отримувач і замовник",
        phone: existing.phone
      });
    } else {
      unique.set(normalized, contact);
    }
  }
  return Array.from(unique.values());
}

function isInvalidatedContext(error: unknown): boolean {
  return error instanceof Error && /Extension context invalidated/i.test(error.message);
}
