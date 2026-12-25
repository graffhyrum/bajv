# Conformance suites and differential harnesses for 100% AJV behavioral compatibility

**Question resolved:** which conformance suites and differential harnesses establish 100% AJV behavioral compatibility? (**wayfinder ticket `bajv-mto.8`**, blocking `bajv-mto.9`.)

**Primary sources**

- Upstream AJV 8.20.0 (`5ead5fd16e90c7506c9b0987731028f864c1b784`) checked out read-only at `ajv/`; every AJV citation below is `ajv/<path>:<line>`.
- Blood 0.0.22 toolchain read-only docs (`blood guide`, `blood guide std`, `blood guide language`, `blood guide effects`, `blood map`, `blood show`) and `blood-anything` 0.1.3 (`blood-anything guide`, `guide semantics`, `guide apps`, `COMMAND --help`).
- Local project state: `package.blood`, `main.blood`, `src/gates/util.blood`, `src/runtime/*.blood`, `QUALITY_GATES.md`, `.gitmodules`, `.beads/issues.jsonl`.
- No `.blood/` store, git metadata, or source file was modified; only this report was written.

---

## Decision

**"100% drop-in AJV behavioral compatibility" is not established by the JSON-Schema-Test-Suite alone.** The official suite (and AJV's `json-schema-test` driver) asserts the `valid` boolean plus minimal error _shape_; AJV's exact `validate.errors` array (`keyword`, `instancePath`, `schemaPath`, `params`, `message`, order, count) is only checked by AJV's own `errors.spec.ts` and option/issue specs. A claim of 100% behavioral compatibility therefore requires **two conjunctive gates**:

1. **Oracle-equal differential results** over a pinned corpus of `(dialect, options, remotes, schema, instance)` cases: exact, order-sensitive equality of a canonical outcome record (validity + full error objects + `errorsText` + `validateSchema` + data mutation + `evaluated`), against unmodified AJV 8.20.0 as the reference implementation.
2. **Drop-in Node API gate**: AJV's own `spec/**/*.spec.ts` Mocha suite executed against the bajv-backed npm entry points (`ajv`, `ajv/dist/2019`, `ajv/dist/2020`, `ajv/dist/jtd`, `ajv/dist/standalone`), covering `Ajv` class methods, cache/refs, `ValidationError`, standalone export, and `$async`.

Everything outside that boundary (`code`-form custom keywords, JS `RegExp`/`Date`/`BigInt`/typed-array instances, `code.process`, `Promise`-based `$async` plugins) must be explicitly classified in `bajv-mto.9` as either host-bridge-exact, Blood-native equivalent, or documented limit — it cannot be silently excluded from "100%". `blood-anything` `record`/`props`/`gate`/`diff`/`confidence` is a **unit-level scalar-helper gate**, not a conformance oracle for the validator; the conformance runner itself must be a full Blood program.

---

## 1. Current state of the local test material (important reproducibility gap)

`ajv/` is a plain checkout of AJV 8.20.0 at `5ead5fd1`, **not** a runnable build:

| Item                               | State                                                                                                                                         | Consequence                                                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ajv/spec/JSON-Schema-Test-Suite/` | Empty directory; `git -C ajv submodule status` reports `-e82bfdfa59c63cc74175d35fac81bb95e61db24b`                                            | Official JSON Schema Test Suite (draft6/7/2019-09/2020-12, `optional/*`, `remotes/*`) is **not populated**                                                            |
| `ajv/spec/json-typedef-spec/`      | Empty; submodule `-71ca275847318717c36f5a2322a8061070fe185d`                                                                                  | JTD spec fixtures not populated                                                                                                                                       |
| `ajv/spec/_json/`                  | Only `README.md` ("These files are generated automatically during the test")                                                                  | `scripts/jsontests.js` generates `_json/{draft6,draft7,draft2019,draft2020,tests,security,extras,async}.js` from JSON directories                                     |
| `ajv/dist/`, `ajv/node_modules/`   | Absent                                                                                                                                        | `spec/*.ts` imports `../dist/*` and dev dependencies (`mocha`, `chai`, `ajv-formats`, `json-schema-test`, `ts-node`, `typescript`); oracle cannot run yet             |
| Tooling                            | `/home/graff/.bun/bin/{npm,bun,tsc}`, `node v26.13.1`, `/home/graff/.blood/bin/blood` (0.0.22), `/home/graff/.bun/bin/blood-anything` (0.1.3) | Bootstrap requires network once (`git -C ajv submodule update --init`, `npm install`, `npm run json-tests`, `npm run build`) — out of scope for this read-only ticket |

`ajv/scripts/jsontests.js:4-12` is the file-list generator: it globs `spec/JSON-Schema-Test-Suite/tests/draft{6,7,2019-09,2020-12}`, `spec/tests`, `spec/security`, `spec/extras`, `spec/async` and fails with `Missing folder ... Try: git submodule update --init` when any folder is empty (`jsontests.js:20-24`). `ajv/package.json:16-24` defines the test commands: `json-tests`, `test-spec` (Mocha over `spec/**/*.spec.{ts,js}`), `test-codegen`, `test-cov`, `test`, `test-ci` (`AJV_FULL_TEST=true`). `AJV_FULL_TEST` toggles `allErrors`, `verbose`, `inlineRefs: false`, `code: {es5, lines, optimize: false}` (`ajv/spec/ajv_options.ts:3-14`); use it for the maximal option matrix.

---

## 2. Inventory of `ajv/spec`

### 2.1 Official JSON Schema Test Suite (submodule pinned at `e82bfdfa`)

`ajv/spec/json-schema.spec.ts:35-203` runs **four dialects** — draft-06 (`draft: 6`), draft-07 (`draft: 7`), 2019-09 (`draft: 2019`), 2020-12 (`draft: 2020`) — through `jsonSchemaTest(withStandalone(instances), ...)` (`json-schema.spec.ts:216-246`), i.e. each suite runs on both normal `Ajv` instances and `AjvPack` standalone exports.

- Meta-schemas: `draft6` requires `addMetaSchema(draft-06.json)` and `defaultMeta` (`json-schema.spec.ts:225-227`); draft-07/2019-09/2020-12 meta-schemas ship in `ajv/lib/refs/` (`json-schema-draft-07.json`, `json-schema-2019-09/schema.json`, `json-schema-2020-12/schema.json`).
- Remotes: 8 `http://localhost:1234/*` files from `JSON-Schema-Test-Suite/remotes` (`json-schema.spec.ts:14-24`), plus draft-specific `ref-and-definitions.json`, `metaschema-no-validation.json`, `format-assertion-{true,false}.json` (`json-schema.spec.ts:47-51,104-107,147-152,190-199`).
- AJV's explicit skips: `SKIP_FORMATS = ["idn-email", "idn-hostname", "iri", "iri-reference"]`, `SKIP_DRAFT7 = [optional/content, optional/float-overflow, unknownKeyword, ...SKIP_FORMAT_TESTS]`, `optional/format-assertion` on 2020-12 (`json-schema.spec.ts:26-33,53,74,112,200`), plus 20+ named per-case skips for `ref`, `recursiveRef`, `dynamicRef`, `unevaluatedItems`, `unevaluatedProperties` (`json-schema.spec.ts:37-46,80-99,117-145,155-189`). **Any "100%" claim must enumerate and justify every skip** rather than inheriting them silently.
- `ajv-formats` plugin is required for `format` tests (`json-schema.spec.ts:11,230`); AJV core registers **no** formats by default (`ajv/lib/core.ts:284`; `ajv/lib/vocabularies/format/format.ts:20-100`, `ajv/README.md:115`).

### 2.2 Local JSON fixture suites (present in checkout)

Counted from the JSON files on disk:

| Suite                                                  | Files |               Groups |   Cases | Driver / role                                                                                                                                  |
| ------------------------------------------------------ | ----: | -------------------: | ------: | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `ajv/spec/tests/` (`rules/*`, `schemas/*`, `issues/*`) |    46 |                   86 | **241** | `spec/schema-tests.spec.ts:16-39`; core rules + historical ref/schema regressions; uses `spec/remotes/*.json` (10 files) with `$id`s           |
| `ajv/spec/extras/`                                     |    22 |                   68 | **266** | `spec/extras.spec.ts:9-30`; extra keywords (`$data`, `const`, `contains`, `exclusiveMinimum/Maximum`), 16–32 option instances + standalone     |
| `ajv/spec/async/`                                      |     7 |                   19 |  **63** | `spec/async_schemas.spec.ts`; async keyword/format/ref schemas (`boolean`, `compound`, `format`, `items`, `keyword`, `no_async`, `properties`) |
| `ajv/spec/security/`                                   |     3 |                    6 |  **15** | `spec/security.spec.ts`; `json-schema-secure.json`, prototype-pollution hardening (`array`, `object`, `string`)                                |
| `ajv/spec/remotes/`                                    |    10 |                    — |       — | Remote `$id` schemas (`bar`, `buu`, `first`, `foo`, `hyper-schema`, `name`, `node`, `scope_change`, `second`, `tree`)                          |
| `ajv/spec/json_parse_tests.json` (491 KB)              |     1 | array of parse cases |       — | JTD `parseJson` streaming corpus (array of case objects; not wired into Mocha directly)                                                        |

Total local JSON-driven validation cases: **585**, plus the official draft suites once the submodule is initialized.

### 2.3 TypeScript spec suites (74 `*.spec.*s` files)

| Group                                                | Files | Coverage relevant to the oracle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------- | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top-level `ajv/spec/*.spec.ts` + `javacript.spec.js` |    20 | `ajv.spec.ts` (595 lines: `compile`, `validate`, `addSchema`, `getSchema`, `removeSchema`, `addFormat`, **`validateSchema` at :502-595**), `errors.spec.ts` (1046 lines: exact `keyword`/`schemaPath`/`instancePath`/`message`/`params`, `allErrors`, `verbose`, short-circuit; helper `shouldBeError` at :1021-1045), `keyword.spec.ts` (1409), `coercion.spec.ts` (487), `boolean.spec.ts` (443), `resolve.spec.ts` (458), `standalone.spec.ts` (397), `discriminator.spec.ts` (391), `async.spec.ts` (385: `compileAsync`/`loadSchema`), `async_validate.spec.ts` (439), `async_schemas.spec.ts`, `jtd-schema.spec.ts` (282: validate + serialize/special numbers), `jtd-timestamps.spec.ts`, `dynamic-ref.spec.ts`, `codegen.spec.ts` (511), `schema-tests.spec.ts`, `security.spec.ts`, `json-schema.spec.ts` (274), `extras.spec.ts`, `javacript.spec.js` |
| `ajv/spec/options/*.spec.ts`                         |    19 | `options_reporting.spec.ts` (`verbose` adds `schema`/`parentSchema`/`data`; `allErrors` disabled inside `not`; `logger`), `useDefaults`, `removeAdditional`, `ownProperties`, `strict` / `strictDefaults` / `strictKeywords` / `strictNumbers`, `schemaId`, `nullable`, `unicodeRegExp`, `unknownFormats`, `options_code`, `options_refs`, `options_add_schemas`, `options_validation`, `meta_validateSchema`, `comment`, `int32range`                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ajv/spec/issues/*.spec.ts`                          |    31 | Regression issues: error `schemaPath`/`keyword` (`:273`, `:1539`), `$id`/`$ref` base URI (`:1414`, `:815`, `:210`, `:240`, `:50`, `:8`), `$data`/`passContext` (`:768`, `:1001`, `:181`), `unevaluated*`/`minContains` (`:1515`, `:1625`, `:1819`), ReDoS/CVE (`:1683`, `cve_2025_69873_redos_attack`), JTD discriminator/empty values (`:1949`, `:1971`, `:2001`, `:1501`), prototype pollution & security                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ajv/spec/types/*.spec.ts`                           |     4 | TypeScript type-level contract (`error-parameters`, `async-validate`, `json-schema`, `jtd-schema`) — compile-time only, not runtime oracle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

`json-schema.spec.ts`, `extras.spec.ts`, `schema-tests.spec.ts`, `security.spec.ts`, `async_schemas.spec.ts` all pass `afterError` and `afterEach` from `ajv/spec/after_test.ts:16-29`: `afterEach` checks `valid` is a boolean, `errors === null` on success, and `errors` is an array of objects on failure. That is the ceiling of the official harness — **not exact error equivalence**.

---

## 3. Definition of testable "100% drop-in" evidence

### 3.1 Canonical outcome record (the differential unit)

For every case `(dialect, options, remotes, schema, instance, errorsTextOptions)`, both engines produce a canonical JSON record:

```json
{
  "id": "<suite>/<file>/<group>/<case>",
  "dialect": "draft7 | draft2019 | draft2020 | jtd",
  "options": { "...": "canonicalized option object" },
  "compile": { "ok": true } | { "ok": false, "kind": "Error|ValidationError|MissingRefError", "message": "..." },
  "validate": {
    "valid": true | false,
    "errors": null | [
      { "keyword": "...", "instancePath": "...", "schemaPath": "...", "params": {},
        "message": "...", "propertyName": "...", "schema": ..., "parentSchema": ..., "data": ... }
    ],
    "evaluated": { "props": ..., "items": ... },
    "data": "<post-validation instance, canonical JSON>"
  },
  "errorsText": "data/prop must be number",
  "validateSchema": { "valid": true | false, "errors": null | [...], "errorsText": "..." },
  "async": { "resolved": ... } | { "rejected": { "name": "ValidationError", "message": "validation failed", "errors": [...], "ajv": true, "validation": true } }
}
```

`ajv/lib/types/index.ts:86-99` and `ajv/docs/api.md:324-358` define the exact fields; `ajv/lib/compile/errors.ts:120-184` shows emission order and `errorObjectCode` fields: `instancePath` (JSON Pointer, RFC 6901 escaping), `schemaPath` (JSON Pointer to failing keyword, including `$ref` expansion via `errSchemaPath`), `keyword`, `params` (keyword-specific, `ajv/docs/api.md:365+`), `message` (unless `messages: false`), `propertyName` (`propertyNames` keyword), plus `schema`/`parentSchema`/`data` when `verbose` (`options_reporting.spec.ts:5-31`; `src/gates/util.blood` shows the reference `json_quote` style). `errorsText` is exactly `errors.map(e => `${dataVar}${e.instancePath} ${e.message}`).join(separator)` or `"No errors"` (`ajv/lib/core.ts:655-663`, `ajv/docs/api.md:324-328`). `validateSchema(schema, throwOrLogError)` resolves `$schema` → `opts.defaultMeta` → `defaultMeta()`, calls `validate($schema, schema)`, sets `this.errors`, and formats `"schema is invalid: " + this.errorsText()` on the throw/log path (`ajv/lib/core.ts:507-527`).

### 3.2 Exact comparison rules

| Aspect                      | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validity                    | `valid === expected` and `typeof valid === "boolean"` (AJV `after_test.ts:23`), for all dialects and option combinations                                                                                                                                                                                                                                                                                                                                                  |
| `validate.errors`           | `null` when `valid === true`; otherwise **order-sensitive deep equality** of the whole array on `(keyword, instancePath, schemaPath, params, message, propertyName)`, with `verbose`/`messages` fields included when those options are set. Numeric values in `params` (`limit`, `limitItems`, `multipleOf`, `additionalProperty`, `missingProperty`, `passedSchemas`, `failedSchemas`, `propertyName`) compared as canonical JSON numbers/bit-exact lexemes, not rounded |
| Error count / short-circuit | `allErrors: false` → exactly 1 error on first failing rule (reset via `resetErrorsCount`, `ajv/lib/compile/errors.ts:64-72`); `allErrors: true` → full ordered sequence, including composite `anyOf`/`oneOf`/`not`/`if` accumulation (`compile/errors.ts:25-53`, `options_reporting.spec.ts:33-68`)                                                                                                                                                                       |
| `errorsText`                | Exact string equality for default `{separator: ", ", dataVar: "data"}` and custom options; `"No errors"` for `null`/`[]`                                                                                                                                                                                                                                                                                                                                                  |
| `validateSchema`            | Exact boolean, `ajv.errors` canonical array, and `ajv.errorsText()` for valid, meta-invalid, unknown-meta, non-string `$schema` cases (`ajv.spec.ts:502-595`, `options/meta_validateSchema.spec.ts`)                                                                                                                                                                                                                                                                      |
| Data mutation               | With `coerceTypes` (`true`/`"array"`), `useDefaults` (`true`/`"empty"`), `removeAdditional` (`true`/`"all"`/`"failing"`), compare canonical post-validation data as well as validity (`coercion.spec.ts`, `options/*.spec.ts`)                                                                                                                                                                                                                                            |
| `evaluated`                 | When `unevaluated: true`, compare `validate.evaluated` (`props`, `items`, `dynamicProps`, `dynamicItems`; `ajv/lib/compile/index.ts:182-191`, `ajv/lib/types/index.ts:66-77`)                                                                                                                                                                                                                                                                                             |
| Compile errors              | Same exception kind and message for invalid schemas, duplicate `$id`, unknown/invalid meta-schema, strict-mode errors/warnings, `MissingRefError` (`missingRef`, `missingSchema`; `resolve.spec.ts:221-257`)                                                                                                                                                                                                                                                              |
| Async                       | `$async` resolved data or rejected `ValidationError` (`message = "validation failed"`, `errors`, `ajv: true`, `validation: true`; `ajv/lib/runtime/validation_error.ts:3-12`), plus `ValidationError` vs instance `errors` separation                                                                                                                                                                                                                                     |
| Standalone                  | `code.source === true` + `AjvPack` (`ajv_standalone.ts`) and `standaloneCode` CJS/ESM shape/behavior (`standalone.spec.ts`)                                                                                                                                                                                                                                                                                                                                               |

### 3.3 Scope matrix for a defensible "100%"

**Required core (v1):** draft-06, draft-07, draft-2019-09, draft-2020-12 (JSON Schema Test Suite + 585 local fixture cases + TS specs), plus JTD (RFC 8927: `jtd-schema.spec.ts`, `jtd-timestamps.spec.ts`, `json_parse_tests.json`, `jtd` issues). `ajv-formats` 3.x format set used by the official suite when `format` is enabled; every skipped format (`idn-*`, `iri*`) listed with its reason. Option matrix from `ajv/lib/core.ts:77-159` and `ajv/spec/ajv_options.ts` (with `AJV_FULL_TEST=true`), notably `allErrors`, `verbose`, `messages`, `strict*` / `strictSchema` / `strictNumbers` / `strictTypes` / `strictTuples` / `strictRequired`, `validateSchema`, `meta` + `defaultMeta`, `$data`, `formats` + `validateFormats`, `unicodeRegExp`, `multipleOfPrecision`, `loopRequired` / `loopEnum`, `inlineRefs`, `ownProperties`, `passContext`, `schemaId` (`id` vs `$id`), data-mutating options, `next` / `unevaluated` / `dynamicRef`, `discriminator`, JTD options (`timestamp`, `parseDate`, `allowDate`, `specialNumbers`, `int32range`), `code.es5` / `code.lines` / `code.optimize` / `code.source` / `code.regExp`, `uriResolver`, `logger`, `$comment`. `getAjvInstances` (`ajv/spec/ajv_instances.ts`) generates the Cartesian option combinations (typically 16–32 instances per suite, doubled by `withStandalone`): the harness must run the **same** option vectors, not just defaults.

---

## 4. Reproducible side-by-side harness design

Because this repo forbids shell/Python scripts in source and all gate logic is Blood (`QUALITY_GATES.md`, `src/gates/`), the driver must be minimal idiomatic Blood using `std.sys.Process`, `std.sys.Fs`, `std.sys.Stdio`, `std.json.Value`/`Cursor`, `std.text`, following the existing `bajv.gates.util.run` pattern (`src/gates/util.blood:36-57`) and passing `bajv.gates.strict_lint.violations` (zero lint findings, `lexicon` with `allow: []`).

**Runner A — dual-oracle NDJSON differential gate (primary conformance evidence):**

1. **Case stream:** one JSON-lines file per suite (`cases.ndjson`), each line a canonical case record with `dialect`, `options`, `remotes`, `schema`, `data`, `errorsTextOptions`. Generated by a Blood case-loader reading `ajv/spec/**/*.json` fixtures (or pinned once alongside the submodule SHA) — fixed order, fixed encoding (`std.json.Value` preserves key order, `Number` preserves lexeme; `research/blood-std-mapping.md` §2).
2. **AJV oracle:** a tiny pinned Node script `oracle/ajv-oracle.mjs` (kept outside the Blood package / in a test-fixtures directory) requiring **built** `ajv/dist/ajv.js`, `dist/2019`, `dist/2020`, `dist/jtd`, `ajv-formats`; reads NDJSON stdin, per line constructs `new AjvClass(opts)`, `addSchema` remote/metascopes, `validateSchema?`, `compile(schema)`, `validate(data)`, `errorsText(...)`, writes one canonical outcome NDJSON line. Never modify `ajv/` itself.
3. **bajv agent:** a compiled Blood binary (`pub fn main() -> u8 needs { std.sys.Stdio, ... }`) reading the same NDJSON with `std.json.Value.parse` / `std.json.Cursor` (`std.sys.Stdio.read_in` into `std.bytes.Bytes`, as in `bajv.gates.util.read_stdin`), interpreting schema + instance with the same effect set, writing canonical outcome NDJSON.
4. **Blood comparison runner:** spawns both with `std.sys.command` / `std.sys.arg` / `std.sys.run_bytes` (`src/gates/util.blood:36-57`), compares stdout line-by-line as canonical JSON (or exact normalized strings), requires equal line counts, exit codes, and zero differences; prints first mismatch as `case-id + expected record + actual record` and returns non-zero. A single `:suite` filter and a `--seed` / deterministic case order keep failures reproducible. This runner is pure Blood: no shell, no Python, no `blood check`/`blood test` side effects during a conformance run.

### 4.1 Pinned executable slice (`research/corpus/`)

Differential slice: `ajv_cases.ndjson` (4704 `{id, dialect?, schema, data, options, schemas?, formats?, api?}` cases) and `ajv_oracle.ndjson` (canonical outcomes from unmodified AJV 8.20.0 `5ead5fd1`, Node 26.13.1, `ajv/dist/{ajv,2019,2020}.js`); 4704 matches / 0 mismatches. The first 2864 entries are the original suite slice (799 draft-7 + 25 curated dialect/strict/format + 2040 draft-2019/2020 core suite minus documented skips); the remaining 1840 cover option vectors over local AJV fixtures, the coercion matrix, reporting/strict/`$data` options and the Ajv API surface (`api` cases), with post-validation `data` on every non-exception record. Excludes `optional/*`, `refRemote.json`, `format-assertion.json`, remote `$ref` local fixtures, 12 AJV stack-overflow oracle failures and 40 explicitly documented divergences (`research/corpus/SKIPS.md`). Stable IDs: `<suite path>#<group>/<test>` or `<category>/<case>`.

Bootstrap: in `ajv/` (gitignored), `npm install --cache /tmp/npm-cache --ignore-scripts --no-audit --no-fund && npm run build`; fetch pinned suite tarball `e82bfdfa59c63cc74175d35fac81bb95e61db24b` into `ajv/spec/JSON-Schema-Test-Suite` and remove its `tests/latest` symlink (Blood loader rejects symlinks). Regenerate oracle outcomes with a one-off Node command reading `ajv_cases.ndjson` and writing `JSON.stringify({id, valid: v(data), errors: v.errors || null, errorsText: ajv.errorsText(v.errors)})` per line via `require("./ajv/dist/ajv.js")`; no oracle script is committed.

Run bajv and compare (canonical line-by-line equality, exact counts and first mismatch):

```sh
./bajv < research/corpus/ajv_cases.ndjson > /tmp/bajv_out.ndjson
./bajv compare research/corpus/ajv_oracle.ndjson /tmp/bajv_out.ndjson
```

**Runner B — npm drop-in Mocha gate (package-surface evidence):**

Copy `ajv/spec` into an isolated harness directory (do not edit `ajv/`), point the four loader shims `spec/ajv.ts`, `spec/ajv2019.ts`, `spec/ajv2020.ts`, `spec/ajv_jtd.ts` at a Node binding that forwards the JS constructor/methods to the compiled Blood cdylib (`blood build --emit cdylib`; `research/blood-validator-architecture.md` §2), then run `npm run test-spec` and `npm run test-cov` (the exact `ajv/package.json:17-18,21` commands) with the initialized submodules, generated `_json/*.js`, and built `dist/`. This is what proves "100% drop-in for the ajv npm package" rather than just "matches on JSON fixtures"; it directly tests `Ajv.ValidationError`, `compileAsync`, `addFormat`, `addKeyword`, `standaloneCode`, and `codegen` APIs.

**Reproducibility pin set:** AJV commit `5ead5fd1`, submodule SHAs `e82bfdfa` (JSON-Schema-Test-Suite) and `71ca2758` (json-typedef-spec), `ajv-formats` ^3.0.1, Node version, Blood 0.0.22 + Clang version, explicit `AJV_FULL_TEST=true`, recorded option vectors and suite/skip manifest with per-skip reason, plus SHA-256 of the case NDJSON files and both binaries.

---

## 5. Where `blood-anything` applies vs a full conformance runner

`blood-anything` 0.1.3's function-level workflow (`blood-anything guide` "Convert one function", `guide semantics`) accepts only **deterministic synchronous top-level functions with fixed positive arity, stable scalar types, and one scalar result**: `bool`, UTF-8 `str` without NUL, `i64` within signed 32-bit wire range (plus one layer of `Option`/`Result` for Rust sources). Effects, thrown exceptions, mutable state, floats, and collections are explicitly **outside the boundary**.

| Command                                                   | What it gives                                                                                                       | Use in bajv                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `record DIR [FUNCTION] [CASES]` (`--from-tests` possible) | Captures and pins original answers from trusted source calls into frozen cases                                      | Pin AJV scalar helpers with reviewed boundary cases                                                                          |
| `props DIR RULES`                                         | Validates and freezes stated boolean invariants over `result`, `a0`, `a1`, ...; original must satisfy them first    | Freeze e.g. UTF-16 length invariants, timestamp accept/reject rules                                                          |
| `diff DIR`                                                | Compares only recorded rows (no approval granted)                                                                   | Fast local replay on recorded scalars                                                                                        |
| `gate DIR [--seed N --count N]`                           | Compiles, tests, repeats recorded + fresh + nearby generated inputs; `1` = mismatch/blocked, `2` = tool/input error | Repeatable approval verdict per scalar helper                                                                                |
| `confidence DIR`                                          | Observed vs verified coverage under the current approval                                                            | Report what was actually covered, never as exhaustive proof                                                                  |
| `app record/gate/replay` (related, CLI-level)             | Records argv/stdin → exact stdout/stderr/exit byte comparisons (`guide apps`)                                       | **Possible supplementary gate** around the NDJSON CLI oracle/binary contract; still only as many cases as its manifest lists |

**Eligible bajv today:** `bajv.runtime.ucs2length.ucs2length(s: str) -> u64` (`src/runtime/ucs2length.blood`) vs `ajv/lib/runtime/ucs2length.ts` — gate on empty, BMP, astral (`"\u{1F600}"` = 2 UTF-16 units), surrogate pair boundaries, with inputs bounded so the scalar return stays in wire range. Candidate future scalar helpers: `ajv/lib/runtime/quote.ts:quote` (`str -> str`), `ajv/lib/runtime/timestamp.ts` RFC 3339 accept predicate (`str, bool -> bool`).

**Not eligible (must use Runner A/B):**

- `bajv.runtime.equal.equal(move a: std.json.Value, move b: std.json.Value) -> bool` (`src/runtime/equal.blood`) — collection-tree input.
- `compile`, `validate`, `validateSchema`, `errorsText` — JSON trees, `ErrorObject[]` side effects (`validate.errors`), deep `params`/`verbose` payloads, data mutation, exception kinds.
- `code`/`macro` custom keywords, `addKeyword`, `addFormat`, `compileAsync`/`loadSchema`, `$async` Promise contract, standalone JS source emission, `code.process`/`code.regExp`, `codegen` tests.
- `ajv/lib/runtime/parseJson.ts` parse functions — mutable function statics `.position`/`.message` (impure).

**Bottom line:** `blood-anything` raises confidence on extracted pure scalar helpers and can optionally gate a pinned CLI NDJSON manifest, but it cannot produce a 100% conformance verdict. Only Runners A + B, over the full pinned corpus and option matrix with exact canonical outcome equality, can.

---

## 6. Consequences for the compatibility-boundary ticket (`bajv-mto.9`)

1. **Fix the oracle before negotiating boundaries.** `ajv-mto.9` cannot decide what to drop/inbridge until the corpus in §2 and canonical record in §3.1 are pinned and the bootstrap gap in §1 (`submodule update --init`, `npm install`, `npm run json-tests`, `npm run build`) is resolved; otherwise "100%" has no measurable denominator.
2. **Error fidelity is a first-class requirement, not a nice-to-have.** Passing the official JSON-Schema-Test-Suite only proves the `valid` boolean. The exact `keyword`/`instancePath`/`schemaPath`/`params`/`message` ordering and `errorsText`/`validateSchema` strings are required by `errors.spec.ts` and must be in the v1 boundary contract.
3. **Each JS-only mechanism maps to an explicit pass/fail cell in the matrix.** `code`-form keywords and `code.process`/`codegen`/`standalone.spec.ts` cannot be satisfied by an interpreter alone; `$async` needs a Promise bridge or documented limit; host `RegExp`/`Date`/`BigInt`/typed arrays need a JSON-vs-JS value model decision (`research/blood-validator-architecture.md` §2). Runner B makes those decisions testable instead of implicit.
4. **Avoid over-claiming from `blood-anything`.** A passing `gate`/`confidence` on `ucs2length` (or any future scalar helper) is sample-based evidence for that helper only; never cite it as conformance evidence for `bajv` as a whole.
5. **Gate compatibility with the repo's quality laws.** Any Blood runner added under `src/` must be canonical-formatted (`bajv.gates.fmt`), zero-finding under `blood lint --dead --all-errors` + `bajv.gates.strict_lint.violations`, and pass `bajv.gates.gate.main` (`QUALITY_GATES.md`); no shell or Python driver files in the repo.
