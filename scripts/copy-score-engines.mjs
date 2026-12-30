import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const files = [
  [
    "node_modules/webmscore/webmscore.mjs",
    "public/vendor/webmscore/webmscore.mjs",
  ],
  [
    "node_modules/webmscore/webmscore.lib.wasm",
    "public/vendor/webmscore/webmscore.lib.wasm",
  ],
  [
    "node_modules/webmscore/webmscore.lib.mem.wasm",
    "public/vendor/webmscore/webmscore.lib.mem.wasm",
  ],
  [
    "node_modules/webmscore/webmscore.lib.data",
    "public/vendor/webmscore/webmscore.lib.data",
  ],
  [
    "node_modules/verovio/dist/verovio.mjs",
    "public/vendor/verovio/verovio.mjs",
  ],
  [
    "node_modules/verovio/dist/verovio-module.mjs",
    "public/vendor/verovio/verovio-module.mjs",
  ],
  [
    "node_modules/pretendard/dist/public/static/Pretendard-Regular.otf",
    "public/vendor/fonts/Pretendard-Regular.otf",
  ],
];

for (const [srcRel, destRel] of files) {
  const src = resolve(root, srcRel);
  const dest = resolve(root, destRel);
  if (!existsSync(src)) {
    console.error(`Missing score engine asset: ${srcRel}`);
    process.exit(1);
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}
