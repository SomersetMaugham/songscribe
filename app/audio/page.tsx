"use client";

import React, { useEffect, useRef, useState } from "react";
import { CSSTransition } from "react-transition-group";
import AudioForm from "./AudioForm";
import MidiEditor from "./MidiEditor";
import ExportView from "./ExportView";

export default function Page() {
  const [exported, setExported] = useState(false);
  const [formComplete, setFormComplete] = useState(false);
  const [isEditingComplete, setIsEditingComplete] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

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
        in={formComplete && !exported}
        timeout={700}
        classNames="fade"
        onExited={() => setIsEditingComplete(true)}
        appear
        unmountOnExit
      >
        <MidiEditor ref={editorRef} onExport={() => setExported(true)} />
      </CSSTransition>
      <CSSTransition
        nodeRef={exportRef}
        in={isEditingComplete}
        timeout={700}
        classNames="fade"
        unmountOnExit
      >
        <ExportView ref={exportRef} />
      </CSSTransition>
    </div>
  );
}
