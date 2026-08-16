import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readCache, writeCache } from "../src/shared/storage-cache";

describe("shared storage cache", () => {
  const set = vi.fn(async () => undefined);
  const remove = vi.fn(async () => undefined);
  const get = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("chrome", { storage: { session: { get, set, remove } } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("reads a valid typed entry", async () => {
    get.mockResolvedValue({ item: { expiresAt: Date.now() + 10_000, data: { status: "found" } } });
    const entry = await readCache(
      "item",
      (value): value is { status: string } => Boolean(
        value && typeof value === "object" && typeof (value as { status?: unknown }).status === "string"
      )
    );
    expect(entry?.data.status).toBe("found");
  });

  it("removes expired entries and ignores cache failures", async () => {
    get.mockResolvedValue({ item: { expiresAt: Date.now() - 1, data: { status: "found" } } });
    expect(await readCache("item", (_value): _value is object => true)).toBeNull();
    expect(remove).toHaveBeenCalledWith("item");

    set.mockRejectedValue(new Error("storage full"));
    await expect(writeCache("item", { expiresAt: Date.now() + 1_000, data: {} })).resolves.toBeUndefined();
  });
});
