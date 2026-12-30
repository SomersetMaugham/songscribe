"use client";
import { forwardRef } from "react";
import { useTranscription } from "@/app/audio/AudioProvider";
import type { Options, Step } from "@/app/audio/audioFlow";
import AudioPart1 from "@/app/audio/AudioPart1";
import AudioPart2 from "@/app/audio/AudioPart2";
import AudioPart3 from "@/app/audio/AudioPart3";
import { ApiError } from "@/lib/api/errors";
import { useToast } from "@/hooks/use-toast";
import Loading from "@/components/Loading";
import SavedWorkCard from "@/components/SavedWorkCard";

interface Props {
  /** 사라지는 동안에는 지금 단계가 아니라 이전 단계를 그려야 해서 밖에서 받는다. */
  step: Exclude<Step, "editing" | "exported">;
}

const AudioForm = forwardRef<HTMLDivElement, Props>(({ step }, ref) => {
  const { audioForm, transcribe, savedWork, restoreWork, discardWork } =
    useTranscription();
  const { toast } = useToast();

  async function handleSubmit(options: Options) {
    try {
      await transcribe(options);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Uh oh! Error Isolating Audio!",
        description: describeError(error, Boolean(audioForm.audio_link)),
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

function describeError(error: unknown, fromYouTube: boolean): string {
  if (!(error instanceof ApiError)) return "Failed to isolate audio.";
  if (error.unreachable) return "Make sure the backend server is running.";
  // 백엔드는 YouTube의 봇 확인에 막힌 것도 400으로 답한다
  if (fromYouTube && error.message.includes("bot"))
    return "Unable to access YouTube. Please upload your song as a file instead. Sorry :(";

  switch (error.status) {
    case 400:
      return fromYouTube
        ? "Bad Request. Make sure the song is no longer than 6 minutes."
        : "Invalid Form Data.";
    case 401:
      return "Forbidden. Please try again later.";
    case 404:
      return "Endpoint not Found.";
    case 422:
      return "Invalid Form Syntax.";
    case 500:
      return "Internal Server Error.";
    default:
      return "Failed to isolate audio.";
  }
}
