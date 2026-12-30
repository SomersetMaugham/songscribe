import Bass from "@/components/Bass";
import { AudioLines, Drum, Guitar, MicVocal, Piano } from "lucide-react";
import type { SeparationMode } from "@/lib/types";
import { forwardRef } from "react";

const iconMap = {
  AudioLines,
  MicVocal,
  Bass,
  Drum,
  Guitar,
  Piano,
};

const iconClassName = "w-10 h-10 stroke-stone-500 dark:stroke-stone-400";

const modeData: Record<
  SeparationMode,
  { title: string; iconNames: (keyof typeof iconMap)[] }
> = {
  Solo: {
    title: "Solo",
    iconNames: ["AudioLines"],
  },
  Duet: {
    title: "Duet",
    iconNames: ["MicVocal", "AudioLines"],
  },
  "Small Band": {
    title: "Small Band",
    iconNames: ["MicVocal", "Bass", "Drum", "AudioLines"],
  },
  "Full Band": {
    title: "Full Band",
    iconNames: ["MicVocal", "Guitar", "Bass", "Piano", "Drum"],
  },
};
const selectedClassName = "outline-green-400 dark:outline-green-600 ";
const figureClassName =
  "relative block w-full text-left rounded-2xl bg-accent p-6 pt-3 transition-all outline-solid outline-4 cursor-pointer box-border shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 ring-offset-background dark:shadow-stone-950 ";
const figcaptionClassName =
  "font-heading block pb-1 font-bold uppercase text-stone-600 dark:text-stone-400";
const iconContainerClassName =
  "flex w-full items-center justify-center space-x-4";

interface Props {
  index: number;
  mode: SeparationMode;
  selectedMode: SeparationMode | null;
  setSelectedMode: (mode: SeparationMode | null) => void;
  hoveredMode: SeparationMode | null;
  setHoveredMode: (mode: SeparationMode | null) => void;
}

const ModeSelector = forwardRef<HTMLDivElement, Props>(
  (
    { index, mode, selectedMode, setSelectedMode, hoveredMode, setHoveredMode },
    ref,
  ) => {
    const { title, iconNames } = modeData[mode];
    const isSelected = selectedMode === mode;
    const figureClass = isSelected
      ? `${figureClassName} ${selectedClassName}`
      : `${figureClassName} outline-transparent `;
    const opacity =
      hoveredMode !== null && hoveredMode !== mode ? "opacity-30" : "";

    return (
      <div
        onMouseEnter={() => {
          if (!selectedMode) {
            setHoveredMode(mode);
          }
        }}
        onMouseLeave={() => {
          if (!selectedMode) {
            setHoveredMode(null);
          }
        }}
        ref={ref}
        style={{ transitionDelay: `${index * 200}ms` }}
        className="w-full py-4 lg:w-3/4"
      >
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => {
            if (selectedMode === mode) {
              setSelectedMode(null);
            } else {
              setSelectedMode(mode);
              setHoveredMode(mode);
            }
          }}
          className={`${figureClass}${opacity}`}
        >
          <span className={figcaptionClassName}>{title}</span>
          <span aria-hidden className={iconContainerClassName}>
            {iconNames.map((iconName) => {
              const IconComponent = iconMap[iconName];
              return <IconComponent className={iconClassName} key={iconName} />;
            })}
          </span>
        </button>
      </div>
    );
  },
);

ModeSelector.displayName = "ModeSelector";

export default ModeSelector;
