<h1 align="center"><img src="docs/bajv-header.svg" alt="bajv — AJV-compatible JSON Schema and JTD validation implemented in Blood" width="100%" /></h1>

Drop-in AJV `8.20.0` replacement implemented in pure [Blood](https://github.com/anomalyco/blood) with a thin Node shim over Blood's `--emit cdylib` C ABI.

## TL;DR

- **Problem:** JSON Schema and JTD validation in Blood lacked an AJV-compatible engine, and Node callers expect AJV's full API (`Ajv`, `Ajv2019`, `Ajv2020`, `AjvJTD`, mutations, `$data`, `$async`, custom hooks).
- **Solution:** `bajv` compiles schemas into a typed plan and interprets them in pure Blood, exporting a single stateless JSON-envelope C ABI (`bajv_call`). The `npm/` package wraps that shared library with AJV `8.20.0`-compatible CommonJS/ESM entry points.
- **Verified parity:** `5581 / 5581` differential matches (`0` mismatches) against unmodified AJV `8.20.0` (`5ead5fd1`) across Draft-07, Draft-2019-09, Draft-2020-12, options, mutations, `$data`, formats, APIs, and JTD.

| Feature | Status |
| --- | --- |
| Draft-07, Draft-2019-09, Draft-2020-12 | Supported with embedded meta-schemas |
| JTD (`validate`, `compileSerializer`, `compileParser`, meta-schema) | Supported |
| `discriminator` and `multipleOfPrecision` | Supported |
| `coerceTypes`, `useDefaults`, `removeAdditional` | Supported (in-place write-back in Node shim) |
| `allErrors`, `verbose`, `messages`, `strict*`, `$data` | Supported |
| `addSchema`, `getSchema`, `removeSchema`, `validateSchema`, `errorsText` | Supported |
| `addFormat`, `addKeyword`, `addVocabulary`, `$async`, `compileAsync` | Supported |
| `dist/standalone.js`, `dist/runtime/validation_error.js` | Supported |
| CJS/ESM dual exports (`module.exports`, `.Ajv`, `.default`, `__esModule`) | Supported |

## Quick Example

### Node (drop-in shim)

```js
const Ajv = require("./npm/dist/ajv.js");
const AjvJTD = require("./npm/dist/jtd.js");

const ajv = new Ajv({ allErrors: true, coerceTypes: true, useDefaults: true });
const validate = ajv.compile({
  type: "object",
  properties: {
    count: { type: "number", minimum: 1 },
    role: { type: "string", default: "user" },
  },
  required: ["count"],
});

const data = { count: "3" };
validate(data); // true, data is now { count: 3, role: "user" }

const jtd = new AjvJTD();
const jtdSchema = { properties: { name: { type: "string" }, age: { type: "uint8" } } };
const serialize = jtd.compileSerializer(jtdSchema);
const parse = jtd.compileParser(jtdSchema);
serialize({ name: "Ada", age: 30, ignored: true }); // '{"name":"Ada","age":30}'
parse('{"name":"Ada","age":30}'); // { name: "Ada", age: 30 }
```

### Blood CLI (conformance runner)

```sh
blood build
printf '{"schema":{"type":"string"},"data":"ok"}\n' | ./bajv
./bajv compare research/corpus/ajv_oracle.ndjson actual.ndjson
```

## Architecture

```text
Node caller (require("ajv"), "ajv/dist/2019", "ajv/dist/2020", "ajv/dist/jtd")
  |
  v
npm/dist/*.js  (CJS/ESM shim, JS callbacks, $async, compileAsync, in-place mutation)
  |  node:ffi -> bajv_call(req_json, out_buf, out_len)
  v
native/libbajv.so  (Blood --emit cdylib, src/ffi.blood, no C wrapper, no std.Unsafe)
  |
  v
src/core.blood -> src/plan.blood / src/resolve.blood / src/interp.blood / src/jtd.blood / src/mutate.blood
```

## Build, Test, and Verify

Requires [Blood](https://github.com/anomalyco/blood) `0.0.22` (installer: `https://raw.githubusercontent.com/anomalyco/blood/HEAD/tools/install/install.sh`, with Clang 16+) and Node 26+ for the `node:ffi` shim.

```sh
# Build CLI binary and run unit tests
blood check --all-errors
blood test --all-reaching
blood build

# Build native cdylib + C header for the Node shim
mkdir -p native
blood build bajv --emit cdylib --emit-header native/bajv.h -o native/libbajv.so

# Run the full quality gate (format, path check, check, strict lint, tests, build, cdylib, optional tracker)
git config core.hooksPath .githooks
blood run bajv.gates.gate.main

# Run the pinned 5581-case differential corpus against AJV 8.20.0 oracle
./bajv < research/corpus/ajv_cases.ndjson > /tmp/bajv_out.ndjson
./bajv compare research/corpus/ajv_oracle.ndjson /tmp/bajv_out.ndjson
```

See [QUALITY_GATES.md](QUALITY_GATES.md) for gate and hook details, and [research/corpus/SKIPS.md](research/corpus/SKIPS.md) for corpus provenance and documented exclusions.

## Limitations

- The Node shim currently uses `node:ffi` (Node 26+, experimental warning). Older Node LTS versions require an N-API wrapper over the same `bajv_call` C ABI in `native/bajv.h`.
- `bajv_call` is a stateless JSON-envelope ABI. The shim carries instance registries (`schemas`, `formats`, `keywords`) and serializes requests per call.
- Compact ECMA-262 regex engine (`src/runtime/regex.blood`) omits backreferences, lookarounds, and Unicode property escapes.
- External HTTP remote `$ref` resolution (`refRemote.json`) and `optional/*` suites are excluded from the pinned corpus; 40 upstream-divergent cases and 12 upstream AJV stack-overflow cases are listed in [research/corpus/SKIPS.md](research/corpus/SKIPS.md).
- `dist/standalone.js` generates CJS/ESM wrappers referencing the local `bajv` native loader rather than fully dependency-free inline JS.
- `dist/*.d.ts` TypeScript declarations are not yet bundled in `npm/dist/`.

## Layout

- `src/` — Blood validator core (`core`, `types`, `plan`, `resolve`, `interp`, `mutate`, `jtd`, `ffi`, `conformance`, `runtime/`, `gates/`)
- `npm/` — Drop-in Node package shim (`package.json`, `dist/`)
- `research/` — Architecture notes, binding design, and pinned 5581-case differential corpus
- `GLOSSARY.md`, `QUALITY_GATES.md` — Domain glossary and all-Blood quality gate docs

## License

MIT — see [LICENSE](LICENSE). Core semantics match AJV `8.20.0` (MIT, Copyright (c) 2015-2021 Evgeny Poberezkin).
