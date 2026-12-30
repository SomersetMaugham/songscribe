import { useEffect, useRef } from "react";
import { Roll } from "@/utils/midiRoll";
import { createRollPlayer, RollPlayer } from "@/utils/rollPlayer";

interface Options {
  title: string;
  roll: Roll | null;
  isPlaying: boolean;
  volume: number;
  pan: number;
}

/**
 * 피아노 롤의 MIDI를 재생하는 함수를 돌려준다. 재생을 시작했으면 true로 끝난다.
 * `isPlaying`이 false가 되거나 스템이 바뀌거나 화면을 떠나면 멈춘다.
 */
export function useRollPlayer({
  title,
  roll,
  isPlaying,
  volume,
  pan,
}: Options): (startTime: number) => Promise<boolean> {
  const playerRef = useRef<RollPlayer | null>(null);
  const isPercussion = roll?.isPercussion ?? false;

  useEffect(
    () => () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    },
    [title, isPercussion],
  );

  useEffect(() => {
    if (!isPlaying) playerRef.current?.stop();
  }, [isPlaying]);

  useEffect(() => {
    playerRef.current?.setMix(volume, pan);
  }, [volume, pan]);

  return async (startTime) => {
    if (!roll) return false;
    // 처음 재생할 때 만든다. 그 전에는 샘플을 받지 않는다
    playerRef.current ??= createRollPlayer(title, isPercussion);
    playerRef.current.setMix(volume, pan);
    return playerRef.current.play(roll.notes, startTime);
  };
}
