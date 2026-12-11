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
    // Vendored, unmodified Emscripten build output (see dds/README.md) —
    // generated third-party code, not this app's own source to hold to
    // its lint rules.
    "lib/server/bridge/dds/wasmBinary.ts",
    "lib/server/bridge/dds/wasmGlueSource.ts",
  ]),
  // A leading underscore marks a binding that is deliberately unused —
  // an interface-mandated parameter, a destructuring rest that drops
  // fields, a caught error we don't inspect. Standard convention; keeps
  // the intent visible instead of forcing a lint workaround each time.
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          args: "after-used",
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
    },
  },
  // The only <img> elements in the app are local playing-card SVGs from
  // /public/cards, rendered many-to-a-hand inside CSS-driven card fans.
  // next/image does not optimise SVGs and its sized wrapper fights that
  // layout — the rule's LCP/bandwidth rationale doesn't apply here.
  {
    files: [
      "app/(shell)/foundations/page.tsx",
      "app/(shell)/learner-quiz/_shared.tsx",
      "app/(shell)/bidding-practice/_shared.tsx",
      "app/(shell)/counting/page.tsx",
      "app/(shell)/review/page.tsx",
      "components/CardFan.tsx",
      "components/TableHands.tsx",
      "components/AnimationPlayer.tsx",
      "components/CardZoom.tsx", // shows one of those same card SVGs, enlarged
    ],
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
]);

export default eslintConfig;
