import * as Tone from "tone";

export interface DrumSynths {
  kickSynth: Tone.Player;
  snareSynth: Tone.Player;
  tomSynth: Tone.Player;
  hihatSynth: Tone.Player;
  crashSynth: Tone.Player;
}

export type NoteSynth = Tone.PolySynth | Tone.Sampler | Tone.Player;

export function drumSynthForNote(
  noteName: string,
  drums: DrumSynths,
): Tone.Player {
  switch (noteName) {
    case "B3":
      return drums.kickSynth;
    case "D2":
      return drums.snareSynth;
    case "B2":
      return drums.tomSynth;
    case "F#2":
      return drums.hihatSynth;
    case "C#3":
      return drums.crashSynth;
    default:
      return drums.kickSynth;
  }
}

export function triggerNote(
  synth: NoteSynth,
  noteName: string,
  duration: number,
  time: number,
): void {
  switch (true) {
    case synth instanceof Tone.Player:
      if (!synth.loaded) synth.autostart = true;
      else synth.start(time);
      break;

    case synth instanceof Tone.Sampler:
      if (synth.loaded) synth.triggerAttackRelease(noteName, duration, time);
      break;

    default:
      synth.triggerAttackRelease(noteName, duration, time);
      break;
  }
}
