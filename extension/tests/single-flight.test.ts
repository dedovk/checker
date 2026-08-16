import { describe, expect, it, vi } from "vitest";

import { SingleFlight } from "../src/shared/single-flight";

describe("SingleFlight", () => {
  it("shares one operation between concurrent callers of the same key", async () => {
    let resolve!: (value: number) => void;
    const operation = vi.fn(() => new Promise<number>((done) => { resolve = done; }));
    const singleFlight = new SingleFlight<number>();

    const first = singleFlight.run("same-phone", operation);
    const second = singleFlight.run("same-phone", operation);
    resolve(42);

    await expect(Promise.all([first, second])).resolves.toEqual([42, 42]);
    expect(operation).toHaveBeenCalledOnce();
  });

  it("allows a new operation after a rejected one", async () => {
    const singleFlight = new SingleFlight<number>();
    await expect(singleFlight.run("phone", async () => Promise.reject(new Error("failed")))).rejects.toThrow("failed");
    await expect(singleFlight.run("phone", async () => 7)).resolves.toBe(7);
  });
});
