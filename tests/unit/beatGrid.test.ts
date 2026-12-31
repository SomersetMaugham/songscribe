import {
  averageTempo,
  createBeatGrid,
  steadyBeats,
} from "@/lib/score/beatGrid";
import type { Beat } from "@/lib/types";
import { describe, expect, test } from "vitest";

/** 간격(초)이 차례로 `gaps`인 박들 */
function beatsWith(gaps: number[], first = 0, position = 1, perBar = 4) {
  const beats: Beat[] = [{ time: first, position }];
  for (const gap of gaps) {
    const last = beats[beats.length - 1];
    beats.push({
      time: last.time + gap,
      position: (last.position % perBar) + 1,
    });
  }
  return beats;
}

describe("createBeatGrid", () => {
  test("연주가 느려져도 박 위의 음은 박에 놓인다", () => {
    const beats = beatsWith([0.5, 0.5, 0.6, 0.7, 0.8]);
    const { toBeats } = createBeatGrid(beats, 0);
    beats.forEach(({ time }, index) =>
      expect(toBeats(time)).toBeCloseTo(index),
    );
    expect(toBeats(1.3)).toBeCloseTo(2.5);
  });

  test("마지막 박 뒤로도 같은 간격이 이어진다", () => {
    const { toBeats } = createBeatGrid(beatsWith([0.5, 0.5, 0.5]), 0);
    expect(toBeats(4)).toBeCloseTo(8);
  });

  test("마디 중간에서 시작하면 그 자리부터 센다", () => {
    const { toBeats } = createBeatGrid(beatsWith([0.5, 0.5], 0, 3), 0);
    expect(toBeats(0)).toBe(2);
    expect(toBeats(1)).toBeCloseTo(4);
  });

  test("첫 박보다 앞선 음은 앞에 더한 마디에 들어간다", () => {
    const { toBeats } = createBeatGrid(beatsWith([0.5, 0.5, 0.5], 1), 0.5);
    expect(toBeats(0.5)).toBeCloseTo(3);
    expect(toBeats(1)).toBeCloseTo(4);
  });

  test("첫 박을 조금 일찍 친 음 때문에 마디를 더하지 않는다", () => {
    const { toBeats } = createBeatGrid(beatsWith([0.5, 0.5], 0.05), 0);
    expect(toBeats(0)).toBe(0);
    expect(toBeats(0.05)).toBe(0);
  });

  test("음이 없어도 만들 수 있다", () => {
    const { toBeats } = createBeatGrid(beatsWith([0.5, 0.5]), Infinity);
    expect(toBeats(0.5)).toBeCloseTo(1);
  });

  test("한 마디의 박 수를 알아낸다", () => {
    const waltz = beatsWith([0.4, 0.4, 0.4, 0.4], 0, 1, 3);
    expect(createBeatGrid(waltz, 0).beatsPerBar).toBe(3);
  });

  test("박이 하나뿐이면 던진다", () => {
    expect(() => createBeatGrid([{ time: 0, position: 1 }], 0)).toThrow();
  });
});

test("평균 빠르기를 정수로 구한다", () => {
  expect(averageTempo(beatsWith([0.6, 0.62, 0.64]))).toBe(97);
});

test("일정한 박은 템포를 그대로 돌려준다", () => {
  for (const tempo of [62, 97, 143])
    expect(averageTempo(steadyBeats(tempo))).toBe(tempo);
});
