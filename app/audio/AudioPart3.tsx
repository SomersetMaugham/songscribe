"use client";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Options } from "@/app/audio/audioFlow";
import { useTranscription } from "@/app/audio/AudioProvider";
import { createOptionsSchema, OptionsValues } from "@/app/audio/optionsSchema";
import { useAudioDuration } from "@/hooks/use-audio-duration";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Button } from "@/components/ui/button";

/** YouTube 링크에 백엔드가 두는 제한과 같다. 파일은 막지 않고 알리기만 한다. */
const LONG_SECTION_SECONDS = 360;

export default function AudioPart3({
  onSubmit,
}: {
  onSubmit: (options: Options) => void;
}) {
  const { audioForm } = useTranscription();
  const song = audioForm.audio_file;
  const duration = useAudioDuration(song);
  const form = useForm<OptionsValues>({
    resolver: zodResolver(createOptionsSchema(duration)),
    defaultValues: {},
  });
  const [start, end] = useWatch({
    control: form.control,
    name: ["start_time", "end_time"],
  });
  const isLong =
    duration !== null &&
    (end ?? duration) - (start ?? 0) > LONG_SECTION_SECONDS;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex w-full flex-col items-center justify-center space-y-8"
      >
        <div className="w-full max-w-[500px] min-w-[300px] rounded-2xl bg-accent p-6 shadow-lg lg:w-3/4 lg:p-8 dark:shadow-stone-950">
          <div className="mb-6 text-sm text-card-foreground">
            {song && (
              <p className="font-semibold break-words text-foreground">
                {describeSong(song, duration)}
              </p>
            )}
            <p>
              Leave the times empty to transcribe the whole song. Shorter
              sections finish faster.
            </p>
            {isLong && (
              <p role="status" className="mt-2 font-medium text-foreground">
                This is longer than 6 minutes and may take very long or run out
                of memory. Consider a shorter section.
              </p>
            )}
          </div>
          <FormField
            control={form.control}
            name="start_time"
            rules={{ deps: ["end_time"] }}
            render={({ field }) => (
              <FormItem className="max-lg:*:text-base/6">
                <FormLabel>Start Time</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    required={false}
                    aria-required={false}
                    value={field.value ?? ""}
                    onChange={(e) => {
                      field.onChange(
                        e.target.value === ""
                          ? undefined
                          : parseInt(e.target.value),
                      );
                    }}
                  />
                </FormControl>
                <FormDescription>Audio start time in seconds.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="end_time"
            rules={{ deps: ["start_time"] }}
            render={({ field }) => (
              <FormItem className="mt-4 max-lg:*:text-base/6">
                <FormLabel>End Time</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    required={false}
                    aria-required={false}
                    value={field.value ?? ""}
                    onChange={(e) => {
                      field.onChange(
                        e.target.value === ""
                          ? undefined
                          : parseInt(e.target.value),
                      );
                    }}
                  />
                </FormControl>
                <FormDescription>Audio end time in seconds.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="tempo"
            render={({ field }) => (
              <FormItem className="mt-4 max-lg:*:text-base/6">
                <FormLabel>Tempo</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    required={false}
                    aria-required={false}
                    value={field.value ?? ""}
                    onChange={(e) => {
                      field.onChange(
                        e.target.value === ""
                          ? undefined
                          : parseInt(e.target.value),
                      );
                    }}
                  />
                </FormControl>
                <FormDescription>
                  Leave empty to detect it. If the score comes out twice as fast
                  or slow, enter the beats per minute here.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <Button
          type="submit"
          className="button-action w-full rounded-full text-base shadow-md max-lg:text-lg sm:max-lg:py-6 lg:w-3/4"
        >
          Transcribe
        </Button>
      </form>
    </Form>
  );
}

function describeSong(song: File, duration: number | null): string {
  const size = `${(song.size / 1_000_000).toFixed(1)} MB`;
  if (duration === null) return `${song.name} · ${size}`;
  const total = Math.ceil(duration);
  const clock = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  return `${song.name} · ${clock} (${total} seconds) · ${size}`;
}
