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

async function submitSong(page: Page, mode: string) {
  await page.goto("/audio");
  await page.locator('input[type="file"]').setInputFiles(SONG);
  await page.getByText(mode, { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Tempo").fill("120");
  await page.getByRole("button", { name: "Transcribe" }).click();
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
