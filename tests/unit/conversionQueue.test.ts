import { createConversionQueue } from "@/lib/conversionQueue";
import type { MidiState, StemName } from "@/lib/stems";
import { expect, test, vi } from "vitest";

const source = (name: StemName) => ({ name, audioBlob: new Blob([name]) });
const flush = () => new Promise((resolve) => setTimeout(resolve));

function setup() {
  const calls: {
    name: StemName;
    finish: (text: string) => void;
    fail: () => void;
  }[] = [];
  const changes: [StemName, MidiState["status"]][] = [];
  const blobs: Partial<Record<StemName, Blob>> = {};
  const queue = createConversionQueue({
    convert: (stem) =>
      new Promise((resolve, reject) =>
        calls.push({
          name: stem.name,
          finish: (text) => resolve(new Blob([text])),
          fail: () => reject(new Error("mock")),
        }),
      ),
    onChange: (name, midi) => {
      changes.push([name, midi.status]);
      if (midi.status === "ready") blobs[name] = midi.blob;
    },
  });
  return { queue, calls, changes, blobs };
}

test("한 번에 하나씩 차례로 변환한다", async () => {
  const { queue, calls, changes } = setup();
  queue.addAll([source("vocals"), source("bass")]);
  expect(calls.map((c) => c.name)).toEqual(["vocals"]);
  calls[0].finish("a");
  await flush();
  expect(calls.map((c) => c.name)).toEqual(["vocals", "bass"]);
  calls[1].finish("b");
  await flush();
  expect(changes).toEqual([
    ["vocals", "converting"],
    ["vocals", "ready"],
    ["bass", "converting"],
    ["bass", "ready"],
  ]);
});

test("하나가 실패해도 나머지를 계속하고, 다시 시도할 수 있다", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { queue, calls, changes } = setup();
  queue.addAll([source("vocals"), source("bass")]);
  calls[0].fail();
  await flush();
  calls[1].finish("b");
  await flush();
  queue.addFirst(source("vocals"));
  calls[2].finish("a");
  await flush();
  expect(changes).toEqual([
    ["vocals", "converting"],
    ["vocals", "failed"],
    ["bass", "converting"],
    ["bass", "ready"],
    ["vocals", "pending"],
    ["vocals", "converting"],
    ["vocals", "ready"],
  ]);
});

test("다시 요청한 스템을 먼저 변환하고 낡은 결과는 버린다", async () => {
  const { queue, calls, changes, blobs } = setup();
  queue.addAll([source("vocals"), source("bass")]);
  queue.addFirst(source("vocals"));
  calls[0].finish("old");
  await flush();
  expect(calls.map((c) => c.name)).toEqual(["vocals", "vocals"]);
  expect(changes).toEqual([
    ["vocals", "converting"],
    ["vocals", "pending"],
    ["vocals", "converting"],
  ]);
  calls[1].finish("new");
  await flush();
  expect(await blobs.vocals!.text()).toBe("new");
});

test("닫은 뒤에는 결과를 알리지 않고 더 요청하지 않는다", async () => {
  const { queue, calls, changes } = setup();
  queue.addAll([source("vocals"), source("bass")]);
  queue.close();
  calls[0].finish("a");
  await flush();
  expect(calls).toHaveLength(1);
  expect(changes).toEqual([["vocals", "converting"]]);
});
