import * as Tone from "tone";
import { voiceForTitle } from "@/lib/stems";
import { RollNote } from "./midiRoll";
import { createDrumSynths, createVoiceSynth } from "./synthInit";
import { drumSynthForNote, NoteSynth, triggerNote } from "./triggerNote";

export interface RollPlayer {
  /** `startTime`초부터 재생한다. 준비하는 사이에 해제됐으면 false */
  play(notes: RollNote[], startTime: number): Promise<boolean>;
  stop(): void;
  setMix(volume: number, pan: number): void;
  dispose(): void;
}

/** 스템 하나의 MIDI를 소리 낸다. 악기는 해제할 때까지 다시 쓴다. */
export function createRollPlayer(
  title: string,
  isPercussion: boolean,
): RollPlayer {
  const output = new Tone.PanVol().toDestination();
  const { nodes, synthFor } = createInstrument(title, isPercussion, output);
  let playing = false;
  let disposed = false;

  // Transport는 악보 재생과 함께 쓰므로 직접 시작했을 때만 멈춘다
  const stop = () => {
    if (!playing) return;
    playing = false;
    const transport = Tone.getTransport();
    transport.stop();
    transport.cancel();
  };

  return {
    async play(notes, startTime) {
      await Tone.start();
      if (disposed) return false;
      stop();

      const transport = Tone.getTransport();
      for (const { note, time, duration } of notes) {
        if (time < startTime) continue;
        transport.schedule((t) => {
          triggerNote(synthFor(note), note, Math.max(duration, 0.01), t);
        }, time - startTime);
      }
      transport.start();
      playing = true;
      return true;
    },
    stop,
    setMix(volume, pan) {
      output.volume.value = toDecibels(volume);
      output.pan.value = pan / 100;
    },
    dispose() {
      if (disposed) return;
      stop();
      disposed = true;
      for (const node of nodes) {
        // 샘플을 다 받기 전에 해제하면 받은 뒤에 소리를 내려 한다
        if (node instanceof Tone.Player) node.autostart = false;
        node.dispose();
      }
      output.dispose();
    },
  };
}

function createInstrument(
  title: string,
  isPercussion: boolean,
  output: Tone.ToneAudioNode,
): { nodes: NoteSynth[]; synthFor: (note: string) => NoteSynth } {
  if (isPercussion) {
    const drums = createDrumSynths(output);
    return {
      nodes: Object.values(drums),
      synthFor: (note) => drumSynthForNote(note, drums),
    };
  }
  const synth = createVoiceSynth(voiceForTitle(title), output);
  return { nodes: [synth], synthFor: () => synth };
}

/** 0~100을 -30~0dB로 바꾼다. 0은 무음이다. */
export function toDecibels(volume: number): number {
  return volume <= 0 ? -Infinity : (volume / 100) * 30 - 30;
}
