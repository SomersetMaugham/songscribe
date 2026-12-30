import { describe, expect, it } from "vitest";
import { createOptionsSchema } from "@/app/audio/optionsSchema";

function errors(duration: number | null, start?: number, end?: number) {
  const result = createOptionsSchema(duration).safeParse({
    start_time: start,
    end_time: end,
  });
  return result.error?.issues.map(
    ({ path, message }) => `${path.join()}: ${message}`,
  );
}

describe("createOptionsSchema", () => {
  it.each([
    [undefined, undefined],
    [0, 15],
    [10, undefined],
    [0, 32], // 31.7초인 곡의 끝
    [26, 31],
  ])("31.7초인 곡에서 %s~%s초를 받아들인다", (start, end) => {
    expect(errors(31.7, start, end)).toBeUndefined();
  });

  it.each([
    [20, 10, "end_time: End time must be after the start time"],
    [undefined, 0, "end_time: End time must be after the start time"],
    [10, 12, "end_time: Choose at least 5 seconds"],
    [0, 150, "end_time: The song is only 32 seconds long"],
    [100, undefined, "start_time: The song is only 32 seconds long"],
    [30, undefined, "start_time: Leave at least 5 seconds"],
  ])("31.7초인 곡에서 %s~%s초를 막는다", (start, end, message) => {
    expect(errors(31.7, start, end)).toEqual([message]);
  });

  it("5초보다 짧은 곡도 통째로 변환할 수 있다", () => {
    expect(errors(3)).toBeUndefined();
    expect(errors(3, 0)).toBeUndefined();
  });

  it("곡의 길이를 모르면 두 시각의 순서와 간격만 본다", () => {
    expect(errors(null, 100, 900)).toBeUndefined();
    expect(errors(null, 100, 90)).toHaveLength(1);
  });
});
