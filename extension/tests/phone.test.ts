import { describe, expect, it } from "vitest";

import {
  maskUkrainianPhone,
  normalizeUkrainianPhone,
  toLocalPhone
} from "../src/shared/phone";

describe("shared phone utilities", () => {
  it("normalizes every supported Ukrainian format to one cache-safe value", () => {
    expect(normalizeUkrainianPhone("097 123 45 67")).toBe("380971234567");
    expect(normalizeUkrainianPhone("+380971234567")).toBe("380971234567");
    expect(normalizeUkrainianPhone("00380971234567")).toBe("380971234567");
  });

  it("converts and masks normalized phones consistently", () => {
    expect(toLocalPhone("+380971234567")).toBe("0971234567");
    expect(maskUkrainianPhone("+380971234567")).toBe("097***4567");
  });

  it("rejects unrelated digit sequences", () => {
    expect(normalizeUkrainianPhone("12345")).toBeNull();
    expect(toLocalPhone("12345")).toBeNull();
  });
});
