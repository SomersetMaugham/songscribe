import { Midi, Track } from "tonejs-midi-fix";
import { isStemName, stemInfo } from "@/lib/stems";

/** 이 거리(16분음표 = 1) 안에서 시작한 음들은 함께 친 화음으로 본다. */
const CHORD_WINDOW = 0.5;
/** 8분음표 자리에서 이만큼 벗어나야 16분음표 엇박으로 적는다. */
const EIGHTH_REACH = 0.7;
/** 다음 음까지 이 칸 수 이하로 비면 쉼표 대신 앞 음을 늘인다. */
const LONGEST_FILLED_GAP = 2;
/** 북소리에는 길이가 없으므로 다음 소리까지, 길어도 4분음표로 적는다. */
const LONGEST_HIT = 4;
const MIDDLE_C = 60;
/** 한 보표의 음이 이 비율보다 적으면 보표를 하나 더 만들지 않는다. */
const SMALLEST_STAFF = 0.08;

interface Note {
  midi: number;
  /** 위치와 길이의 단위는 모두 16분음표다. */
  start: number;
  end: number;
  velocity: number;
}

interface Chord {
  /** 실제로 친 때 */
  start: number;
  /** 악보에 적을 칸 */
  cell: number;
  end: number;
  notes: Note[];
}

/**
 * 사람이 연주한 음을 읽기 쉬운 16분음표 격자의 악보로 정리한다. 함께 친 음은 시작과 길이를
 * 맞추고, 짧은 틈과 겹침을 없앤다. 두 단으로 적는 스템은 보표마다 따로 정리하고 트랙을
 * 둘로 나눈다. 템포·박자표·조표·트랙 이름·채널은 그대로 유지한다.
 */
export function quantizeMidi(midi: ArrayBuffer): ArrayBuffer {
  const parsed = new Midi(midi);
  const step = parsed.header.ppq / 4;

  for (const track of [...parsed.tracks]) {
    const notes = track.notes.map((note) => ({
      midi: note.midi,
      start: note.ticks / step,
      end: (note.ticks + note.durationTicks) / step,
      velocity: note.velocity,
    }));
    const isPercussion = track.instrument.percussion;
    const staves = splitStaves(
      notes,
      isStemName(track.name) ? stemInfo(track.name).twoStaves : undefined,
    );

    track.notes = [];
    staves.forEach((staff, index) => {
      const target = index === 0 ? track : addSecondStaff(parsed, track);
      for (const { cell, end, notes } of setLengths(
        findChords(staff),
        isPercussion,
      )) {
        for (const note of notes) {
          target.addNote({
            midi: note.midi,
            ticks: Math.round(cell * step),
            durationTicks: Math.round((end - cell) * step),
            velocity: note.velocity,
          });
        }
      }
    });
  }

  const bytes = parsed.toArray();
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer;
}

/** 두 단으로 적을 음을 높은 보표와 낮은 보표로 나눈다. 비는 보표는 만들지 않는다. */
function splitStaves(notes: Note[], by?: "hands" | "singers"): Note[][] {
  if (!by) return [notes];
  const isHigh =
    by === "singers"
      ? followSingers(notes)
      : (note: Note) => note.midi >= MIDDLE_C;
  const high = notes.filter((note) => isHigh(note));
  const low = notes.filter((note) => !isHigh(note));
  const smaller = Math.min(high.length, low.length);
  return smaller < notes.length * SMALLEST_STAFF ? [notes] : [high, low];
}

/**
 * 함께 부르면 위아래로 나누고, 혼자 부르면 바로 앞 음과 더 가까운 쪽이 이어 부른 것으로 본다.
 * 한 사람의 가락이 가온다를 넘나들어도 한 보표에 남는다.
 */
function followSingers(notes: Note[]): (note: Note) => boolean {
  const high = new Set<Note>();
  let lastHigh = MIDDLE_C + 7;
  let lastLow = MIDDLE_C - 7;
  for (const note of [...notes].sort((a, b) => a.start - b.start)) {
    const partner = notes.find(
      (other) =>
        other.midi !== note.midi &&
        Math.min(note.end, other.end) - Math.max(note.start, other.start) >
          CHORD_WINDOW,
    );
    const isHigh = partner
      ? note.midi > partner.midi
      : Math.abs(note.midi - lastHigh) < Math.abs(note.midi - lastLow);
    if (isHigh) {
      high.add(note);
      lastHigh = note.midi;
    } else {
      lastLow = note.midi;
    }
  }
  return (note) => high.has(note);
}

/** MuseScore는 이름과 채널이 같은 이웃한 피아노 트랙 둘을 두 단 보표 하나로 읽는다. */
function addSecondStaff(midi: Midi, track: Track): Track {
  const second = midi.addTrack();
  second.name = track.name;
  second.channel = track.channel;
  track.instrument.number = 0;
  second.instrument.number = 0;
  midi.tracks.pop();
  midi.tracks.splice(midi.tracks.indexOf(track) + 1, 0, second);
  return second;
}

function findChords(notes: Note[]): Chord[] {
  const groups: Note[][] = [];
  for (const note of [...notes].sort((a, b) => a.start - b.start)) {
    const group = groups.at(-1);
    if (group && note.start - group[0].start < CHORD_WINDOW) group.push(note);
    else groups.push([note]);
  }

  const chords: Chord[] = [];
  for (const group of groups) {
    const start =
      group.reduce((sum, note) => sum + note.start, 0) / group.length;
    const previous = chords.at(-1);
    let cell = simplestCell(start);
    if (previous && cell <= previous.cell) {
      // 쉬운 자리를 두 화음이 다투면 둘 다 실제로 더 가까운 칸에 적는다
      cell = Math.max(cell, Math.round(start));
      const earlier = Math.round(previous.start);
      const taken = chords.at(-2)?.cell ?? -1;
      if (cell === previous.cell && earlier < cell && earlier > taken)
        previous.cell = earlier;
    }
    if (previous && cell <= previous.cell) {
      previous.notes = keepLongest([...previous.notes, ...group]);
    } else {
      chords.push({ start, cell, end: cell + 1, notes: keepLongest(group) });
    }
  }
  return chords;
}

function setLengths(chords: Chord[], isPercussion: boolean): Chord[] {
  return chords.map((chord, index) => {
    const { cell, notes } = chord;
    const next = chords[index + 1]?.cell ?? Infinity;
    if (isPercussion)
      return { ...chord, end: Math.min(next, cell + LONGEST_HIT) };
    const played = Math.max(...notes.map((note) => note.end));
    const end = Math.max(cell + 1, simplestCell(played));
    return { ...chord, end: next - end <= LONGEST_FILLED_GAP ? next : end };
  });
}

/** 가장 가까운 8분음표 자리. 거기서 멀면 16분음표 자리다. */
function simplestCell(position: number): number {
  const eighth = Math.round(position / 2) * 2;
  return Math.abs(position - eighth) <= EIGHTH_REACH
    ? eighth
    : Math.round(position);
}

/** 화음 안에서 같은 음높이는 가장 긴 것 하나만 남긴다. */
function keepLongest(notes: Note[]): Note[] {
  const byPitch = new Map<number, Note>();
  for (const note of notes) {
    const kept = byPitch.get(note.midi);
    if (!kept || note.end - note.start > kept.end - kept.start)
      byPitch.set(note.midi, note);
  }
  return [...byPitch.values()];
}
