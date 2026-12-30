import JSZip from "jszip";
import type { Stem } from "@/lib/stems";
import { downloadBlob } from "./downloadBlob";

export async function zipAllParts(
  stems: Stem[],
  songName: string,
): Promise<void> {
  const zip = new JSZip();
  for (const { name, audioBlob, midi } of stems) {
    zip.file(`${name}_audio.mp3`, audioBlob);
    if (midi.status === "ready") zip.file(`${name}_midi.mid`, midi.blob);
  }
  downloadBlob(
    await zip.generateAsync({ type: "blob" }),
    `${songName}_parts.zip`,
  );
}
