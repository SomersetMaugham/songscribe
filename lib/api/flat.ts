import { ApiError, request } from "./errors";

/** 합친 MIDI를 악보로 올리고 ID를 돌려준다. Flat 키는 서버에만 있다. */
export async function publishScore(midi: Blob, title: string): Promise<string> {
  const body = new FormData();
  body.append("midi", midi);
  body.append("title", title);
  const response = await request("/api/scores", { method: "POST", body });
  const { id } = await response.json();
  return id;
}

export function isScoreLimit(error: unknown): boolean {
  return error instanceof ApiError && error.status === 402;
}
