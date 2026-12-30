import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  LoaderCircle,
} from "lucide-react";
import { MidiState, Stem, stemInfo } from "@/lib/stems";
import { cn } from "@/lib/utils";

const statuses: Record<
  MidiState["status"],
  { label: string; Icon: typeof CircleCheck; className: string }
> = {
  pending: {
    label: "waiting",
    Icon: CircleDashed,
    className: "stroke-stone-400 dark:stroke-stone-500",
  },
  converting: {
    label: "converting",
    Icon: LoaderCircle,
    className:
      "animate-spin stroke-yellow-600 motion-reduce:animate-none dark:stroke-yellow-500",
  },
  ready: {
    label: "ready",
    Icon: CircleCheck,
    className: "stroke-green-600 dark:stroke-green-500",
  },
  failed: {
    label: "failed",
    Icon: CircleAlert,
    className: "stroke-red-600 dark:stroke-red-500",
  },
};

interface Props {
  stems: Stem[];
  selected: number;
  onSelect: (index: number) => void;
}

/** 스템마다 MIDI 변환이 어디까지 됐는지 보여 준다. 누르면 그 스템으로 간다. */
export default function StemProgress({ stems, selected, onSelect }: Props) {
  const count = (status: MidiState["status"]) =>
    stems.filter(({ midi }) => midi.status === status).length;
  const failed = count("failed");

  return (
    <div className="mb-6 flex w-full flex-wrap items-center gap-2">
      {stems.map(({ name, midi }, index) => {
        const { label, Icon, className } = statuses[midi.status];
        return (
          <button
            key={name}
            type="button"
            aria-label={`${stemInfo(name).title}, ${label}`}
            aria-current={index === selected}
            onClick={() => onSelect(index)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border-2 bg-accent px-3 py-1 text-sm font-semibold shadow-sm transition-colors",
              index === selected ? "border-yellow-500" : "border-border",
            )}
          >
            <Icon aria-hidden className={cn("size-4", className)} />
            {stemInfo(name).title}
          </button>
        );
      })}
      <p role="status" className="ml-1 text-sm text-card-foreground">
        {count("ready")} of {stems.length} ready
        {failed > 0 && `, ${failed} failed`}
      </p>
    </div>
  );
}
