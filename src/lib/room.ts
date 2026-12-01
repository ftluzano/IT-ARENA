export type GameMode = "prompt" | "manual" | "mixed";
export type BuildMode = "prompt" | "manual";
export type RoomStatus = "lobby" | "active" | "judging" | "finished";

export const HOST_HEARTBEAT_INTERVAL_MS = 10_000;
export const HOST_PRESENCE_TIMEOUT_MS = 30_000;

export function isBuildMode(value: unknown): value is BuildMode {
  return value === "prompt" || value === "manual";
}

export function makeId(): string {
  return crypto.randomUUID();
}

export function makeRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
