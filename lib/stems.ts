/** 스템에 관한 모든 사실. 스템을 더하거나 이름을 바꿀 때는 이 파일만 고친다. */
export const STEMS = {
  vocals: {
    title: "Vocals",
    voice: "synth",
    midi: { number: 80, name: "lead 1 (square)", family: "synth lead" },
    range: [80, 1100],
    twoStaves: "singers",
  },
  no_vocals: {
    title: "No Vocals",
    voice: "guitar",
    midi: { number: 1, name: "acoustic grand piano", family: "keyboard" },
    twoStaves: "hands",
  },
  drums: {
    title: "Drums",
    voice: "synth",
    midi: { number: 0, name: "standard kit", family: "drums" },
    percussion: true,
  },
  guitar: {
    title: "Guitar",
    voice: "guitar",
    midi: { number: 27, name: "electric guitar (clean)", family: "guitar" },
    range: [75, 1400],
  },
  bass: {
    title: "Bass",
    voice: "bass",
    midi: { number: 33, name: "electric bass (finger)", family: "bass" },
    range: [30, 350],
  },
  piano: {
    title: "Piano",
    voice: "piano",
    midi: { number: 1, name: "bright acoustic piano", family: "keyboard" },
    twoStaves: "hands",
  },
  other: {
    title: "Other",
    voice: "guitar",
    midi: { number: 20, name: "reed organ", family: "organ" },
    twoStaves: "hands",
  },
} as const satisfies Record<string, StemInfo>;

export type StemName = keyof typeof STEMS;
export type Voice = "synth" | "guitar" | "bass" | "piano";

interface StemInfo {
  title: string;
  voice: Voice;
  midi: { number: number; name: string; family: string };
  percussion?: boolean;
  /** 낼 수 있는 음의 범위(Hz). 벗어난 음은 잘못 들은 것이다. */
  range?: readonly [lowest: number, highest: number];
  /** 음역이 넓으면 두 단 보표로 적는다. 무엇을 기준으로 나누는지 정한다. */
  twoStaves?: "hands" | "singers";
}

export type MidiState =
  /** 앞선 스템이 끝나기를 기다린다. */
  | { status: "pending" }
  | { status: "converting" }
  | { status: "ready"; blob: Blob }
  | { status: "failed"; error: unknown };

export interface Stem {
  name: StemName;
  audioBlob: Blob;
  midi: MidiState;
}

export function isStemName(name: string): name is StemName {
  return Object.hasOwn(STEMS, name);
}

export function stemInfo(name: StemName): StemInfo {
  return STEMS[name];
}

export function voiceForTitle(title: string): Voice {
  return (
    Object.values(STEMS).find((stem) => stem.title === title)?.voice ?? "synth"
  );
}
