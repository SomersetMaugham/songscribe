"use client";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import getNoteName from "@/utils/getNoteName";
import sliderFrequencyScaling from "@/utils/sliderFrequencyScaling";
import { useState } from "react";

interface Props {
  name: string;
  defaultValue: number;
  max: number;
  min: number;
  step: number;
  className?: string;
  /** 슬라이더의 값을 Hz가 아니라 `frequencies`의 인덱스로 쓴다. */
  outputNote?: boolean;
}

const frequencies = sliderFrequencyScaling();

function closestFrequencyIndex(hertz: number): number {
  return frequencies.reduce(
    (closest, frequency, index) =>
      Math.abs(frequency - hertz) < Math.abs(frequencies[closest] - hertz)
        ? index
        : closest,
    0,
  );
}

export default function MidiSlider({
  name,
  defaultValue,
  max,
  min,
  step,
  className,
  outputNote = false,
}: Props) {
  const htmlName = name.toLowerCase().replace(/\s/g, "_");
  const [value, setValue] = useState(() =>
    outputNote ? closestFrequencyIndex(defaultValue) : defaultValue,
  );

  const displayValue = outputNote
    ? getNoteName(frequencies[value])
    : value % 1 === 0
      ? value
      : value.toFixed(2);

  return (
    <span className={className}>
      <Label>{name}</Label>
      <div className="mt-1 flex h-max items-center justify-center gap-4">
        <Slider
          name={htmlName}
          aria-label={name}
          aria-valuetext={`${displayValue}`}
          value={[value]}
          max={outputNote ? frequencies.length - 1 : max}
          min={outputNote ? 0 : min}
          step={outputNote ? 1 : step}
          onValueChange={([next]) => setValue(next)}
        />
        <p className="w-14 text-right text-card-foreground select-none">
          {displayValue}
        </p>
      </div>
    </span>
  );
}
