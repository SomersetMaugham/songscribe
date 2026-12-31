/** 서버가 오류로 답했거나(status) 서버에 닿지 못했다(status 없음). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get unreachable() {
    return this.status === undefined;
  }
}

/** 백엔드가 YouTube에서 음원을 받지 못했다. 분리 실패와 안내가 다르다. */
export class YouTubeError extends ApiError {
  constructor(message: string, status?: number) {
    super(message, status);
    this.name = "YouTubeError";
  }

  /** 백엔드는 6분이 넘는 영상을 받지 않는다. 다른 실패와 상태 코드가 같아 문구로 가린다. */
  get tooLong() {
    return this.message.includes("Song is too long");
  }
}

/** 성공 응답만 돌려주는 fetch. 그 밖의 모든 결과는 ApiError다. */
export async function request(
  url: string,
  init: RequestInit,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new ApiError(error instanceof Error ? error.message : "Unreachable");
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new ApiError(body || response.statusText, response.status);
  }
  return response;
}
