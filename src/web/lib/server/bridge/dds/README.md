# Double-dummy solver (vendored WASM build)

`wasmBinary.ts` + `wasmGlueSource.ts` are a compiled build of
[dds-bridge/dds](https://github.com/dds-bridge/dds) — Bo Haglund &
Soren Hein's Double Dummy Solver, the reference implementation most
bridge software (including this feature) builds on for true optimal-play
analysis.

- **Core library license**: Apache License 2.0 (see the upstream repo's
  own `LICENSE`).
- **`web/dds_web_wasm.cpp` wrapper license**: MIT (Copyright 2020-2026
  Adam Wildavsky — see the file header, vendored unmodified except for
  this project's own addition below).
- Built at upstream commit `057cf700632ae71e3ce5a028cf18c3423103ca52`
  (2026-08-22), from a checkout at `github.com:dds-bridge/dds`, using
  Bazel + the project's own hermetic Emscripten toolchain
  (`bazel build //web:dds_web_wasm_node` — the single-threaded variant
  this project's own `web/BUILD.bazel` doesn't ship; see below).

## What was added on top of upstream

1. **`dds_web_solve_board`** (`vendor-source/dds_web_wasm.cpp`). The
   stock wrapper only exposes `dds_web_calc_table` (the full double-dummy
   par table) and `dds_web_solve_leads` (opening-lead analysis — always
   assumes an empty trick). Neither answers "what was optimal at trick 7,
   two cards into it", which per-trick commentary needs. The new export
   accepts 0-3 already-played cards in the current trick and solves the
   position for whoever's on play now. See that function's own comment
   for two easy-to-invert conventions (`first` names the trick's
   *leader*, not whoever's turn it is; `pbn` must list each hand's cards
   actually still in hand, trimmed of whatever that hand has already
   played this trick) that were verified empirically against the real
   solver, not just assumed from the header.
   `vendor-source/dds_web_wasm_test.cpp` has the corresponding gtest
   cases.

2. **A single-threaded, Node-only build target**, `dds_web_wasm_node`
   (`vendor-source/web_BUILD.bazel`'s `dds_web_wasm_node_cc` /
   `dds_web_wasm_node` rules). The stock `dds_web_wasm` target is
   pthread-enabled (SharedArrayBuffer + a Worker-backed thread pool) —
   right for a real static asset served to a browser, but it breaks when
   the module is instead constructed in memory (see "why embedded"
   below): Node's `Worker` constructor rejects a synthetic filename with
   `ERR_WORKER_PATH` when the module tries to self-spawn workers pointing
   at its own script file. Sequential single-board solves don't need the
   internal parallelism DDS's pthread pool buys for larger batch/browser
   workloads, so this target builds without `-pthread` entirely
   (`WASM_NODE_LINKOPTS`, dropping `wasm_compat.bzl`'s shared
   `WASM_LINKOPTS` in favor of a trimmed list, `ENVIRONMENT=node` only)
   rather than working around the self-spawn.

These three vendor-source files are kept here for reference/
reproducibility — they're what actually produced the two generated files
below — not imported by the app directly.

## Why the build output is embedded as TS string constants, not asset files

Both the compiled `.wasm` and its Emscripten-generated `.js` glue module
are embedded directly in TypeScript source (`wasmBinary.ts`'s
`DDS_WASM_BASE64`, `wasmGlueSource.ts`'s `DDS_WASM_JS_SOURCE`) rather
than shipped as plain files next to this README and loaded at runtime.

This isn't just caution about an uncommitted deployment target — it's a
bug that was actually hit: `require("./dds_web_wasm.js")` resolved fine
under Vitest but threw `MODULE_NOT_FOUND` under Next.js's Turbopack dev
server at request time, even though the file was really there on disk.
Embedding both as source strings and constructing the module in memory
(doubleDummy.ts's `loadCreateDdsModule`, using `vm.compileFunction` for
the JS glue and `Buffer.from(..., "base64")` for the wasm binary)
sidesteps static asset/module resolution entirely — nothing to trace,
nothing bundler-specific to get right on whatever this ends up deployed
to, either. Cost: two large generated TypeScript files (~610KB and
~170KB), server-only, never shipped to the browser.

## Rebuilding after a further wrapper change

```bash
git clone https://github.com/dds-bridge/dds.git
cd dds
# apply the vendor-source/ changes on top of a fresh checkout: copy
# vendor-source/dds_web_wasm.cpp over web/dds_web_wasm.cpp, same for the
# test file, and merge web_BUILD.bazel's two added rules into web/BUILD.bazel
bazel build //web:dds_web_wasm_node

python3 -c "
import json, base64
with open('bazel-bin/web/dds_web_wasm_node.wasm', 'rb') as f:
    b64 = base64.b64encode(f.read()).decode()
with open('wasmBinary.ts', 'w') as out:
    out.write('export const DDS_WASM_BASE64 =\n  \"' + b64 + '\";\n')
with open('bazel-bin/web/dds_web_wasm_node.js') as f:
    src = f.read()
with open('wasmGlueSource.ts', 'w') as out:
    out.write('export const DDS_WASM_JS_SOURCE =\n  ' + json.dumps(src) + ';\n')
"
```

(Re-add each generated file's header comment by hand, or copy it forward
from the previous version — the snippet above only regenerates the data.)

First build downloads Bazel's hermetic Emscripten SDK (~7-8 minutes,
one-time, cached after); the actual compile is under 90 seconds.
