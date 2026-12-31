import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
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
  failures: Record<string, (number | { status: number; error: string })[]> = {},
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
  expect(xmlText).toContain("<fifths>6</fifths>");
  // 입력한 120이 아니라 박에서 잰 빠르기를 적는다
  expect(xmlText).toMatch(/tempo="62(\.0+)?"/);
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
  await page.getByRole("button", { name: "Download No Vocals Midi" }).click();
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

test("YouTube에서 받지 못하면 길이가 아니라 파일 업로드를 안내한다", async ({
  page,
}) => {
  await resetBackend(page, {
    "/yt-to-mp3": [
      { status: 400, error: "ERROR: Requested format is not available." },
    ],
  });
  await page.goto("/audio");
  await page.getByLabel("Upload a song link").fill("https://youtu.be/x");
  await page.keyboard.press("Enter");
  await page.getByText("Duet", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Transcribe" }).click();

  await expect(
    page.getByText(/^Unable to download from YouTube/).first(),
  ).toBeVisible();
  await expect(page.getByText(/6 minutes/)).toHaveCount(0);
  await expect(
    page.getByText("Upload the song you want to transcribe"),
  ).toBeVisible();
  expect(await requests(page, "/split-audio")).toHaveLength(0);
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
  const sliders = page.locator("form").getByRole("slider");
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
  await expect(message).toHaveCount(2);
  await expect(
    page.getByText("Enter a tempo between 30 and 300"),
  ).toBeVisible();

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
      [...document.querySelectorAll("button")].find(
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
  const tempos = (await requests(page, "/beats")).map((r) => r.form.tempo);
  expect(tempos).toEqual(["120", "90"]);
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
  await expect(page.getByText("Loading", { exact: true })).toBeVisible();
  await page.locator('footer a[href="/"]').first().click();
  await expect(page).toHaveURL("/");
  const answered = page.waitForResponse("**/split-audio");
  release();
  await answered;
  await page.waitForTimeout(1000);
  expect(await conversions(page)).toHaveLength(0);
});

test("곡의 길이를 보여 주고 잘못된 시각은 제출하지 않는다", async ({
  page,
}) => {
  await resetBackend(page);
  await page.goto("/audio");
  await page.locator('input[type="file"]').setInputFiles(SONG);
  await page.getByText("Solo", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(
    page.getByText(/^demo\.mp3 · 0:32 \(32 seconds\)/),
  ).toBeVisible();

  const start = page.getByLabel("Start Time");
  const end = page.getByLabel("End Time");
  await page.getByLabel("Tempo").fill("120");
  await start.fill("20");
  await end.fill("10");
  await page.getByRole("button", { name: "Transcribe" }).click();
  const order = page.getByText("End time must be after the start time");
  await expect(order).toBeVisible();

  // 다른 칸을 고쳐도 문구가 사라진다
  await start.fill("2");
  await expect(order).toHaveCount(0);
  await end.fill("150");
  await expect(
    page.getByText("The song is only 32 seconds long"),
  ).toBeVisible();
  expect(await requests(page, "/align-audio")).toHaveLength(0);

  await end.fill("12");
  await page.getByRole("button", { name: "Transcribe" }).click();
  await expect(page.getByRole("heading", { name: "No Vocals" })).toBeVisible({
    timeout: 20_000,
  });
  const [{ form: wanted }] = await requests(page, "/beats");
  expect([wanted.start_time, wanted.end_time]).toEqual(["2", "12"]);
  // 자를 때는 백엔드가 마디에 맞춰 넓힌 구간을 쓴다
  const [{ form: cut }] = await requests(page, "/align-audio");
  expect([cut.start_time, cut.end_time]).toEqual([undefined, "31.74"]);
});

test("음원이 아닌 파일을 끌어다 놓으면 알리고 넘어가지 않는다", async ({
  page,
}) => {
  await page.goto("/audio");
  const drop = async (name: string) => {
    const dataTransfer = await page.evaluateHandle((fileName) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(["x"], fileName));
      return transfer;
    }, name);
    await page.getByText("Drag files here").dispatchEvent("drop", {
      dataTransfer,
    });
  };
  await drop("notes.pdf");
  await expect(
    page.getByText("Uh oh! Unsupported File!", { exact: true }),
  ).toBeVisible();
  await drop("SONG.MP3");
  await expect(page.getByText("Choose Isolation Mode")).toBeVisible();
});

test("편집: 스템마다 변환 상태를 보여 주고, 누르면 그 스템으로 간다", async ({
  page,
}) => {
  await resetBackend(page);
  // 하나씩 풀어 주며 상태를 본다. 두 번째는 서버에 닿지 못한 것으로 한다
  const waiting: ((ok: boolean) => void)[] = [];
  await page.route("**/audio-to-midi", async (route) => {
    const ok = await new Promise<boolean>((resolve) => waiting.push(resolve));
    if (ok) await route.continue();
    else await route.abort();
  });
  const answer = async (ok: boolean) => {
    await expect.poll(() => waiting.length).toBe(1);
    waiting.shift()!(ok);
  };
  const chip = (name: string) => page.getByRole("button", { name });

  await submitSong(page, "Small Band");
  await expect(chip("Vocals, converting")).toBeVisible({ timeout: 20_000 });
  await expect(chip("Drums, waiting")).toBeVisible();
  await expect(page.getByText("0 of 4 ready")).toBeVisible();

  await answer(true);
  await expect(chip("Vocals, ready")).toBeVisible();
  await expect(chip("Drums, converting")).toBeVisible();
  await answer(false);
  await expect(page.getByText("1 of 4 ready, 1 failed")).toBeVisible();

  await chip("Drums, failed").click();
  await expect(page.getByRole("heading", { name: "Drums" })).toBeVisible();
  await expect(
    page.getByText("Make sure the backend server is running."),
  ).toBeVisible();
  // 다시 시도하면 기다리는 스템보다 먼저 변환한다
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(chip("Drums, waiting")).toBeVisible();
  await answer(true);
  await expect(chip("Drums, converting")).toBeVisible();
  for (let i = 0; i < 2; i++) await answer(true);
  await expect(page.getByText("4 of 4 ready")).toBeVisible();
});

test("키보드만으로 파일을 고르고 악보까지 간다", async ({ page }) => {
  await resetBackend(page);
  await page.goto("/audio");
  const press = (key: string) => page.keyboard.press(key);
  const focused = page.locator(":focus");
  /** 원하는 요소에 닿을 때까지 Tab을 누른다. */
  const tabTo = async (name: string | RegExp) => {
    const target = page.getByRole("button", { name }).and(focused);
    await expect(async () => {
      await press("Tab");
      await expect(target).toBeVisible({ timeout: 50 });
    }).toPass({ intervals: [0], timeout: 10_000 });
  };

  await tabTo("browse");
  const chooser = page.waitForEvent("filechooser");
  await press("Enter");
  await (await chooser).setFiles(SONG);

  // 화면이 바뀌면 새 화면의 제목에서 이어 간다
  await expect(focused).toHaveText("Choose Isolation Mode");
  await tabTo("Duet");
  await press("Space");
  await expect(focused).toHaveAttribute("aria-pressed", "true");
  await tabTo("Next");
  await press("Enter");

  await expect(focused).toHaveText("Customize Optional Parameters");
  await press("Tab");
  await press("Tab");
  await press("Tab");
  await expect(page.getByLabel("Tempo")).toBeFocused();
  await page.keyboard.type("120");
  // 진행 표시에 초점이 간 것을 볼 때까지 분리를 끝내지 않는다
  let finishSeparating = () => {};
  const separated = new Promise<void>((resolve) => {
    finishSeparating = resolve;
  });
  await page.route("**/split-audio", async (route) => {
    await separated;
    await route.continue();
  });
  await press("Enter");

  await expect(focused).toHaveRole("status");
  await expect(focused).toContainText("Loading");
  finishSeparating();
  await expect(focused).toHaveText("Vocals", { timeout: 20_000 });
  await expect(page.getByText("2 of 2 ready")).toBeVisible({ timeout: 20_000 });
  await tabTo("Play");
  await press("Tab");
  const position = page.getByRole("slider", { name: "Playback position" });
  await expect(position).toBeFocused();
  await press("ArrowRight");
  await expect(position).toHaveAttribute("aria-valuetext", /^1 of /);
  await press("Home");
  await expect(position).toHaveAttribute("aria-valuetext", /^0 of /);

  await tabTo("Audio Controls");
  await press("Enter");
  const pan = page.getByRole("slider", { name: "Midi panning" });
  await expect(async () => {
    await press("Tab");
    await expect(pan).toBeFocused({ timeout: 50 });
  }).toPass({ intervals: [0], timeout: 10_000 });
  await press("ArrowLeft");
  await expect(pan).toHaveAttribute("aria-valuetext", "10% left");
  await press("End");
  await press("ArrowRight");
  await expect(pan).toHaveAttribute("aria-valuenow", "100");

  await tabTo("Next");
  await press("Enter");
  await expect(page.getByRole("heading", { name: "No Vocals" })).toBeVisible();
  // 첫 스템으로 돌아가면 Back이 사라지고 Next로 초점이 간다
  await press("Shift+Tab");
  await press("Enter");
  await expect(page.getByRole("button", { name: "Next" })).toBeFocused();
  await press("Enter");
  await expect(page.getByRole("button", { name: "Export" })).toBeFocused();
  await press("Enter");

  await expect(focused).toHaveText("Your sheet music", { timeout: 20_000 });
  await expect(page.locator("svg g.note").first()).toBeVisible({
    timeout: 30_000,
  });
  await tabTo("Export");
  await press("Enter");
  await tabTo("Download Final Score Midi");
  const download = page.waitForEvent("download");
  await press("Enter");
  expect((await download).suggestedFilename()).toBe("demo.mid");
});

for (const theme of ["light", "dark"]) {
  test(`모든 화면이 접근성 검사를 통과한다 (${theme})`, async ({ page }) => {
    test.slow();
    await page.addInitScript((value) => {
      localStorage.setItem("theme", value);
    }, theme);
    /** 페이드가 끝난 뒤에 검사한다. 도중에는 글자가 흐리다. */
    const check = async (screen: string) => {
      await page.waitForTimeout(1500);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const found = violations.map(
        ({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(", ")}`,
      );
      expect(found, screen).toEqual([]);
    };
    await resetBackend(page);
    await page.goto("/");
    await check("home");

    await page.goto("/audio");
    await check("upload");
    await page.locator('input[type="file"]').setInputFiles(SONG);
    await expect(page.getByText("Choose Isolation Mode")).toBeVisible();
    await check("mode");
    await page.getByText("Duet", { exact: true }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("End Time").fill("999");
    await page.getByLabel("Tempo").fill("120");
    await page.getByRole("button", { name: "Transcribe" }).click();
    await expect(page.getByText(/The song is only/)).toBeVisible();
    await check("options");
    await page.getByLabel("End Time").fill("");
    await page.getByRole("button", { name: "Transcribe" }).click();
    await expect(page.getByText("2 of 2 ready")).toBeVisible({
      timeout: 20_000,
    });
    for (const panel of ["Midi Adjustments", "Audio Controls"]) {
      await page.getByText(panel).click();
      await check(panel);
    }
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Export" }).click();
    await expect(page.locator("svg g.note").first()).toBeVisible({
      timeout: 30_000,
    });
    for (const panel of ["Export", "Midi Files", "Audio Files"]) {
      await page.getByText(panel, { exact: true }).click();
      await check(panel);
    }
    await page.goto("/audio");
    await expect(page.getByText("Continue your last song?")).toBeVisible();
    await check("saved work");
  });
}

/** 화면을 떠나려 할 때 브라우저가 묻게 하는지 본다. */
const warnsBeforeLeaving = (page: Page) =>
  page.evaluate(
    () => !dispatchEvent(new Event("beforeunload", { cancelable: true })),
  );

/** `count`번째 변환부터 답하지 않는다. 새로고침한 뒤 돌려받은 함수를 부르면 다시 보낸다. */
async function stallConversions(page: Page, count: number) {
  let seen = 0;
  await page.route("**/audio-to-midi", async (route) => {
    seen += 1;
    if (seen < count) await route.continue();
  });
  return () => page.unroute("**/audio-to-midi");
}

test("복구: 변환 중에 새로고침해도 남은 스템만 변환해 악보까지 간다", async ({
  page,
}) => {
  await resetBackend(page);
  const resume = await stallConversions(page, 3);
  await submitSong(page, "Small Band");
  await expect(page.getByText("2 of 4 ready")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
  await page.reload();
  await resume();

  await expect(page.getByText("demo.mp3")).toBeVisible();
  await expect(page.getByText(/Small Band, 2 of 4 ready/)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("4 of 4 ready")).toBeVisible({ timeout: 20_000 });
  expect(await conversions(page)).toHaveLength(4);
  expect((await conversions(page)).every((c) => c.form.tempo === "62")).toBe(
    true,
  );

  await page.getByRole("button", { name: /^Other/ }).click();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.locator("svg g.note").first()).toBeVisible({
    timeout: 30_000,
  });

  // 다 끝난 작업도 다시 열 수 있고, 백엔드에 다시 묻지 않는다
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("4 of 4 ready")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Vocals" })).toBeVisible();
  expect(await conversions(page)).toHaveLength(4);
});

test("복구: 값을 바꿔 다시 변환하던 스템은 그 값으로 이어 한다", async ({
  page,
}) => {
  await resetBackend(page);
  await submitSong(page, "Duet");
  await expect(page.getByText("2 of 2 ready")).toBeVisible({ timeout: 20_000 });
  const resume = await stallConversions(page, 1);
  await page.getByText("Midi Adjustments").click();
  await page.getByRole("slider", { name: "Confidence Threshold" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Regenerate" }).click();
  await expect(page.getByText("1 of 2 ready")).toBeVisible();
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
  await page.reload();
  await resume();

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("2 of 2 ready")).toBeVisible({ timeout: 20_000 });
  const sent = await conversions(page);
  expect(sent).toHaveLength(3);
  expect(sent[2].form.frame_threshold).toBe("0.35");
});

test("복구: 실패한 변환은 실패한 채로 남고 다시 시도할 수 있다", async ({
  page,
}) => {
  await resetBackend(page, { "/audio-to-midi": [500] });
  await submitSong(page, "Duet");
  await expect(page.getByText("1 of 2 ready, 1 failed")).toBeVisible({
    timeout: 20_000,
  });
  await expect.poll(() => warnsBeforeLeaving(page)).toBe(false);
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("1 of 2 ready, 1 failed")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("2 of 2 ready")).toBeVisible({ timeout: 20_000 });
});

test("복구: 새 노래가 옛 작업을 대신하고, 지우면 다시 묻지 않는다", async ({
  page,
}) => {
  await resetBackend(page);
  await submitSong(page, "Duet");
  await expect(page.getByText("2 of 2 ready")).toBeVisible({ timeout: 20_000 });
  await submitSong(page, "Small Band");
  await expect(page.getByText("4 of 4 ready")).toBeVisible({ timeout: 20_000 });

  await page.goto("/audio");
  await expect(page.getByText(/Small Band, 4 of 4 ready/)).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Continue your last song?")).toBeHidden();
  await expect(page.getByLabel("Upload a song link")).toBeFocused();
  await page.reload();
  await expect(page.getByText("Drag files here")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText("Continue your last song?")).toBeHidden();
});

test("복구: 저장하지 못해도 끝까지 가고, 떠나기 전에 알린다", async ({
  page,
}) => {
  await resetBackend(page);
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException("blocked", "SecurityError");
    };
  });
  await page.goto("/audio");
  expect(await warnsBeforeLeaving(page)).toBe(false);
  await submitSong(page, "Duet");
  await expect(page.getByText("2 of 2 ready")).toBeVisible({ timeout: 20_000 });
  expect(await warnsBeforeLeaving(page)).toBe(true);
});
