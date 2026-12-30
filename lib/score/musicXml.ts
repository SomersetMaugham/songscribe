export interface PartInfo {
  name: string;
  title: string;
  percussion?: boolean;
}

const MAJOR_FIFTHS: Record<string, number> = {
  Cb: -7,
  Gb: -6,
  Db: -5,
  Ab: -4,
  Eb: -3,
  Bb: -2,
  F: -1,
  C: 0,
  G: 1,
  D: 2,
  A: 3,
  E: 4,
  B: 5,
  "F#": 6,
  "C#": 7,
};

const MINOR_FIFTHS: Record<string, number> = {
  Ab: -7,
  Eb: -6,
  Bb: -5,
  F: -4,
  C: -3,
  G: -2,
  D: -1,
  A: 0,
  E: 1,
  B: 2,
  "F#": 3,
  "C#": 4,
  "G#": 5,
  "D#": 6,
  "A#": 7,
};

const STEP_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const FIFTHS_STEPS = "FCGDAEB";

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function unescapeXml(text: string): string {
  return text
    .replaceAll("&apos;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&gt;", ">")
    .replaceAll("&lt;", "<")
    .replaceAll("&amp;", "&");
}

export function fifthsOf(key: string): number | null {
  const match = /^\s*([A-Ga-g][#b]?)\s+(major|minor)\s*$/i.exec(key);
  if (!match) return null;
  const tonic = match[1][0].toUpperCase() + match[1].slice(1);
  const scale = match[2].toLowerCase();
  const table = scale === "major" ? MAJOR_FIFTHS : MINOR_FIFTHS;
  return Object.hasOwn(table, tonic) ? table[tonic] : null;
}

function buildSpellingTable(
  fifths: number,
): Array<{ step: string; alter: number }> {
  const lo = Math.max(-7, Math.min(1, fifths - 3));
  const table = new Array<{ step: string; alter: number }>(12);
  for (let k = lo; k < lo + 12; k++) {
    const stepIndex = (((k + 1) % 7) + 7) % 7;
    const step = FIFTHS_STEPS[stepIndex];
    const alter = Math.floor((k + 1) / 7);
    const pc = (((STEP_SEMITONE[step] + alter) % 12) + 12) % 12;
    table[pc] = { step, alter };
  }
  return table;
}

export function correctMusicXml(
  xml: string,
  { title, key, parts }: { title: string; key: string; parts: PartInfo[] },
): string {
  let result = xml.replace(
    /<score-part\b[^>]*>[\s\S]*?<\/score-part>/g,
    (block) => {
      const nameMatch = /<part-name(?:\s[^>]*)?>([\s\S]*?)<\/part-name>/.exec(
        block,
      );
      if (!nameMatch) return block;
      const rawName = unescapeXml(nameMatch[1]).trim();
      // webmscore는 "악기 이름, 트랙 이름" 형식으로 파트 이름을 만든다
      const trackName = rawName.includes(",")
        ? rawName.slice(rawName.lastIndexOf(",") + 1).trim()
        : rawName;
      const part = parts.find((p) => p.name === trackName);
      if (!part) return block;
      const escapedTitle = escapeXml(part.title);
      return block
        .replace(
          /(<part-name(?:\s[^>]*)?>)[\s\S]*?(<\/part-name>)/,
          `$1${escapedTitle}$2`,
        )
        .replace(
          /(<part-abbreviation(?:\s[^>]*)?>)[\s\S]*?(<\/part-abbreviation>)/,
          `$1${escapedTitle}$2`,
        );
    },
  );

  result = result
    .replace(/<work\b[^>]*>[\s\S]*?<\/work>\s*/g, "")
    .replace(/<work\b[^>]*\/>\s*/g, "")
    .replace(/<movement-title\b[^>]*>[\s\S]*?<\/movement-title>\s*/g, "")
    .replace(/<movement-title\b[^>]*\/>\s*/g, "")
    .replace(
      /(<score-partwise\b[^>]*>)/,
      `$1\n  <work><work-title>${escapeXml(title)}</work-title></work>`,
    );

  const fifths = fifthsOf(key);
  if (fifths === null) return result;

  const spelling = buildSpellingTable(fifths);

  result = result
    .replace(/(<fifths\b[^>]*>)[^<]*(<\/fifths>)/g, `$1${fifths}$2`)
    .replace(/<accidental\b[^>]*>[\s\S]*?<\/accidental>\s*/g, "")
    .replace(/<accidental\b[^>]*\/>\s*/g, "")
    .replace(/<pitch\b[^>]*>([\s\S]*?)<\/pitch>/g, (pitchBlock, inner) => {
      const stepMatch = /<step>([A-G])<\/step>/.exec(inner);
      const octaveMatch = /<octave>(-?\d+)<\/octave>/.exec(inner);
      if (!stepMatch || !octaveMatch) return pitchBlock;
      const alterMatch = /<alter>(-?\d+)<\/alter>/.exec(inner);
      const step = stepMatch[1];
      const alter = alterMatch ? parseInt(alterMatch[1], 10) : 0;
      const octave = parseInt(octaveMatch[1], 10);

      const midi = (octave + 1) * 12 + STEP_SEMITONE[step] + alter;
      const pc = ((midi % 12) + 12) % 12;
      const target = spelling[pc];
      const newOctave =
        (midi - STEP_SEMITONE[target.step] - target.alter) / 12 - 1;
      const alterTag =
        target.alter !== 0 ? `<alter>${target.alter}</alter>` : "";

      return `<pitch><step>${target.step}</step>${alterTag}<octave>${newOctave}</octave></pitch>`;
    });

  return result;
}

export function removePercussionKeys(xml: string, parts: PartInfo[]): string {
  const percussionTitles = new Set(
    parts.filter((p) => p.percussion).map((p) => p.title),
  );
  if (percussionTitles.size === 0) return xml;

  const percussionIds = new Set<string>();
  const scorePartRegex =
    /<score-part\b[^>]*\bid=(["'])([^"']+)\1[^>]*>([\s\S]*?)<\/score-part>/g;
  for (const match of xml.matchAll(scorePartRegex)) {
    const id = match[2];
    const nameMatch = /<part-name(?:\s[^>]*)?>([\s\S]*?)<\/part-name>/.exec(
      match[3],
    );
    if (nameMatch && percussionTitles.has(unescapeXml(nameMatch[1]).trim())) {
      percussionIds.add(id);
    }
  }
  if (percussionIds.size === 0) return xml;

  return xml.replace(
    /<part\b[^>]*\bid=(["'])([^"']+)\1[^>]*>[\s\S]*?<\/part>/g,
    (partBlock, _quote, id) => {
      if (!percussionIds.has(id)) return partBlock;
      return partBlock
        .replace(/<key\b[^>]*>[\s\S]*?<\/key>\s*/g, "")
        .replace(/<key\b[^>]*\/>\s*/g, "");
    },
  );
}
