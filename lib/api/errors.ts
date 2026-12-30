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
