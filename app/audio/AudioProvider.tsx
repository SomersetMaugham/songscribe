"use client";
import {
  convertToMidi,
  downloadYouTubeAudio,
  separate,
} from "@/lib/api/backend";
import { createConversionQueue } from "@/lib/conversionQueue";
import type { MidiState, Stem, StemName } from "@/lib/stems";
import type {
  AudioFormData,
  MidiAdjustments,
  SeparationMode,
} from "@/lib/types";
import getTempo from "@/utils/getTempo";
import React, {
  createContext,
  MutableRefObject,
  ReactNode,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  flowReducer,
  initialFlow,
  Options,
  Song,
  Step,
} from "@/app/audio/audioFlow";

interface Transcription {
  step: Step;
  audioForm: AudioFormData;
  chooseSong: (song: Song) => void;
  chooseMode: (mode: SeparationMode) => void;
  /**
   * 음원을 스템으로 나누고 MIDI 변환을 시작한다.
   * 실패하면 처음 단계로 돌아가고 오류를 던진다.
   */
  transcribe: (options: Options) => Promise<void>;
  finishEditing: () => void;
  stems: Stem[];
  /** 스템 하나를 다시 변환한다. 실패한 변환의 재시도에도 쓴다. */
  regenerate: (stem: Stem, adjustments?: MidiAdjustments) => void;
  /** 확장자를 뺀 음원 파일 이름. 내려받는 파일의 이름이 된다. */
  songName: string;
  songKey: MutableRefObject<string>;
  finalMidiFile: MutableRefObject<ArrayBuffer | null>;
}

const TranscriptionContext = createContext<Transcription | null>(null);

export function useTranscription(): Transcription {
  const value = useContext(TranscriptionContext);
  if (!value) throw new Error("useTranscription needs an AudioProvider");
  return value;
}

export const AudioProvider = ({ children }: { children: ReactNode }) => {
  const [{ step, form: audioForm }, dispatch] = useReducer(
    flowReducer,
    initialFlow,
  );
  const [stems, setStems] = useState<Stem[]>([]);
  const queue = useRef<ReturnType<typeof createConversionQueue> | null>(null);
  const songName = audioForm.audio_file?.name.split(".")[0] ?? "";
  const songKey = useRef("");
  const finalMidiFile = useRef<ArrayBuffer | null>(null);

  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      queue.current?.close();
    };
  }, []);

  const setMidi = (name: StemName, midi: MidiState) =>
    setStems((prev) =>
      prev.map((stem) => (stem.name === name ? { ...stem, midi } : stem)),
    );

  const startConversion = (separated: Stem[], tempo: number) => {
    queue.current?.close();
    queue.current = createConversionQueue({
      convert: (stem, adjustments) => convertToMidi(stem, tempo, adjustments),
      onChange: setMidi,
    });
    setStems(separated);
    queue.current.addAll(separated);
  };

  const transcribe = async (options: Options) => {
    if (step !== "options") return;
    dispatch({ type: "optionsSubmitted", options });
    try {
      const file =
        audioForm.audio_file ??
        (await downloadYouTubeAudio(audioForm.audio_link!));
      const tempo = options.tempo || (await getTempo(file));
      const separated = await separate({
        file,
        mode: audioForm.separation_mode!,
        tempo,
        startTime: options.start_time,
        endTime: options.end_time,
      });
      // 기다리는 사이에 화면을 떠났으면 결과를 쓸 곳이 없다
      if (!isMounted.current) return;
      startConversion(separated, tempo);
      dispatch({ type: "separated", file, tempo });
    } catch (error) {
      if (!isMounted.current) return;
      dispatch({ type: "separationFailed" });
      throw error;
    }
  };

  const regenerate = (stem: Stem, adjustments?: MidiAdjustments) =>
    queue.current?.addFirst(stem, adjustments);

  return (
    <TranscriptionContext.Provider
      value={{
        step,
        audioForm,
        chooseSong: (song) => dispatch({ type: "songChosen", song }),
        chooseMode: (mode) => dispatch({ type: "modeChosen", mode }),
        transcribe,
        finishEditing: () => dispatch({ type: "exported" }),
        stems,
        regenerate,
        songName,
        songKey,
        finalMidiFile,
      }}
    >
      {children}
    </TranscriptionContext.Provider>
  );
};
