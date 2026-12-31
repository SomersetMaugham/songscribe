export interface Beat {
  /** 자른 음원의 처음부터 잰 시각(초) */
  time: number;
  /** 마디 안의 순서. 1이 첫 박이다. */
  position: number;
}

export interface AudioFormData {
  audio_file?: File;
  audio_link?: string;
  separation_mode?: SeparationMode;
  start_time?: number;
  end_time?: number;
  tempo?: number;
  /** 백엔드가 음원에서 찾은 박. 분리가 끝난 뒤에 있다. 이 기능이 생기기 전에 저장한 작업에는 없다. */
  beats?: Beat[];
}

export type MidiAdjustments = {
  onset_threshold: string;
  frame_threshold: string;
  minimum_note_length: string;
  minimum_frequency?: string;
  maximum_frequency?: string;
};

export type SeparationMode = "Solo" | "Duet" | "Small Band" | "Full Band";
