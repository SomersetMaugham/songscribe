"use client";
import { forwardRef } from "react";
import { useTranscription } from "@/app/audio/AudioProvider";
import type { Options, Step } from "@/app/audio/audioFlow";
import AudioPart1 from "@/app/audio/AudioPart1";
import AudioPart2 from "@/app/audio/AudioPart2";
import AudioPart3 from "@/app/audio/AudioPart3";
import { describeError } from "@/app/audio/describeError";
import { useToast } from "@/hooks/use-toast";
import Loading from "@/components/Loading";
import SavedWorkCard from "@/components/SavedWorkCard";

interface Props {
  /** 사라지는 동안에는 지금 단계가 아니라 이전 단계를 그려야 해서 밖에서 받는다. */
  step: Exclude<Step, "editing" | "exported">;
}

const AudioForm = forwardRef<HTMLDivElement, Props>(({ step }, ref) => {
  const { transcribe, savedWork, restoreWork, discardWork } =
    useTranscription();
  const { toast } = useToast();

  async function handleSubmit(options: Options) {
    try {
      await transcribe(options);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Uh oh! Error Isolating Audio!",
        description: describeError(error),
      });
    }
  }

  return (
    <div className="mb-20 flex h-max">
      <div
        ref={ref}
        className={`flex flex-col items-center justify-center ${step === "upload" ? "space-y-16" : "space-y-4"}`}
      >
        {step === "upload" && (
          <>
            <h1 className="w-[15ch] text-center text-3xl font-bold md:w-auto md:text-4xl">
              Upload the song you want to transcribe
            </h1>
            {savedWork && (
              <SavedWorkCard
                work={savedWork}
                onContinue={restoreWork}
                onDiscard={() => {
                  discardWork();
                  // 누른 버튼이 사라지므로 다음에 할 일로 초점을 옮긴다
                  document.getElementById("song-link")?.focus();
                }}
              />
            )}
            <AudioPart1 />
          </>
        )}
        {step === "mode" && (
          <>
            <h1 className="text-center text-3xl font-bold md:text-4xl">
              Choose Isolation Mode
            </h1>
            <AudioPart2 />
          </>
        )}
        {step === "options" && (
          <>
            <h1 className="text-center text-3xl font-bold lg:text-4xl">
              Customize Optional Parameters
            </h1>
            <AudioPart3 onSubmit={handleSubmit} />
          </>
        )}
        {step === "separating" && <Loading />}
      </div>
    </div>
  );
});

AudioForm.displayName = "AudioForm";

export default AudioForm;
