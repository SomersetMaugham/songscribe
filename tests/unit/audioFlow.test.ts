import { describe, expect, it } from "vitest";
import {
  FlowEvent,
  flowReducer,
  FlowState,
  initialFlow,
} from "@/app/audio/audioFlow";

const file = new File([], "song.mp3");
const beats = [
  { time: 0, position: 1 },
  { time: 0.6, position: 2 },
];
const events = {
  restored: { type: "restored", form: { audio_file: file, tempo: 98 } },
  song: { type: "songChosen", song: { audio_link: "https://youtu.be/x" } },
  mode: { type: "modeChosen", mode: "Duet" },
  options: { type: "optionsSubmitted", options: { start_time: 5 } },
  separated: { type: "separated", file, tempo: 98, beats },
  failed: { type: "separationFailed" },
  exported: { type: "exported" },
} satisfies Record<string, FlowEvent>;

const play = (...list: FlowEvent[]): FlowState =>
  list.reduce(flowReducer, initialFlow);

describe("flowReducer", () => {
  it("차례로 진행하며 입력을 모은다", () => {
    const { song, mode, options, separated, exported } = events;
    expect(play(song).step).toBe("mode");
    expect(play(song, mode).step).toBe("options");
    expect(play(song, mode, options).step).toBe("separating");
    expect(play(song, mode, options, separated).step).toBe("editing");
    expect(play(song, mode, options, separated, exported)).toEqual({
      step: "exported",
      form: {
        audio_link: "https://youtu.be/x",
        audio_file: file,
        separation_mode: "Duet",
        start_time: 5,
        tempo: 98,
        beats,
      },
    });
  });

  it("저장한 작업은 바로 편집 단계로 연다", () => {
    expect(play(events.restored)).toEqual({
      step: "editing",
      form: { audio_file: file, tempo: 98 },
    });
  });

  it("분리에 실패하면 입력을 비우고 처음으로 돌아간다", () => {
    const { song, mode, options, failed } = events;
    expect(play(song, mode, options, failed)).toEqual(initialFlow);
  });

  it("그 단계의 이벤트가 아니면 상태를 바꾸지 않는다", () => {
    const path = [events.song, events.mode, events.options, events.separated];
    const allowed = [
      "song|restored",
      "mode",
      "options",
      "separated|failed",
      "exported",
    ];
    allowed.forEach((names, index) => {
      const state = play(...path.slice(0, index));
      for (const [name, event] of Object.entries(events)) {
        const isAllowed = names.split("|").includes(name);
        expect(
          flowReducer(state, event) !== state,
          `${state.step} ${name}`,
        ).toBe(isAllowed);
      }
    });
  });
});
