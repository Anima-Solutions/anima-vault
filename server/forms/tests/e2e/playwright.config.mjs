import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  outputDir: "/tmp/playwright",
  workers: 1,
  timeout: 60_000,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:18080", locale: "pt-BR", timezoneId: "Pacific/Auckland" },
});
