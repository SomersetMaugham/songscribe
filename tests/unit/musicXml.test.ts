import {
  correctMusicXml,
  fifthsOf,
  PartInfo,
  removePercussionKeys,
} from "@/lib/score/musicXml";
import { describe, expect, test } from "vitest";

const STEP_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const KEYS_BY_FIFTHS: Array<[number, string]> = [
  [-7, "Cb major"],
  [-6, "Eb minor"],
  [-5, "Db major"],
  [-4, "Ab major"],
  [-3, "Eb major"],
  [-2, "Bb major"],
  [-1, "F major"],
  [0, "C major"],
  [1, "G major"],
  [2, "D major"],
  [3, "F# minor"],
  [4, "E major"],
  [5, "B major"],
  [6, "F# major"],
  [7, "C# major"],
];

function extractMidis(xml: string): number[] {
  const result: number[] = [];
  for (const m of xml.matchAll(/<pitch>([\s\S]*?)<\/pitch>/g)) {
    const step = /<step>([A-G])<\/step>/.exec(m[1])![1];
    const alterMatch = /<alter>(-?\d+)<\/alter>/.exec(m[1]);
    const alter = alterMatch ? parseInt(alterMatch[1], 10) : 0;
    const octave = parseInt(/<octave>(-?\d+)<\/octave>/.exec(m[1])![1], 10);
    result.push((octave + 1) * 12 + STEP_SEMITONE[step] + alter);
  }
  return result;
}

const SAMPLE_PARTS: PartInfo[] = [
  { name: "vocals", title: "Vocals", percussion: false },
  { name: "drums", title: "Drums", percussion: true },
];

function makeSampleXml(): string {
  const chromaticNotes = [
    ["C", 0, 4],
    ["C", 1, 4],
    ["D", 0, 4],
    ["D", 1, 4],
    ["E", 0, 4],
    ["F", 0, 4],
    ["F", 1, 4],
    ["G", 0, 4],
    ["G", 1, 4],
    ["A", 0, 4],
    ["A", 1, 4],
    ["B", 0, 3],
    ["B", 1, 3], // B#3 == C4
    ["C", -1, 4], // Cb4 == B3
  ]
    .map(
      ([step, alter, octave]) =>
        `<note><pitch><step>${step}</step>${alter !== 0 ? `<alter>${alter}</alter>` : ""}<octave>${octave}</octave></pitch><accidental>sharp</accidental></note>`,
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Old Title</work-title></work>
  <movement-title>Old Movement</movement-title>
  <part-list>
    <score-part id="P1">
      <part-name>Mallet Synthesizer, vocals</part-name>
      <part-abbreviation>Mal. Syn.</part-abbreviation>
    </score-part>
    <score-part id="P2">
      <part-name>Standard Kit, drums</part-name>
      <part-abbreviation>Std. Kit</part-abbreviation>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><key><fifths>0</fifths></key></attributes>
      ${chromaticNotes}
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes><key><fifths>0</fifths></key></attributes>
      <note><unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched></note>
    </measure>
  </part>
</score-partwise>`;
}

describe("fifthsOf", () => {
  test("조표 문자열을 5도권 값으로 바꾼다", () => {
    expect(fifthsOf("Eb minor")).toBe(-6);
    expect(fifthsOf("C major")).toBe(0);
    expect(fifthsOf("F# minor")).toBe(3);
    expect(fifthsOf("Cb major")).toBe(-7);
    expect(fifthsOf("C# major")).toBe(7);
    expect(fifthsOf("Unknown key")).toBeNull();
    expect(fifthsOf("")).toBeNull();
  });
});

describe("correctMusicXml", () => {
  test("모든 조표(-7~7)에서 울리는 음높이를 그대로 유지한다", () => {
    const source = makeSampleXml();
    const expectedMidis = extractMidis(source);

    for (const [fifths, key] of KEYS_BY_FIFTHS) {
      const corrected = correctMusicXml(source, {
        title: "Song",
        key,
        parts: SAMPLE_PARTS,
      });
      expect(corrected).toContain(`<fifths>${fifths}</fifths>`);
      expect(corrected).not.toContain("<accidental>");
      expect(extractMidis(corrected)).toEqual(expectedMidis);
      for (const m of corrected.matchAll(/<alter>(-?\d+)<\/alter>/g)) {
        expect(Math.abs(parseInt(m[1], 10))).toBeLessThanOrEqual(1);
      }
    }
  });

  test("파트 이름과 약칭을 바꾸고 제목을 이스케이프해 넣는다", () => {
    const corrected = correctMusicXml(makeSampleXml(), {
      title: `Rock & Roll <"Live"> '26`,
      key: "Eb minor",
      parts: SAMPLE_PARTS,
    });

    expect(corrected).toContain(
      "<work><work-title>Rock &amp; Roll &lt;&quot;Live&quot;&gt; &apos;26</work-title></work>",
    );
    expect(corrected).not.toContain("<movement-title>");
    expect(corrected).not.toContain("Old Title");
    expect(corrected).toContain("<part-name>Vocals</part-name>");
    expect(corrected).toContain(
      "<part-abbreviation>Vocals</part-abbreviation>",
    );
    expect(corrected).toContain("<part-name>Drums</part-name>");
    expect(corrected).toContain("<part-abbreviation>Drums</part-abbreviation>");
  });

  test("모르는 조에서는 조표와 임시표와 음이름을 건드리지 않는다", () => {
    const source = makeSampleXml();
    const corrected = correctMusicXml(source, {
      title: "Mystery",
      key: "Unknown key",
      parts: SAMPLE_PARTS,
    });

    expect(corrected).toContain("<fifths>0</fifths>");
    expect(corrected).toContain("<accidental>sharp</accidental>");
    expect(extractMidis(corrected)).toEqual(extractMidis(source));
  });
});

describe("removePercussionKeys", () => {
  test("드럼 파트의 key만 지우고 다른 파트의 key는 남긴다", () => {
    const corrected = correctMusicXml(makeSampleXml(), {
      title: "Song",
      key: "Eb minor",
      parts: SAMPLE_PARTS,
    });
    const finalXml = removePercussionKeys(corrected, SAMPLE_PARTS);

    const p1 = /<part id="P1">[\s\S]*?<\/part>/.exec(finalXml)![0];
    const p2 = /<part id="P2">[\s\S]*?<\/part>/.exec(finalXml)![0];
    expect(p1).toContain("<key><fifths>-6</fifths></key>");
    expect(p2).not.toContain("<key>");
  });
});
