import { ApiError, YouTubeError } from "@/lib/api/errors";

/** 음원을 받거나 분리하다 난 오류를 사용자에게 보일 문구로 바꾼다. */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) return "Failed to isolate audio.";
  if (error.unreachable) return "Make sure the backend server is running.";
  if (error instanceof YouTubeError) {
    return error.tooLong
      ? "This video is longer than 6 minutes. Please choose a shorter one or upload your song as a file instead."
      : "Unable to download from YouTube. Please upload your song as a file instead.";
  }

  switch (error.status) {
    case 400:
      return "Invalid Form Data.";
    case 401:
      return "Forbidden. Please try again later.";
    case 404:
      return "Endpoint not Found.";
    case 422:
      return "Invalid Form Syntax.";
    case 500:
      return "Internal Server Error.";
    default:
      return "Failed to isolate audio.";
  }
}
