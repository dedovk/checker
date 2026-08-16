export type Marketplace = "prom" | "rozetka";

export interface BuyerContact {
  role: "recipient" | "customer" | "buyer";
  label: string;
  phone: string;
}

export type ServiceStatus =
  | "found"
  | "not_found"
  | "not_configured"
  | "unavailable"
  | "rate_limited"
  | "unauthorized"
  | "invalid_response"
  | "error";

export interface DiagnosticServiceResult {
  status: ServiceStatus;
  message: string;
  error_code: string | null;
  http_status: number | null;
  retryable: boolean | null;
}

export interface ServiceResult extends DiagnosticServiceResult {
  reports_count: number | null;
  risk_score: number | null;
  risk_level: string | null;
  recommendation: string | null;
  categories: string[];
  unique_sellers: number | null;
  last_report_date: string | null;
  buyer_status: string | null;
  queries_remaining: number | null;
}

export interface CheckResponse {
  phone_masked: string;
  blackbox: ServiceResult;
  blackpost: ServiceResult;
  rozetka_green_api?: RozetkaGreenResult;
  partial: boolean;
  cached?: boolean;
}

export interface RozetkaGreenResult extends DiagnosticServiceResult {
  buyout_percent: number | null;
  likes: number | null;
  dislikes: number | null;
  parcels_with_refusal: number | null;
  not_picked_up_parcels: number | null;
  risk_status: string | null;
  cached?: boolean;
}

export interface ExtensionSettings {
  backendUrl: string;
  localToken: string;
  automaticCheck: boolean;
  blackboxEnabled: boolean;
  blackpostEnabled: boolean;
  rozetkaEnabled: boolean;
}

export type BackgroundRequest =
  | {
      type: "CHECK_BUYER";
      phone: string;
      force?: boolean;
      services?: EnabledServices;
    }
  | { type: "HEALTH" }
  | {
      type: "SAVE_API_KEYS";
      blackpostApiKey?: string;
      blackboxApiKey?: string;
    }
  | {
      type: "SYNC_ROZETKA_TOKEN";
      token: string | null;
    };

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

export interface EnabledServices {
  blackbox: boolean;
  blackpost: boolean;
  rozetka: boolean;
}
