import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  isTrustedRozetkaUrl,
  readRozetkaToken,
  storeRozetkaToken
} from "../src/background/rozetka-session";

describe("Rozetka session bridge", () => {
  const sessionData: Record<string, unknown> = {};

  beforeEach(() => {
    for (const key of Object.keys(sessionData)) delete sessionData[key];
    vi.stubGlobal("chrome", {
      storage: {
        session: {
          get: vi.fn(async (key: string) => ({ [key]: sessionData[key] })),
          set: vi.fn(async (values: Record<string, unknown>) => Object.assign(sessionData, values)),
          remove: vi.fn(async (key: string) => { delete sessionData[key]; })
        }
      }
    });
  });

  it("accepts a token only from an HTTPS Rozetka seller page", async () => {
    await storeRozetkaToken(" session-secret ", "https://seller.rozetka.com.ua/main/orders/all");

    expect(await readRozetkaToken()).toBe("session-secret");
    expect(isTrustedRozetkaUrl("https://marketplace.rozetka.com.ua/orders")).toBe(true);
  });

  it("rejects token injection from Prom or a lookalike domain", async () => {
    await expect(storeRozetkaToken("stolen", "https://my.prom.ua/orders")).rejects.toThrow("недовірене");
    await expect(storeRozetkaToken("stolen", "https://seller.rozetka.com.ua.evil.test/")).rejects.toThrow("недовірене");
    expect(await readRozetkaToken()).toBeNull();
  });
});
