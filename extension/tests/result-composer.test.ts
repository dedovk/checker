import { describe, expect, it } from "vitest";

import {
  backendFailureResponse,
  hasPartialResult,
  IntegrationError
} from "../src/background/result-composer";
import type { RozetkaGreenResult } from "../src/shared/types";

describe("partial result composition", () => {
  it("preserves Green API data when local backend is unavailable", () => {
    const services = { blackbox: true, blackpost: true, rozetka: true };
    const result = backendFailureResponse(
      "380971234567",
      services,
      new IntegrationError("BACKEND_TIMEOUT", "Backend timeout", null, true)
    );
    const green: RozetkaGreenResult = {
      status: "found",
      message: "Рейтинг отримано",
      error_code: null,
      http_status: null,
      retryable: null,
      buyout_percent: 95,
      likes: 1,
      dislikes: 0,
      parcels_with_refusal: 0,
      not_picked_up_parcels: 0,
      risk_status: "low"
    };
    result.rozetka_green_api = green;
    result.partial = hasPartialResult(result, services);

    expect(result.blackbox.error_code).toBe("BACKEND_TIMEOUT");
    expect(result.rozetka_green_api.buyout_percent).toBe(95);
    expect(result.partial).toBe(true);
  });
});
