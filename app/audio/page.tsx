"use client";

import React, { useEffect, useRef } from "react";
import { CSSTransition, SwitchTransition } from "react-transition-group";
import { useTranscription } from "./AudioProvider";
import AudioForm from "./AudioForm";
import MidiEditor from "./MidiEditor";
import ExportView from "./ExportView";

export default function Page() {
  const { step, isSaved } = useTranscription();
  const hasUnsavedWork = step !== "upload" && !isSaved;
  const screenRef = useRef<HTMLDivElement>(null);

  // Warn user before losing work that cannot be restored
  useEffect(() => {
    if (!hasUnsavedWork) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedWork]);

  // 누른 버튼이 화면과 함께 사라지면 초점을 잃는다. 새 화면의 제목(분리 중에는 진행 표시)에서 이어 가게 한다
  const focusHeading = () => {
    if (document.activeElement !== document.body) return;
    const screen = screenRef.current;
    const heading =
      screen?.querySelector("h1") ??
      screen?.querySelector<HTMLElement>("[role=status]");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };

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
          onEntering={focusHeading}
        >
          {renderScreen()}
        </CSSTransition>
      </SwitchTransition>
    </div>
  );
}
