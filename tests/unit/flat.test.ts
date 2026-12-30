import { GET as cron } from "@/app/api/cron/route";
import { POST as postScore } from "@/app/api/scores/route";
import {
  deleteExpiredScores,
  publishScore,
  SCORE_LIFETIME_MS,
} from "@/lib/server/flat";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fixture } from "./fixtures";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const midi = fixture("midi-guitar.mid");
const score = (id: string, ageMs: number) => ({
  id,
  creationDate: new Date(NOW - ageMs).toISOString(),
});

/** 응답을 차례로 돌려주고 "METHOD 경로" 목록을 남긴다. */
function stubFlat(...responses: Response[]) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(`${init.method ?? "GET"} ${new URL(url).pathname}`);
    return responses.shift();
  });
  return calls;
}
const ok = (body: unknown = {}) => Response.json(body);
const limit = () => new Response("", { status: 402 });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("FLAT_API_KEY", "key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

test("수명이 지난 악보만 지운다", async () => {
  const calls = stubFlat(
    ok([
      score("old", SCORE_LIFETIME_MS + 1),
      score("fresh", SCORE_LIFETIME_MS - 1),
      { id: "undated" },
    ]),
    ok(),
  );
  expect(await deleteExpiredScores()).toBe(1);
  expect(calls).toEqual([
    "GET /v2/collections/app/scores",
    "DELETE /v2/scores/old",
  ]);
});

test("한도에 걸리면 오래된 악보를 지우고 다시 올린다", async () => {
  const calls = stubFlat(
    limit(),
    ok([score("old", SCORE_LIFETIME_MS * 2)]),
    ok(),
    ok({ id: "score-1" }),
  );
  expect(await publishScore(midi, "song")).toBe("score-1");
  expect(calls).toHaveLength(4);
});

test("지울 악보가 없으면 한도 오류를 그대로 알린다", async () => {
  const calls = stubFlat(limit(), ok([score("fresh", 0)]));
  await expect(publishScore(midi, "song")).rejects.toMatchObject({
    status: 402,
  });
  expect(calls).toHaveLength(2);
});

test("다른 오류로는 악보를 지우지 않는다", async () => {
  const calls = stubFlat(new Response("", { status: 401 }));
  await expect(publishScore(midi, "song")).rejects.toMatchObject({
    status: 401,
  });
  expect(calls).toEqual(["POST /v2/scores"]);
});

function scoreRequest(
  body: ArrayBuffer | string = midi,
  origin: string | null = "http://localhost",
) {
  const form = new FormData();
  form.append("midi", new Blob([body]));
  form.append("title", "song");
  return new Request("http://localhost/api/scores", {
    method: "POST",
    body: form,
    headers: { host: "localhost", ...(origin && { origin }) },
  });
}

test("악보 주소는 같은 출처의 MIDI만 받는다", async () => {
  const calls = stubFlat(ok({ id: "score-1" }));
  expect((await postScore(scoreRequest(midi, null))).status).toBe(403);
  expect(
    (await postScore(scoreRequest(midi, "https://evil.example"))).status,
  ).toBe(403);
  expect((await postScore(scoreRequest("not midi"))).status).toBe(400);
  expect(
    (await postScore(scoreRequest("MThd" + "x".repeat(1024 * 1024)))).status,
  ).toBe(413);
  expect(calls).toEqual([]);

  const response = await postScore(scoreRequest());
  expect(await response.json()).toEqual({ id: "score-1" });
});

test("키가 없으면 Flat을 부르지 않는다", async () => {
  vi.stubEnv("FLAT_API_KEY", "");
  const calls = stubFlat();
  expect((await postScore(scoreRequest())).status).toBe(503);
  expect(calls).toEqual([]);
});

test("비밀 값이 없으면 cron을 아무도 부를 수 없다", async () => {
  const calls = stubFlat();
  vi.stubEnv("CRON_SECRET", undefined);
  const request = new Request("http://localhost/api/cron", {
    headers: { Authorization: "Bearer undefined" },
  });
  expect((await cron(request)).status).toBe(401);
  expect(calls).toEqual([]);
});
