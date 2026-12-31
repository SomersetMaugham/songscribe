import type { Beat } from "@/lib/types";

/** 첫 박보다 이만큼(박) 앞선 음까지는 첫 박을 조금 일찍 친 것으로 본다. */
const EARLY_NOTE = 0.15;

export interface BeatGrid {
  /** 음원의 시각(초)을 악보 첫 마디의 첫 박부터 센 박 수로 바꾼다. */
  toBeats: (seconds: number) => number;
  beatsPerBar: number;
}

/**
 * 연주에서 찾은 박들로 악보의 격자를 만든다. 연주가 빨라지거나 느려져도 박과 박 사이를
 * 나눠 재므로 마디가 밀리지 않는다. 박은 시각 순서로 두 개 이상 있어야 한다.
 * `firstSound`(초)가 첫 박보다 앞이면 그 음이 들어갈 마디를 앞에 더한다.
 */
export function createBeatGrid(beats: Beat[], firstSound: number): BeatGrid {
  if (beats.length < 2) throw new Error("A beat grid needs at least two beats");
  const times = beats.map(({ time }) => time);
  const beatsPerBar = Math.max(...beats.map(({ position }) => position));

  const fromFirstBeat = (seconds: number) => {
    // 첫 박보다 앞이나 마지막 박보다 뒤는 가장 가까운 박 간격이 이어진다고 본다
    const next = times.findIndex((time) => time > seconds);
    const index = next === -1 ? times.length - 2 : Math.max(0, next - 1);
    return index + (seconds - times[index]) / (times[index + 1] - times[index]);
  };

  const firstBeat = beats[0].position - 1;
  const missing = -(firstBeat + fromFirstBeat(firstSound) + EARLY_NOTE);
  const offset =
    firstBeat + Math.max(0, Math.ceil(missing / beatsPerBar)) * beatsPerBar;

  return {
    toBeats: (seconds) => Math.max(0, offset + fromFirstBeat(seconds)),
    beatsPerBar,
  };
}

/** 평균 빠르기(BPM). 악보에는 정수로 적는다. */
export function averageTempo(beats: Beat[]): number {
  const seconds = beats[beats.length - 1].time - beats[0].time;
  return Math.round((60 * (beats.length - 1)) / seconds);
}

/** 빠르기가 일정한 4박자의 첫 마디. 격자는 그 뒤로도 같은 간격으로 이어진다. */
export function steadyBeats(tempo: number): Beat[] {
  return [1, 2, 3, 4].map((position) => ({
    time: ((position - 1) * 60) / tempo,
    position,
  }));
}
