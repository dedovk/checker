import { describe, expect, it } from "vitest";

import {
  buyerStatusLabel,
  categoryLabel,
  diagnosticLabels,
  formatBlackPostDate,
  riskLevelLabel
} from "../src/overlay/presentation";

describe("BlackPost details", () => {
  it("translates known API values into clear Ukrainian labels", () => {
    expect(riskLevelLabel("high")).toBe("Високий ризик");
    expect(categoryLabel("non_pickup")).toBe("Не забрав посилку");
    expect(categoryLabel("product_swap")).toBe("Підміна товару");
    expect(buyerStatusLabel("active")).toBe("Статус профілю: активний");
  });

  it("keeps unknown values visible for forward compatibility", () => {
    expect(riskLevelLabel("new_level")).toBe("new_level");
    expect(categoryLabel("new_category")).toBe("new_category");
    expect(buyerStatusLabel("reviewing")).toBe("Статус профілю: reviewing");
  });

  it("formats an ISO date without timezone conversion", () => {
    expect(formatBlackPostDate("2026-08-07")).toBe("07.08.2026");
    expect(formatBlackPostDate("2026-08-07T12:30:00Z")).toBe("07.08.2026");
    expect(formatBlackPostDate("невідомо")).toBe("невідомо");
  });

  it("formats exact diagnostics only when present", () => {
    expect(diagnosticLabels({ error_code: "105", http_status: 500, retryable: true }, "BlackBox"))
      .toEqual(["Код BlackBox: 105", "HTTP 500", "Можна повторити пізніше"]);
    expect(diagnosticLabels({ error_code: null, http_status: null, retryable: null }, "BlackPost"))
      .toEqual([]);
  });
});
