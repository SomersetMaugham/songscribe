"use client";

import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import synthInit from "@/utils/synthInit";
import { drumSynthForNote, triggerNote } from "@/utils/triggerNote";
import { Midi } from "tonejs-midi-fix";
import * as Tone from "tone";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import { PauseCircle, PlayCircle } from "lucide-react";

interface PianoRollProps {
  title: string;
  midiFile: Blob;
  isPlaying: boolean;
  setIsPlaying: (isPlaying: boolean) => void;
  pageUpdate: boolean;
  progress: number;
  duration: number;
  volume: number;
  pan: number;
  isDemo?: boolean;
}

interface MidiNote {
  time: number;
  note: string;
  duration: number;
}

interface Roll {
  notes: MidiNote[];
  tempo: number;
  isPercussion: boolean;
}

const pianoKeyWidth = 50;
const totalNotes = 88;

const PianoRoll: React.FC<PianoRollProps> = ({
  title,
  midiFile,
  isPlaying,
  setIsPlaying,
  pageUpdate,
  progress,
  duration,
  volume,
  pan,
  isDemo = false,
}) => {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const pianoKeysCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const notesCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pianoKeysContainerRef = useRef<HTMLDivElement | null>(null);
  const notesContainerRef = useRef<HTMLDivElement | null>(null);
  const audioControllerRef = useRef<Tone.PanVol | null>(null);

  const [roll, setRoll] = useState<Roll | null>(null);
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const vol = getVolume(volume);
  const panAmnt = pan / 100;

  const [containerWidth, setContainerWidth] = useState(0);
  const noteHeight = containerWidth > 600 ? 7 : containerWidth > 300 ? 6 : 5;
  const canvasHeight = totalNotes * noteHeight;

  // 재생 위치에서 울리는 음. 문자열이라 음이 바뀔 때만 건반을 다시 그린다
  const activeNotes = roll
    ? activeNoteNames(roll.notes, (progress / 100) * duration)
    : "";

  useEffect(() => {
    let cancelled = false;
    parseRoll(midiFile)
      .then((parsed) => {
        if (!cancelled) setRoll(parsed);
      })
      .catch((error) => console.error("Failed to read midi file:", error));
    return () => {
      cancelled = true;
    };
  }, [midiFile]);

  useEffect(() => {
    if (!pianoKeysCanvasRef.current || containerWidth === 0) return;
    drawPianoKeys(pianoKeysCanvasRef.current, noteHeight, activeNotes);
  }, [containerWidth, noteHeight, activeNotes]);

  useEffect(() => {
    if (!notesCanvasRef.current || !roll || containerWidth === 0) return;
    drawNotes(notesCanvasRef.current, roll, {
      containerWidth,
      noteHeight,
      duration,
      color: isDark ? "#a8a29e" : "#44403c",
      isDemo,
    });
  }, [roll, containerWidth, noteHeight, duration, isDark, isDemo]);

  // Play MIDI
  const playMidi = async () => {
    if (!roll) return;
    await Tone.start();
    if (!audioControllerRef.current) {
      audioControllerRef.current = new Tone.PanVol(
        panAmnt,
        vol,
      ).toDestination();
    }

    // Initialize individual synths
    const {
      defaultSynth,
      kickSynth,
      tomSynth,
      snareSynth,
      hihatSynth,
      crashSynth,
    } = synthInit(
      audioControllerRef as React.MutableRefObject<Tone.PanVol>,
      title,
    );

    const transport = Tone.getTransport();
    const startTime = getScrollTime(progress, duration);

    // Schedule each note
    roll.notes.forEach((note) => {
      const time = note.time - startTime;
      const synth = roll.isPercussion
        ? drumSynthForNote(note.note, {
            kickSynth,
            snareSynth,
            tomSynth,
            hihatSynth,
            crashSynth,
          })
        : defaultSynth;

      const duration = Math.max(note.duration, 0.01);
      transport.schedule((t) => {
        triggerNote(synth, note.note, duration, t);
      }, time);
    });

    transport.start();
    setIsPlaying(true);
  };

  // Stop Midi
  const stopMidi = () => {
    const transport = Tone.getTransport();
    transport.stop();
    transport.cancel();
    setIsPlaying(false);
  };

  // Sync vertical scrolling
  const syncScroll = () => {
    if (pianoKeysContainerRef.current && notesContainerRef.current) {
      pianoKeysContainerRef.current.scrollTop =
        notesContainerRef.current.scrollTop;
    }
  };

  useEffect(() => {
    if (notesContainerRef.current) {
      setScrollPercentage(notesContainerRef.current, progress);
    }
  }, [progress]);

  useEffect(() => {
    if (!audioControllerRef.current) return;
    audioControllerRef.current.volume.value = vol;
    audioControllerRef.current.pan.value = panAmnt;
  }, [vol, panAmnt]);

  const handlePageUpdate = useEffectEvent(() => {
    if (isPlaying) stopMidi();
  });
  useEffect(() => {
    handlePageUpdate();
  }, [pageUpdate]);

  // Add ResizeObserver effect
  useEffect(() => {
    if (!parentRef.current) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width - pianoKeyWidth);
      }
    });

    resizeObserver.observe(parentRef.current);

    // Cleanup
    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  // 처음과 폭이 바뀐 뒤에는 가운데 음역을 보여 준다. 건반은 onScroll이 맞춘다
  useEffect(() => {
    const container = notesContainerRef.current;
    if (!container) return;
    container.scrollTop = (container.scrollHeight - container.clientHeight) / 2;
  }, [containerWidth]);

  return (
    <>
      <div
        ref={parentRef}
        className="relative flex h-[300px] rounded-2xl bg-accent shadow-lg dark:shadow-stone-950 xl:h-[400px]"
      >
        <div className="piano-roll-container relative flex w-full overflow-hidden rounded-2xl">
          {/* Piano Keys Container */}
          <div
            ref={pianoKeysContainerRef}
            tabIndex={-1}
            className="piano-keys-container no-scrollbar overflow-y-hidden"
          >
            <canvas
              ref={pianoKeysCanvasRef}
              width={pianoKeyWidth}
              height={canvasHeight}
            />
          </div>

          {/* Notes Container */}
          <div
            ref={notesContainerRef}
            tabIndex={-1}
            className="h-full w-full overflow-x-hidden overflow-y-scroll"
            onScroll={syncScroll}
          >
            <canvas
              ref={notesCanvasRef}
              width={containerWidth}
              height={canvasHeight}
            />
          </div>
        </div>
      </div>

      <div className="mt-[10px]">
        <Button
          onClick={isPlaying ? stopMidi : playMidi}
          className="button-primary h-auto translate-y-4 rounded-xl bg-accent px-6 py-1 leading-none shadow-md *:size-6 *:stroke-yellow-500 dark:shadow-stone-950 *:dark:stroke-yellow-700"
        >
          {isPlaying ? <PauseCircle /> : <PlayCircle />}
        </Button>
      </div>
    </>
  );
};

export default PianoRoll;

// Helper Functions
function setScrollPercentage(
  element: HTMLDivElement,
  percentage: number,
): void {
  if (percentage < 0) percentage = 0;
  if (percentage > 100) percentage = 100;

  const scrollableWidth = element.scrollWidth - element.clientWidth;
  const targetScrollLeft = (percentage / 100) * scrollableWidth;

  element.scrollLeft = targetScrollLeft;
}

function getScrollTime(
  scrollPercentage: number,
  totalDuration: number,
): number {
  const currentTimeInSeconds = (scrollPercentage / 100) * totalDuration;
  return currentTimeInSeconds;
}

function getVolume(input: number): number {
  if (input < 0 || input > 100) {
    throw new Error("Input must be between 0 and 100");
  }

  const minOutput = -30;
  const maxOutput = 0;

  // Calculate the mapped value
  const mappedValue = (input / 100) * (maxOutput - minOutput) + minOutput;
  if (mappedValue == -30) return -Infinity;

  return mappedValue;
}

async function parseRoll(midiFile: Blob): Promise<Roll> {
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

function activeNoteNames(notes: MidiNote[], seconds: number): string {
  const names = notes
    .filter(
      (note) => seconds >= note.time && seconds <= note.time + note.duration,
    )
    .map((note) => note.note);
  return [...new Set(names)].sort().join(" ");
}

function isBlackKey(midiNote: number): boolean {
  return [1, 3, 6, 8, 10].includes(midiNote % 12); // C#, D#, F#, G#, A#
}

function drawPianoKeys(
  canvas: HTMLCanvasElement,
  noteHeight: number,
  activeNotes: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const active = new Set(activeNotes.split(" "));
  const canvasHeight = totalNotes * noteHeight;
  canvas.width = pianoKeyWidth;
  canvas.height = canvasHeight;

  for (let i = 0; i < totalNotes; i++) {
    const midiNote = 21 + i;
    const isBlack = isBlackKey(midiNote);
    const top = canvasHeight - (i + 1) * noteHeight;

    if (active.has(Tone.Frequency(midiNote, "midi").toNote())) {
      ctx.fillStyle = isBlack ? "#ca8a04" : "#fde047"; // Yellow colors for active keys
    } else {
      ctx.fillStyle = isBlack ? "black" : "white";
    }
    ctx.fillRect(0, top, pianoKeyWidth, noteHeight);
    ctx.strokeStyle = "black";
    ctx.strokeRect(0, top, pianoKeyWidth, noteHeight);

    // Add the octave number to 'C' keys
    if (midiNote % 12 === 0) {
      const octave = Math.floor(midiNote / 12) - 1;
      ctx.fillStyle = "black";
      ctx.font = "6px Arial";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(octave.toString(), pianoKeyWidth - 8, top + noteHeight / 2);
    }
  }
}

function drawNotes(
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
  canvas.width -= view.isDemo ? 5 : pianoKeyWidth - 40;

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
