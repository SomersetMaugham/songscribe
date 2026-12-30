import { Midi } from "tonejs-midi-fix";

interface QuantizedNote {
  midi: number;
  startCell: number;
  endCell: number;
  velocity: number;
  noteOffVelocity: number;
}

/**
 * MIDI 음을 가장 가까운 16분음표 격자에 맞추고 같은 음높이의 겹침을 정리한다.
 * 템포·박자표·조표·트랙 이름·악기·채널은 그대로 유지한다.
 */
export function quantizeMidi(midi: ArrayBuffer): ArrayBuffer {
  const parsed = new Midi(midi);
  const step = parsed.header.ppq / 4;

  for (const track of parsed.tracks) {
    const byPitch = new Map<number, Map<number, QuantizedNote>>();

    for (const note of track.notes) {
      const startCell = Math.max(0, Math.round(note.ticks / step));
      const endCell = Math.max(
        startCell + 1,
        Math.round((note.ticks + note.durationTicks) / step),
      );
      let slots = byPitch.get(note.midi);
      if (!slots) {
        slots = new Map();
        byPitch.set(note.midi, slots);
      }
      const existing = slots.get(startCell);
      if (
        !existing ||
        endCell - startCell > existing.endCell - existing.startCell
      ) {
        slots.set(startCell, {
          midi: note.midi,
          startCell,
          endCell,
          velocity: note.velocity,
          noteOffVelocity: note.noteOffVelocity,
        });
      }
    }

    const kept: QuantizedNote[] = [];
    for (const slots of byPitch.values()) {
      const sorted = Array.from(slots.values()).sort(
        (a, b) => a.startCell - b.startCell,
      );
      for (let i = 0; i < sorted.length; i++) {
        const current = sorted[i];
        const next = sorted[i + 1];
        if (next && current.endCell > next.startCell) {
          current.endCell = next.startCell;
        }
        kept.push(current);
      }
    }

    kept.sort((a, b) => a.startCell - b.startCell || a.midi - b.midi);
    track.notes = [];
    for (const note of kept) {
      const ticks = Math.round(note.startCell * step);
      const endTicks = Math.round(note.endCell * step);
      track.addNote({
        midi: note.midi,
        ticks,
        durationTicks: Math.max(1, endTicks - ticks),
        velocity: note.velocity,
        noteOffVelocity: note.noteOffVelocity,
      });
    }
  }

  const bytes = parsed.toArray();
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer;
}
