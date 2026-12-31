import { z } from "zod";

/** 이보다 짧은 구간에서는 악보로 쓸 만한 마디가 나오지 않는다. */
export const MIN_SECTION_SECONDS = 5;

const optionalWholeNumber = z
  .int()
  .min(0, "Number must be greater than or equal to 0")
  .optional();

/**
 * 시각과 템포를 검사한다. 백엔드는 범위를 벗어난 시각을 오류로 알리지 않는다.
 * `duration`은 곡의 길이(초)이고, 모르면 null이다.
 */
export function createOptionsSchema(duration: number | null) {
  return z
    .object({
      start_time: optionalWholeNumber,
      end_time: optionalWholeNumber,
      tempo: z
        .int()
        .min(30, "Enter a tempo between 30 and 300")
        .max(300, "Enter a tempo between 30 and 300")
        .optional(),
    })
    .superRefine(({ start_time, end_time }, ctx) => {
      const fail = (path: "start_time" | "end_time", message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });
      const start = start_time ?? 0;
      const songEnd = duration === null ? null : Math.ceil(duration);

      if (songEnd !== null && start_time && start_time >= songEnd)
        return fail("start_time", `The song is only ${songEnd} seconds long`);
      if (end_time !== undefined) {
        if (end_time <= start)
          return fail("end_time", "End time must be after the start time");
        if (songEnd !== null && end_time > songEnd)
          return fail("end_time", `The song is only ${songEnd} seconds long`);
        if (end_time - start < MIN_SECTION_SECONDS)
          return fail(
            "end_time",
            `Choose at least ${MIN_SECTION_SECONDS} seconds`,
          );
      } else if (
        songEnd !== null &&
        start_time &&
        songEnd - start_time < MIN_SECTION_SECONDS
      ) {
        fail("start_time", `Leave at least ${MIN_SECTION_SECONDS} seconds`);
      }
    });
}

export type OptionsValues = z.infer<ReturnType<typeof createOptionsSchema>>;
