import { steadyBeats } from "@/lib/score/beatGrid";
import { STEMS, StemName } from "@/lib/stems";
import mergeMidi from "@/utils/mergeMidi";
import { Midi } from "tonejs-midi-fix";
import { expect, test } from "vitest";
import { fixture } from "./fixtures";

// 데모 곡에는 기타만 있어 다른 스템의 MIDI에는 음이 없다
const midiOf = (name: StemName) =>
  fixture(name === "drums" ? "midi-drums.mid" : "midi-guitar.mid");

test("모든 스템의 음과 악기를 보존한다", async () => {
  const names = Object.keys(STEMS) as StemName[];
  const { combinedMidiBuffer, key } = await mergeMidi(
    names.map(midiOf),
    steadyBeats(120),
    names,
    "song",
  );
  const merged = new Midi(combinedMidiBuffer);
  for (const name of names) {
    const notes = new Midi(midiOf(name)).tracks.flatMap((t) => t.notes);
    const track = merged.tracks.find((t) => t.name === name && t.notes.length);
    expect(track?.notes).toHaveLength(notes.length);
    expect(track?.instrument.percussion).toBe(name === "drums");
  }
  expect(key).toBe("D# minor");
});

test("조표가 없는 MIDI만 있어도 합친다", async () => {
  const { key } = await mergeMidi(
    [fixture("midi-drums-empty.mid")],
    steadyBeats(120),
    ["drums"],
    "song",
  );
  expect(key).toBe("Unknown key");
});

test("흔들리는 연주의 음을 박을 따라 악보의 자리로 옮긴다", async () => {
  // 3박자로 점점 느려지는 연주. 박마다 음이 하나씩 있다
  const times = [0.2, 0.7, 1.2, 1.8, 2.5, 3.3, 4.2];
  const beats = times.map((time, index) => ({
    time,
    position: (index % 3) + 1,
  }));
  const played = new Midi();
  const track = played.addTrack();
  for (const time of times) track.addNote({ midi: 60, time, duration: 0.2 });

  const { combinedMidiBuffer } = await mergeMidi(
    [new Uint8Array(played.toArray()).buffer],
    beats,
    ["bass"],
    "song",
  );
  const { header, tracks } = new Midi(combinedMidiBuffer);

  expect(header.timeSignatures[0].timeSignature).toEqual([3, 4]);
  expect(Math.round(header.tempos[0].bpm)).toBe(90);
  tracks[0].notes.forEach((note, index) =>
    expect(note.ticks / header.ppq).toBeCloseTo(index, 1),
  );
});
