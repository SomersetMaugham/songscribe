import { describeError } from "@/app/audio/describeError";
import { downloadYouTubeAudio, separate } from "@/lib/api/backend";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

function answer(status: number, error: string) {
  vi.stubGlobal("fetch", async () => Response.json({ error }, { status }));
}

const youTubeFailure = async () =>
  describeError(
    await downloadYouTubeAudio("https://youtu.be/x").catch((e) => e),
  );

test("6분이 넘는 영상일 때만 길이를 안내한다", async () => {
  // 백엔드의 youtube.py가 보내는 문구 그대로다
  answer(400, "Song is too long. Please use a song no longer than 6 minutes.");
  expect(await youTubeFailure()).toContain("longer than 6 minutes");
});

test.each([
  "ERROR: [youtube] x: Requested format is not available. Use --list-formats for a list of available formats",
  "ERROR: [youtube] x: Sign in to confirm you’re not a bot.",
])("YouTube에서 받지 못하면 파일로 올리라고 안내한다: %s", async (error) => {
  answer(400, error);
  const message = await youTubeFailure();
  expect(message).toContain("Unable to download from YouTube");
  expect(message).not.toContain("6 minutes");
});

test("백엔드가 꺼져 있으면 YouTube 탓으로 돌리지 않는다", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  expect(await youTubeFailure()).toContain("backend server is running");
});

test("받은 뒤에 분리가 실패하면 YouTube 탓으로 돌리지 않는다", async () => {
  answer(400, "Invalid separation mode");
  const file = new File(["song"], "youtube_audio.mp3");
  const error = await separate({ file, mode: "Duet", tempo: 120 }).catch(
    (e) => e,
  );
  expect(describeError(error)).toBe("Invalid Form Data.");
});
