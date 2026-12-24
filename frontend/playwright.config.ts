import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

const python = fileURLToPath(new URL(process.platform === "win32" ? "../backend/.venv/Scripts/python.exe" : "../backend/.venv/bin/python", import.meta.url));
const preview = fileURLToPath(new URL("../backend/scripts/offline_preview.py", import.meta.url));

export default defineConfig({
  testDir: "./tests",
  testIgnore: ['**/workflows.spec.ts', '**/personal-requests-roles.spec.ts'],
  workers: 1,
  use: { baseURL: "http://localhost:4173", ...devices["Desktop Chrome"], channel: "chrome" },
  webServer: [
    { command: '"' + python + '" "' + preview + '" --port 8098',
      url: "http://127.0.0.1:8098/api/v1/health", reuseExistingServer: false },
    { command: "node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173",
      url: "http://127.0.0.1:4173", reuseExistingServer: false,
      env: { TALCA_API_TARGET: "http://127.0.0.1:8098" } },
  ],
});
