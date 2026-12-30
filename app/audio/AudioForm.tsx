"use client";
import { useEffect, useRef, useState } from "react";
import { CSSTransition } from "react-transition-group";
import { useTranscription } from "@/app/audio/AudioProvider";
import AudioPart1 from "@/app/audio/AudioPart1";
import AudioPart2 from "@/app/audio/AudioPart2";
import AudioPart3 from "@/app/audio/AudioPart3";
import getTempo from "@/utils/getTempo";
import { downloadYouTubeAudio, separate } from "@/lib/api/backend";
import { ApiError } from "@/lib/api/errors";
import { useToast } from "@/hooks/use-toast";
import Loading from "@/components/Loading";

export default function AudioForm({
  setFormComplete,
}: {
  setFormComplete: (value: boolean) => void;
}) {
  const { audioForm, setAudioForm, startConversion, songName } =
    useTranscription();
  const [isPart2Visible, setIsPart2Visible] = useState(false);
  const [isPart3Visible, setIsPart3Visible] = useState(false);
  const [isLoadingVisible, setisLoadingVisible] = useState(false);
  const [isLoadingFinished, setisLoadingFinished] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isPart1Complete =
    audioForm.audio_file != undefined ||
    audioForm.audio_link != undefined ||
    !isLoadingFinished;
  const { toast } = useToast();

  const part1Ref = useRef(null);
  const part2Ref = useRef(null);
  const part3Ref = useRef(null);
  const loadingRef = useRef(null);

  useEffect(() => {
    if (audioForm.separation_mode) setIsPart2Visible(false);
  }, [audioForm]);

  useEffect(() => {
    if (!isSubmitting) return;
    if (isSubmitting) setIsPart3Visible(false);

    async function submitForm() {
      try {
        const file =
          audioForm.audio_file ??
          (await downloadYouTubeAudio(audioForm.audio_link!));
        const tempo = audioForm.tempo || (await getTempo(file));
        setAudioForm((prev) => ({ ...prev, audio_file: file, tempo }));
        songName.current = file.name.split(".")[0];

        const stems = await separate({
          file,
          mode: audioForm.separation_mode!,
          tempo,
          startTime: audioForm.start_time,
          endTime: audioForm.end_time,
        });
        startConversion(stems, tempo);
      } catch (error) {
        setAudioForm({});
        toast({
          variant: "destructive",
          title: "Uh oh! Error Isolating Audio!",
          description: describeError(error, Boolean(audioForm.audio_link)),
        });
      } finally {
        setIsSubmitting(false);
        setisLoadingVisible(false);
      }
    }
    submitForm();
  }, [isSubmitting]);

  return (
    <div className="mb-20 flex h-max">
      <CSSTransition
        nodeRef={part1Ref}
        in={!isPart1Complete}
        timeout={700}
        classNames="fade"
        unmountOnExit
        onExited={() => setIsPart2Visible(true)}
      >
        <div
          ref={part1Ref}
          className="flex flex-col items-center justify-center space-y-16"
        >
          <h1 className="w-[15ch] text-center text-3xl font-bold md:w-auto md:text-4xl">
            Upload the song you want to transcribe
          </h1>
          <AudioPart1 />
        </div>
      </CSSTransition>

      <CSSTransition
        nodeRef={part2Ref}
        in={isPart2Visible}
        timeout={700}
        classNames="fade"
        onExited={() => setIsPart3Visible(true)}
        unmountOnExit
      >
        <div
          ref={part2Ref}
          className="flex flex-col items-center justify-center space-y-4"
        >
          <h1 className="text-center text-3xl font-bold md:text-4xl">
            Choose Isolation Mode
          </h1>
          <AudioPart2 />
        </div>
      </CSSTransition>

      <CSSTransition
        nodeRef={part3Ref}
        in={isPart3Visible}
        timeout={700}
        classNames="fade"
        onExited={() => {
          setisLoadingVisible(true);
          setisLoadingFinished(false);
          setIsSubmitting(true);
        }}
        unmountOnExit
      >
        <div
          ref={part3Ref}
          className="flex flex-col items-center justify-center space-y-4"
        >
          <h1 className="text-center text-3xl font-bold lg:text-4xl">
            Customize Optional Parameters
          </h1>
          <AudioPart3 setIsPart3Visible={setIsPart3Visible} />
        </div>
      </CSSTransition>

      <CSSTransition
        nodeRef={loadingRef}
        in={isLoadingVisible}
        timeout={700}
        classNames="fade"
        onExited={() => {
          if (
            audioForm.audio_file != undefined ||
            audioForm.audio_link != undefined
          ) {
            setFormComplete(true);
          }
          setisLoadingFinished(true);
        }}
        unmountOnExit
      >
        <div
          ref={loadingRef}
          className="flex flex-col items-center justify-center space-y-4"
        >
          <Loading />
        </div>
      </CSSTransition>
    </div>
  );
}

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
