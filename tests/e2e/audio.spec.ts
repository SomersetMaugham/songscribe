import { expect, Page, test } from "@playwright/test";

const BACKEND = "http://127.0.0.1:4010";
const SONG = "public/audio/demo.mp3";

type Logged = {
  path: string;
  method: string;
  form: Record<string, string>;
};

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

async function stubFlatViewer(page: Page) {
  await page.route(/https:\/\/([a-z-]+\.)?flat\.io\/embed.*/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>score</p>" }),
  );
}

async function submitSong(page: Page, mode: string) {
  await page.goto("/audio");
  await page.locator('input[type="file"]').setInputFiles(SONG);
  await page.getByText(mode, { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Tempo").fill("120");
  await page.getByRole("button", { name: "Transcribe" }).click();
}

test("Full Band: 모든 스템을 한 번씩 변환하고 내보낸다", async ({ page }) => {
  await resetBackend(page);
  await stubFlatViewer(page);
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
  await expect(page.getByText("Midi Files")).toBeVisible();
  await page.getByText("Midi Files").click();
  await expect(page.getByText("Guitar", { exact: true })).toBeVisible();
});

test("악보를 못 올려도 파일은 내려받을 수 있다", async ({ page }) => {
  await resetBackend(page, { "/flat/scores": [401] });
  await submitSong(page, "Solo");
  const exportButton = page.getByText("Export", { exact: true });
  await expect(exportButton).toHaveAttribute("aria-disabled", "false", {
    timeout: 20_000,
  });
  await exportButton.click();
  await expect(page.getByText("Sheet music viewer unavailable")).toBeVisible();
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

test("한도에 걸리면 오래된 악보만 지우고 다시 올린다", async ({ page }) => {
  await resetBackend(page, { "/flat/scores": [402] });
  await stubFlatViewer(page);
  await submitSong(page, "Solo");
  const exportButton = page.getByText("Export", { exact: true });
  await expect(exportButton).toHaveAttribute("aria-disabled", "false", {
    timeout: 20_000,
  });
  await exportButton.click();
  await expect(page.locator('iframe[src*="score-1"]')).toBeVisible();
  const deleted = (await requests(page, "/flat/")).filter(
    (entry) => entry.method === "DELETE",
  );
  expect(deleted.map((entry) => entry.path)).toEqual(["/flat/scores/old"]);
});
