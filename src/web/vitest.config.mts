import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "."),
      // Outside Next's own bundler there's no "react-server" export
      // condition to pick server-only's empty.js — plain node resolution
      // falls to its default export, which unconditionally throws. Every
      // lib/server/* file imports this purely as a server/client boundary
      // marker; that boundary doesn't exist in a Node test run, so alias
      // straight to the no-op build.
      "server-only": path.resolve(import.meta.dirname, "node_modules/server-only/empty.js"),
    },
  },
  test: {
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    // The whole suite shares one Postgres database (bridgeguru_test) and each
    // file truncates it in beforeEach — running files in parallel would
    // mean one file's reset wipes another's fixtures mid-run. Sequential
    // keeps this simple and correct; the suite is small enough that it
    // costs seconds, not minutes.
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 20000,
  },
});
