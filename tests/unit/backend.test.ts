import {
  convertToMidi,
  findBeats,
  readStems,
  separate,
} from "@/lib/api/backend";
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
  await expect(separate({ file, mode: "Duet" })).rejects.toThrow();
});

test("박을 찾을 때 고른 구간과 템포를 보낸다", async () => {
  const section = {
    start: 57.99,
    end: 100.82,
    beats: [{ time: 0.05, position: 1 }],
  };
  const fetch = stubFetch(Response.json(section));
  const found = await findBeats({ file, startTime: 60, tempo: 95 });
  expect(found).toEqual(section);
  const [url, init] = fetch.mock.calls[0];
  const body = init.body as FormData;
  expect(url).toMatch(/\/beats$/);
  expect(body.get("start_time")).toBe("60");
  expect(body.get("tempo")).toBe("95");
  expect(body.has("end_time")).toBe(false);
});

test("Solo는 자른 음원을 no_vocals 하나로 돌려준다", async () => {
  const fetch = stubFetch(new Response("wav"));
  const stems = await separate({ file, mode: "Solo", endTime: 9 });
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

test("낼 수 없는 음은 처음부터 빼고, 사용자가 고른 범위를 앞세운다", async () => {
  const fetch = stubFetch(new Response("midi"));
  const bass = { name: "bass", audioBlob: new Blob(["x"]) } as const;
  const sent = async (adjustments?: { maximum_frequency: string }) => {
    await convertToMidi(
      bass,
      120,
      adjustments && {
        onset_threshold: "0.5",
        frame_threshold: "0.3",
        minimum_note_length: "127",
        ...adjustments,
      },
    ).catch(() => {});
    const body = fetch.mock.lastCall![1].body as FormData;
    return [body.get("minimum_frequency"), body.get("maximum_frequency")];
  };
  expect(await sent()).toEqual(["30", "350"]);
  expect(await sent({ maximum_frequency: "500" })).toEqual(["30", "500"]);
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
