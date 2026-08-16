import type { BuyerContact, CheckResponse, EnabledServices, RozetkaGreenResult, ServiceResult } from "../shared/types";
import { maskUkrainianPhone } from "../shared/phone";
import {
  buildBuyerLinks,
  buyerStatusLabel,
  categoryLabel,
  diagnosticLabels,
  escapeHtml,
  formatBlackPostDate,
  recommendationLabel,
  riskLevelLabel,
  riskStatusLabel,
  toneForGreenApi,
  toneForStatus
} from "./presentation";
import { OVERLAY_STYLES } from "./styles";

const HOST_ID = "buyer-checker-overlay-host";

export interface BuyerCheckView {
  contact: BuyerContact;
  result?: CheckResponse;
  error?: string;
}

export class BuyerCheckOverlay {
  private readonly host: HTMLDivElement;
  private readonly root: ShadowRoot;
  private refreshHandler: (() => void) | null = null;

  constructor() {
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    this.host = document.createElement("div");
    this.host.id = HOST_ID;
    this.root = this.host.attachShadow({ mode: "closed" });
    document.documentElement.appendChild(this.host);
  }

  onRefresh(handler: () => void): void {
    this.refreshHandler = handler;
  }

  hide(): void {
    this.host.style.display = "none";
  }

  renderLoading(contacts: Array<{ label: string; maskedPhone: string }>): void {
    this.render(`
      <div class="header"><strong>Перевірка покупця</strong>${this.collapseButton()}</div>
      <div class="loading-contacts">
        ${contacts.map((contact) => `<div><strong>${escapeHtml(contact.label)}:</strong> ${escapeHtml(contact.maskedPhone)}</div>`).join("")}
      </div>
      <div class="loading"><span></span> Перевіряємо ${contacts.length > 1 ? "обидва номери" : "номер"}…</div>
    `);
  }

  renderMissingPhone(onManualCheck: (phone: string) => void): void {
    this.render(`
      <div class="header"><strong>Перевірка покупця</strong>${this.collapseButton()}</div>
      <div class="notice">Телефон покупця не знайдено автоматично.</div>
      <form id="manual-form" class="manual">
        <input id="manual-phone" inputmode="tel" placeholder="0971234567" aria-label="Телефон покупця" />
        <button type="submit">Перевірити</button>
      </form>
    `);
    this.root.querySelector("#manual-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = this.root.querySelector<HTMLInputElement>("#manual-phone");
      if (input?.value.trim()) onManualCheck(input.value.trim());
    });
  }

  renderResults(views: BuyerCheckView[], enabled: EnabledServices): void {
    const successful = views.filter((view): view is BuyerCheckView & { result: CheckResponse } => Boolean(view.result));
    const partial = views.some((view) => view.error || view.result?.partial);
    const cached = successful.length > 0 && successful.every((view) => view.result.cached);
    this.render(`
      <div class="header"><strong>Перевірка покупця</strong>${this.collapseButton()}</div>
      ${views.map((view) => this.buyerBlock(view, enabled)).join("")}
      <div class="footer">
        <div class="result-meta">
          ${partial ? '<span class="partial">Частковий результат</span>' : ""}
          ${cached ? '<span class="cached">Збережений результат</span>' : ""}
        </div>
        <button type="button" id="refresh">Оновити</button>
      </div>
    `);
    this.root.querySelector("#refresh")?.addEventListener("click", () => this.refreshHandler?.());
  }

  private buyerBlock(view: BuyerCheckView, enabled: EnabledServices): string {
    const maskedPhone = view.result?.phone_masked ?? maskUkrainianPhone(view.contact.phone);
    if (!view.result) {
      return `
        <section class="buyer-block">
          <div class="buyer-heading"><strong>${escapeHtml(view.contact.label)}</strong><span>${escapeHtml(maskedPhone)}</span></div>
          <div class="error">${escapeHtml(view.error ?? "Не вдалося виконати перевірку")}</div>
        </section>
      `;
    }

    const links = buildBuyerLinks(view.contact.phone);
    return `
      <section class="buyer-block">
        <div class="buyer-heading"><strong>${escapeHtml(view.contact.label)}</strong><span>${escapeHtml(maskedPhone)}</span></div>
        ${enabled.blackbox ? this.serviceCard("BlackBox", view.result.blackbox, links.blackbox, "Невикупів") : ""}
        ${enabled.blackpost ? this.blackPostCard(view.result.blackpost, links.blackpost) : ""}
        ${enabled.rozetka && view.result.rozetka_green_api ? this.greenApiCard(view.result.rozetka_green_api, links.rozetka) : ""}
      </section>
    `;
  }

  renderError(message: string): void {
    this.render(`
      <div class="header"><strong>Перевірка покупця</strong>${this.collapseButton()}</div>
      <div class="error">${escapeHtml(message)}</div>
      <div class="footer"><span></span><button type="button" id="refresh">Спробувати ще</button></div>
    `);
    this.root.querySelector("#refresh")?.addEventListener("click", () => this.refreshHandler?.());
  }

  private serviceCard(name: string, service: ServiceResult, url: string, reportsLabel = "Скарг"): string {
    const tone = toneForStatus(service.status);
    const details = [
      ...diagnosticLabels(service, name),
      service.reports_count != null ? `${reportsLabel}: ${service.reports_count}` : null,
      service.risk_score != null ? `Ризик: ${service.risk_score}/100` : null,
      service.risk_level ? service.risk_level : null,
      recommendationLabel(service.recommendation),
      service.queries_remaining != null ? `Залишилось запитів: ${service.queries_remaining}` : null
    ].filter(Boolean);

    return `
      <section class="service ${tone}">
        <div class="service-title"><span class="dot"></span>${serviceLink(name, url)}</div>
        <div class="message">${escapeHtml(service.message)}</div>
        ${details.length ? `<div class="details">${details.map((item) => `<span>${escapeHtml(String(item))}</span>`).join("")}</div>` : ""}
      </section>
    `;
  }

  private blackPostCard(service: ServiceResult, url: string): string {
    const tone = toneForStatus(service.status);
    const summary = [
      ...diagnosticLabels(service, "BlackPost"),
      service.risk_score != null ? `Ризик: ${service.risk_score}/100` : null,
      riskLevelLabel(service.risk_level),
      recommendationLabel(service.recommendation)
    ].filter(Boolean);
    const categories = service.categories.map(categoryLabel);
    const extended = [
      service.reports_count != null ? `Скарг: ${service.reports_count}` : null,
      service.unique_sellers != null ? `Продавців: ${service.unique_sellers}` : null,
      service.last_report_date ? `Остання скарга: ${formatBlackPostDate(service.last_report_date)}` : null,
      buyerStatusLabel(service.buyer_status)
    ].filter(Boolean);

    return `
      <section class="service ${tone}">
        <div class="service-title"><span class="dot"></span>${serviceLink("BlackPost", url)}</div>
        <div class="message">${escapeHtml(service.message)}</div>
        ${summary.length ? `<div class="details">${summary.map((item) => `<span>${escapeHtml(String(item))}</span>`).join("")}</div>` : ""}
        ${extended.length || categories.length ? `
          <details class="service-details">
            <summary>Детальніше</summary>
            ${extended.length ? `<div class="detail-list">${extended.map((item) => `<div>${escapeHtml(String(item))}</div>`).join("")}</div>` : ""}
            ${categories.length ? `<div class="categories"><strong>Причини скарг:</strong>${categories.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>` : ""}
          </details>
        ` : ""}
      </section>
    `;
  }

  private greenApiCard(result: RozetkaGreenResult, url: string): string {
    const details = [
      ...diagnosticLabels(result, "Rozetka"),
      result.buyout_percent != null ? `Викуп замовлень: ${result.buyout_percent}%` : null,
      result.likes != null ? `Оцінки: 👍 ${result.likes} · 👎 ${result.dislikes ?? 0}` : null,
      result.parcels_with_refusal != null ? `Відмов від посилки: ${result.parcels_with_refusal}` : null,
      result.not_picked_up_parcels != null ? `Не забрано: ${result.not_picked_up_parcels}` : null,
      riskStatusLabel(result.risk_status),
      result.cached ? "Збережений результат" : null
    ].filter(Boolean);

    return `
      <section class="service ${toneForGreenApi(result)}">
        <div class="service-title"><span class="dot"></span>${serviceLink("Rozetka рейтинг", url)}</div>
        <div class="message">${escapeHtml(result.message)}</div>
        ${details.length ? `<div class="details">${details.map((item) => `<span>${escapeHtml(String(item))}</span>`).join("")}</div>` : ""}
      </section>
    `;
  }

  private collapseButton(): string {
    return '<button type="button" id="collapse" class="icon" aria-label="Згорнути">×</button>';
  }

  private render(body: string): void {
    this.host.style.display = "block";
    this.root.innerHTML = `<style>${OVERLAY_STYLES}</style><aside class="panel">${body}</aside>`;
    this.root.querySelector("#collapse")?.addEventListener("click", () => {
      this.host.style.display = "none";
    });
  }
}

function serviceLink(name: string, url: string): string {
  return `<a class="service-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="Відкрити перевірку на сайті ${escapeHtml(name)}"><strong>${escapeHtml(name)}</strong><span aria-hidden="true">↗</span></a>`;
}
