"use client";
import {
  convertToMidi,
  downloadYouTubeAudio,
  findBeats,
  separate,
} from "@/lib/api/backend";
import { createConversionQueue } from "@/lib/conversionQueue";
import {
  deleteWork,
  loadWork,
  saveMidi,
  saveWork,
  SavedMidi,
  SavedWork,
} from "@/lib/savedWork";
import { averageTempo } from "@/lib/score/beatGrid";
import type { MidiState, Stem, StemName } from "@/lib/stems";
import type {
  AudioFormData,
  MidiAdjustments,
  SeparationMode,
} from "@/lib/types";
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
  /** 전에 하던 작업. 없거나 읽지 못하면 null이다. */
  savedWork: SavedWork | null;
  /** 지금 작업이 브라우저에 저장되어 있어 화면을 떠나도 되는지. */
  isSaved: boolean;
  restoreWork: () => void;
  discardWork: () => void;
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
  const [savedWork, setSavedWork] = useState<SavedWork | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const workId = useRef("");
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  const queue = useRef<ReturnType<typeof createConversionQueue> | null>(null);
  const songName = audioForm.audio_file?.name.split(".")[0] ?? "";
  const songKey = useRef("");
  const finalMidiFile = useRef<ArrayBuffer | null>(null);

  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    loadWork()
      .then((work) => isMounted.current && setSavedWork(work))
      .catch((error) => console.error("Failed to read saved work:", error));
    return () => {
      isMounted.current = false;
      queue.current?.close();
    };
  }, []);

  const setMidi = (name: StemName, midi: MidiState) =>
    setStems((prev) =>
      prev.map((stem) => (stem.name === name ? { ...stem, midi } : stem)),
    );

  /** 차례로 저장한다. 저장하지 못해도 작업은 메모리에서 계속할 수 있다. */
  const persist = (save: () => Promise<boolean>) => {
    lastSave.current = lastSave.current.then(save).then(setIsSaved, (error) => {
      console.error("Failed to save work:", error);
      setIsSaved(false);
    });
  };

  const persistMidi = (name: StemName, midi: SavedMidi) => {
    const id = workId.current;
    persist(() => saveMidi(id, name, midi));
  };

  const openQueue = (tempo: number) => {
    queue.current?.close();
    queue.current = createConversionQueue({
      convert: (stem, adjustments) => convertToMidi(stem, tempo, adjustments),
      onChange: (name, midi) => {
        setMidi(name, midi);
        // 기다리거나 변환 중인 것은 저장된 그대로 두면 다음에 이어 한다
        if (midi.status === "ready" || midi.status === "failed")
          persistMidi(name, midi);
      },
    });
    return queue.current;
  };

  const startConversion = (work: Omit<SavedWork, "id">, tempo: number) => {
    // crypto.randomUUID는 https나 localhost에서만 쓸 수 있다
    const id = `${Date.now()}-${Math.random()}`;
    workId.current = id;
    persist(() => saveWork({ id, ...work }).then(() => true));
    setStems(work.stems);
    openQueue(tempo).addAll(work.stems);
  };

  const restoreWork = () => {
    if (step !== "upload" || !savedWork) return;
    const { id, form, stems: saved } = savedWork;
    workId.current = id;
    setIsSaved(true);
    setStems(saved);
    dispatch({ type: "restored", form });

    const conversions = openQueue(form.tempo!);
    const unfinished: SavedWork["stems"] = [];
    for (const stem of saved) {
      if (stem.midi.status !== "pending") continue;
      // 사용자가 값을 바꿔 다시 요청한 스템을 먼저 한다
      if (stem.midi.adjustments)
        conversions.addFirst(stem, stem.midi.adjustments);
      else unfinished.push(stem);
    }
    conversions.addAll(unfinished);
  };

  const discardWork = () => {
    // 정말 지워진 뒤에 화면에서 없앤다
    deleteWork()
      .then(() => setSavedWork(null))
      .catch((error) => console.error("Failed to delete saved work:", error));
  };

  const transcribe = async (options: Options) => {
    if (step !== "options") return;
    dispatch({ type: "optionsSubmitted", options });
    try {
      const file =
        audioForm.audio_file ??
        (await downloadYouTubeAudio(audioForm.audio_link!));
      const { start, end, beats } = await findBeats({
        file,
        tempo: options.tempo,
        startTime: options.start_time,
        endTime: options.end_time,
      });
      const tempo = averageTempo(beats);
      const separated = await separate({
        file,
        mode: audioForm.separation_mode!,
        startTime: start,
        endTime: end,
      });
      // 기다리는 사이에 화면을 떠났으면 결과를 쓸 곳이 없다
      if (!isMounted.current) return;
      const form = {
        ...audioForm,
        ...options,
        audio_file: file,
        tempo,
        beats,
      };
      const pending = separated.map(({ name, audioBlob }) => ({
        name,
        audioBlob,
        midi: { status: "pending" as const },
      }));
      startConversion({ form, stems: pending }, tempo);
      dispatch({ type: "separated", file, tempo, beats });
    } catch (error) {
      if (!isMounted.current) return;
      dispatch({ type: "separationFailed" });
      throw error;
    }
  };

  const regenerate = (stem: Stem, adjustments?: MidiAdjustments) => {
    persistMidi(stem.name, { status: "pending", adjustments });
    queue.current?.addFirst(stem, adjustments);
  };

  return (
    <TranscriptionContext.Provider
      value={{
        step,
        audioForm,
        savedWork,
        isSaved,
        restoreWork,
        discardWork,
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
