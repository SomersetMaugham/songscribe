"use client";
import { useRef } from "react";
import Image from "next/image";
import { Input } from "@/components/ui/input";

export const AUDIO_EXTENSIONS = [".mp3", ".wav", ".ogg", ".flac"];

interface Props {
  setFile: (file: File | null) => void;
}

export default function FileUpload({ setFile }: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleBrowseClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    setFile(files[0]);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setFile(e.dataTransfer.files[0]);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onClick={handleBrowseClick}
      className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-lg border-4 border-dashed border-border bg-input px-5 py-12"
    >
      <Input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept={AUDIO_EXTENSIONS.join(", ")}
        className="hidden"
      />
      <Image
        src="/cloud-upload-icon.webp"
        alt="cloud upload"
        width={64}
        height={64}
        className="size-16 dark:opacity-30 dark:saturate-200"
      />
      <p className="text-sm text-muted-foreground select-none lg:text-base">
        Drag files here or {/* 누르면 바깥 상자의 onClick이 파일 창을 연다 */}
        <button
          type="button"
          className="font-semibold text-yellow-800 dark:text-yellow-500"
        >
          browse
        </button>
      </p>
      <p className="text-xs text-muted-foreground select-none">
        MP3, WAV, OGG or FLAC
      </p>
    </div>
  );
}
