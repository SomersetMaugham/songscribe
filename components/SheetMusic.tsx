"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { renderScore, TimelineEntry } from "@/lib/score/engraver";
import { createScorePlayer, ScorePlayer } from "@/utils/scorePlayer";

interface SheetMusicProps {
  musicXml: string;
  midi: ArrayBuffer;
}

const HIGHLIGHT_COLOR = "#ca8a04";

export default function SheetMusic({ musicXml, midi }: SheetMusicProps) {
  const [score, setScore] = useState<{
    pages: string[];
    timeline: TimelineEntry[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const paperRef = useRef<HTMLDivElement | null>(null);
  const svgHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<ScorePlayer | null>(null);
  const rafRef = useRef<number | null>(null);

  const activeIdsRef = useRef<Set<string>>(new Set());
  const highlightedIdsRef = useRef<Set<string>>(new Set());
  const cursorRef = useRef(0);
  const lastMsRef = useRef(0);
  const timelinePageRef = useRef(0);

  const syncDomHighlights = useCallback(() => {
    const host = svgHostRef.current;
    if (!host) return;
    const svg = host.firstElementChild as SVGSVGElement | null;
    if (!svg) return;

    const nextActive = activeIdsRef.current;
    for (const id of highlightedIdsRef.current) {
      if (!nextActive.has(id)) {
        const el = svg.getElementById(id) as SVGElement | null;
        if (el) {
          el.style.fill = "";
          el.style.color = "";
        }
      }
    }
    const nowHighlighted = new Set<string>();
    for (const id of nextActive) {
      const el = svg.getElementById(id) as SVGElement | null;
      if (el) {
        el.style.fill = HIGHLIGHT_COLOR;
        el.style.color = HIGHLIGHT_COLOR;
        nowHighlighted.add(id);
      }
    }
    highlightedIdsRef.current = nowHighlighted;
  }, []);

  const resetPlaybackCursor = useCallback(() => {
    cursorRef.current = 0;
    lastMsRef.current = 0;
    timelinePageRef.current = 0;
    activeIdsRef.current.clear();
    syncDomHighlights();
  }, [syncDomHighlights]);

  useEffect(() => {
    const controller = new AbortController();
    setScore(null);
    setFailed(false);
    setPage(0);
    setIsPlaying(false);
    resetPlaybackCursor();

    renderScore(musicXml, controller.signal)
      .then((rendered) => {
        if (controller.signal.aborted) return;
        if (rendered.pages.length === 0) {
          setFailed(true);
          return;
        }
        setScore(rendered);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Failed to render sheet music:", error);
        setFailed(true);
      });

    return () => controller.abort();
  }, [musicXml, resetPlaybackCursor]);

  useEffect(() => {
    const player = createScorePlayer(midi, {
      onEnd: () => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        setIsPlaying(false);
        resetPlaybackCursor();
      },
    });
    playerRef.current = player;

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      player.dispose();
      playerRef.current = null;
    };
  }, [midi, resetPlaybackCursor]);

  // 현재 쪽 SVG를 DOMParser로 파싱해 paper에 넣는다
  useEffect(() => {
    const host = svgHostRef.current;
    if (!host || !score) return;
    const svgText = score.pages[page];
    if (!svgText) return;

    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const root = doc.documentElement;
    if (root.nodeName.toLowerCase() !== "svg") return;

    const svg = document.importNode(root, true) as unknown as SVGSVGElement;
    svg.style.width = "100%";
    svg.style.height = "auto";
    svg.style.display = "block";
    host.replaceChildren(svg);
    highlightedIdsRef.current.clear();
    syncDomHighlights();
    paperRef.current?.scrollTo({ top: 0 });
  }, [score, page, syncDomHighlights]);

  useEffect(() => {
    if (!isPlaying || !score) return;

    const tick = () => {
      const player = playerRef.current;
      if (!player) return;

      const currentMs = player.seconds * 1000;
      if (currentMs < lastMsRef.current) {
        cursorRef.current = 0;
        activeIdsRef.current.clear();
      }
      lastMsRef.current = currentMs;

      let targetPage = timelinePageRef.current;
      let advanced = false;
      while (
        cursorRef.current < score.timeline.length &&
        score.timeline[cursorRef.current].ms <= currentMs
      ) {
        const entry = score.timeline[cursorRef.current];
        for (const id of entry.on) activeIdsRef.current.add(id);
        for (const id of entry.off) activeIdsRef.current.delete(id);
        targetPage = entry.page;
        cursorRef.current++;
        advanced = true;
      }

      if (advanced && targetPage !== timelinePageRef.current) {
        timelinePageRef.current = targetPage;
        setPage(targetPage);
      } else {
        syncDomHighlights();
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, score, syncDomHighlights]);

  const handlePlayPause = async () => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
    } else {
      setPage(timelinePageRef.current);
      setIsPlaying(true);
      try {
        await player.play();
      } catch (error) {
        console.error("Failed to play score:", error);
        setIsPlaying(false);
      }
    }
  };

  const handleBackToStart = () => {
    playerRef.current?.stop();
    setIsPlaying(false);
    resetPlaybackCursor();
    setPage(0);
    paperRef.current?.scrollTo({ top: 0 });
  };

  if (failed) {
    return (
      <div className="flex h-[400px] w-full max-w-[800px] items-center justify-center overflow-hidden rounded-2xl bg-accent p-8 text-center shadow-lg dark:shadow-stone-950 xl:h-[565.6px]">
        <p className="text-lg text-card-foreground">
          Sheet music viewer unavailable. You can still download your files.
        </p>
      </div>
    );
  }

  if (!score) {
    return (
      <div className="flex h-[400px] w-full max-w-[800px] items-center justify-center overflow-hidden rounded-2xl bg-accent p-8 text-center shadow-lg dark:shadow-stone-950 xl:h-[565.6px]">
        <p className="text-lg text-card-foreground">Rendering sheet music...</p>
      </div>
    );
  }

  return (
    <div className="flex h-[400px] w-full max-w-[800px] flex-col overflow-hidden rounded-2xl bg-accent shadow-lg dark:shadow-stone-950 xl:h-[565.6px]">
      <div
        ref={paperRef}
        className="flex-1 overflow-y-auto overflow-x-hidden bg-white text-black"
      >
        <div ref={svgHostRef} className="w-full" />
      </div>

      <div className="flex items-center justify-between border-t border-border bg-accent px-4 py-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={handlePlayPause}
          >
            {isPlaying ? (
              <Pause className="size-4" />
            ) : (
              <Play className="size-4" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Back to start"
            onClick={handleBackToStart}
          >
            <RotateCcw className="size-4" />
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous page"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-12 text-center text-sm tabular-nums text-foreground">
            {page + 1} / {score.pages.length}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next page"
            disabled={page >= score.pages.length - 1}
            onClick={() =>
              setPage((p) => Math.min(score.pages.length - 1, p + 1))
            }
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
