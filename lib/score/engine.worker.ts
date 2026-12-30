import type { TimelineEntry, WorkerRequest } from "./engraver";

interface WebMscoreInstance {
  saveXml(): Promise<string>;
  savePdf(): Promise<Uint8Array>;
  destroy(soft?: boolean): void;
}

interface WebMscoreStatic {
  load(
    format: "midi" | "musicxml",
    data: Uint8Array,
    fonts?: Uint8Array[],
  ): Promise<WebMscoreInstance>;
}

interface VerovioTimemapEntry {
  tstamp: number;
  on?: string[];
  off?: string[];
  measureOn?: string;
}

interface VerovioToolkitInstance {
  setOptions(options: Record<string, unknown>): boolean;
  loadData(data: string): boolean | number;
  getPageCount(): number;
  renderToSVG(pageNo?: number): string;
  renderToTimemap(options?: {
    includeMeasures?: boolean;
  }): VerovioTimemapEntry[];
  getPageWithElement(xmlId: string): number;
  destroy(): void;
}

interface VerovioModuleFactory {
  (): Promise<unknown>;
}

interface VerovioToolkitConstructor {
  new (mod: unknown): VerovioToolkitInstance;
}

function assetUrl(path: string): string {
  return new URL(path, self.location.href).href;
}

const post = self.postMessage as unknown as (
  message: unknown,
  transfer?: Transferable[],
) => void;

async function loadWebMscore(): Promise<WebMscoreStatic> {
  const mod = (await import(
    /* webpackIgnore: true */ assetUrl("/vendor/webmscore/webmscore.mjs")
  )) as { default: WebMscoreStatic };
  return mod.default;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case "midiToXml": {
        const WebMscore = await loadWebMscore();
        const score = await WebMscore.load("midi", new Uint8Array(req.midi));
        try {
          const xml = await score.saveXml();
          post({ ok: true, result: xml });
        } finally {
          score.destroy(false);
        }
        break;
      }

      case "xmlToXml": {
        const WebMscore = await loadWebMscore();
        const data = new TextEncoder().encode(req.xml);
        const score = await WebMscore.load("musicxml", data);
        try {
          const xml = await score.saveXml();
          post({ ok: true, result: xml });
        } finally {
          score.destroy(false);
        }
        break;
      }

      case "xmlToPdf": {
        const fontRes = await fetch(
          assetUrl("/vendor/fonts/Pretendard-Regular.otf"),
        );
        if (!fontRes.ok) {
          throw new Error(`Failed to load font: ${fontRes.status}`);
        }
        const fontBytes = new Uint8Array(await fontRes.arrayBuffer());
        const WebMscore = await loadWebMscore();
        const data = new TextEncoder().encode(req.xml);
        const score = await WebMscore.load("musicxml", data, [fontBytes]);
        try {
          const pdf = await score.savePdf();
          post({ ok: true, result: pdf }, [pdf.buffer as ArrayBuffer]);
        } finally {
          score.destroy(false);
        }
        break;
      }

      case "renderScore": {
        const [{ default: createVerovioModule }, { VerovioToolkit }] =
          (await Promise.all([
            import(
              /* webpackIgnore: true */ assetUrl(
                "/vendor/verovio/verovio-module.mjs",
              )
            ),
            import(
              /* webpackIgnore: true */ assetUrl("/vendor/verovio/verovio.mjs")
            ),
          ])) as [
            { default: VerovioModuleFactory },
            { VerovioToolkit: VerovioToolkitConstructor },
          ];

        const verovioModule = await createVerovioModule();
        const tk = new VerovioToolkit(verovioModule);
        try {
          tk.setOptions({
            pageWidth: 2100,
            pageHeight: 2970,
            scale: 50,
            footer: "none",
            svgViewBox: true,
          });
          if (!tk.loadData(req.xml)) {
            throw new Error("Failed to load MusicXML into Verovio");
          }
          const pageCount = tk.getPageCount();
          const pages: string[] = [];
          for (let pageNo = 1; pageNo <= pageCount; pageNo++) {
            pages.push(tk.renderToSVG(pageNo));
          }

          let lastPage = 0;
          const timeline: TimelineEntry[] = tk
            .renderToTimemap({ includeMeasures: true })
            .map((entry) => {
              const id = entry.measureOn ?? entry.on?.[0] ?? entry.off?.[0];
              const oneBased = id ? tk.getPageWithElement(id) : 0;
              const page = oneBased > 0 ? oneBased - 1 : lastPage;
              lastPage = page;
              return {
                ms: entry.tstamp,
                on: entry.on ?? [],
                off: entry.off ?? [],
                page,
              };
            });

          post({ ok: true, result: { pages, timeline } });
        } finally {
          tk.destroy();
        }
        break;
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    post({ ok: false, error: message });
  }
};
