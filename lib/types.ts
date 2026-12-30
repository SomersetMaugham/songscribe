export interface AudioFormData {
  audio_file?: File;
  audio_link?: string;
  separation_mode?: SeparationMode;
  start_time?: number;
  end_time?: number;
  tempo?: number;
}

export type MidiAdjustments = {
  onset_threshold: string;
  frame_threshold: string;
  minimum_note_length: string;
  minimum_frequency?: string;
  maximum_frequency?: string;
};

export type SeparationMode = "Solo" | "Duet" | "Small Band" | "Full Band";
