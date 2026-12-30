import { STEMS, StemName } from "@/lib/stems";
import mergeMidi from "@/utils/mergeMidi";
import { Midi } from "tonejs-midi-fix";
import { expect, test } from "vitest";
import { fixture } from "./fixtures";

const midiOf = (name: StemName) =>
  fixture(`midi-${name === "no_vocals" ? "guitar" : name}.mid`);

test("모든 스템의 음과 악기를 보존한다", async () => {
  const names = Object.keys(STEMS) as StemName[];
  const { combinedMidiBuffer, key } = await mergeMidi(
    names.map(midiOf),
    120,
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
  expect(key).toBe("Eb minor");
});

test("조표가 없는 MIDI만 있어도 합친다", async () => {
  const { key } = await mergeMidi(
    [fixture("midi-drums-empty.mid")],
    120,
    ["drums"],
    "song",
  );
  expect(key).toBe("Unknown key");
});
