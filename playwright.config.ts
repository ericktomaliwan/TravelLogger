import { defineConfig } from "@playwright/test";

const production = process.env.E2E_PRODUCTION === "1";
const port = production ? 3105 : 3000;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    launchOptions: {
      args:
        process.env.RENDER_SAMPLE && process.platform === "darwin"
          ? ["--enable-gpu", "--use-angle=metal"]
          : ["--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    command: `npm run ${production ? "start" : "dev"} -- --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: !production && !process.env.CI,
  },
});
