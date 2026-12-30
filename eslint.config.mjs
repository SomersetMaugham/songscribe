import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { defineConfig, globalIgnores } from "eslint/config";

// 규칙을 들이기 전부터 있던 지적은 eslint-suppressions.json에 적혀 있다.
// 고친 뒤에는 `npm run lint -- --prune-suppressions`로 지운다.
export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  {
    rules: {
      "react-hooks/exhaustive-deps": "error",
      "@next/next/no-img-element": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // Next 14는 next.config.js를 CommonJS로 읽는다
    files: ["**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  globalIgnores([
    ".archify/**",
    ".next/**",
    "next-env.d.ts",
    "public/vendor/**",
    "test-results/**",
    "playwright-report/**",
  ]),
]);
