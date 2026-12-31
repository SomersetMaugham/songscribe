import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { activeNoteNames, parseRoll } from "@/utils/midiRoll";
import { toDecibels } from "@/utils/rollPlayer";

const midiBlob = (name: string) =>
  new Blob([readFileSync(`tests/fixtures/backend/${name}`)]);

describe("parseRoll", () => {
  it("음과 템포를 읽고 드럼인지 구분한다", async () => {
    const guitar = await parseRoll(midiBlob("midi-guitar.mid"));
    expect(guitar.notes.length).toBeGreaterThan(0);
    expect(guitar.tempo).toBeGreaterThan(0);
    expect(guitar.isPercussion).toBe(false);

    const drums = await parseRoll(midiBlob("midi-drums.mid"));
    expect(drums.isPercussion).toBe(true);
  });

  it("음이 없는 MIDI도 읽는다", async () => {
    const roll = await parseRoll(midiBlob("midi-drums-empty.mid"));
    expect(roll.notes).toEqual([]);
  });
});

describe("activeNoteNames", () => {
  const notes = [
    { note: "G3", time: 0, duration: 2 },
    { note: "C3", time: 1, duration: 1 },
    { note: "C3", time: 1.5, duration: 1 },
  ];

  it("그 시각에 울리는 음을 겹치지 않게 정렬해 돌려준다", () => {
    expect(activeNoteNames(notes, 0.5)).toBe("G3");
    expect(activeNoteNames(notes, 1.75)).toBe("C3 G3");
    expect(activeNoteNames(notes, 5)).toBe("");
  });
});

describe("toDecibels", () => {
  it("0은 무음, 100은 0dB다", () => {
    expect(toDecibels(0)).toBe(-Infinity);
    expect(toDecibels(50)).toBe(-15);
    expect(toDecibels(100)).toBe(0);
  });
});
