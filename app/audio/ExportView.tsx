"use client";
import { forwardRef, useEffect, useState } from "react";
import { useTranscription } from "./AudioProvider";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { stemInfo } from "@/lib/stems";
import { downloadBlob } from "@/utils/downloadBlob";
import { Download, Undo } from "lucide-react";
import { zipAllParts } from "@/utils/zipAll";
import { createMusicXml, createPdf } from "@/lib/score/engraver";
import SheetMusic from "@/components/SheetMusic";
import { useToast } from "@/hooks/use-toast";

type ScoreState =
  | { status: "loading" }
  | { status: "ready"; musicXml: string }
  | { status: "error" };

const ExportView = forwardRef<HTMLDivElement>((_props, ref) => {
  const { stems, audioForm, songName, songKey, finalMidiFile } =
    useTranscription();
  const { toast } = useToast();
  const [scoreState, setScoreState] = useState<ScoreState>({
    status: "loading",
  });
  const [isPdfCreating, setIsPdfCreating] = useState(false);

  useEffect(() => {
    const midi = finalMidiFile.current;
    const controller = new AbortController();
    const musicXml = midi
      ? createMusicXml(
          midi,
          {
            title: songName,
            key: songKey.current,
            stems: stems.map((stem) => stem.name),
          },
          controller.signal,
        )
      : Promise.reject(new Error("There is no merged midi"));

    musicXml
      .then((musicXml) => {
        if (!controller.signal.aborted)
          setScoreState({ status: "ready", musicXml });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Failed to create sheet music:", error);
        setScoreState({ status: "error" });
      });

    return () => controller.abort();
  }, [finalMidiFile, songKey, songName, stems]);

  const handleDownloadPdf = async () => {
    if (scoreState.status !== "ready" || isPdfCreating) return;
    setIsPdfCreating(true);
    try {
      const pdf = await createPdf(scoreState.musicXml);
      downloadBlob(pdf, `${songName}.pdf`);
    } catch (error) {
      console.error("Failed to create PDF:", error);
      toast({
        variant: "destructive",
        title: "Whoops! Error Creating PDF",
        description: "Failed to create the PDF.",
      });
    } finally {
      setIsPdfCreating(false);
    }
  };

  return (
    <div
      ref={ref}
      className="flex w-full flex-col items-start justify-center max-xl:max-w-[800px] xl:flex-row xl:space-x-12"
    >
      <h1 className="sr-only">Your sheet music</h1>
      {scoreState.status === "ready" ? (
        <SheetMusic
          musicXml={scoreState.musicXml}
          midi={finalMidiFile.current!}
        />
      ) : (
        <div className="flex h-[400px] w-full max-w-[800px] items-center justify-center overflow-hidden rounded-2xl bg-accent p-8 text-center shadow-lg xl:h-[565.6px] dark:shadow-stone-950">
          <p className="text-lg text-card-foreground">
            {scoreState.status === "loading"
              ? "Creating sheet music..."
              : "Sheet music viewer unavailable. You can still download your files."}
          </p>
        </div>
      )}
      <Accordion
        type="single"
        orientation="horizontal"
        className="flex w-full flex-col justify-between max-xl:mt-8 max-xl:ml-0 xl:h-[565.6px] xl:max-w-[300px]"
        collapsible
      >
        <div
          className={`flex flex-col justify-normal space-y-4 xl:justify-between`}
        >
          <AccordionItem value="export" className="rounded-3xl shadow-md">
            <AccordionTrigger className="font-heading w-max rounded-3xl border-2 border-border bg-accent px-6 data-[state=open]:rounded-b-none xl:max-w-[300px]">
              Export
            </AccordionTrigger>
            <AccordionContent className="rounded-b-3xl border-2 border-t-0 border-border bg-stone-200 px-6 dark:bg-popover">
              <ul>
                {scoreState.status === "ready" && (
                  <>
                    <DownloadItem
                      label="Sheet Music PDF"
                      disabled={isPdfCreating}
                      onDownload={handleDownloadPdf}
                    />
                    <DownloadItem
                      label="MusicXML"
                      onDownload={() =>
                        downloadBlob(
                          new Blob([scoreState.musicXml], {
                            type: "application/vnd.recordare.musicxml+xml",
                          }),
                          `${songName}.musicxml`,
                        )
                      }
                    />
                  </>
                )}
                <DownloadItem
                  label="Final Score Midi"
                  onDownload={() =>
                    downloadBlob(
                      new Blob([finalMidiFile.current!], {
                        type: "audio/midi",
                      }),
                      `${songName}.mid`,
                    )
                  }
                />
                {audioForm.audio_link && (
                  <DownloadItem
                    label="Original Audio"
                    onDownload={() =>
                      downloadBlob(audioForm.audio_file!, `${songName}.mp3`)
                    }
                  />
                )}
                <DownloadItem
                  label="Midi and Audio for Each Instrument"
                  onDownload={() => zipAllParts(stems, songName)}
                />
              </ul>
              <br />
              <p className="font-sans text-card-foreground italic">
                {songKey.current}, {audioForm.tempo} BPM
              </p>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="midi-files" className="rounded-3xl shadow-md">
            <AccordionTrigger className="font-heading w-full rounded-3xl border-2 border-border bg-accent px-6 data-[state=open]:rounded-b-none">
              Midi Files
            </AccordionTrigger>
            <AccordionContent className="rounded-b-3xl border-2 border-t-0 border-border bg-stone-200 px-6 dark:bg-popover">
              <ul>
                {stems.map(
                  ({ name, midi }) =>
                    midi.status === "ready" && (
                      <DownloadItem
                        key={name}
                        label={stemInfo(name).title}
                        kind="Midi"
                        onDownload={() =>
                          downloadBlob(midi.blob, `${name}.mid`)
                        }
                      />
                    ),
                )}
              </ul>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="audio-files" className="rounded-3xl shadow-md">
            <AccordionTrigger className="font-heading w-max rounded-3xl border-2 border-border bg-accent px-6 data-[state=open]:rounded-b-none xl:max-w-[300px]">
              Audio Files
            </AccordionTrigger>
            <AccordionContent className="rounded-b-3xl border-2 border-t-0 border-border bg-stone-200 px-6 dark:bg-popover">
              <ul>
                {stems.map(({ name, audioBlob }) => (
                  <DownloadItem
                    key={name}
                    label={stemInfo(name).title}
                    kind="Audio"
                    onDownload={() => downloadBlob(audioBlob, `${name}.mp3`)}
                  />
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
          <button
            type="button"
            // 페이지를 새로 불러와 메모리에 있는 스템과 MIDI를 비운다
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            onClick={() => (window.location.href = "/audio")}
            className="button-primary flex h-min w-full cursor-pointer items-center justify-center gap-2 rounded-3xl px-6 py-2 font-sans text-base shadow-md transition-colors xl:max-w-[300px]"
          >
            Convert Again <Undo className="size-4" />
          </button>
        </div>
      </Accordion>
    </div>
  );
});

ExportView.displayName = "ExportView";

export default ExportView;

interface DownloadItemProps {
  label: string;
  /** 같은 스템 이름이 두 목록에 있어 버튼 이름에 덧붙인다. */
  kind?: "Midi" | "Audio";
  disabled?: boolean;
  onDownload: () => void;
}

function DownloadItem({
  label,
  kind,
  disabled,
  onDownload,
}: DownloadItemProps) {
  return (
    <li className="mb-2 flex items-center justify-between space-x-4">
      <span>{label}</span>
      <button
        type="button"
        aria-label={`Download ${label}${kind ? ` ${kind}` : ""}`}
        disabled={disabled}
        onClick={onDownload}
        className="disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Download className="stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800" />
      </button>
    </li>
  );
}
