import { Midi } from "tonejs-midi-fix";

export interface RollNote {
  time: number;
  note: string;
  duration: number;
}

export interface Roll {
  notes: RollNote[];
  tempo: number;
  isPercussion: boolean;
}

export async function parseRoll(midiFile: Blob): Promise<Roll> {
  const midi = new Midi(await midiFile.arrayBuffer());
  return {
    notes: midi.tracks.flatMap((track) =>
      track.notes.map((note) => ({
        time: note.time,
        note: note.name,
        duration: note.duration,
      })),
    ),
    tempo: midi.header.tempos[0]?.bpm || 120,
    isPercussion: midi.tracks[0]?.instrument.percussion ?? false,
  };
}

/** `seconds`에 울리는 음 이름을 정렬해 공백으로 이은 문자열 */
export function activeNoteNames(notes: RollNote[], seconds: number): string {
  const names = notes
    .filter(
      (note) => seconds >= note.time && seconds <= note.time + note.duration,
    )
    .map((note) => note.note);
  return [...new Set(names)].sort().join(" ");
}
