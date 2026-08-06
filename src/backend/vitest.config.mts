import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    // The whole suite shares one Postgres database (bridgeos_test) and each
    // file truncates it in beforeEach — running files in parallel would
    // mean one file's reset wipes another's fixtures mid-run. Sequential
    // keeps this simple and correct; the suite is small enough that it
    // costs seconds, not minutes.
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 20000,
  },
});
