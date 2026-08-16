import { normalizeUkrainianPhone, toLocalPhone } from "../shared/phone";
import type { DiagnosticServiceResult, RozetkaGreenResult, ServiceResult } from "../shared/types";

type DiagnosticResult = Pick<DiagnosticServiceResult, "error_code" | "http_status" | "retryable">;

const RISK_LABELS: Record<string, string> = {
  clean: "Ризику не виявлено",
  low: "Низький ризик",
  medium: "Середній ризик",
  high: "Високий ризик",
  critical: "Критичний ризик"
};

const RECOMMENDATION_LABELS: Record<string, string> = {
  safe: "Можна відправляти",
  caution: "Потрібна обережність",
  prepayment_recommended: "Бажана передоплата",
  consider_prepayment: "Рекомендована передоплата",
  prepayment_required: "Потрібна передоплата",
  require_prepayment: "Лише за передоплатою",
  block: "Критичний ризик"
};

const CATEGORY_LABELS: Record<string, string> = {
  non_pickup: "Не забрав посилку",
  fraud: "Шахрайство",
  address_switch: "Зміна адреси",
  product_swap: "Підміна товару",
  fake_order: "Фіктивне замовлення"
};

const BUYER_STATUS_LABELS: Record<string, string> = {
  active: "активний",
  blocked: "заблокований",
  resolved: "вирішено"
};

export function toneForStatus(status: ServiceResult["status"]): string {
  if (status === "found") return "danger";
  if (status === "not_found") return "success";
  if (status === "rate_limited" || status === "unavailable") return "warning";
  return "neutral";
}

export function toneForGreenApi(result: RozetkaGreenResult): string {
  if (result.status === "rate_limited" || result.status === "unavailable") return "warning";
  if (result.status !== "found") return result.status === "not_found" ? "neutral" : "warning";
  if (result.risk_status && /high|critical|висок/i.test(result.risk_status)) return "danger";
  if (result.buyout_percent != null && result.buyout_percent < 50) return "danger";
  if (result.buyout_percent != null && result.buyout_percent < 80) return "warning";
  return "success";
}

export function riskStatusLabel(value: string | null): string | null {
  if (!value) return null;
  return RISK_LABELS[value.toLowerCase()] ?? `Ризик: ${value}`;
}

export function recommendationLabel(value: string | null): string | null {
  if (!value) return null;
  return RECOMMENDATION_LABELS[value.toLowerCase()] ?? value;
}

export function riskLevelLabel(value: string | null): string | null {
  if (!value) return null;
  return RISK_LABELS[value.toLowerCase()] ?? value;
}

export function categoryLabel(value: string): string {
  return CATEGORY_LABELS[value.toLowerCase()] ?? value;
}

export function buyerStatusLabel(value: string | null): string | null {
  if (!value) return null;
  const status = BUYER_STATUS_LABELS[value.toLowerCase()] ?? value;
  return `Статус профілю: ${status}`;
}

export function formatBlackPostDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}

export function diagnosticLabels(result: DiagnosticResult, serviceName: string): string[] {
  const labels: string[] = [];
  if (result.error_code) labels.push(`Код ${serviceName}: ${result.error_code}`);
  if (result.http_status != null) labels.push(`HTTP ${result.http_status}`);
  if (result.retryable === true) labels.push("Можна повторити пізніше");
  return labels;
}

export function buildBuyerLinks(phone: string): { blackbox: string; blackpost: string; rozetka: string } {
  const international = normalizeUkrainianPhone(phone) ?? phone.replace(/\D/g, "");
  const local = toLocalPhone(phone) ?? international;
  return {
    blackbox: `https://blackbox.net.ua/${encodeURIComponent(local)}`,
    blackpost: `https://blackpost.com.ua/check?phone=${encodeURIComponent(international)}`,
    rozetka: `https://seller.rozetka.com.ua/main/green-api/rating?userPhone=${encodeURIComponent(international)}`
  };
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;"
  })[character] ?? character);
}
