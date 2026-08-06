import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Plain CommonJS Node tooling scripts, not part of the app's TS/ESM
    // surface — require() is the correct, idiomatic form here, not a rule
    // violation to work around.
    "scripts/**/*.js",
  ]),
]);

export default eslintConfig;
