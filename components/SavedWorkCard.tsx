import { Button } from "@/components/ui/button";
import type { SavedWork } from "@/lib/savedWork";

interface Props {
  work: SavedWork;
  onContinue: () => void;
  onDiscard: () => void;
}

/** 전에 하던 작업이 있으면 이어 할지 묻는다. */
export default function SavedWorkCard({ work, onContinue, onDiscard }: Props) {
  const { form, stems } = work;
  const ready = stems.filter(({ midi }) => midi.status === "ready").length;

  return (
    <section
      aria-labelledby="saved-work-title"
      className="flex w-full max-w-[500px] flex-col gap-4 rounded-2xl bg-accent p-6 shadow-lg lg:w-3/4 lg:px-8 dark:shadow-stone-950"
    >
      <div className="min-w-0">
        <h2 id="saved-work-title" className="font-heading font-semibold">
          Continue your last song?
        </h2>
        <p className="mt-1 truncate text-sm">{form.audio_file?.name}</p>
        <p className="text-sm text-card-foreground">
          {form.separation_mode}, {ready} of {stems.length} ready. Transcribing
          another song replaces it.
        </p>
      </div>
      <div className="flex gap-3">
        <Button
          type="button"
          size="sm"
          onClick={onContinue}
          className="button-primary flex-1 rounded-3xl font-semibold"
        >
          Continue
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onDiscard}
          className="button-secondary flex-1 rounded-3xl border-2 border-border font-semibold"
        >
          Delete
        </Button>
      </div>
    </section>
  );
}
