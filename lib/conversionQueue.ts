import type { MidiState, Stem, StemName } from "@/lib/stems";
import type { MidiAdjustments } from "@/lib/types";

type Source = Pick<Stem, "name" | "audioBlob">;

interface Job {
  stem: Source;
  adjustments?: MidiAdjustments;
}

interface Options {
  convert: (stem: Source, adjustments?: MidiAdjustments) => Promise<Blob>;
  onChange: (name: StemName, midi: MidiState) => void;
}

/**
 * 스템을 한 번에 하나씩 MIDI로 바꾼다. 백엔드가 요청을 동시에 받으면 임시 파일이
 * 섞일 수 있어 순서대로 보낸다. React 상태를 모르므로 따로 시험할 수 있다.
 */
export function createConversionQueue({ convert, onChange }: Options) {
  let jobs: Job[] = [];
  let running = false;
  let closed = false;

  const waiting = (name: StemName) =>
    jobs.some((job) => job.stem.name === name);

  async function run() {
    if (running) return;
    running = true;
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { stem, adjustments } = job;
      onChange(stem.name, { status: "converting" });
      let midi: MidiState;
      try {
        midi = { status: "ready", blob: await convert(stem, adjustments) };
      } catch (error) {
        console.error(`Failed to convert ${stem.name}:`, error);
        midi = { status: "failed", error };
      }
      // 그사이 같은 스템을 다시 요청했으면 이 결과는 낡은 것이다
      if (!closed && !waiting(stem.name)) onChange(stem.name, midi);
    }
    running = false;
  }

  return {
    addAll(stems: Source[]) {
      jobs.push(...stems.map((stem) => ({ stem })));
      void run();
    },
    /** 사용자가 기다리는 스템이므로 맨 앞에 넣는다. */
    addFirst(stem: Source, adjustments?: MidiAdjustments) {
      jobs = jobs.filter((job) => job.stem.name !== stem.name);
      jobs.unshift({ stem, adjustments });
      onChange(stem.name, { status: "pending" });
      void run();
    },
    close() {
      closed = true;
      jobs = [];
    },
  };
}
