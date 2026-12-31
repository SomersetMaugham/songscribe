import { steadyBeats } from "@/lib/score/beatGrid";
import { quantizeMidi } from "@/lib/score/quantizeMidi";
import mergeMidi from "@/utils/mergeMidi";
import { Midi } from "tonejs-midi-fix";
import { describe, expect, test } from "vitest";
import { fixture } from "./fixtures";

/** [음높이, 시작, 끝]. 시작과 끝의 단위는 16분음표다. */
type Played = [midi: number, start: number, end: number];

/** 정리한 악보를 트랙마다 같은 모양으로 돌려준다. */
function quantize(notes: Played[], name = "bass", percussion = false) {
  const midi = new Midi();
  const step = midi.header.ppq / 4;
  const track = midi.addTrack();
  track.name = name;
  if (percussion) track.channel = 9;
  for (const [pitch, start, end] of notes) {
    track.addNote({
      midi: pitch,
      ticks: Math.round(start * step),
      durationTicks: Math.round((end - start) * step),
    });
  }
  const quantized = new Midi(
    quantizeMidi(new Uint8Array(midi.toArray()).buffer),
  );
  return quantized.tracks.map((track) =>
    track.notes.map((note): Played => [
      note.midi,
      note.ticks / step,
      (note.ticks + note.durationTicks) / step,
    ]),
  );
}

describe("quantizeMidi", () => {
  test("조금 어긋난 음을 8분음표 자리에 맞춘다", () => {
    expect(
      quantize([
        [60, 0.2, 1.9],
        [62, 2.6, 4.1],
        [64, 3.5, 8.2],
      ]),
    ).toEqual([
      [
        [60, 0, 2],
        [62, 2, 4],
        [64, 4, 8],
      ],
    ]);
  });

  test("16분음표로 이어진 음은 하나도 합치지 않는다", () => {
    const played = [0.1, 1.35, 2.1, 2.9, 4.2, 5, 5.8, 7.1];
    const [notes] = quantize(played.map((start) => [60, start, start + 0.8]));
    expect(notes.map(([, start]) => start)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test("함께 친 음은 시작과 길이가 같은 화음이 된다", () => {
    expect(
      quantize([
        [40, 0, 7.8],
        [44, 0.2, 6],
        [47, 0.4, 7],
      ]),
    ).toEqual([
      [
        [40, 0, 8],
        [44, 0, 8],
        [47, 0, 8],
      ],
    ]);
  });

  test("짧은 틈은 앞 음으로 채우고 긴 틈은 쉼표로 둔다", () => {
    const [notes] = quantize([
      [60, 0, 2],
      [62, 4, 6],
      [64, 12, 16],
    ]);
    expect(notes).toEqual([
      [60, 0, 4],
      [62, 4, 6],
      [64, 12, 16],
    ]);
  });

  test("앞 음이 다음 음과 겹치면 끊고, 아무리 짧아도 한 칸은 남긴다", () => {
    const [notes] = quantize([
      [60, 0, 8],
      [62, 4, 4.1],
    ]);
    expect(notes).toEqual([
      [60, 0, 4],
      [62, 4, 5],
    ]);
  });

  test("북소리는 다음 소리까지, 길어도 4분음표로 적는다", () => {
    const [notes] = quantize(
      [
        [36, 0, 0.3],
        [38, 2, 2.3],
        [36, 12, 12.3],
      ],
      "drums",
      true,
    );
    expect(notes).toEqual([
      [36, 0, 2],
      [38, 2, 6],
      [36, 12, 16],
    ]);
  });

  test("두 손 악기는 가온다를 기준으로 두 보표에 나눈다", () => {
    const tracks = quantize(
      [
        [72, 0, 4],
        [48, 0, 8],
        [74, 4, 8],
      ],
      "piano",
    );
    expect(tracks).toEqual([
      [
        [72, 0, 4],
        [74, 4, 8],
      ],
      [[48, 0, 8]],
    ]);
  });

  test("혼자 부르는 가락은 가온다를 넘나들어도 한 보표에 남는다", () => {
    const melody = [62, 60, 59, 57, 59, 60, 62, 64];
    const tracks = quantize(
      melody.map((midi, index) => [midi, index * 2, index * 2 + 2]),
      "vocals",
    );
    expect(tracks).toHaveLength(1);
    expect(tracks[0].map(([midi]) => midi)).toEqual(melody);
  });

  test("함께 부르는 두 사람은 위아래 보표로 나눈다", () => {
    const [high, low] = quantize(
      [
        [66, 0, 4],
        [57, 0, 4],
        [68, 4, 8],
        [59, 4, 8],
        // 남자 혼자 가온다보다 높이 부른다
        [61, 8, 12],
        [57, 12, 16],
      ],
      "vocals",
    );
    expect(high.map(([midi]) => midi)).toEqual([66, 68]);
    expect(low.map(([midi]) => midi)).toEqual([57, 59, 61, 57]);
  });

  test("템포, 박자표, 조표, 트랙 이름, 악기, 채널을 유지한다", async () => {
    const { combinedMidiBuffer } = await mergeMidi(
      [fixture("midi-guitar.mid"), fixture("midi-drums.mid")],
      steadyBeats(143),
      ["guitar", "drums"],
      "test song",
    );

    const quantized = new Midi(quantizeMidi(combinedMidiBuffer));

    expect(Math.round(quantized.header.tempos[0].bpm)).toBe(143);
    expect(quantized.header.timeSignatures[0].timeSignature).toEqual([4, 4]);
    expect(quantized.header.keySignatures[0]).toMatchObject({
      key: "D#",
      scale: "minor",
    });

    const guitar = quantized.tracks.find(
      (t) => t.name === "guitar" && t.notes.length > 0,
    );
    const drums = quantized.tracks.find(
      (t) => t.name === "drums" && t.notes.length > 0,
    );
    expect(guitar?.instrument.number).toBe(27);
    expect(guitar?.channel).toBe(0);
    expect(drums?.channel).toBe(9);
  });
});
