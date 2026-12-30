import { Midi } from "tonejs-midi-fix";
import { KeySignatureEvent } from "tonejs-midi-fix/dist/Header";
import { Instrument } from "tonejs-midi-fix/dist/Instrument";
import { stemInfo, StemName } from "@/lib/stems";

export default async function mergeMidi(
  midiFiles: Array<ArrayBuffer>,
  tempo: number,
  names: StemName[],
  songName: string,
): Promise<{ combinedMidiBuffer: ArrayBuffer; key: string }> {
  const combinedMidi = new Midi();
  let currentChannel = 0;

  combinedMidi.header.timeSignatures = [
    { ticks: 0, timeSignature: [4, 4], measures: 0 },
  ];
  const mostCommonKeySignature = getMostCommonKeySignature(midiFiles);
  const key = mostCommonKeySignature
    ? `${mostCommonKeySignature.key} ${mostCommonKeySignature.scale}`
    : "Unknown key";
  if (mostCommonKeySignature)
    combinedMidi.header.keySignatures = [mostCommonKeySignature];
  combinedMidi.header.setTempo(Math.round(tempo));
  combinedMidi.header.name = songName;
  combinedMidi.header.update();

  const ratio = combinedMidi.header.ppq / 220;
  const scaleFactor = ratio / ratio;
  // ^ Don't ask me why I have to multiply everything by 1
  // It just works, okay? ¯\_(ツ)_/¯

  let i = 0;
  for (const file of midiFiles) {
    const midi = new Midi(file);

    for (const track of midi.tracks) {
      const newTrack = combinedMidi.addTrack();
      const name = names[i];
      const { midi: sound, percussion = false } = stemInfo(name);

      newTrack.name = name;
      newTrack.instrument = { ...sound, percussion } as Instrument;
      newTrack.channel = percussion ? 9 : currentChannel;

      // Adjust the notes
      track.notes.forEach((note) => {
        newTrack.addNote({
          midi: note.midi,
          time: note.time * scaleFactor,
          duration: note.duration * scaleFactor,
          velocity: note.velocity,
          pitch: note.pitch,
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
  midiFiles: Array<ArrayBuffer>,
): KeySignatureEvent | undefined {
  const counts: {
    [key: string]: { count: number; keySignature: KeySignatureEvent };
  } = {};

  midiFiles.forEach((file) => {
    const midi = new Midi(file);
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
