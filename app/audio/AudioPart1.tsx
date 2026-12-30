"use client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import FileUpload, { AUDIO_EXTENSIONS } from "@/components/FileUpload";
import { useToast } from "@/hooks/use-toast";
import { useTranscription } from "@/app/audio/AudioProvider";

export default function AudioPart1() {
  const { chooseSong } = useTranscription();
  const { toast } = useToast();

  function handleSongLinkSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.target as HTMLFormElement);
    const songLink = formData.get("song-link") as string;

    if (isValidYouTubeUrl(songLink)) {
      chooseSong({ audio_link: songLink });
    } else {
      toast({
        variant: "destructive",
        title: "Uh oh! Invalid URL!",
        description: "Please input a valid YouTube URL.",
      });
    }
  }

  // 끌어다 놓은 파일에는 input의 accept가 적용되지 않는다
  function handleFile(file: File | null) {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (AUDIO_EXTENSIONS.some((extension) => name.endsWith(extension))) {
      chooseSong({ audio_file: file });
    } else {
      toast({
        variant: "destructive",
        title: "Uh oh! Unsupported File!",
        description: "Please choose an MP3, WAV, OGG or FLAC file.",
      });
    }
  }

  return (
    <div className="h-min w-full max-w-[500px] rounded-2xl bg-accent p-6 shadow-lg lg:w-3/4 lg:p-8 dark:shadow-stone-950">
      <form onSubmit={handleSongLinkSubmit}>
        <Label
          htmlFor="song-link"
          className="font-heading mx-auto block w-max text-base font-semibold"
        >
          Upload a song link
        </Label>
        <Input
          id="song-link"
          name="song-link"
          type="text"
          placeholder="https://youtu.be/dQw4w9WgXcQ"
          className="mt-2"
        />
      </form>
      <span className="font-heading mx-auto mt-4 block w-max font-semibold">
        OR
      </span>
      <FileUpload setFile={handleFile} />
    </div>
  );
}

function isValidYouTubeUrl(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    const hostname = url.hostname.replace("www.", "");

    if (hostname === "youtube.com" || hostname === "m.youtube.com") {
      return url.pathname === "/watch" && url.searchParams.has("v");
    } else if (hostname === "youtu.be") {
      return url.pathname.length > 1;
    }
    return false;
  } catch {
    // Invalid URL
    return false;
  }
}
