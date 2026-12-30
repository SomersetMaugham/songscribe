import { readFileSync } from "node:fs";
import { expect, Page, test } from "@playwright/test";

const BACKEND = "http://127.0.0.1:4010";
const SONG = "public/audio/demo.mp3";

type Logged = {
  path: string;
  method: string;
  form: Record<string, string>;
};

let externalRequests: string[] = [];
let missingFiles: string[] = [];

test.beforeEach(async ({ page }) => {
  externalRequests = [];
  missingFiles = [];
  page.on("response", (response) => {
    // 모의 백엔드(4010)의 실패는 시험의 일부다
    if (response.status() >= 400 && !response.url().startsWith(BACKEND)) {
      missingFiles.push(response.url());
    }
  });
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname !== "127.0.0.1"
    ) {
      externalRequests.push(req.url());
    }
  });
});

test.afterEach(() => {
  expect(externalRequests).toEqual([]);
  expect(missingFiles).toEqual([]);
});

async function resetBackend(
  page: Page,
  failures: Record<string, number[]> = {},
) {
  await page.request.post(`${BACKEND}/__reset`, { data: failures });
}

async function requests(page: Page, path: string): Promise<Logged[]> {
  const response = await page.request.get(`${BACKEND}/__log`);
  const log: Logged[] = await response.json();
  return log.filter((entry) => entry.path.startsWith(path));
}

const conversions = (page: Page) => requests(page, "/audio-to-midi");

async function submitSong(page: Page, mode: string, { clicks = 1 } = {}) {
  await page.goto("/audio");
  await page.locator('input[type="file"]').setInputFiles(SONG);
  await page.getByText(mode, { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Tempo").fill("120");
  await page
    .getByRole("button", { name: "Transcribe" })
    .click({ clickCount: clicks });
}

test("Full Band: 악보를 만들고 재생·표시·PDF·MusicXML을 내려받는다", async ({
  page,
}) => {
  await resetBackend(page);
  await submitSong(page, "Full Band");

  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByText("Audio Controls")).toBeVisible({
    timeout: 20_000,
  });
  for (let i = 0; i < 5; i++) await page.getByText("Next").click();
  const exportButton = page.getByText("Export", { exact: true });
  await expect(exportButton).toHaveAttribute("aria-disabled", "false", {
    timeout: 20_000,
  });

  const files = (await conversions(page)).map((c) => c.form.audio_file);
  expect(new Set(files).size).toBe(6);
  expect(files).toHaveLength(6);

  await exportButton.click();

  const playButton = page.getByRole("button", { name: "Play" });
  await expect(playButton).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("svg g.note").first()).toBeVisible();

  const pageNumber = page.getByText(/^\d+ \/ \d+$/);
  await expect(pageNumber).toHaveText(/^1 \/ (?:[2-9]|[1-9]\d+)$/);
  const totalPages = (await pageNumber.textContent())!.split(" / ")[1];

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(pageNumber).toHaveText(`2 / ${totalPages}`);

  await playButton.click();
  await expect(pageNumber).toHaveText(`1 / ${totalPages}`);
  await expect(
    page
      .locator('svg g.note[style*="202, 138, 4"], svg g.note[style*="ca8a04"]')
      .first(),
  ).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Back to start" }).click();

  await page.getByText("Export", { exact: true }).click();

  const xmlDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download MusicXML" }).click();
  const xmlDownload = await xmlDownloadPromise;
  expect(xmlDownload.suggestedFilename()).toBe("demo.musicxml");
  const xmlPath = await xmlDownload.path();
  const xmlText = readFileSync(xmlPath!, "utf8");
  expect(xmlText).toContain("<fifths>-6</fifths>");
  expect(xmlText).toMatch(/tempo="120(\.0+)?"/);
  expect(xmlText).toContain("<part-name>Vocals</part-name>");
  expect(xmlText).toContain("<part-abbreviation>Vocals</part-abbreviation>");
  expect(xmlText).toContain("<part-name>Guitar</part-name>");
  expect(xmlText).toContain("<part-abbreviation>Guitar</part-abbreviation>");

  const pdfDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Sheet Music PDF" }).click();
  const pdfDownload = await pdfDownloadPromise;
  expect(pdfDownload.suggestedFilename()).toBe("demo.pdf");
  const pdfPath = await pdfDownload.path();
  const pdfHeader = readFileSync(pdfPath!).subarray(0, 4).toString("ascii");
  expect(pdfHeader).toBe("%PDF");
});

test("엔진 파일 요청을 막으면 안내 문구가 나오고 MIDI는 받을 수 있다", async ({
  page,
}) => {
  await resetBackend(page);
  await page.route("**/vendor/**", (route) => route.abort());

  await submitSong(page, "Solo");
  const exportButton = page.getByText("Export", { exact: true });
  await expect(exportButton).toHaveAttribute("aria-disabled", "false", {
    timeout: 20_000,
  });
  await exportButton.click();

  await expect(page.getByText("Sheet music viewer unavailable")).toBeVisible({
    timeout: 20_000,
  });
  await page.getByText("Midi Files").click();
  const download = page.waitForEvent("download");
  await page
    .locator("span", { hasText: "No Vocals" })
    .locator("svg")
    .first()
    .click();
  expect((await download).suggestedFilename()).toBe("no_vocals.mid");
});

test("Solo: 정렬한 음원 하나를 변환한다", async ({ page }) => {
  await resetBackend(page);
  await submitSong(page, "Solo");
  await expect(page.getByRole("heading", { name: "No Vocals" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Export", { exact: true })).toHaveAttribute(
    "aria-disabled",
    "false",
    { timeout: 20_000 },
  );
  expect(await conversions(page)).toHaveLength(1);
});

test("분리에 실패하면 알리고 처음 단계로 돌아간다", async ({ page }) => {
  await resetBackend(page, { "/split-audio": [500] });
  await submitSong(page, "Duet");
  await expect(
    page.getByText("Uh oh! Error Isolating Audio!", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Upload the song you want to transcribe"),
  ).toBeVisible();
});

test("변환에 실패한 스템을 다시 시도할 수 있다", async ({ page }) => {
  await resetBackend(page, { "/audio-to-midi": [500] });
  await submitSong(page, "Solo");
  await page.getByRole("button", { name: "Retry" }).click({ timeout: 20_000 });
  await expect(page.getByText("Export", { exact: true })).toHaveAttribute(
    "aria-disabled",
    "false",
    { timeout: 20_000 },
  );
  expect(await conversions(page)).toHaveLength(2);
});

test("악보를 만드는 중에 화면을 떠나면 Worker를 끝낸다", async ({ page }) => {
  await resetBackend(page);
  // 엔진 응답을 붙잡아 두어 악보를 만드는 상태로 머문다
  await page.route("**/vendor/**", () => {});
  await submitSong(page, "Solo");
  const exportButton = page.getByText("Export", { exact: true });
  await expect(exportButton).toHaveAttribute("aria-disabled", "false", {
    timeout: 20_000,
  });
  await exportButton.click();
  await expect(page.getByText("Creating sheet music...")).toBeVisible();
  // Tone.js의 타이머 Worker(blob:)는 세지 않는다
  const scoreWorkers = () =>
    page.workers().filter((worker) => worker.url().includes("/_next/")).length;
  await expect.poll(scoreWorkers).toBe(1);
  await page.locator('footer a[href="/"]').first().click();
  await expect(page).toHaveURL("/");
  await expect.poll(scoreWorkers).toBe(0);
});

test("편집: 재생 중에 다음 스템으로 넘기면 멈추고 처음으로 돌아간다", async ({
  page,
}) => {
  await resetBackend(page);
  await submitSong(page, "Duet");
  await expect(page.getByRole("heading", { name: "Vocals" })).toBeVisible({
    timeout: 20_000,
  });
  const play = page.locator("button:has(svg.lucide-circle-play)");
  const pause = page.locator("button:has(svg.lucide-circle-pause)");
  const notes = page.locator(".piano-roll-container > div").nth(1);
  const scrollLeft = () => notes.evaluate((element) => element.scrollLeft);

  await play.click();
  await expect(pause).toBeVisible();
  await expect.poll(scrollLeft, { timeout: 10_000 }).toBeGreaterThan(20);

  await page.getByText("Next", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "No Vocals" })).toBeVisible();
  await expect(play).toBeVisible();
  await expect.poll(scrollLeft).toBe(0);

  // 새 스템도 재생된다
  await play.click();
  await expect.poll(scrollLeft, { timeout: 10_000 }).toBeGreaterThan(20);
});

test("편집: 조절값을 바꿔 다시 변환하고 초기화한다", async ({ page }) => {
  await resetBackend(page);
  await submitSong(page, "Solo");
  await expect.poll(async () => (await conversions(page)).length).toBe(1);

  await page.getByText("Midi Adjustments").click();
  const sliders = page.getByRole("slider");
  await expect(sliders).toHaveCount(5);
  const values = () =>
    sliders.evaluateAll((all) =>
      all.map((slider) => slider.getAttribute("aria-valuenow")),
    );
  const initial = await values();

  await sliders.nth(0).press("ArrowRight");
  await sliders.nth(1).press("ArrowRight");
  await sliders.nth(2).press("ArrowLeft");
  const changed = await values();
  expect(changed.slice(0, 3)).not.toEqual(initial.slice(0, 3));

  await page.getByRole("button", { name: /Regenerate/ }).click();
  await expect.poll(async () => (await conversions(page)).length).toBe(2);
  const { form } = (await conversions(page))[1];
  expect(form.minimum_note_length).toBe("140");
  expect(Number(form.minimum_frequency)).toBeGreaterThan(0);
  expect(Number(form.maximum_frequency)).toBeLessThan(13000);

  await page.getByRole("button", { name: "Reset" }).click();
  await expect.poll(values).toEqual(initial);
});

test("편집: 패닝 손잡이를 끌면 값이 따라온다", async ({ page }) => {
  await resetBackend(page);
  await submitSong(page, "Solo");
  await page.getByText("Audio Controls").click({ timeout: 20_000 });
  const knob = page.locator(".touch-none").first();
  const value = knob.locator("p");
  await expect(value).toHaveText("0");
  // 펼치는 동안에는 손잡이가 움직인다
  await page.waitForTimeout(500);

  const box = (await knob.locator("svg").first().boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y - 15);
  await page.mouse.down();
  for (let degrees = 5; degrees <= 60; degrees += 5) {
    const angle = (degrees * Math.PI) / 180;
    await page.mouse.move(x + 15 * Math.sin(angle), y - 15 * Math.cos(angle));
  }
  await page.mouse.up();
  await expect
    .poll(async () => Number(await value.textContent()))
    .toBeGreaterThan(0);
  const released = (await value.textContent())!;

  await page.mouse.move(x - 15, y);
  await expect(value).toHaveText(released);
});

test("시각과 템포에 음수를 넣으면 알리고 제출하지 않는다", async ({ page }) => {
  await resetBackend(page);
  await page.goto("/audio");
  await page
    .locator('input[type="file"]')
    .setInputFiles("public/audio/demo.mp3");
  await page.getByText("Solo", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();

  const fields = ["Start Time", "End Time", "Tempo"];
  for (const field of fields) await page.getByLabel(field).fill("-1");
  await page.getByRole("button", { name: "Transcribe" }).click();
  const message = page.getByText("Number must be greater than or equal to 0");
  await expect(message).toHaveCount(3);

  // 고치면 문구가 사라지고, 비워 둔 칸은 문제 삼지 않는다
  await page.getByLabel("Start Time").fill("0");
  await page.getByLabel("End Time").fill("");
  await page.getByLabel("Tempo").fill("120");
  await expect(message).toHaveCount(0);
  await page.getByRole("button", { name: "Transcribe" }).click();
  await expect(page.getByRole("heading", { name: "No Vocals" })).toBeVisible({
    timeout: 20_000,
  });
});

test("편집: 파형을 눌러 옮기고 끝까지 재생하면 처음으로 돌아간다", async ({
  page,
}) => {
  await resetBackend(page);
  await submitSong(page, "Solo");
  const play = page.locator("button:has(svg.lucide-circle-play)");
  const pause = page.locator("button:has(svg.lucide-circle-pause)");
  await expect(play).toBeVisible({ timeout: 20_000 });
  const notes = page.locator(".piano-roll-container > div").nth(1);
  const position = () =>
    notes.evaluate(
      (element) =>
        element.scrollLeft / (element.scrollWidth - element.clientWidth),
    );

  const waveform = page.locator(".cursor-col-resize");
  const box = (await waveform.boundingBox())!;
  await waveform.click({ position: { x: box.width * 0.5, y: 25 } });
  await expect.poll(position).toBeCloseTo(0.5, 1);
  await waveform.click({ position: { x: box.width * 0.97, y: 25 } });
  await expect.poll(position).toBeGreaterThan(0.95);

  await play.click();
  await expect(pause).toBeVisible();
  await expect(play).toBeVisible({ timeout: 15_000 });
  await expect.poll(position).toBe(0);

  // 다시 누르면 처음부터 재생한다
  await play.click();
  await expect.poll(position).toBeGreaterThan(0);
  expect(await position()).toBeLessThan(0.5);
});

test("편집: 스템을 빠르게 넘겨도 마지막 스템의 음원이 남는다", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await resetBackend(page);
  await submitSong(page, "Full Band");
  await expect(page.getByText("Audio Controls")).toBeVisible({
    timeout: 20_000,
  });
  await page.evaluate(() => {
    const next = () =>
      [...document.querySelectorAll<HTMLElement>("[data-orientation]")].find(
        (element) => element.textContent?.trim() === "Next",
      );
    return new Promise<void>((resolve) => {
      const step = () => {
        const button = next();
        if (!button) return resolve();
        button.click();
        setTimeout(step, 5);
      };
      step();
    });
  });
  const play = page.locator("button:has(svg.lucide-circle-play)");
  await expect(play).toBeVisible({ timeout: 20_000 });
  await play.click();
  const notes = page.locator(".piano-roll-container > div").nth(1);
  await expect
    .poll(() => notes.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(20);
  expect(errors).toEqual([]);
});

/** 울린 MIDI 음의 수를 센다. 원본 음원은 미디어 요소로 재생하므로 빠진다. */
async function countMidiNotes(page: Page) {
  await page.addInitScript(() => {
    let count = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      // Tone.js가 내부에서 쓰는 아주 짧은 버퍼는 뺀다
      if (this.buffer && this.buffer.duration > 0.05) count++;
      return start.apply(this, args);
    };
    Object.assign(window, { midiNoteCount: () => count });
  });
  return () =>
    page.evaluate(() =>
      (window as unknown as { midiNoteCount: () => number }).midiNoteCount(),
    );
}

async function expectNoNewNotes(page: Page, midiNotes: () => Promise<number>) {
  // 멈추기 직전에 예약된 음은 이미 시작됐을 수 있어 잠깐 뒤부터 센다
  await page.waitForTimeout(300);
  const before = await midiNotes();
  await page.waitForTimeout(1500);
  expect(await midiNotes()).toBe(before);
}

test("편집: 곡이 끝나면 MIDI도 멈추고, 다시 재생하면 받아 둔 샘플로 소리가 난다", async ({
  page,
}) => {
  const midiNotes = await countMidiNotes(page);
  const samples: string[] = [];
  page.on("request", (request) => {
    if (/\/audio\/.*sample/.test(request.url())) samples.push(request.url());
  });
  await resetBackend(page);
  await submitSong(page, "Full Band");
  await expect(page.getByText("Audio Controls")).toBeVisible({
    timeout: 20_000,
  });
  // 드럼. MIDI가 음원보다 길다
  await page.getByText("Next", { exact: true }).click();
  const play = page.locator("button:has(svg.lucide-circle-play)");
  const pause = page.locator("button:has(svg.lucide-circle-pause)");

  await expect(play).toBeVisible({ timeout: 20_000 });
  await play.click();
  await expect(pause).toBeVisible();
  await expect.poll(midiNotes).toBeGreaterThan(0);
  await expect(play).toBeVisible({ timeout: 20_000 });
  await expectNoNewNotes(page, midiNotes);

  samples.length = 0;
  const before = await midiNotes();
  await play.click();
  await expect.poll(midiNotes).toBeGreaterThan(before);
  expect(samples).toEqual([]);
});

test("홈: 데모를 재생하다 떠나면 MIDI도 멈춘다", async ({ page }) => {
  const midiNotes = await countMidiNotes(page);
  await page.goto("/");
  await page.locator("button:has(svg.lucide-circle-play)").first().click();
  await expect.poll(midiNotes).toBeGreaterThan(0);

  await page
    .getByRole("link", { name: /Get Started/i })
    .first()
    .click();
  await page.waitForURL("**/audio");
  await expectNoNewNotes(page, midiNotes);
});

test("Transcribe를 연달아 눌러도 한 번만 분리한다", async ({ page }) => {
  await resetBackend(page);
  await submitSong(page, "Duet", { clicks: 3 });
  await expect(page.getByRole("heading", { name: "Vocals" })).toBeVisible({
    timeout: 20_000,
  });
  expect(await requests(page, "/split-audio")).toHaveLength(1);
});

test("분리에 실패한 뒤 다른 모드로 다시 제출할 수 있다", async ({ page }) => {
  await resetBackend(page, { "/split-audio": [500] });
  await submitSong(page, "Duet");
  await expect(
    page.getByText("Upload the song you want to transcribe"),
  ).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="file"]').setInputFiles(SONG);
  await page.getByText("Solo", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  // 앞서 넣은 값은 남아 있지 않다
  await expect(page.getByLabel("Tempo")).toHaveValue("");
  await page.getByLabel("Tempo").fill("90");
  await page.getByRole("button", { name: "Transcribe" }).click();
  await expect(page.getByRole("heading", { name: "No Vocals" })).toBeVisible({
    timeout: 20_000,
  });
  expect((await conversions(page))[0].form.tempo).toBe("90");
});

test("분리를 기다리다 화면을 떠나면 MIDI 변환을 시작하지 않는다", async ({
  page,
}) => {
  await resetBackend(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/split-audio", async (route) => {
    await held;
    await route.continue();
  });
  await submitSong(page, "Duet");
  await expect(page.getByText("Loading")).toBeVisible();
  await page.locator('footer a[href="/"]').first().click();
  await expect(page).toHaveURL("/");
  const answered = page.waitForResponse("**/split-audio");
  release();
  await answered;
  await page.waitForTimeout(1000);
  expect(await conversions(page)).toHaveLength(0);
});
