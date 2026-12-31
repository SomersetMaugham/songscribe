import type { AudioFormData, Beat, SeparationMode } from "@/lib/types";

/** 화면에 보이는 단계. 위에서 아래로 진행하고, 분리에 실패하면 처음으로 돌아간다. */
export type Step =
  "upload" | "mode" | "options" | "separating" | "editing" | "exported";

export type Song = { audio_file: File } | { audio_link: string };
export type Options = Pick<AudioFormData, "start_time" | "end_time" | "tempo">;

export interface FlowState {
  step: Step;
  form: AudioFormData;
}

export type FlowEvent =
  | { type: "restored"; form: AudioFormData }
  | { type: "songChosen"; song: Song }
  | { type: "modeChosen"; mode: SeparationMode }
  | { type: "optionsSubmitted"; options: Options }
  | { type: "separated"; file: File; tempo: number; beats: Beat[] }
  | { type: "separationFailed" }
  | { type: "exported" };

export const initialFlow: FlowState = { step: "upload", form: {} };

/** 그 단계에서 일어날 수 없는 이벤트(사라지는 화면을 또 누른 것 등)는 무시한다. */
export function flowReducer(state: FlowState, event: FlowEvent): FlowState {
  const { step, form } = state;
  switch (event.type) {
    case "restored":
      return step === "upload" ? { step: "editing", form: event.form } : state;
    case "songChosen":
      if (step !== "upload") return state;
      return { step: "mode", form: event.song };
    case "modeChosen":
      if (step !== "mode") return state;
      return {
        step: "options",
        form: { ...form, separation_mode: event.mode },
      };
    case "optionsSubmitted":
      if (step !== "options") return state;
      return { step: "separating", form: { ...form, ...event.options } };
    case "separated":
      if (step !== "separating") return state;
      return {
        step: "editing",
        form: {
          ...form,
          audio_file: event.file,
          tempo: event.tempo,
          beats: event.beats,
        },
      };
    case "separationFailed":
      return step === "separating" ? initialFlow : state;
    case "exported":
      return step === "editing" ? { step: "exported", form } : state;
  }
}
