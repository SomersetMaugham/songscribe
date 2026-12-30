import { stemInfo, StemName } from "@/lib/stems";
import { correctMusicXml, removePercussionKeys } from "./musicXml";
import { quantizeMidi } from "./quantizeMidi";

export interface TimelineEntry {
  ms: number;
  on: string[];
  off: string[];
  page: number;
}

export type WorkerRequest =
  | { type: "midiToXml"; midi: ArrayBuffer }
  | { type: "xmlToXml"; xml: string }
  | { type: "xmlToPdf"; xml: string }
  | { type: "renderScore"; xml: string };

type WorkerResponse<T> = { ok: true; result: T } | { ok: false; error: string };

const WORKER_TIMEOUT_MS = 60_000;

function runWorker<T>(
  request: WorkerRequest,
  transfer: Transferable[] = [],
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(new URL("./engine.worker.ts", import.meta.url));
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      // 한 인스턴스를 재사용하면 wasm 메모리가 깨지므로 작업마다 Worker를 끝낸다
      worker.terminate();
    };

    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    const timer = setTimeout(
      () => fail(new Error("Score worker timed out")),
      WORKER_TIMEOUT_MS,
    );

    worker.onmessage = (event: MessageEvent<WorkerResponse<T>>) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (event.data.ok) {
        resolve(event.data.result);
      } else {
        reject(new Error(event.data.error));
      }
    };

    worker.onerror = (event) => {
      fail(event.error ?? new Error(event.message || "Worker error"));
    };

    worker.onmessageerror = () => {
      fail(new Error("Worker message error"));
    };

    worker.postMessage(request, transfer);
  });
}

export async function createMusicXml(
  midi: ArrayBuffer,
  { title, key, stems }: { title: string; key: string; stems: StemName[] },
): Promise<string> {
  const quantized = quantizeMidi(midi);
  const rawXml = await runWorker<string>(
    { type: "midiToXml", midi: quantized },
    [quantized],
  );
  if (!/<score-part\b/.test(rawXml)) {
    throw new Error("Score has no parts");
  }

  const parts = stems.map((name) => {
    const info = stemInfo(name);
    return { name, title: info.title, percussion: info.percussion };
  });

  const corrected = correctMusicXml(rawXml, { title, key, parts });
  // 고친 MusicXML을 webmscore로 한 번 더 저장해 필요한 임시표를 붙인다
  const withAccidentals = await runWorker<string>({
    type: "xmlToXml",
    xml: corrected,
  });

  return removePercussionKeys(withAccidentals, parts);
}

export function renderScore(
  xml: string,
): Promise<{ pages: string[]; timeline: TimelineEntry[] }> {
  return runWorker<{ pages: string[]; timeline: TimelineEntry[] }>({
    type: "renderScore",
    xml,
  });
}

export async function createPdf(xml: string): Promise<Blob> {
  const bytes = await runWorker<Uint8Array>({ type: "xmlToPdf", xml });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: "application/pdf" });
}
