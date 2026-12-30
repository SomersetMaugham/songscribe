import * as Tone from "tone";
import { Midi } from "tonejs-midi-fix";
import { isStemName, stemInfo, Voice } from "@/lib/stems";
import { DrumSynths, drumSynthForNote, triggerNote } from "./triggerNote";

export interface ScorePlayer {
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  dispose(): void;
  readonly seconds: number;
}

function createVoiceSynth(
  voice: Voice,
  destination: Tone.ToneAudioNode,
): Tone.PolySynth | Tone.Sampler {
  switch (voice) {
    case "guitar":
      return new Tone.Sampler({
        urls: {
          E2: "guitar-low-e-sample.mp3",
          A2: "guitar-a-sample.mp3",
          D3: "guitar-d-sample.mp3",
          G3: "guitar-g-sample.mp3",
          B3: "guitar-b-sample.mp3",
          E4: "guitar-high-e-sample.mp3",
        },
        baseUrl: "/audio/guitar-samples/",
      }).connect(destination);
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
      drums = {
        kickSynth: new Tone.Player("/audio/kick-sample.mp3").connect(output),
        tomSynth: new Tone.Player("/audio/tom-sample.mp3").connect(output),
        snareSynth: new Tone.Player("/audio/snare-sample.mp3").connect(output),
        hihatSynth: new Tone.Player("/audio/hihat-sample.mp3").connect(output),
        crashSynth: new Tone.Player("/audio/crash-sample.wav").connect(output),
      };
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
      wantPlay = true;
      if (!ready) {
        await Promise.all([Tone.start(), Tone.loaded()]);
        if (disposed || !wantPlay) return;
        scheduleTracks();
        ready = true;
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
