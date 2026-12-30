import { readFileSync } from "node:fs";

export function fixture(name: string): ArrayBuffer {
  const file = readFileSync(
    new URL(`../fixtures/backend/${name}`, import.meta.url),
  );
  return new Uint8Array(file).buffer;
}
