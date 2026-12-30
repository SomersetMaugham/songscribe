import * as Tone from "tone";
import { Midi } from "tonejs-midi-fix";
import { isStemName, stemInfo, Voice } from "@/lib/stems";
import { createDrumSynths, createVoiceSynth } from "./synthInit";
import { DrumSynths, drumSynthForNote, triggerNote } from "./triggerNote";

export interface ScorePlayer {
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  dispose(): void;
  readonly seconds: number;
}

export function createScorePlayer(
  midi: ArrayBuffer,
  { onEnd }: { onEnd: () => void },
): ScorePlayer {
  const parsed = new Midi(midi);
  const transport = Tone.getTransport();
  const nodes: Tone.ToneAudioNode[] = [];

  const output = new Tone.Volume(0).toDestination();
  nodes.push(output);

  const voiceSynths = new Map<Voice, Tone.PolySynth | Tone.Sampler>();
  let drums: DrumSynths | null = null;

  const getVoiceSynth = (voice: Voice) => {
    let synth = voiceSynths.get(voice);
    if (!synth) {
      synth = createVoiceSynth(voice, output);
      voiceSynths.set(voice, synth);
      nodes.push(synth);
    }
    return synth;
  };

  const getDrums = (): DrumSynths => {
    if (!drums) {
      drums = createDrumSynths(output);
      nodes.push(
        drums.kickSynth,
        drums.tomSynth,
        drums.snareSynth,
        drums.hihatSynth,
        drums.crashSynth,
      );
    }
    return drums;
  };

  for (const track of parsed.tracks) {
    if (track.notes.length === 0) continue;
    const info = isStemName(track.name) ? stemInfo(track.name) : null;
    if (track.instrument.percussion || info?.percussion) {
      getDrums();
    } else {
      getVoiceSynth(info?.voice ?? "synth");
    }
  }

  let ready = false;
  let loadPromise: Promise<void> | null = null;
  let playSeq = 0;
  let wantPlay = false;
  let disposed = false;

  const scheduleTracks = () => {
    transport.stop();
    transport.cancel();
    transport.seconds = 0;

    let maxEnd = 0;
    for (const track of parsed.tracks) {
      const info = isStemName(track.name) ? stemInfo(track.name) : null;
      const isPercussion =
        track.instrument.percussion || Boolean(info?.percussion);
      const drumSet = isPercussion ? getDrums() : null;
      const melodicSynth = isPercussion
        ? null
        : getVoiceSynth(info?.voice ?? "synth");

      for (const note of track.notes) {
        const synth = drumSet
          ? drumSynthForNote(note.name, drumSet)
          : melodicSynth!;
        const duration = Math.max(note.duration, 0.01);
        maxEnd = Math.max(maxEnd, note.time + duration);
        transport.schedule((t) => {
          triggerNote(synth, note.name, duration, t);
        }, note.time);
      }
    }

    if (maxEnd > 0) {
      transport.schedule(() => {
        queueMicrotask(() => {
          if (disposed) return;
          wantPlay = false;
          transport.stop();
          transport.seconds = 0;
          onEnd();
        });
      }, maxEnd);
    }
  };

  return {
    async play() {
      if (disposed) return;
      const seq = ++playSeq;
      wantPlay = true;
      if (!ready) {
        if (!loadPromise) {
          loadPromise = Promise.all([Tone.start(), Tone.loaded()]).then(
            () => {
              if (!disposed) {
                scheduleTracks();
                ready = true;
              }
            },
            (err) => {
              loadPromise = null;
              throw err;
            },
          );
        }
        await loadPromise;
        if (disposed || !wantPlay || seq !== playSeq) return;
      }
      transport.start();
    },
    pause() {
      wantPlay = false;
      if (disposed) return;
      transport.pause();
    },
    stop() {
      wantPlay = false;
      if (disposed) return;
      transport.stop();
      transport.seconds = 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      wantPlay = false;
      transport.stop();
      transport.cancel();
      transport.seconds = 0;
      for (const node of nodes) {
        node.dispose();
      }
    },
    get seconds() {
      return transport.seconds;
    },
  };
}
