import React, { useState } from "react";
import { CSSTransition, TransitionGroup } from "react-transition-group";
import { useTranscription } from "@/app/audio/AudioProvider";
import type { SeparationMode } from "@/lib/types";
import ModeSelector from "@/components/ModeSelector";
import { Button } from "@/components/ui/button";

const modes: SeparationMode[] = ["Solo", "Duet", "Small Band", "Full Band"];

export default function AudioPart2() {
  const { chooseMode } = useTranscription();
  const [hoveredMode, setHoveredMode] = useState<SeparationMode | null>(null);
  const [selectedMode, setSelectedMode] = useState<SeparationMode | null>(null);

  const [modeRefs] = useState(() =>
    modes.map(() => React.createRef<HTMLDivElement>()),
  );

  function handleModeSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (selectedMode) chooseMode(selectedMode);
  }

  return (
    <form
      onSubmit={handleModeSubmit}
      className="flex w-full flex-col items-center justify-center"
    >
      <div role="group" aria-label="Isolation mode" className="contents">
        <TransitionGroup component={null} appear>
          {modes.map((mode, index) => (
            <CSSTransition
              nodeRef={modeRefs[index]}
              in={selectedMode != null}
              key={mode}
              timeout={700 + index * 200}
              classNames="fade"
            >
              <ModeSelector
                ref={modeRefs[index]}
                index={index}
                mode={mode}
                selectedMode={selectedMode}
                setSelectedMode={setSelectedMode}
                hoveredMode={hoveredMode}
                setHoveredMode={setHoveredMode}
              />
            </CSSTransition>
          ))}
        </TransitionGroup>
      </div>
      <Button
        type="submit"
        className={`mt-4 w-full rounded-full bg-accent text-base font-semibold text-foreground shadow-lg hover:bg-accent max-lg:text-lg sm:max-lg:py-6 lg:w-3/4 dark:shadow-stone-950 ${selectedMode ? "transition-visible" : "transition-invisible"}`}
      >
        Next
      </Button>
    </form>
  );
}
