import { Midi } from "tonejs-midi-fix";
import { KeySignatureEvent } from "tonejs-midi-fix/dist/Header";
import { Instrument } from "tonejs-midi-fix/dist/Instrument";
import { averageTempo, createBeatGrid } from "@/lib/score/beatGrid";
import { stemInfo, StemName } from "@/lib/stems";
import type { Beat } from "@/lib/types";

/**
 * 스템 MIDI를 하나로 합친다. 스템의 음은 연주된 시각에 있으므로 `beats`를 따라
 * 일정한 템포의 악보 위치로 옮긴다.
 */
export default async function mergeMidi(
  midiFiles: Array<ArrayBuffer>,
  beats: Beat[],
  names: StemName[],
  songName: string,
): Promise<{ combinedMidiBuffer: ArrayBuffer; key: string }> {
  const combinedMidi = new Midi();
  const midis = midiFiles.map((file) => new Midi(file));
  const firstSound = midis
    .flatMap((midi) => midi.tracks.flatMap((track) => track.notes))
    .reduce((earliest, { time }) => Math.min(earliest, time), Infinity);
  const { toBeats, beatsPerBar } = createBeatGrid(beats, firstSound);
  let currentChannel = 0;

  combinedMidi.header.timeSignatures = [
    { ticks: 0, timeSignature: [beatsPerBar, 4], measures: 0 },
  ];
  const mostCommonKeySignature = getMostCommonKeySignature(midis);
  const key = mostCommonKeySignature
    ? `${mostCommonKeySignature.key} ${mostCommonKeySignature.scale}`
    : "Unknown key";
  if (mostCommonKeySignature)
    combinedMidi.header.keySignatures = [mostCommonKeySignature];
  combinedMidi.header.setTempo(averageTempo(beats));
  combinedMidi.header.name = songName;
  combinedMidi.header.update();

  const toTicks = (seconds: number) =>
    Math.round(toBeats(seconds) * combinedMidi.header.ppq);

  let i = 0;
  for (const midi of midis) {
    for (const track of midi.tracks) {
      const newTrack = combinedMidi.addTrack();
      const name = names[i];
      const { midi: sound, percussion = false } = stemInfo(name);

      newTrack.name = name;
      newTrack.instrument = { ...sound, percussion } as Instrument;
      newTrack.channel = percussion ? 9 : currentChannel;

      // Adjust the notes
      track.notes.forEach((note) => {
        const ticks = toTicks(note.time);
        newTrack.addNote({
          midi: note.midi,
          ticks,
          durationTicks: Math.max(
            1,
            toTicks(note.time + note.duration) - ticks,
          ),
          velocity: note.velocity,
        });
      });

      newTrack.controlChanges = track.controlChanges;
    }
    currentChannel++;
    i++;
  }

  const combinedMidiBuffer = new Uint8Array(combinedMidi.toArray()).buffer;
  return { combinedMidiBuffer, key };
}

function getMostCommonKeySignature(
  midis: Midi[],
): KeySignatureEvent | undefined {
  const counts: {
    [key: string]: { count: number; keySignature: KeySignatureEvent };
  } = {};

  midis.forEach((midi) => {
    midi.header.keySignatures.map((keySig) => {
      const key = `${keySig.key} ${keySig.scale}`;
      if (counts[key]) {
        counts[key].count += 1;
      } else {
        counts[key] = { count: 1, keySignature: keySig };
      }
    });
  });

  // 음이 없는 MIDI에는 조표가 없다
  return Object.values(counts).sort((a, b) => b.count - a.count)[0]
    ?.keySignature;
}
