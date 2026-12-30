"use client";

import React, { useEffect, useRef } from "react";
import { CSSTransition, SwitchTransition } from "react-transition-group";
import { useTranscription } from "./AudioProvider";
import AudioForm from "./AudioForm";
import MidiEditor from "./MidiEditor";
import ExportView from "./ExportView";

export default function Page() {
  const { step } = useTranscription();
  const screenRef = useRef<HTMLDivElement>(null);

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

  const renderScreen = () => {
    switch (step) {
      case "editing":
        return <MidiEditor ref={screenRef} />;
      case "exported":
        return <ExportView ref={screenRef} />;
      default:
        return <AudioForm ref={screenRef} step={step} />;
    }
  };

  return (
    <div
      className="flex w-full max-w-[1200px] flex-col items-center justify-around px-8 pb-5 sm:px-20 xl:px-0"
      id="resize container"
    >
      {/* 이전 화면이 다 사라진 뒤에 새 화면이 나타난다. 둘이 함께 있지 않아 ref는 하나면 된다 */}
      <SwitchTransition mode="out-in">
        <CSSTransition
          key={step}
          nodeRef={screenRef}
          timeout={700}
          classNames="fade"
        >
          {renderScreen()}
        </CSSTransition>
      </SwitchTransition>
    </div>
  );
}
