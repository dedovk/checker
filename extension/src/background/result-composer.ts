import { maskUkrainianPhone } from "../shared/phone";
import type { CheckResponse, EnabledServices, RozetkaGreenResult, ServiceResult } from "../shared/types";

export class IntegrationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly httpStatus: number | null = null,
    readonly retryable = false
  ) {
    super(message);
    this.name = "IntegrationError";
  }
}

export function backendFailureResponse(
  phone: string,
  services: EnabledServices,
  error: IntegrationError
): CheckResponse {
  return {
    phone_masked: maskUkrainianPhone(phone),
    blackbox: backendServiceFailure("BlackBox", services.blackbox, error),
    blackpost: backendServiceFailure("BlackPost", services.blackpost, error),
    partial: true
  };
}

export function unexpectedGreenFailure(): RozetkaGreenResult {
  return {
    status: "unavailable",
    message: "Неочікувана помилка Green API Rozetka",
    error_code: "GREEN_API_UNEXPECTED_ERROR",
    http_status: null,
    retryable: true,
    buyout_percent: null,
    likes: null,
    dislikes: null,
    parcels_with_refusal: null,
    not_picked_up_parcels: null,
    risk_status: null
  };
}

export function hasPartialResult(data: CheckResponse, services: EnabledServices): boolean {
  const successful = new Set(["found", "not_found"]);
  return (services.blackbox && !successful.has(data.blackbox.status))
    || (services.blackpost && !successful.has(data.blackpost.status))
    || (services.rozetka && (!data.rozetka_green_api || !successful.has(data.rozetka_green_api.status)));
}

function backendServiceFailure(name: string, enabled: boolean, error: IntegrationError): ServiceResult {
  const base = {
    reports_count: null,
    risk_score: null,
    risk_level: null,
    recommendation: null,
    categories: [],
    unique_sellers: null,
    last_report_date: null,
    buyer_status: null,
    queries_remaining: null
  };
  if (!enabled) {
    return {
      ...base,
      status: "not_configured",
      message: `${name} вимкнено в налаштуваннях`,
      error_code: null,
      http_status: null,
      retryable: null
    };
  }
  return {
    ...base,
    status: "unavailable",
    message: error.message,
    error_code: error.code,
    http_status: error.httpStatus,
    retryable: error.retryable
  };
}
