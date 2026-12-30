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

function extractPitches(xml: string): string[] {
  const result: string[] = [];
  for (const m of xml.matchAll(/<pitch>([\s\S]*?)<\/pitch>/g)) {
    const step = /<step>([A-G])<\/step>/.exec(m[1])![1];
    const alterMatch = /<alter>(-?\d+)<\/alter>/.exec(m[1]);
    const alter = alterMatch ? parseInt(alterMatch[1], 10) : 0;
    const octave = /<octave>(-?\d+)<\/octave>/.exec(m[1])![1];
    const accidental =
      alter === 1 ? "#" : alter === -1 ? "b" : `${alter || ""}`;
    result.push(`${step}${accidental}${octave}`);
  }
  return result;
}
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

  test("조표에 맞춰 이명동음을 정확한 음이름으로 다시 쓴다", () => {
    const makeNoteXml = (
      step: string,
      alter: number,
      octave: number,
    ) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>vocals</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><key><fifths>0</fifths></key></attributes>
      <note><pitch><step>${step}</step>${alter !== 0 ? `<alter>${alter}</alter>` : ""}<octave>${octave}</octave></pitch></note>
    </measure>
  </part>
</score-partwise>`;

    expect(
      extractPitches(
        correctMusicXml(makeNoteXml("B", 0, 3), {
          title: "Song",
          key: "Cb major",
          parts: SAMPLE_PARTS,
        }),
      ),
    ).toEqual(["Cb4"]);

    const ebMinorXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>vocals</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><key><fifths>0</fifths></key></attributes>
    <note><pitch><step>D</step><alter>1</alter><octave>4</octave></pitch></note>
    <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch></note>
  </measure></part>
</score-partwise>`;
    expect(
      extractPitches(
        correctMusicXml(ebMinorXml, {
          title: "Song",
          key: "Eb minor",
          parts: SAMPLE_PARTS,
        }),
      ),
    ).toEqual(["Eb4", "Gb4"]);

    const cSharpMajorXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>vocals</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><key><fifths>0</fifths></key></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch></note>
    <note><pitch><step>F</step><octave>4</octave></pitch></note>
  </measure></part>
</score-partwise>`;
    expect(
      extractPitches(
        correctMusicXml(cSharpMajorXml, {
          title: "Song",
          key: "C# major",
          parts: SAMPLE_PARTS,
        }),
      ),
    ).toEqual(["B#3", "E#4"]);

    expect(
      extractPitches(
        correctMusicXml(makeNoteXml("C", 1, 4), {
          title: "Song",
          key: "A minor",
          parts: SAMPLE_PARTS,
        }),
      ),
    ).toEqual(["C#4"]);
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

  test("제목과 파트 이름에 치환 특수문자($&, $1, $$)가 있어도 그대로 넣는다", () => {
    const corrected = correctMusicXml(makeSampleXml(), {
      title: "Cash$& $1 $'s",
      key: "C major",
      parts: [
        { name: "vocals", title: "Lead $& $1 $$", percussion: false },
        { name: "drums", title: "Drums", percussion: true },
      ],
    });

    expect(corrected).toContain(
      "<work><work-title>Cash$&amp; $1 $&apos;s</work-title></work>",
    );
    expect(corrected).toContain("<part-name>Lead $&amp; $1 $$</part-name>");
    expect(corrected).toContain(
      "<part-abbreviation>Lead $&amp; $1 $$</part-abbreviation>",
    );
  });

  test("음자리표를 파트 첫 attributes에만 남기고 두 단 보표는 G2·F4로 고정한다", () => {
    const clefXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Grand Piano, piano</part-name></score-part>
    <score-part id="P2"><part-name>Bass, bass</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths></key>
        <staves>2</staves>
        <clef number="1">
          <sign>F</sign>
          <line>4</line>
        </clef>
        <clef number="2">
          <sign>G</sign>
          <line>2</line>
        </clef>
      </attributes>
      <note><pitch><step>F</step><alter>1</alter><octave>2</octave></pitch></note>
      <attributes>
        <clef number="1">
          <sign>F</sign>
          <line>4</line>
        </clef>
      </attributes>
      <note><pitch><step>D</step><alter>1</alter><octave>4</octave></pitch></note>
    </measure>
    <measure number="2">
      <attributes>
        <clef number="2">
          <sign>G</sign>
          <line>2</line>
        </clef>
      </attributes>
      <note><pitch><step>C</step><octave>3</octave></pitch></note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths></key>
        <clef>
          <sign>F</sign>
          <line>4</line>
        </clef>
      </attributes>
      <note><pitch><step>E</step><octave>2</octave></pitch></note>
    </measure>
    <measure number="2">
      <attributes>
        <time><beats>3</beats><beat-type>4</beat-type></time>
        <clef>
          <sign>G</sign>
          <line>2</line>
        </clef>
      </attributes>
      <note><pitch><step>G</step><octave>2</octave></pitch></note>
    </measure>
  </part>
</score-partwise>`;

    const parts: PartInfo[] = [
      { name: "piano", title: "Piano" },
      { name: "bass", title: "Bass" },
    ];
    const expectedMidis = extractMidis(clefXml);

    for (const key of ["Eb minor", "Unknown key"]) {
      const corrected = correctMusicXml(clefXml, {
        title: "Clef Test",
        key,
        parts,
      });
      const p1 = /<part id="P1">[\s\S]*?<\/part>/.exec(corrected)![0];
      const p2 = /<part id="P2">[\s\S]*?<\/part>/.exec(corrected)![0];

      expect(extractMidis(corrected)).toEqual(expectedMidis);

      expect(p1).toContain(
        '<clef number="1"><sign>G</sign><line>2</line></clef>',
      );
      expect(p1).toContain(
        '<clef number="2"><sign>F</sign><line>4</line></clef>',
      );
      expect(p1.match(/<clef\b/g)).toHaveLength(2);
      expect(p1.match(/<attributes\b/g)).toHaveLength(1);

      expect(p2).toMatch(
        /<clef>\s*<sign>F<\/sign>\s*<line>4<\/line>\s*<\/clef>/,
      );
      expect(p2.match(/<clef\b/g)).toHaveLength(1);
      expect(p2).toContain(
        "<time><beats>3</beats><beat-type>4</beat-type></time>",
      );
    }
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
