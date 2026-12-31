"use client";

import {
  FormEventHandler,
  forwardRef,
  MouseEventHandler,
  useRef,
  useState,
} from "react";
import { useTranscription } from "./AudioProvider";
import { useToast } from "@/hooks/use-toast";
import { MidiState, stemInfo } from "@/lib/stems";
import { ApiError } from "@/lib/api/errors";
import { steadyBeats } from "@/lib/score/beatGrid";
import mergeMidi from "@/utils/mergeMidi";
import { MidiAdjustments as Adjustments } from "@/lib/types";
import { ArrowLeft, ArrowRight } from "lucide-react";
import AudioMidiVisualizer from "@/components/AudioMidiVisualizer";
import MidiAdjustments from "@/components/MidiAdjustments";
import AudioMixer from "@/components/AudioMixer";
import StemProgress from "@/components/StemProgress";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import sliderFrequencyScaling from "@/utils/sliderFrequencyScaling";

const MidiEditor = forwardRef(
  (_props, ref: React.ForwardedRef<HTMLDivElement>) => {
    const {
      stems,
      regenerate,
      finishEditing,
      audioForm,
      songName,
      finalMidiFile,
      songKey,
    } = useTranscription();
    const [selectedMidi, setSelectedMidi] = useState<number>(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pageUpdate, setPageUpdate] = useState(false);
    const [midiOpen, setMidiOpen] = useState(false);
    const { toast } = useToast();

    const midiAdjustments = useRef<HTMLButtonElement>(null);
    const audioControls = useRef<HTMLButtonElement>(null);
    const forwardButton = useRef<HTMLButtonElement>(null);

    const [midiVolume, setMidiVolume] = useState(50);
    const [midiPan, setMidiPan] = useState(0);
    const midiControls = {
      volume: midiVolume,
      setVolume: setMidiVolume,
      pan: midiPan,
      setPan: setMidiPan,
    };

    const [audioVolume, setAudioVolume] = useState(50);
    const [audioPan, setAudioPan] = useState(0);
    const originalAudioControls = {
      volume: audioVolume,
      setVolume: setAudioVolume,
      pan: audioPan,
      setPan: setAudioPan,
    };

    const stem = stems[selectedMidi];
    const isDrums = stem.name === "drums";
    const isLastKey = selectedMidi === stems.length - 1;
    const isFirstKey = selectedMidi === 0;
    const isMidiComplete = stems.every(({ midi }) => midi.status === "ready");

    const selectStem = (index: number) => {
      setSelectedMidi(index);
      setPageUpdate(!pageUpdate);
    };

    const handleOpen: MouseEventHandler<HTMLButtonElement> = () => {
      setTimeout(() => {
        if (!midiAdjustments.current || !audioControls.current) return;
        if (midiAdjustments.current.dataset.state === "open") setMidiOpen(true);
        else setMidiOpen(false);
      }, 50);
    };

    const handleRegenerateMidi: FormEventHandler<HTMLFormElement> = (e) => {
      e.preventDefault();

      const formData = new FormData(e.currentTarget);
      const adjustments: Adjustments = {
        onset_threshold: formData.get("note_segmentation") as string,
        frame_threshold: formData.get("confidence_threshold") as string,
        minimum_note_length: formData.get("minimum_note_length") as string,
      };
      // Conditionally Append Maximum Frequency
      const frequencies = sliderFrequencyScaling();
      const maxIndex = parseInt(formData.get("maximum_frequency") as string);
      const maxFreq = frequencies[maxIndex];
      if (maxFreq < 13000) {
        adjustments.maximum_frequency = maxFreq.toString();
      }

      // Conditionally Append Minimum Frequency
      const minIndex = parseInt(formData.get("minimum_frequency") as string);
      const minFreq = frequencies[minIndex];
      if (minFreq > 0) {
        adjustments.minimum_frequency = minFreq.toString();
      }

      regenerate(stem, adjustments);
    };

    const startMerge = async () => {
      setIsSubmitting(true);
      try {
        const midiFiles = await Promise.all(
          stems.map(({ name, midi }) => {
            if (midi.status !== "ready") throw new Error(`${name} has no midi`);
            return midi.blob.arrayBuffer();
          }),
        );
        const { combinedMidiBuffer, key } = await mergeMidi(
          midiFiles,
          audioForm.beats ?? steadyBeats(audioForm.tempo!),
          stems.map(({ name }) => name),
          songName,
        );
        finalMidiFile.current = combinedMidiBuffer;
        songKey.current = key;
        finishEditing();
      } catch (error) {
        console.error("Failed to merge midi files:", error);
        showExportError("Failed to merge midi files.");
      }
      setIsSubmitting(false);
    };

    const showExportError = (description: string) =>
      toast({
        variant: "destructive",
        title: "Whoops! Error Creating Score",
        description,
      });

    return (
      <div ref={ref} className="w-full max-w-[800px] xl:max-w-[1148px]">
        {stems.length > 1 && (
          <StemProgress
            stems={stems}
            selected={selectedMidi}
            onSelect={selectStem}
          />
        )}
        <div className="flex w-full flex-col items-start justify-center xl:flex-row xl:space-x-12">
          <AudioMidiVisualizer
            name={stemInfo(stem.name).title}
            audioBlob={stem.audioBlob}
            midiFile={stem.midi.status === "ready" ? stem.midi.blob : null}
            onRetry={
              stem.midi.status === "failed" ? () => regenerate(stem) : undefined
            }
            message={describeMidi(stem.midi)}
            controls={[midiControls, originalAudioControls]}
            pageUpdate={pageUpdate}
          />
          <Accordion
            type="single"
            orientation="horizontal"
            className="flex w-full flex-col justify-between max-xl:mt-8 max-xl:ml-0 xl:h-[565.6px] xl:max-w-[300px]"
            collapsible
          >
            <div
              className={`flex flex-col space-y-4 xl:justify-between ${midiOpen ? "justify-between xl:h-[565.6px]" : "justify-normal"}`}
            >
              {!isDrums && (
                <AccordionItem
                  value="midi-adjustments"
                  className="rounded-3xl shadow-md"
                >
                  <AccordionTrigger
                    ref={midiAdjustments}
                    onClick={handleOpen}
                    className="font-heading w-full rounded-3xl border-2 border-border bg-accent px-6 data-[state=open]:rounded-b-none"
                  >
                    Midi Adjustments
                  </AccordionTrigger>
                  <AccordionContent className="rounded-b-3xl border-2 border-t-0 border-border bg-stone-200 px-6 dark:bg-popover">
                    <MidiAdjustments handleSubmit={handleRegenerateMidi} />
                  </AccordionContent>
                </AccordionItem>
              )}
              <AccordionItem
                value="audio-controls"
                className="rounded-3xl shadow-md"
              >
                <AccordionTrigger
                  ref={audioControls}
                  onClick={handleOpen}
                  className="font-heading w-max rounded-3xl border-2 border-border bg-accent px-6 data-[state=open]:rounded-b-none xl:max-w-[300px]"
                >
                  Audio Controls
                </AccordionTrigger>
                <AccordionContent className="flex h-72 flex-row items-center justify-around gap-4 rounded-b-3xl border-2 border-t-0 border-border bg-card px-6 dark:bg-popover">
                  <AudioMixer name="Midi" controls={midiControls} />
                  <AudioMixer
                    name="Original"
                    controls={originalAudioControls}
                  />
                </AccordionContent>
              </AccordionItem>
            </div>
            {!midiOpen && (
              <div className="flex flex-row max-xl:mt-4 max-xl:items-center max-xl:justify-center max-xl:space-x-8 xl:flex-col xl:space-y-4">
                {!isFirstKey && (
                  <button
                    type="button"
                    onClick={() => {
                      selectStem(selectedMidi - 1);
                      // 첫 스템에서는 이 버튼이 사라지므로 옆의 Next(Export)로 간다
                      if (selectedMidi === 1) forwardButton.current?.focus();
                    }}
                    className="button-secondary flex h-min w-full cursor-pointer items-center justify-center gap-2 rounded-3xl border-2 border-border px-6 py-2 font-sans text-base shadow-md transition-colors xl:max-w-[300px]"
                  >
                    Back <ArrowLeft className="size-4" />
                  </button>
                )}
                {!isLastKey ? (
                  <button
                    ref={forwardButton}
                    type="button"
                    onClick={() => selectStem(selectedMidi + 1)}
                    className="button-primary flex h-min w-full cursor-pointer items-center justify-center gap-2 rounded-3xl px-6 py-2 font-sans text-base shadow-md transition-colors xl:max-w-[300px]"
                  >
                    Next <ArrowRight className="size-4" />
                  </button>
                ) : (
                  <button
                    ref={forwardButton}
                    type="button"
                    aria-disabled={!isMidiComplete}
                    onClick={() => {
                      if (!isMidiComplete || isSubmitting) return;
                      setPageUpdate(!pageUpdate);
                      startMerge();
                    }}
                    className={`flex w-full items-center justify-center gap-2 rounded-3xl px-6 py-2 font-sans text-base shadow-md transition-colors xl:max-w-[300px] ${isMidiComplete ? "button-action cursor-pointer" : "button-action-disabled cursor-default"}`}
                  >
                    {!isSubmitting ? "Export" : "Exporting..."}
                  </button>
                )}
              </div>
            )}
          </Accordion>
        </div>
      </div>
    );
  },
);

MidiEditor.displayName = "MidiEditor";

export default MidiEditor;

function describeMidi(midi: MidiState): string {
  switch (midi.status) {
    case "pending":
      return "Waiting to be converted...";
    case "failed":
      return midi.error instanceof ApiError && midi.error.unreachable
        ? "Failed to generate Midi. Make sure the backend server is running."
        : "Failed to generate Midi.";
    default:
      return "Generating Midi...";
  }
}
