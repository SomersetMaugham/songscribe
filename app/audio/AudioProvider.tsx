"use client";
import { convertToMidi } from "@/lib/api/backend";
import { createConversionQueue } from "@/lib/conversionQueue";
import type { MidiState, Stem, StemName } from "@/lib/stems";
import { AudioFormData, MidiAdjustments } from "@/lib/types";
import React, {
  createContext,
  MutableRefObject,
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

interface Transcription {
  audioForm: AudioFormData;
  setAudioForm: React.Dispatch<React.SetStateAction<AudioFormData>>;
  stems: Stem[];
  /** 분리한 스템을 받아 차례로 MIDI 변환을 시작한다. */
  startConversion: (stems: Stem[], tempo: number) => void;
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
  const [audioForm, setAudioForm] = useState<AudioFormData>({});
  const [stems, setStems] = useState<Stem[]>([]);
  const queue = useRef<ReturnType<typeof createConversionQueue> | null>(null);
  const songName = audioForm.audio_file?.name.split(".")[0] ?? "";
  const songKey = useRef("");
  const finalMidiFile = useRef<ArrayBuffer | null>(null);

  useEffect(() => () => queue.current?.close(), []);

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

  const regenerate = (stem: Stem, adjustments?: MidiAdjustments) =>
    queue.current?.addFirst(stem, adjustments);

  return (
    <TranscriptionContext.Provider
      value={{
        audioForm,
        setAudioForm,
        stems,
        startConversion,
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
