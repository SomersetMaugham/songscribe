import { ApiError, request } from "@/lib/api/errors";

// 서버에서만 가져온다. FLAT_API_KEY가 브라우저로 나가면 안 된다.

export const SCORE_LIMIT_REACHED = 402;
/** 이보다 오래된 악보만 지운다. 지금 보고 있는 악보가 사라지지 않게 한다. */
export const SCORE_LIFETIME_MS = 60 * 60 * 1000;

interface FlatScore {
  id: string;
  creationDate: string;
}

function flat(path: string, init: RequestInit = {}) {
  const base = process.env.FLAT_API_URL || "https://api.flat.io/v2";
  return request(`${base}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${process.env.FLAT_API_KEY}`,
      "Content-Type": "application/json",
    },
  });
}

/** 악보를 올리고 ID를 돌려준다. 한도에 걸리면 오래된 악보를 지우고 한 번 더 시도한다. */
export async function publishScore(
  midi: ArrayBuffer,
  title: string,
): Promise<string> {
  try {
    return await createScore(midi, title);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== SCORE_LIMIT_REACHED)
      throw error;
    if ((await deleteExpiredScores()) === 0) throw error;
    // 삭제가 반영될 때까지 잠시 기다린다
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return createScore(midi, title);
  }
}

async function createScore(midi: ArrayBuffer, title: string): Promise<string> {
  const response = await flat("/scores", {
    method: "POST",
    body: JSON.stringify({
      title,
      filename: `${title}.mid`,
      privacy: "public",
      data: Buffer.from(midi).toString("base64"),
      dataEncoding: "base64",
    }),
  });
  const { id } = await response.json();
  return id;
}

/** 수명이 지난 악보를 오래된 것부터 최대 100개 지우고, 지운 개수를 돌려준다. */
export async function deleteExpiredScores(now = Date.now()): Promise<number> {
  const response = await flat(
    "/collections/app/scores?sort=creationDate&direction=asc&limit=100",
  );
  const scores: FlatScore[] = await response.json();
  // 날짜를 읽지 못하면 비교가 거짓이 되어 지우지 않는다
  const expired = scores.filter(
    ({ creationDate }) => now - Date.parse(creationDate) > SCORE_LIFETIME_MS,
  );

  let deleted = 0;
  for (const { id } of expired) {
    try {
      await flat(`/scores/${id}`, { method: "DELETE" });
      deleted++;
    } catch (error) {
      console.error(`Failed to delete score ${id}:`, error);
    }
  }
  return deleted;
}
