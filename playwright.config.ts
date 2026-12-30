import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1, // 모의 백엔드의 요청 기록을 함께 쓴다
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  webServer: [
    {
      command: "node tests/e2e/mock-backend.mjs",
      url: "http://127.0.0.1:4010/__log",
    },
    {
      command:
        "npm run build && npm run start -- --hostname 127.0.0.1 --port 3100",
      url: "http://127.0.0.1:3100",
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:4010",
        NEXT_PUBLIC_FLAT_APP_ID: "test-app",
        FLAT_API_URL: "http://127.0.0.1:4010/flat",
        FLAT_API_KEY: "e2e-secret-flat-key",
        CRON_SECRET: "test-secret",
      },
    },
  ],
});
