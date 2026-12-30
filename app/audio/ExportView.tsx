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
    if (!midi) {
      setScoreState({ status: "error" });
      return;
    }

    const controller = new AbortController();
    setScoreState({ status: "loading" });

    createMusicXml(
      midi,
      {
        title: songName.current,
        key: songKey.current,
        stems: stems.map((stem) => stem.name),
      },
      controller.signal,
    )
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
      downloadBlob(pdf, `${songName.current}.pdf`);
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
      {scoreState.status === "ready" ? (
        <SheetMusic
          musicXml={scoreState.musicXml}
          midi={finalMidiFile.current!}
        />
      ) : (
        <div className="flex h-[400px] w-full max-w-[800px] items-center justify-center overflow-hidden rounded-2xl bg-accent p-8 text-center shadow-lg dark:shadow-stone-950 xl:h-[565.6px]">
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
        className="flex w-full flex-col justify-between max-xl:ml-0 max-xl:mt-8 xl:h-[565.6px] xl:max-w-[300px]"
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
              <ol>
                {scoreState.status === "ready" && (
                  <>
                    <span className="mb-2 flex items-center justify-between space-x-4">
                      <li>Sheet Music PDF</li>
                      <button
                        type="button"
                        aria-label="Download Sheet Music PDF"
                        disabled={isPdfCreating}
                        onClick={handleDownloadPdf}
                        className="disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Download className="cursor-pointer stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800" />
                      </button>
                    </span>
                    <span className="mb-2 flex items-center justify-between space-x-4">
                      <li>MusicXML</li>
                      <button
                        type="button"
                        aria-label="Download MusicXML"
                        onClick={() =>
                          downloadBlob(
                            new Blob([scoreState.musicXml], {
                              type: "application/vnd.recordare.musicxml+xml",
                            }),
                            `${songName.current}.musicxml`,
                          )
                        }
                      >
                        <Download className="cursor-pointer stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800" />
                      </button>
                    </span>
                  </>
                )}
                <span className="mb-2 flex items-center justify-between space-x-4">
                  <li>Final Score Midi</li>
                  <Download
                    className="cursor-pointer stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800"
                    onClick={() =>
                      downloadBlob(
                        new Blob([finalMidiFile.current!], {
                          type: "audio/midi",
                        }),
                        `${songName.current}.mid`,
                      )
                    }
                  />
                </span>
                {audioForm.audio_link && (
                  <span className="mb-2 flex items-center justify-between space-x-4">
                    <li>Original Audio</li>
                    <Download
                      className="cursor-pointer stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800"
                      onClick={() =>
                        downloadBlob(
                          audioForm.audio_file!,
                          `${songName.current}.mp3`,
                        )
                      }
                    />
                  </span>
                )}
                <span className="mb-2 flex items-center justify-between space-x-4">
                  <li>Midi and Audio for Each Instrument</li>
                  <Download
                    className="cursor-pointer stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800"
                    onClick={() => zipAllParts(stems, songName.current)}
                  />
                </span>
                <br />
                <li className="italic text-card-foreground">
                  {songKey.current}, {audioForm.tempo} BPM
                </li>
              </ol>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="midi-files" className="rounded-3xl shadow-md">
            <AccordionTrigger className="font-heading w-full rounded-3xl border-2 border-border bg-accent px-6 data-[state=open]:rounded-b-none">
              Midi Files
            </AccordionTrigger>
            <AccordionContent className="rounded-b-3xl border-2 border-t-0 border-border bg-stone-200 px-6 dark:bg-popover">
              <ol>
                {stems.map(({ name, midi }) => {
                  if (midi.status !== "ready") return;
                  return (
                    <span
                      key={name}
                      className="mb-2 flex items-center justify-between space-x-4"
                    >
                      <li>{stemInfo(name).title}</li>
                      <Download
                        className="cursor-pointer stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800"
                        onClick={() => downloadBlob(midi.blob, `${name}.mid`)}
                      />
                    </span>
                  );
                })}
              </ol>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="audio-files" className="rounded-3xl shadow-md">
            <AccordionTrigger className="font-heading w-max rounded-3xl border-2 border-border bg-accent px-6 data-[state=open]:rounded-b-none xl:max-w-[300px]">
              Audio Files
            </AccordionTrigger>
            <AccordionContent className="rounded-b-3xl border-2 border-t-0 border-border bg-stone-200 px-6 dark:bg-popover">
              <ol>
                {stems.map(({ name, audioBlob }) => {
                  return (
                    <span
                      key={name}
                      className="mb-2 flex items-center justify-between space-x-4"
                    >
                      <li>{stemInfo(name).title}</li>
                      <Download
                        className="cursor-pointer stroke-pink-500 transition-colors hover:stroke-pink-700 dark:stroke-pink-600 dark:hover:stroke-pink-800"
                        onClick={() => downloadBlob(audioBlob, `${name}.mp3`)}
                      />
                    </span>
                  );
                })}
              </ol>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem
            value="back"
            // 페이지를 새로 불러와 메모리에 있는 스템과 MIDI를 비운다
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            onClick={() => (window.location.href = "/audio")}
            className="button-primary flex h-min w-full cursor-pointer items-center justify-center gap-2 rounded-3xl px-6 py-2 text-base shadow-md transition-colors xl:max-w-[300px]"
          >
            Convert Again <Undo className="size-4" />
          </AccordionItem>
        </div>
      </Accordion>
    </div>
  );
});

ExportView.displayName = "ExportView";

export default ExportView;
