import { Voice, voiceForTitle } from "@/lib/stems";
import * as Tone from "tone";
import { DrumSynths } from "./triggerNote";

export function createVoiceSynth(
  voice: Voice,
  destination: Tone.ToneAudioNode,
): Tone.PolySynth | Tone.Sampler {
  switch (voice) {
    case "guitar": {
      const sampler = new Tone.Sampler({
        urls: {
          E2: "guitar-low-e-sample.mp3",
          A2: "guitar-a-sample.mp3",
          D3: "guitar-d-sample.mp3",
          G3: "guitar-g-sample.mp3",
          B3: "guitar-b-sample.mp3",
          E4: "guitar-high-e-sample.mp3",
        },
        baseUrl: "/audio/guitar-samples/",
        onload: () => {
          sampler.releaseAll();
        },
      }).connect(destination);
      return sampler;
    }
    case "bass":
      return new Tone.Sampler({
        urls: { Db3: "bass-sample.wav" },
        baseUrl: "/audio/",
      }).connect(destination);
    case "piano":
      return new Tone.Sampler({
        urls: {
          C2: "piano_C2.mp3",
          E2: "piano_E2.mp3",
          Eb3: "piano_Eb3.mp3",
          Gb3: "piano_F#3.mp3",
          Ab4: "piano_Ab4.mp3",
          D4: "piano_D4.mp3",
          B4: "piano_B4.mp3",
          Ab5: "piano_Ab5.mp3",
          Db6: "piano_Db6.mp3",
          G6: "piano_G6.mp3",
        },
        baseUrl: "/audio/piano-samples/",
      }).connect(destination);
    case "synth":
      return new Tone.PolySynth(Tone.Synth).connect(destination);
  }
}

export function createDrumSynths(destination: Tone.ToneAudioNode): DrumSynths {
  return {
    kickSynth: new Tone.Player("/audio/kick-sample.mp3").connect(destination),
    tomSynth: new Tone.Player("/audio/tom-sample.mp3").connect(destination),
    snareSynth: new Tone.Player("/audio/snare-sample.mp3").connect(destination),
    hihatSynth: new Tone.Player("/audio/hihat-sample.mp3").connect(destination),
    crashSynth: new Tone.Player("/audio/crash-sample.wav").connect(destination),
  };
}

export default function synthInit(
  audioControllerRef: React.MutableRefObject<Tone.PanVol>,
  name: string,
) {
  const destination = audioControllerRef.current;
  return {
    defaultSynth: createVoiceSynth(voiceForTitle(name), destination),
    ...createDrumSynths(destination),
  };
}
