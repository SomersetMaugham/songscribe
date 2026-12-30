"use client";

import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import { PauseCircle, PlayCircle } from "lucide-react";
import { useRollPlayer } from "@/hooks/use-roll-player";
import {
  drawNotes,
  drawPianoKeys,
  PIANO_KEY_WIDTH,
  TOTAL_NOTES,
} from "@/utils/drawPianoRoll";
import { activeNoteNames, parseRoll, Roll } from "@/utils/midiRoll";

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

  const [roll, setRoll] = useState<Roll | null>(null);
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [containerWidth, setContainerWidth] = useState(0);
  const noteHeight = containerWidth > 600 ? 7 : containerWidth > 300 ? 6 : 5;
  const canvasHeight = TOTAL_NOTES * noteHeight;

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

  const startMidi = useRollPlayer({ title, roll, isPlaying, volume, pan });
  const playMidi = async () => {
    if (await startMidi((progress / 100) * duration)) setIsPlaying(true);
  };
  const stopMidi = () => setIsPlaying(false);

  // Sync vertical scrolling
  const syncScroll = () => {
    if (pianoKeysContainerRef.current && notesContainerRef.current) {
      pianoKeysContainerRef.current.scrollTop =
        notesContainerRef.current.scrollTop;
    }
  };

  useEffect(() => {
    if (notesContainerRef.current) {
      const { scrollWidth, clientWidth } = notesContainerRef.current;
      notesContainerRef.current.scrollLeft =
        (progress / 100) * (scrollWidth - clientWidth);
    }
  }, [progress]);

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
        setContainerWidth(entry.contentRect.width - PIANO_KEY_WIDTH);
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
        className="relative flex h-[300px] rounded-2xl bg-accent shadow-lg xl:h-[400px] dark:shadow-stone-950"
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
              width={PIANO_KEY_WIDTH}
              height={canvasHeight}
            />
          </div>

          {/* Notes Container */}
          <div
            ref={notesContainerRef}
            tabIndex={0}
            role="region"
            aria-label={`${title} piano roll`}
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
          aria-label={isPlaying ? "Pause" : "Play"}
          onClick={isPlaying ? stopMidi : playMidi}
          className="button-primary h-auto translate-y-4 rounded-xl bg-accent px-6 py-1 leading-none shadow-md *:size-6 *:stroke-yellow-500 dark:shadow-stone-950 dark:*:stroke-yellow-700"
        >
          {isPlaying ? <PauseCircle /> : <PlayCircle />}
        </Button>
      </div>
    </>
  );
};

export default PianoRoll;
