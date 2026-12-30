import { useEffect, useState } from "react";

/** 음원 길이(초). 읽는 중이거나 브라우저가 읽지 못하는 형식이면 null */
export function useAudioDuration(file: File | undefined): number | null {
  const [loaded, setLoaded] = useState<{ file: File; seconds: number }>();

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration))
        setLoaded({ file, seconds: audio.duration });
    };
    audio.src = url;
    return () => {
      audio.onloadedmetadata = null;
      audio.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return loaded && loaded.file === file ? loaded.seconds : null;
}
