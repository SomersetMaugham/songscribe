import { convertToMidi, readStems, separate } from "@/lib/api/backend";
import { ApiError } from "@/lib/api/errors";
import { expect, test, vi } from "vitest";
import { fixture } from "./fixtures";

const file = new File(["song"], "song.mp3");
const drums = { name: "drums", audioBlob: new Blob(["x"]) } as const;

function stubFetch(response: Response | Error) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

test.each([
  ["split-duet.zip", ["vocals", "no_vocals"]],
  ["split-small-band.zip", ["vocals", "drums", "bass", "other"]],
  [
    "split-full-band.zip",
    ["vocals", "drums", "bass", "guitar", "piano", "other"],
  ],
])("%s의 스템을 모두 읽는다", async (name, expected) => {
  const stems = await readStems(fixture(name));
  expect(stems.map((stem) => stem.name)).toEqual(expected);
  expect(stems.every((stem) => stem.audioBlob.size > 0)).toBe(true);
});

test("깨진 zip은 오류로 알린다", async () => {
  stubFetch(new Response("not a zip"));
  await expect(separate({ file, mode: "Duet", tempo: 120 })).rejects.toThrow();
});

test("Solo는 정렬한 음원을 no_vocals 하나로 돌려준다", async () => {
  const fetch = stubFetch(new Response("wav"));
  const stems = await separate({ file, mode: "Solo", tempo: 120, endTime: 9 });
  expect(stems.map((stem) => stem.name)).toEqual(["no_vocals"]);
  const [url, init] = fetch.mock.calls[0];
  const body = init.body as FormData;
  expect(url).toMatch(/\/align-audio$/);
  expect(body.get("end_time")).toBe("9");
  expect(body.has("start_time")).toBe(false);
});

test("드럼만 percussion으로 변환을 요청한다", async () => {
  const fetch = stubFetch(new Response("midi"));
  await convertToMidi(drums, 120);
  const body = fetch.mock.calls[0][1].body as FormData;
  expect(body.get("percussion")).toBe("true");
});

test("같은 스템도 요청마다 다른 파일 이름으로 보낸다", async () => {
  const fetch = stubFetch(new Response("midi"));
  await convertToMidi(drums, 120);
  await convertToMidi(drums, 120).catch(() => {});
  const names = fetch.mock.calls.map(
    ([, init]) => ((init.body as FormData).get("audio_file") as File).name,
  );
  expect(names[0]).toMatch(/^drums-\w+$/);
  expect(names[1]).not.toBe(names[0]);
});

test("오류 응답을 MIDI로 돌려주지 않는다", async () => {
  stubFetch(new Response("boom", { status: 500 }));
  const error = await convertToMidi(drums, 120).catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 500, unreachable: false });
});

test("서버에 닿지 못한 것을 구분한다", async () => {
  stubFetch(new TypeError("Failed to fetch"));
  const error = await convertToMidi(drums, 120).catch((e) => e);
  expect(error).toMatchObject({ unreachable: true });
});
