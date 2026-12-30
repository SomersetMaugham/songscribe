import { quantizeMidi } from "@/lib/score/quantizeMidi";
import mergeMidi from "@/utils/mergeMidi";
import { Midi } from "tonejs-midi-fix";
import { describe, expect, test } from "vitest";
import { fixture } from "./fixtures";

function bufferOf(midi: Midi): ArrayBuffer {
  const bytes = midi.toArray();
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer;
}

describe("quantizeMidi", () => {
  test("시작과 끝을 가장 가까운 16분음표 격자에 맞추고 최소 한 칸 길이를 보장한다", () => {
    const midi = new Midi();
    const step = midi.header.ppq / 4;
    const track = midi.addTrack();
    track.addNote({ midi: 60, ticks: 10, durationTicks: 10 });
    track.addNote({
      midi: 62,
      ticks: step * 2 + 20,
      durationTicks: step * 2 - 30,
    });

    const quantized = new Midi(quantizeMidi(bufferOf(midi)));
    const notes = quantized.tracks[0].notes;

    expect(notes).toHaveLength(2);
    expect(notes[0].ticks).toBe(0);
    expect(notes[0].durationTicks).toBe(step);
    expect(notes[1].ticks).toBe(step * 2);
    expect(notes[1].durationTicks).toBe(step * 2);
  });

  test("같은 트랙에서 같은 음높이가 같은 칸에 겹치면 긴 쪽만 남기고, 앞 음이 뒤 음과 겹치면 끊는다", () => {
    const midi = new Midi();
    const step = midi.header.ppq / 4;
    const track = midi.addTrack();
    // 같은 칸(0)에 겹친 두 음: 긴 쪽(3칸)만 남는다
    track.addNote({ midi: 64, ticks: 10, durationTicks: step });
    track.addNote({ midi: 64, ticks: 20, durationTicks: step * 3 });
    // 뒤 음이 2칸에서 시작하므로 앞 음은 2칸에서 끊긴다
    track.addNote({ midi: 64, ticks: step * 2, durationTicks: step * 2 });
    // 긴 음이 먼저 오고 짧은 음이 나중에 와도 긴 쪽(3칸)이 남는다
    track.addNote({ midi: 65, ticks: 10, durationTicks: step * 3 });
    track.addNote({ midi: 65, ticks: 20, durationTicks: step });
    // 다른 음높이는 겹쳐도 함께 유지된다
    track.addNote({ midi: 67, ticks: 0, durationTicks: step * 3 });

    const quantized = new Midi(quantizeMidi(bufferOf(midi)));
    const e4 = quantized.tracks[0].notes.filter((n) => n.midi === 64);
    const f4 = quantized.tracks[0].notes.filter((n) => n.midi === 65);
    const g4 = quantized.tracks[0].notes.filter((n) => n.midi === 67);

    expect(e4.map((n) => [n.ticks, n.durationTicks])).toEqual([
      [0, step * 2],
      [step * 2, step * 2],
    ]);
    expect(f4.map((n) => [n.ticks, n.durationTicks])).toEqual([[0, step * 3]]);
    expect(g4.map((n) => [n.ticks, n.durationTicks])).toEqual([[0, step * 3]]);
  });

  test("템포, 박자표, 조표, 트랙 이름, 악기, 채널을 유지한다", async () => {
    const { combinedMidiBuffer } = await mergeMidi(
      [fixture("midi-guitar.mid"), fixture("midi-drums.mid")],
      143,
      ["guitar", "drums"],
      "test song",
    );

    const quantized = new Midi(quantizeMidi(combinedMidiBuffer));

    expect(Math.round(quantized.header.tempos[0].bpm)).toBe(143);
    expect(quantized.header.timeSignatures[0].timeSignature).toEqual([4, 4]);
    expect(quantized.header.keySignatures[0]).toMatchObject({
      key: "Eb",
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
