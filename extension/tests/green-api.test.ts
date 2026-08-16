import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkRozetkaGreenApi, normalizeGreenApiPhone } from "../src/shared/rozetka-green-api";

describe("Rozetka Green API", () => {
  const storageSet = vi.fn(async () => undefined);

  beforeEach(() => {
    vi.stubGlobal("chrome", {
      storage: {
        session: {
          get: vi.fn(async () => ({})),
          set: storageSet,
          remove: vi.fn(async () => undefined)
        }
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("normalizes Ukrainian phone for the official query", () => {
    expect(normalizeGreenApiPhone("+380 68 840 50 58")).toBe("0688405058");
    expect(normalizeGreenApiPhone("0688405058")).toBe("0688405058");
    expect(normalizeGreenApiPhone("123")) .toBeNull();
  });

  it("reads the active Rozetka session transiently and maps rating fields", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.headers).toMatchObject({ Authorization: "session-secret" });
      expect(String(init?.body)).toContain('"phone":"0688405058"');
      return new Response(JSON.stringify({
        data: {
          clientRating: {
            phone: "0688405058",
            riskStatus: "low",
            buyoutPercent: 96.15,
            like: 2,
            dislike: 1,
            feedbacks: [
              { complaint: "canceled", count: 3 },
              { complaint: "unpicked", count: 4 }
            ]
          }
        }
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await checkRozetkaGreenApi("+380 68 840 50 58", "session-secret");

    expect(result.status).toBe("found");
    expect(result.buyout_percent).toBe(96.15);
    expect(result.parcels_with_refusal).toBe(3);
    expect(result.not_picked_up_parcels).toBe(4);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.stringify(storageSet.mock.calls)).not.toContain("session-secret");
  });

  it("reports that a Rozetka session must be opened when token is absent", async () => {
    const result = await checkRozetkaGreenApi("+380 68 840 50 58", null);

    expect(result.status).toBe("not_configured");
    expect(result.error_code).toBe("ROZETKA_SESSION_REQUIRED");
  });

  it("keeps GraphQL error code separate from its message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      errors: [{ message: "Access denied", extensions: { code: "UNAUTHENTICATED" } }]
    }), { status: 200 })));

    const result = await checkRozetkaGreenApi("0688405058", "session-secret", true);

    expect(result.status).toBe("unauthorized");
    expect(result.error_code).toBe("UNAUTHENTICATED");
    expect(result.message).not.toContain("Access denied");
  });

  it("classifies GraphQL rate limiting as retryable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      errors: [{ extensions: { code: "RATE_LIMITED" } }]
    }), { status: 200 })));

    const result = await checkRozetkaGreenApi("0688405058", "session-secret", true);

    expect(result.status).toBe("rate_limited");
    expect(result.error_code).toBe("RATE_LIMITED");
    expect(result.retryable).toBe(true);
  });

  it("does not confuse an absent buyer with an invalid response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      data: { clientRating: null }
    }), { status: 200 })));

    const result = await checkRozetkaGreenApi("0688405058", "session-secret", true);

    expect(result.status).toBe("not_found");
    expect(result.error_code).toBeNull();
  });

  it("exposes exact HTTP status for an unavailable service", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));

    const result = await checkRozetkaGreenApi("0688405058", "session-secret", true);

    expect(result.status).toBe("unavailable");
    expect(result.http_status).toBe(503);
    expect(result.retryable).toBe(true);
  });

  it("classifies an aborted request as timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new DOMException("aborted", "AbortError");
    }));

    const result = await checkRozetkaGreenApi("0688405058", "session-secret", true);

    expect(result.status).toBe("unavailable");
    expect(result.error_code).toBe("TIMEOUT");
  });
});
