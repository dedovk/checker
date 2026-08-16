import { loadSettings } from "../shared/settings";

const toggle = document.querySelector<HTMLInputElement>("#checker-toggle")!;
const state = document.querySelector<HTMLDivElement>("#checker-state")!;
const optionsButton = document.querySelector<HTMLButtonElement>("#open-options")!;
const serviceInputs = {
  blackbox: document.querySelector<HTMLInputElement>("#blackbox-toggle")!,
  blackpost: document.querySelector<HTMLInputElement>("#blackpost-toggle")!,
  rozetka: document.querySelector<HTMLInputElement>("#rozetka-toggle")!
};

void restore();

toggle.addEventListener("change", async () => {
  toggle.disabled = true;
  try {
    await chrome.storage.local.set({ automaticCheck: toggle.checked });
    renderState(toggle.checked);
  } finally {
    toggle.disabled = false;
  }
});

for (const [service, input] of Object.entries(serviceInputs) as Array<[keyof typeof serviceInputs, HTMLInputElement]>) {
  input.addEventListener("change", async () => {
    input.disabled = true;
    try {
      await chrome.storage.local.set({ [`${service}Enabled`]: input.checked });
      renderState(toggle.checked);
    } finally {
      input.disabled = false;
    }
  });
}

optionsButton.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

async function restore(): Promise<void> {
  const settings = await loadSettings();
  toggle.checked = settings.automaticCheck;
  serviceInputs.blackbox.checked = settings.blackboxEnabled;
  serviceInputs.blackpost.checked = settings.blackpostEnabled;
  serviceInputs.rozetka.checked = settings.rozetkaEnabled;
  renderState(settings.automaticCheck);
}

function renderState(enabled: boolean): void {
  const activeServices = Object.values(serviceInputs).filter((input) => input.checked).length;
  state.textContent = enabled
    ? `Перевірка увімкнена. Активних сервісів: ${activeServices}/3.`
    : "Перевірка вимкнена. Запити до сервісів не виконуються.";
  state.className = enabled ? "state enabled" : "state disabled";
}
