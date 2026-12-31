import JSZip from "jszip";
import { isStemName, Stem, stemInfo, StemName } from "@/lib/stems";
import type { MidiAdjustments, SeparationMode } from "@/lib/types";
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

export interface SeparationRequest {
  file: File;
  mode: SeparationMode;
  tempo: number;
  startTime?: number;
  endTime?: number;
}

/** 음원을 스템으로 나눈다. 모든 스템을 다 읽은 뒤에 돌려준다. */
export async function separate({
  file,
  mode,
  tempo,
  startTime,
  endTime,
}: SeparationRequest): Promise<Stem[]> {
  const fields = {
    audio_file: file,
    tempo: `${tempo}`,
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

export async function convertToMidi(
  stem: Pick<Stem, "name" | "audioBlob">,
  tempo: number,
  adjustments?: MidiAdjustments,
): Promise<Blob> {
  // 백엔드는 이 이름으로 임시 파일을 만들고, 답한 뒤 다음 요청과 동시에 지운다.
  // 이름이 같으면 새로고침으로 버려진 앞 요청의 정리가 새 요청의 파일까지 지운다
  const id = Math.random().toString(36).slice(2);
  const response = await post("/audio-to-midi", {
    audio_file: new File([stem.audioBlob], `${stem.name}-${id}`, {
      type: stem.audioBlob.type,
    }),
    tempo: `${tempo}`,
    ...adjustments,
    percussion: stemInfo(stem.name).percussion ? "true" : undefined,
  });
  return response.blob();
}

function newStem(name: StemName, audioBlob: Blob): Stem {
  return { name, audioBlob, midi: { status: "pending" } };
}
