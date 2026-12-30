"use client";

import React, { useEffect, useRef, useState } from "react";
import { CSSTransition } from "react-transition-group";
import AudioForm from "./AudioForm";
import MidiEditor, { PublishedScore } from "./MidiEditor";
import ExportView from "./ExportView";

export default function Page() {
  const [score, setScore] = useState<PublishedScore | null>(null);
  const [formComplete, setFormComplete] = useState(false);
  const [isEditingComplete, setIsEditingComplete] = useState(false);
  const flatRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // Create Flat Score
  useEffect(() => {
    const container = flatRef.current;
    if (!container || !score?.id) return;
    const { id } = score;

    import("flat-embed")
      .then(({ default: Embed }) => {
        new Embed(container, {
          score: id,
          embedParams: {
            appId: process.env.NEXT_PUBLIC_FLAT_APP_ID,
            themePrimary: "#eab308",
            themePrimaryDark: "#ca8a04",
            controlsPosition: "bottom",
          },
        });
      })
      .catch((error) => {
        console.error("Failed to load flat-embed:", error);
      });
  }, [score, isEditingComplete]);

  // Warn user before leaving the page
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  return (
    <div
      className="flex w-full max-w-[1200px] flex-col items-center justify-around px-8 pb-5 sm:px-20 xl:px-0"
      id="resize container"
    >
      {!formComplete && <AudioForm setFormComplete={setFormComplete} />}
      <CSSTransition
        nodeRef={editorRef}
        in={formComplete && !score}
        timeout={700}
        classNames="fade"
        onExited={() => setIsEditingComplete(true)}
        appear
        unmountOnExit
      >
        <MidiEditor ref={editorRef} onExport={setScore} />
      </CSSTransition>
      <CSSTransition
        nodeRef={flatRef}
        in={isEditingComplete}
        timeout={700}
        classNames="fade"
        unmountOnExit
      >
        <ExportView ref={flatRef} showSheetMusic={Boolean(score?.id)} />
      </CSSTransition>
    </div>
  );
}
