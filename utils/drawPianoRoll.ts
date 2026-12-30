import * as Tone from "tone";
import { Roll } from "./midiRoll";

export const PIANO_KEY_WIDTH = 50;
export const TOTAL_NOTES = 88;

export function drawPianoKeys(
  canvas: HTMLCanvasElement,
  noteHeight: number,
  activeNotes: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const active = new Set(activeNotes.split(" "));
  const canvasHeight = TOTAL_NOTES * noteHeight;
  canvas.width = PIANO_KEY_WIDTH;
  canvas.height = canvasHeight;

  for (let i = 0; i < TOTAL_NOTES; i++) {
    const midiNote = 21 + i;
    const isBlack = isBlackKey(midiNote);
    const top = canvasHeight - (i + 1) * noteHeight;

    if (active.has(Tone.Frequency(midiNote, "midi").toNote())) {
      ctx.fillStyle = isBlack ? "#ca8a04" : "#fde047"; // Yellow colors for active keys
    } else {
      ctx.fillStyle = isBlack ? "black" : "white";
    }
    ctx.fillRect(0, top, PIANO_KEY_WIDTH, noteHeight);
    ctx.strokeStyle = "black";
    ctx.strokeRect(0, top, PIANO_KEY_WIDTH, noteHeight);

    // Add the octave number to 'C' keys
    if (midiNote % 12 === 0) {
      const octave = Math.floor(midiNote / 12) - 1;
      ctx.fillStyle = "black";
      ctx.font = "6px Arial";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(
        octave.toString(),
        PIANO_KEY_WIDTH - 8,
        top + noteHeight / 2,
      );
    }
  }
}

export function drawNotes(
  canvas: HTMLCanvasElement,
  { notes, tempo }: Roll,
  view: {
    containerWidth: number;
    noteHeight: number;
    duration: number;
    color: string;
    isDemo: boolean;
  },
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { containerWidth, noteHeight } = view;
  const measures = containerWidth > 600 ? 8 : containerWidth > 300 ? 6 : 4;
  const viewLength = measures * 4 * (60 / tempo);
  const timeScale = containerWidth / viewLength; // Pixels Per Second

  // 폭을 정하면 캔버스가 지워진다
  canvas.width = view.duration * timeScale + containerWidth;
  canvas.width -= view.isDemo ? 5 : PIANO_KEY_WIDTH - 40;

  ctx.fillStyle = view.color;
  notes.forEach((note) => {
    const y = (Tone.Frequency(note.note).toMidi() - 21) * noteHeight;
    ctx.fillRect(
      note.time * timeScale,
      canvas.height - y - noteHeight,
      note.duration * timeScale,
      noteHeight,
    );
  });
}

function isBlackKey(midiNote: number): boolean {
  return [1, 3, 6, 8, 10].includes(midiNote % 12); // C#, D#, F#, G#, A#
}
