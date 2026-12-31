import JSZip from "jszip";
import { isStemName, Stem, stemInfo, StemName } from "@/lib/stems";
import type { Beat, MidiAdjustments, SeparationMode } from "@/lib/types";
import { ApiError, request, YouTubeError } from "./errors";

function post(path: string, fields: Record<string, string | Blob | undefined>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value !== undefined) body.append(name, value);
  }
  return request(`${process.env.NEXT_PUBLIC_API_BASE_URL}${path}`, {
    method: "POST",
    mode: "cors",
    body,
  });
}

export async function downloadYouTubeAudio(url: string): Promise<File> {
  const response = await post("/yt-to-mp3", { youtube_url: url }).catch(
    (error) => {
      if (error instanceof ApiError && !error.unreachable)
        throw new YouTubeError(error.message, error.status);
      throw error;
    },
  );
  const blob = await response.blob();
  return new File([blob], "youtube_audio.mp3", { type: blob.type });
}

interface SectionRequest {
  file: File;
  startTime?: number;
  endTime?: number;
}

export interface Section {
  /** 요청한 구간을 담는 마디들의 시작과 끝(초) */
  start: number;
  end: number;
  /** `start`부터 잰 박의 위치 */
  beats: Beat[];
}

/** 박과 마디를 찾는다. `tempo`를 주면 그 근처의 빠르기에서만 찾는다. */
export async function findBeats({
  file,
  startTime,
  endTime,
  tempo,
}: SectionRequest & { tempo?: number }): Promise<Section> {
  const response = await post("/beats", {
    audio_file: file,
    tempo: tempo ? `${tempo}` : undefined,
    start_time: startTime ? `${startTime}` : undefined,
    end_time: endTime ? `${endTime}` : undefined,
  });
  return response.json();
}

export interface SeparationRequest extends SectionRequest {
  mode: SeparationMode;
}

/** 음원을 두 시각에서 자르고 스템으로 나눈다. 모든 스템을 다 읽은 뒤에 돌려준다. */
export async function separate({
  file,
  mode,
  startTime,
  endTime,
}: SeparationRequest): Promise<Stem[]> {
  const fields = {
    audio_file: file,
    start_time: startTime ? `${startTime}` : undefined,
    end_time: endTime ? `${endTime}` : undefined,
  };

  if (mode === "Solo") {
    const response = await post("/align-audio", fields);
    return [newStem("no_vocals", await response.blob())];
  }

  const response = await post("/split-audio", {
    ...fields,
    separation_mode: mode,
  });
  return readStems(await response.arrayBuffer());
}

export async function readStems(archive: ArrayBuffer): Promise<Stem[]> {
  const zip = await JSZip.loadAsync(archive);
  const stems = await Promise.all(
    Object.values(zip.files).map(async (entry) => {
      const name = entry.name.split(".")[0];
      if (!isStemName(name)) throw new Error(`Unknown stem: ${entry.name}`);
      return newStem(name, await entry.async("blob"));
    }),
  );
  if (stems.length === 0) throw new Error("The archive has no stems");
  return stems;
}

/** 음을 연주된 시각 그대로 담은 MIDI를 돌려준다. 악보의 박에 맞추는 일은 합칠 때 한다. */
export async function convertToMidi(
  stem: Pick<Stem, "name" | "audioBlob">,
  tempo: number,
  adjustments?: MidiAdjustments,
): Promise<Blob> {
  // 백엔드는 이 이름으로 임시 파일을 만들고, 답한 뒤 다음 요청과 동시에 지운다.
  // 이름이 같으면 새로고침으로 버려진 앞 요청의 정리가 새 요청의 파일까지 지운다
  const id = Math.random().toString(36).slice(2);
  const { percussion, range } = stemInfo(stem.name);
  const response = await post("/audio-to-midi", {
    audio_file: new File([stem.audioBlob], `${stem.name}-${id}`, {
      type: stem.audioBlob.type,
    }),
    tempo: `${tempo}`,
    minimum_frequency: range && `${range[0]}`,
    maximum_frequency: range && `${range[1]}`,
    ...adjustments,
    percussion: percussion ? "true" : undefined,
  });
  return response.blob();
}

function newStem(name: StemName, audioBlob: Blob): Stem {
  return { name, audioBlob, midi: { status: "pending" } };
}
