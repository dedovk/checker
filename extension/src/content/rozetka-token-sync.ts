import type { BackgroundResponse } from "../shared/types";

export type TokenObservation =
  | { kind: "found"; token: string }
  | { kind: "absent" }
  | { kind: "unreadable" };

let lastSentToken: string | null = null;

/** Reads the token only inside the Rozetka origin and sends it to trusted extension background storage. */
export async function syncRozetkaGreenApiToken(): Promise<void> {
  const observation = readRozetkaGreenApiToken();
  if (observation.kind !== "found" || observation.token === lastSentToken) return;
  const response = await chrome.runtime.sendMessage({
    type: "SYNC_ROZETKA_TOKEN",
    token: observation.token
  }) as BackgroundResponse<{ status: string }>;
  if (!response.ok) throw new Error(response.error);
  lastSentToken = observation.token;
}

export function readRozetkaGreenApiToken(): TokenObservation {
  try {
    const authData = localStorage.getItem("authData");
    if (!authData) return { kind: "absent" };
    const parsed = JSON.parse(authData) as { green_api_token?: unknown };
    return typeof parsed.green_api_token === "string" && parsed.green_api_token.trim()
      ? { kind: "found", token: parsed.green_api_token.trim() }
      : { kind: "absent" };
  } catch {
    return { kind: "unreadable" };
  }
}
