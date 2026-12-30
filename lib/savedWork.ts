import { isStemName, MidiState, StemName } from "@/lib/stems";
import type { AudioFormData, MidiAdjustments } from "@/lib/types";

/** 아직 못 끝낸 변환은 이어 할 수 있도록 설정과 함께 남긴다. */
export type SavedMidi =
  | { status: "pending"; adjustments?: MidiAdjustments }
  | Exclude<MidiState, { status: "pending" | "converting" }>;

export interface SavedStem {
  name: StemName;
  audioBlob: Blob;
  midi: SavedMidi;
}

export interface SavedWork {
  id: string;
  form: AudioFormData;
  stems: SavedStem[];
}

interface Summary {
  id: string;
  form: AudioFormData;
  names: string[];
}

const DATABASE = "songscribe";
const STORE = "work";
/** 저장하는 모양이 바뀌면 올린다. 옛 작업은 읽지 않고 버린다. */
const VERSION = 1;

const audioKey = (name: string) => `audio/${name}`;
const midiKey = (name: string) => `midi/${name}`;

/** 마지막 작업 하나를 저장한다. 앞서 저장한 작업은 지워진다. */
export async function saveWork({ id, form, stems }: SavedWork): Promise<void> {
  await transact("readwrite", (store) => {
    store.clear();
    const names = stems.map(({ name }) => name);
    store.put({ id, form, names } satisfies Summary, "summary");
    for (const { name, audioBlob, midi } of stems) {
      store.put(audioBlob, audioKey(name));
      store.put(midi, midiKey(name));
    }
  });
}

/**
 * 스템 하나의 MIDI만 바꾼다. 큰 음원은 다시 쓰지 않는다.
 * 다른 탭이 저장한 작업을 덮었으면 아무것도 쓰지 않고 false를 돌려준다.
 */
export async function saveMidi(
  id: string,
  name: StemName,
  midi: SavedMidi,
): Promise<boolean> {
  let isCurrent = false;
  await transact("readwrite", (store) => {
    const request = store.get("summary");
    request.onsuccess = () => {
      const summary: Summary | undefined = request.result;
      isCurrent = summary?.id === id;
      if (!isCurrent) return;
      // 오류 객체는 저장하지 못할 수 있고, 다음에 열 때는 이유도 낡았다
      const value =
        midi.status === "failed" ? { ...midi, error: undefined } : midi;
      store.put(value, midiKey(name));
    };
  });
  return isCurrent;
}

export async function loadWork(): Promise<SavedWork | null> {
  const entries = new Map<IDBValidKey, unknown>();
  await transact("readonly", (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      entries.set(cursor.key, cursor.value);
      cursor.continue();
    };
  });

  const summary = entries.get("summary") as Summary | undefined;
  if (!summary) return null;
  const stems = summary.names.filter(isStemName).map((name) => ({
    name,
    audioBlob: entries.get(audioKey(name)) as Blob,
    midi: entries.get(midiKey(name)) as SavedMidi,
  }));
  return { id: summary.id, form: summary.form, stems };
}

export async function deleteWork(): Promise<void> {
  await transact("readwrite", (store) => {
    store.clear();
  });
}

/** 트랜잭션 하나를 끝까지 기다린다. 도중에 실패하면 아무것도 바뀌지 않는다. */
async function transact(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => void,
): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      work(transaction.objectStore(STORE));
    });
  } finally {
    database.close();
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (database.objectStoreNames.contains(STORE))
        database.deleteObjectStore(STORE);
      database.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
