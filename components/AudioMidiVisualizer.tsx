"use client";

import PianoRoll from "@/components/PianoRoll";
import { useWavesurfer } from "@wavesurfer/react";
import { KeyboardEvent, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

interface Controls {
  volume: number;
  setVolume: (volume: number) => void;
  pan: number;
  setPan: (pan: number) => void;
}

interface Props {
  name: string;
  audioBlob: Blob;
  /** 없으면 아직 변환 중이거나 변환에 실패한 것이다. */
  midiFile: Blob | null;
  /** 변환에 실패했을 때만 넘긴다. */
  onRetry?: () => void;
  /** MIDI가 없을 때 그 자리에 보일 문구 */
  message?: string;
  controls: Controls[];
  pageUpdate: boolean;
  isDemo?: boolean;
  hideTitle?: boolean;
}

export default function AudioMidiVisualizer({
  name,
  audioBlob,
  midiFile,
  onRetry,
  message = "Generating Midi...",
  controls,
  pageUpdate,
  isDemo = false,
  hideTitle = false,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panNodeRef = useRef<StereoPannerNode | null>(null);
  const { volume: midiVol, pan: midiPan } = controls[0];
  const { volume: audioVol, pan: audioPan } = controls[1];

  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const title = name
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

  const { wavesurfer } = useWavesurfer({
    container: containerRef,
    waveColor: "#eab308", // yellow-500
    progressColor: "#ca8a04", // yellow-600
    height: 50,
    barWidth: 5,
    barRadius: 5,
    autoScroll: true,
    autoCenter: true,
    normalize: true,
  });

  useEffect(() => {
    if (!wavesurfer) return;

    const unsubscribe = [
      wavesurfer.on("ready", (seconds) => {
        setDuration(seconds);
        setProgress(0);
      }),
      wavesurfer.on("timeupdate", () => {
        setProgress(getProgressPercent(wavesurfer));
      }),
      wavesurfer.on("finish", () => {
        setIsPlaying(false);
        setProgress(0);
      }),
    ];
    return () => unsubscribe.forEach((off) => off());
  }, [wavesurfer]);

  // 위에서 "ready"를 구독한 뒤에 불러온다. 불러오는 중에 음원이 바뀌면 앞의 것은 AbortError로 끝난다
  useEffect(() => {
    wavesurfer?.loadBlob(audioBlob).catch((error) => {
      if (error.name === "AbortError") return;
      console.error("Failed to load audio:", error);
    });
  }, [wavesurfer, audioBlob]);

  // wavesurfer에는 패닝이 없어 Web Audio 노드를 거쳐 소리를 낸다
  useEffect(() => {
    const media = wavesurfer?.getMediaElement();
    if (!media) return;

    const audioCtx = new AudioContext();
    const panNode = audioCtx.createStereoPanner();
    audioCtx
      .createMediaElementSource(media)
      .connect(panNode)
      .connect(audioCtx.destination);
    panNodeRef.current = panNode;

    // 브라우저는 사용자가 누르기 전에 만든 AudioContext를 멈춰 둔다
    const resumeAudioContext = () => {
      if (audioCtx.state !== "suspended") return;
      // 누른 것이 링크면 재개되기 전에 화면을 떠나 닫힐 수 있다
      audioCtx.resume().catch(() => {});
    };
    document.addEventListener("click", resumeAudioContext);

    return () => {
      document.removeEventListener("click", resumeAudioContext);
      panNodeRef.current = null;
      audioCtx.close();
    };
  }, [wavesurfer]);

  useEffect(() => {
    if (panNodeRef.current) panNodeRef.current.pan.value = audioPan / 100;
  }, [wavesurfer, audioPan]);

  useEffect(() => {
    wavesurfer?.setVolume(audioVol / 100);
  }, [wavesurfer, audioVol]);

  useEffect(() => {
    if (!wavesurfer) return;
    if (!isPlaying) {
      wavesurfer.pause();
      return;
    }
    const timer = setTimeout(() => wavesurfer.play(), 100);
    return () => clearTimeout(timer);
  }, [wavesurfer, isPlaying]);

  // 재생 중에는 마우스와 마찬가지로 옮길 수 없다
  const handleSeek = (event: KeyboardEvent) => {
    if (!wavesurfer || duration === null || isPlaying) return;
    const now = wavesurfer.getCurrentTime();
    const next = {
      ArrowLeft: now - 1,
      ArrowDown: now - 1,
      ArrowRight: now + 1,
      ArrowUp: now + 1,
      Home: 0,
      End: duration,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    wavesurfer.setTime(Math.min(duration, Math.max(0, next)));
  };
  const seconds = ((progress / 100) * (duration ?? 0)).toFixed(0);

  return (
    <div className="flex h-full w-full max-w-[800px] flex-col justify-center">
      {!hideTitle && <h1 className="text-2xl font-bold">{title}</h1>}
      <div className="mt-4">
        {duration !== null && midiFile ? (
          <PianoRoll
            title={title}
            midiFile={midiFile}
            isPlaying={isPlaying}
            setIsPlaying={setIsPlaying}
            pageUpdate={pageUpdate}
            progress={progress}
            duration={duration}
            volume={midiVol}
            pan={midiPan}
            isDemo={isDemo}
          />
        ) : (
          <div>
            {onRetry ? (
              <div
                role="alert"
                className="flex h-[300px] flex-col items-center justify-center gap-4 rounded-2xl bg-accent px-6 text-center text-card-foreground shadow-lg xl:h-[400px] dark:shadow-stone-950"
              >
                {message}
                <Button
                  size="sm"
                  onClick={onRetry}
                  className="button-primary rounded-3xl font-semibold"
                >
                  Retry
                </Button>
              </div>
            ) : (
              <Skeleton className="flex h-[300px] items-center justify-center rounded-2xl bg-accent text-card-foreground shadow-lg xl:h-[400px] dark:shadow-stone-950">
                {message}
              </Skeleton>
            )}
            <div className="h-[42px]" />{" "}
            {/* Compensate for button height + margin */}
          </div>
        )}
      </div>
      <div className="mb-8 w-full rounded-2xl bg-accent p-4 shadow-lg">
        <div
          className={isPlaying ? "pointer-events-none" : "cursor-col-resize"}
          ref={containerRef}
          role="slider"
          tabIndex={0}
          aria-label="Playback position"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          aria-valuetext={`${seconds} of ${(duration ?? 0).toFixed(0)} seconds`}
          aria-disabled={isPlaying}
          onKeyDown={handleSeek}
        />
      </div>
    </div>
  );
}

function getProgressPercent(wavesurfer: WaveSurfer) {
  return (wavesurfer.getCurrentTime() / wavesurfer.getDuration()) * 100;
}
