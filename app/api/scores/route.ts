import { ApiError } from "@/lib/api/errors";
import { publishScore, SCORE_LIMIT_REACHED } from "@/lib/server/flat";
import { NextResponse } from "next/server";

const MAX_MIDI_BYTES = 1024 * 1024;
const MAX_TITLE_LENGTH = 200;

const fail = (status: number, error: string) =>
  NextResponse.json({ error }, { status });

/** 합친 MIDI를 받아 Flat에 악보로 올린다. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail(403, "Forbidden");
  if (!process.env.FLAT_API_KEY) return fail(503, "Flat is not configured");
  // 본문을 읽기 전에 걸러 낸다. 양식의 나머지 부분은 넉넉히 잡는다
  if (Number(request.headers.get("content-length")) > MAX_MIDI_BYTES * 2)
    return fail(413, "The MIDI file is too large");

  const form = await request.formData().catch(() => null);
  const midi = form?.get("midi");
  const title = form?.get("title");
  if (!(midi instanceof Blob) || typeof title !== "string")
    return fail(400, "midi and title are required");
  if (midi.size > MAX_MIDI_BYTES)
    return fail(413, "The MIDI file is too large");
  if ((await midi.slice(0, 4).text()) !== "MThd")
    return fail(400, "Not a MIDI file");

  try {
    const id = await publishScore(
      await midi.arrayBuffer(),
      title.slice(0, MAX_TITLE_LENGTH) || "Untitled",
    );
    return NextResponse.json({ id });
  } catch (error) {
    if (error instanceof ApiError && error.status === SCORE_LIMIT_REACHED)
      return fail(SCORE_LIMIT_REACHED, "Score limit reached");
    console.error("Failed to publish the score:", error);
    return fail(502, "Failed to publish the score");
  }
}

/** 다른 사이트가 방문자의 브라우저로 이 앱의 Flat 한도를 쓰지 못하게 한다. */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === request.headers.get("host");
}
