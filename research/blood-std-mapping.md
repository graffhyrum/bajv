# Blood stdlib and package mapping for AJV 8.20.0

**Question resolved:** which Blood `std` / `pkg` facilities map to AJV's data model and runtime dependencies, what must be rewritten natively, and what the canonical in-memory JSON value representation is.

**Primary sources**

- Upstream AJV 8.20.0 (`5ead5fd1`) checked out at `ajv/`; every AJV citation below is `ajv/<path>:<line>`.
- Blood 0.0.22 (`#22a8a91f`): read-only `blood guide std`, `blood guide packages`, `blood map --sig 'std.json.*'`, `blood show --docs …`, `blood show …` (source excerpts with `FILE.blood:LINE`). Command outputs are reproducible in `/home/graff/projects/bajv`.
- `pkg/regex` API: `https://raw.githubusercontent.com/anomalyco/blood/v0.0.22/pkg/regex/README.md` (fetched; package is not in the local cache and not yet a dependency of `package.blood`). `pkg/http` README/source in `~/.cache/blood/pkgs/` was checked for URI utilities.

---

## 1. AJV's declared data model and runtime dependencies

`ajv/package.json:61-66` declares exactly four runtime dependencies:

| Dependency                    | Used by                                                                                                                                      | Role                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `fast-deep-equal` ^3.1.3      | `ajv/lib/runtime/equal.ts:2`, `ajv/lib/compile/resolve.ts:5`                                                                                 | `const`, `enum`, `uniqueItems`, ambiguity check in `getSchemaRefs`                    |
| `fast-uri` ^3.0.1             | `ajv/lib/runtime/uri.ts:1`, `ajv/lib/types/index.ts:1`, `ajv/lib/compile/resolve.ts:3`, `ajv/lib/compile/index.ts:17`, `ajv/lib/core.ts:247` | `UriResolver` (`parse`, `resolve`, `serialize`) for `$id` / `$ref`                    |
| `json-schema-traverse` ^1.0.0 | `ajv/lib/compile/resolve.ts:6,102`                                                                                                           | Recursive schema walk collecting local `$ref`s, `$id`s, `$anchor`s, `$dynamicAnchor`s |
| `require-from-string` ^2.0.2  | standalone generated-code loading (not in `lib/runtime/`)                                                                                    | JS-only dynamic module loading; no Blood analogue needed                              |

Optional/dev runtime plug-ins: `re2` (`ajv/lib/runtime/re2.ts:1`, optional `code.regExp`), `uri-js`, `ajv-formats` (`ajv/package.json:79,101,107`). AJV core ships **no** built-in JSON Schema `format` validators: `formats` is an empty registry (`ajv/lib/core.ts:284`), `format` dispatches to whatever `addFormat` registered (`ajv/lib/vocabularies/format/format.ts:20-100`). `re2` is an opt-in replacement for `new RegExp` via `RegExpEngine` (`ajv/lib/types/index.ts:231-238`, `ajv/lib/core.ts:68,153,247`).

Data model (`ajv/lib/types/index.ts`):

- Schema: `Schema = SchemaObject | boolean`, `AnySchema = Schema | AsyncSchema`, `SchemaMap = {[K in string]?: AnySchema}` (`index.ts:15-33`).
- Instance: untyped JS value (`data: any` / `unknown` in `ValidateFunction`, `index.ts:50-58`): object, array, string, finite number, boolean, null.
- Error: `ErrorObject { keyword, instancePath, schemaPath, params, propertyName?, message?, schema?, parentSchema?, data? }` (`index.ts:86-99`), with `params: Record<string, any>` and `data?: unknown`.
- Compile/runtime state: `DataValidationCxt` (`index.ts:42-48`), `Evaluated` (`props?: {[K in string]?: true} | true`, `items?: number | true`, `dynamicProps`, `dynamicItems` — `index.ts:66-77`), `ValidateFunction` callable with `errors?`, `evaluated?`, `schema`, `schemaEnv`, `source?`, `FormatDefinition`/`AddedFormat` (`index.ts:200-229`), `KeywordDefinition`/`Vocabulary` (`index.ts:103-181`).

`ajv/lib/runtime/*` helpers:

- `equal.ts:2-7` re-exports `fast-deep-equal` tagged with `.code` for generated-code scoping.
- `uri.ts:1-6` re-exports `fast-uri` with `.code`; `re2.ts:1-6` re-exports `re2` with `.code` (`.code` is a codegen sentinel consumed by `useFunc`, `ajv/lib/compile/util.ts:173-178`).
- `parseJson.ts:3-177` exports three JTD streaming/incremental parsers (`parseJson`, `parseJsonNumber`, `parseJsonString`) with mutable function statics `.position` / `.message` (`:30-32,94-96,175-177`).
- `quote.ts:15-31` escapes a string for JTD serialization (beyond RFC 8259: control chars plus `\u007f-\u009f`, `\u00ad`, bidi format chars, BOM, `\ufff0-\uffff` at `:1-3`).
- `timestamp.ts:6-46` validates RFC 3339 date-time / date for JTD (`allowDate`), via regex plus explicit leap-year (`:15-29`) and leap-second (`:31-44`) logic.
- `ucs2length.ts:3-18` counts UTF-16 code units of a JS string in the JSON Schema `maxLength`/`minLength` keyword (`ajv/lib/vocabularies/validation/limitLength.ts:24-25`).
- `validation_error.ts:3-12` throws `ValidationError extends Error` carrying `errors: Partial<ErrorObject>[]`.

---

## 2. Decision (a): canonical in-memory JSON value representation

**Decision: `std.json.Value` is the canonical owned representation for both Schema and Instance in Blood.**

Evidence from `blood show std.json.Value std.json.Number std.json.Kind` (`std/json/dom.blood:6-14`, `std/json/dom.blood:2-5`, `std/json/cursor.blood:3-10`):

```text
@derive(std.Eq)
pub enum std.json.Value {
    Null,
    Bool { value: bool },
    Number { value: std.json.Number },   // Number { text: str } (@derive(std.Eq, std.Show))
    Str { value: str },
    List { items: buf<std.json.Value> },
    Object { keys: buf<str>, values: buf<std.json.Value> },
}
pub enum std.json.Kind { Null, Bool, Number, Str, Array, Object } // @derive(Eq, Show, Copy)
```

Why `std.json.Value` and not the alternatives:

1. It is the only heterogeneous, owned, recursive JSON tree in `std`. It implements `std.Json` (`blood map --sig 'std.json.*'`: `impl std.Json for std.json.Value`, `impl std.Show for std.json.Value`) and `@derive(std.Eq)`. Parsing/construction/encoding are direct: `Value.parse(text) -> Value fails { Bad }` (`std/json/value.blood:4-5`), `std.json.decode_value_bytes(bytes, max_depth)`, `std.json.object() -> ObjectBuilder`, `std.json.ObjectBuilder.push(key, value)`, `Value.encode(v) -> str`, `Value.len`, `Value.kind`, `Value.get_view` / `Value.at_view`, `Value.as_bool/as_u64/as_i64/as_f64/as_str`, `Value.is_*`.
2. An object is `keys: buf<str>, values: buf<Value>`, preserving member order and duplicate keys — needed because JSON Schema is itself arbitrary JSON (unknown keywords must be preserved and skipped, `$ref` resolution walks `allKeys: true`, and `std.json.decode` on `@derive(std.Json)` structs silently skips unknown keys). `Value.get_view` docs specify **last-key wins** for duplicates (matching `JSON.parse`), while `Cursor.field`/`get_field` return the first entry — so duplicate-key normalization matters (see §3.1).
3. `Number { text: str }` retains the exact numeric lexeme from the source, unlike JS numbers; useful for exact numeric comparisons and diagnostics. `Value.as_f64` parses it as finite IEEE-754 `f64` when numeric semantics are required.
4. A schema is `boolean | object`, so `Schema` needs a union with a `Bool` variant and an object variant: `std.json.Value` covers both without a second schema AST. Typed `@derive(std.Json)` structs are appropriate for _fixed-shape_ metadata (`ErrorObject`, `FormatDefinition`, `Options`, `SchemaEnv`), **not** for instances or arbitrary schemas.
5. `std.Map<K,V>` / `std.OrderedMap<K,V>` (`blood guide std`, `blood show --docs std.Map std.OrderedMap`) hold homogeneous `V`, so they cannot represent a dynamic JSON object without wrapping every value in `std.json.Value` anyway; they also collapse duplicate keys. Use them for _derived indices_: `Map<str, Value>` for `LocalRefs` / `SchemaMap`, `Map<str, bool>`/`Set<str>` for `toHash`/`EvaluatedProperties`, `OrderedMap` if deterministic insertion order across removals matters. Note both use unseeded `std.Hash` (`swar_mix`); for untrusted keys prefer `std.SecureMap` (`std/map/secure.blood`, `needs { std.sys.Random }` on `.new()`). `std.Map<str, T>` has `impl<T: std.Json> std.Json`, so it can be embedded in `@derive(std.Json)` metadata structs.
6. `std.json.Doc` (`std/json/doc.blood`) is a flat-arena DOM for a single RFC 8259 document: `Doc.parse`/`parse_bytes` borrow `src` zero-copy, `Doc.parse_bytes_into` copies into a reusable `src_buf`, `Doc.root -> DocNode` (`kind`, `get`, `at`, `elems`, `fields`, `raw_bytes`, `to_value`). `std.json.Cursor` (`std/json/cursor.blood`) is a zero-allocation scanner over a borrowed `[u8]`, with `kind`, `field`, `index`, `next_elem`, `next_field`, `raw`, `as_*`, `decode<T>`, `next_doc` (NDJSON); `std.json.Pull` is its event-stream form. These are excellent **read/stream** layers (and `Doc.to_value`/`DocNode.to_value` bridge to the canonical owned tree), but their `from { doc }` / borrowed-`[u8]` lifetimes make them unsuitable as the long-lived owned value passed across validation and error constructs.

**Depth caveat:** `Value.parse` delegates to `std.json.decode<Value>` (`std/json/value.blood:4-5`), whose recursion is bounded by `std.json.MAX_DEPTH = 128` (`std/json/dom.blood:3`); `std.json.decode_value_bytes(bytes, max_depth)` allows up to `std.json.MAX_VALUE_DEPTH = 256` (`std/json/dom.blood:7`), still recursive. JS `JSON.parse` has no fixed 128-level ceiling. The first port should use an explicit depth argument (or an iterative parser) and test deep-schema cases against AJV.

---

## 3. Decision (b): helper-by-helper mapping

### 3.1 Deep equality — **Blood-native rewrite required** (`fast-deep-equal`)

Used by `const` (`ajv/lib/vocabularies/validation/const.ts:21`), `enum` (`enum.ts:24,43`), `uniqueItems` (`uniqueItems.ts:65`), and duplicate-ref ambiguity (`ajv/lib/compile/resolve.ts:143`).

`std.json.Value`'s derived `std.Eq` is **not** semantically equivalent: `blood show --docs std.json.Value` states "An object keeps its members in the order written, duplicates included … Equality is field for field, so member order and a number's exact text both count." AJV/`fast-deep-equal` (on parsed JS values) compares object keys by _set_ with `Object.keys(a).length === Object.keys(b).length` (order irrelevant, duplicates already collapsed by `JSON.parse`), compares arrays by length and elements, and compares primitives with `===` (so `1` equals `1.0`, `-0` equals `0`, and `NaN` never occurs in JSON).

**Mapping:** write `json_equal(a: std.json.Value, b: std.json.Value) -> bool` in `src/runtime/equal.blood`:

- Match `Kind` first; compare `Bool`/`Str` directly; compare `List` elementwise via `Value.at_view` / loop.
- For `Number`, compare numeric values (`Value.as_f64` on both) rather than `Number.text`; retain an exact-text / `pkg/decimal` path only for features that intentionally use exact decimal semantics (`multipleOf`), not for AJV `const`/`enum` parity.
- For `Object`, first canonicalize duplicates last-wins (build key/value pairs via `Value.get_view(key)` over keys), check distinct key counts, and compare each key's value recursively with `json_equal` (order-independent). A `std.Map<str, view Value>` or sorted key vector is a suitable index; if keys can be untrusted, prefer `std.SecureMap`.

### 3.2 `ucs2length` and string length — **split into two Blood-native functions**

`ajv/lib/runtime/ucs2length.ts:3-18` counts UTF-16 code units, coalescing a high+low surrogate pair into 1. `limitLength.ts:24-25` selects `ucs2length` when `opts.unicode !== false` (default `true`) and raw `${data}.length` when `unicode === false`; JS `.length` is _also_ UTF-16 code units (a surrogate pair counts as **2**).

Blood strings are UTF-8 (`blood guide bytes`); `str.len()` is bytes, `std.text.char_count(s)` counts Unicode scalars (`blood show --docs`: "How many scalars `s` holds"), and `std.text.grapheme_count` counts grapheme clusters (`blood map --sig 'std.text.*'`) — none of these is JS `.length` for astral characters.

**Mapping:**

- `ucs2length(s)` = `std.text.char_count(s)` (one per scalar; equals one per non-low-surrogate UTF-16 code unit for valid text).
- `js_string_length(s)` (`unicode: false` branch) = iterate `std.text.chars(s)` / `std.text.decode_char(s, at)` (`std/text/utf8.blood`) summing `c > 0xFFFF ? 2 : 1` (or `char_count + astral_count`). Do **not** substitute `s.len()` (bytes) or `grapheme_count`.

### 3.3 `timestamp` / `format` — **reuse `std.time` behind an AJV-compatibility adapter**

`ajv/lib/runtime/timestamp.ts:6-44` is used **only by JTD** (`ajv/lib/vocabularies/jtd/type.ts:29-37`, `ajv/lib/compile/jtd/parse.ts:264-272`), not by JSON Schema `format`. It accepts RFC 3339 with separator `/t|\s/i` (`:1`), fractional seconds, `z` or `[+-]HH` / `[+-]HH:MM` / `[+-]HHMM` offsets (`:3`), explicit month-length/leap-year (`:4,15-29`), and UTC adjustment for `sec === 60` leap seconds (`:31-44`), plus optional `allowDate` for `YYYY-MM-DD`.

Blood provides `std.time.parse_rfc3339(s) -> Timestamp fails { Malformed }` (`std/time.blood:9-45`), `std.time.parse_date(s) -> Date fails { Malformed }` (`std/time.blood:7-15`), `std.time.is_leap`, `std.time.days_in_month`, `std.time.date`, and `std.time.format_rfc3339`. `blood show --docs std.time.parse_rfc3339` documents strict RFC 3339 (`T`, numeric offset and date/time required, >9-digit fraction truncated, `23:59:60` leap second mapped to the next second). `parse_date` enforces `0000..9999` and trailing-byte rejection.

**Mapping:** reuse `std.time.parse_date` directly for the date branch; for the JTD timestamp/date-time branch write a small `validTimestamp(str, allowDate)` adapter in `src/runtime/timestamp.blood` that normalizes AJV's accepted separators/offset shapes, then calls `std.time.parse_rfc3339` (or `parse_date` when `allowDate`), and verifies leap-second alignment (the AJV check `hr - tzH === 23 && min - tzM === 59 && sec === 60` at `timestamp.ts:42` is UTC-based, whereas `parse_rfc3339` maps a UTC `23:59:60` leap second). For JSON Schema `format`, implement `FormatDefinition` / `Format` (`ajv/lib/types/index.ts:200-229`) as a registry (`std.Map<str, FormatKind>`), with `date-time`/`date` backed by `std.time`, `uri`/`uri-reference`/`iri` backed by URI helpers, `regex` backed by `pkg/regex`, and unknown-format handling matching `vocabularies/format/format.ts:54-99`.

### 3.4 `parseJson` / `parseJsonNumber` / `parseJsonString` — **std.json primitives plus an explicit state struct**

`ajv/lib/runtime/parseJson.ts` implements JTD incremental/partial parsing: `parseJson(s, pos)` (`:3-28`) extracts the longest valid JSON prefix using the V8 error position and sets `parseJson.position`/`message`; `parseJsonNumber(s, pos, maxDigits?)` (`:34-92`) hand-scans JSON numbers and converts via unary `+`; `parseJsonString(s, pos)` (`:112-173`) hand-unescapes a JSON string starting at `pos`. Used by `ajv/lib/compile/jtd/parse.ts:11,266,299,309,325,359`.

**Mapping (for strict full-document parsing, no rewrite needed):** `std.json.Value.parse` / `std.json.decode<Value>`, `std.json.Doc.parse_bytes`, `std.json.Cursor.new` / `std.json.Pull.new`, with `std.json.Bad { at, field, expected, found }`, `Bad.format_in`, `Bad.location` (`std/json.blood`, `blood map --sig 'std.json.*'`).

**Mapping (for JTD partial/incremental parity, Blood-native rewrite):** `std.json.Cursor.next_doc` (`std/json/cursor.blood`, NDJSON/concatenated streams), `Cursor.offset`, `Cursor.as_u64/as_i64/as_f64`, `Cursor.as_str`, `std.json.get_str`, `std.json.Pull.read_*`, and `std.num.parse_f64_bytes` (`std/parse/float.blood`) for bounded-digit number parsing. Replace JS function-static mutation (`parseJson.position`, `.message`) with an explicit `ParseState { position: u64, message: Option<str> }` returned alongside the value; return `Option<Value>` + `std.json.Bad` instead of `undefined`.

### 3.5 `quote` — **mostly std.json, with a narrow AJV-escapable rewrite**

`ajv/lib/runtime/quote.ts:1-29` is used by JTD string serialization (`ajv/lib/compile/jtd/serialize.ts:228`). Its `rxEscapable` set (`:1-3`) escapes RFC 8259 mandatory characters plus `\u007f-\u009f`, `\u00ad`, `\u0600-\u0604`, `\u070f`, `\u17b4`, `\u17b5`, `\u200c-\u200f`, `\u2028-\u202f`, `\u2060-\u206f`, `\ufeff`, `\ufff0-\uffff`.

Blood's `std.json.push_str` / `std.json.put_str` / `std.json.str_encoded_len` (`std/json/emit.blood`) implement exact RFC 8259 escaping (see `find_escape` docs: `0x00..0x1f`, `"`, `\`; `0x7f` and `>= 0x80` pass through). `std.json.PutStrOptions { escape_del, escape_non_ascii }` (`std/json/emit.blood`, `push_str_bytes_with` docs) can escape DEL and **all** non-ASCII as lowercase `\uXXXX` / surrogate pairs — _more_ than AJV escapes (`é` stays literal in AJV). `std.text.fmt_quoted` / `push_quoted` (`std/text/fmt.blood`) must **not** be used for JSON: its docs state it emits `\xHH` for control bytes, which is not valid JSON.

**Mapping:** build `quote` on `std.json.push_str` plus a scalar pass using `std.text.chars` / `decode_char` over AJV's extra escapable ranges, emitting `\uXXXX` / surrogate pairs; size via `std.json.str_encoded_len` or a `std.bytes.Bytes` buffer.

### 3.6 Regex — **`pkg/regex`, must be added as a dependency**

AJV's regex is pluggable via `code.regExp: RegExpEngine` (`ajv/lib/types/index.ts:231-238`, `ajv/lib/core.ts:68,153,247`), with `opts.unicodeRegExp` supplying the `u` flag (`ajv/lib/vocabularies/validation/pattern.ts:22-35`, `ajv/lib/vocabularies/code.ts:103`); `re2` is an optional engine that rejects backreferences/lookarounds.

Blood's `pkg/regex` (`blood guide packages`: "regular expressions"; README at `anomalyco/blood` v0.0.22) is a pure-Blood engine needing no capabilities or FFI:

- `regex.Matcher.compile(pattern, options)` / `Matcher.compile_with_unicode` with `word`, `ucp`, `unicode`, `budget`, `longest`, `dialect` and `.matches` (whole-input), `.is_match` / `.is_match_bytes` (presence = `RegExpLike.test`, `ajv/lib/types/index.ts:236-238`).
- `regex.parse_unicode` / `parse_runtime` and `Parsed.info().has_lookaround` let you model RE2's refusal of unsupported constructs.
- `regex.compile_pcre` / `compile_pcre_with` provide a backtracking engine for backreferences/lookaround if needed; budgets are explicit (`budget: .Runtime`, `MatchLimitExceeded`).
- Built-in pinned UCD 16.0.0 tables; `CompileOptions {}` is the default.

**Mapping:** add `Dep { name: "regex", source: .Blood }` to `package.blood`, adapt `Matcher.is_match` as `RegExpLike.test`, map `unicodeRegExp` to Unicode tables / `unicode: true`, and test ECMA-262 vs Blood regex edge cases (`\u{...}`, `u` flag, `\p{...}`, anchors `$` vs `\z`, empty matches). `require-from-string` and `RegExpEngine.code` are codegen concerns and disappear.

### 3.7 URI resolution and pointer escaping — **Blood-native RFC 3986 resolver; `std.url` is WHATWG, not `fast-uri`**

AJV's `UriResolver` contract is `parse(uri) -> URIComponent`, `resolve(base, path) -> string`, `serialize(component) -> string` (`ajv/lib/types/index.ts:240-244`), defaulting to `fast-uri` (`ajv/lib/core.ts:247`, `ajv/lib/runtime/uri.ts:1`). It is used throughout `ajv/lib/compile/resolve.ts:70-89,93-149` and `ajv/lib/compile/index.ts:115,211,260-315`. `getFullPath` (`:70-79`) serializes the parsed absolute ID and strips everything after `#`, so `$id` spelling/case and percent-encoding must round-trip.

Blood `std.url` (`blood map --sig 'std.url.*'`, `blood show --docs std.url.parse std.url.resolve std.url.Url std.url.encode_component`) implements the **WHATWG URL Standard**: it lowercases schemes/hosts, normalizes special schemes (`http`, `https`, …), strips default ports, treats `\` as `/` for special schemes, re-encodes components per WHATWG sets, and requires an absolute base; `Url.text` is the canonical `href`. That is **not** RFC 3986 / `fast-uri`: it would alter `$id` strings, break non-special schemes and URN/JSON-Schema `$id` round-tripping, and fail relative-only parses. `pkg/http` exposes only HTTP request-target/authority helpers (`http.BadUrl`, `target_authority` in cached `http.blood:984-989`), not a general RFC 3986 resolver.

Useful building blocks for a Blood-native RFC 3986 `UriResolver`:

- `std.enc.push_percent` with `std.enc.PercentSet.Component` (`std/enc/percent.blood`): keeps `A-Za-z0-9-._~`, encodes everything else as uppercase `%XX`. Caveat: JavaScript `encodeURIComponent` (used by `escapeFragment`, `ajv/lib/compile/util.ts:63-65`) also leaves `! ' ( ) *` unescaped; `std.url.encode_component` docs explicitly note it escapes `!'()*`, so exact parity needs a custom encoder or post-processing.
- `std.enc.percent_decode_bytes` (`std/enc/percent.blood`) decodes `%XX` with `+` preserved (matches `decodeURIComponent`; validate UTF-8 with `std.text.from_utf8_slice` / `std.bytes.validate_utf8`).
- `std.path.normalize` / `std.path.relative` (`std/path`) for POSIX dot-segment collapsing — only a partial match for RFC 3986 §5.2.4 `remove_dot_segments` (which handles `%2e`, trailing `/` and empty segments differently).
- `std.enc.push_percent_decode_form*` / `PercentSet.Form` are for `application/x-www-form-urlencoded`, **not** URI fragments.

**Mapping:** implement `src/runtime/uri.blood` with an RFC 3986 `Uri` struct (`scheme`, `authority`, `path`, `query`, `fragment` as `Option<str>`), `parse`, `resolve` (§5.2), `serialize`, plus `NormalizeId` (`normalizeId`, `resolve.ts:81-89`) and fragment escaping. `getSchemaRefs` (`resolve.ts:93-149`) then replaces `json-schema-traverse` with a recursive `std.json.Value` walk tracking `baseIds: std.Map<str, str>`, `localRefs: std.Map<str, std.json.Value>`, `schemaRefs: std.Set<str>`, `$anchor`/`$dynamicAnchor` validation (`ANCHOR` regex at `resolve.ts:91`), and `json_equal` for `checkAmbiguosRef` (`:142-144`).

### 3.8 Other helpers and numeric/string facilities

| AJV                                                                                                                               | Blood mapping                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `validation_error.ts:3-12` (`ValidationError extends Error`, `errors: Partial<ErrorObject>[]`, `ajv: true`, `validation: true`)   | Blood has no exceptions: `@derive(std.Eq, std.Show)` `ErrorObject` / `ValidationErrors { errors: Vec<ErrorObject> }` surfaced via `fails { ValidationErrors }` or `Result<(), ValidationErrors>`; optional fields become `Option<...>`, `params`/`data` become `std.json.Value` or `std.Map<str, std.json.Value>`. `std.json.Bad` covers _parse_ diagnostics, not validation errors. |
| `compile/util.ts:8-12` `toHash`, `:76-82` `eachItem`                                                                              | `std.Set<str>` / `std.Map<str, bool>`, `std.Vec<T>` iteration (or `Value.List`).                                                                                                                                                                                                                                                                                                     |
| `compile/util.ts:14-57` `alwaysValidSchema`, `checkUnknownRules`, `schemaHasRules`, `schemaHasRulesButRef`, `schemaRefOrVal`      | Direct 1:1 rewrites over `std.json.Value` (`Value.kind`, `Value.get_view`, object key iteration), except `schemaRefOrVal` returns a generated `Code` expression in AJV; in Blood it becomes a `std.json.Value` / pointer lookup.                                                                                                                                                     |
| `compile/util.ts:59-74` `escapeJsonPointer`/`unescapeJsonPointer`, `escapeFragment`/`unescapeFragment`, `:185-202` `getErrorPath` | Blood-native tiny functions: `~`→`~0`, `/`→`~1` (and reverse) via `std.text.replace`; `encodeURIComponent`/`decodeURIComponent` via §3.7 helpers. No std equivalent for JSON Pointers.                                                                                                                                                                                               |
| `compile/util.ts:100-178` `makeMergeEvaluated`, `mergeEvaluated`, `evaluatedPropsToName`, `setEvaluated`, `useFunc`               | Codegen-only: merge `Evaluated` values with `std.Set<str>` / `std.Map<str, bool>` and `u64`; no `Code`/`Name`/`useFunc` needed in an interpreter.                                                                                                                                                                                                                                    |
| `compile/util.ts:204-213` `checkStrictMode`                                                                                       | `fails { StrictModeError }` / structured diagnostics instead of `throw` / `logger.warn`.                                                                                                                                                                                                                                                                                             |
| `lib/types/index.ts`                                                                                                              | `@derive(std.Json)` (`ErrorObject`, `Evaluated`, `FormatDefinition`, `Options`), plain structs/enums for internal state. Note `ValidateFunction` is a _callable closure_ in TS; Blood cannot store closures in locals/fields (`blood` skill pitfalls), so represent a compiled validator as a struct + named `fn`, not a function value.                                             |
| Numbers (`std.num`, `std.text.float`, `std.json.Number`)                                                                          | `std.num.parse_{u64,i64,f64}` (`std/parse.blood`, `std/parse/float.blood`), `std.text.push_f64_shortest*`, `std.json.Value.as_f64 / from_u64 / from_i64 / from_f64`, `@overflow` for checked integer ops. For exact `multipleOf` semantics, `pkg/decimal` / `pkg/rational` are available (`blood guide packages`), though AJV uses JS `f64` + `multipleOfPrecision`.                 |
| Strings (`std.text`, `std.unicode`, `std.text.fmt`)                                                                               | `std.text.chars`/`char_count`/`decode_char`/`find`/`replace`/`fmt_quoted` (non-JSON only), `std.unicode.is_*` for Unicode-aware checks.                                                                                                                                                                                                                                              |

---

## 4. Decision (c): module-level correspondence and native-rewrite list

| AJV module                                                                             | Blood counterpart (proposed `src/` mirror)                                       | Status                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/types/index.ts`                                                                   | `src/types/index.blood`                                                          | Rewrite types: `@derive(std.Json)` for `ErrorObject`/`Evaluated`, `std.json.Value` for `AnySchema`/dynamic `params`/`data`; drop `Code`/`Name`/callable `ValidateFunction`.               |
| `lib/runtime/equal.ts`                                                                 | `src/runtime/equal.blood`                                                        | **Native rewrite**: `json_equal` over `std.json.Value` (§3.1); do not use derived `std.Eq`.                                                                                               |
| `lib/runtime/ucs2length.ts`                                                            | `src/runtime/ucs2length.blood`                                                   | `std.text.char_count` for default; plus native `js_string_length` for `unicode: false` (§3.2).                                                                                            |
| `lib/runtime/timestamp.ts`                                                             | `src/runtime/timestamp.blood`                                                    | Adapter over `std.time.parse_rfc3339` / `parse_date` + AJV separator/offset/leap-second rules (§3.3).                                                                                     |
| `lib/runtime/parseJson.ts`                                                             | `src/runtime/parseJson.blood`                                                    | `std.json.Cursor`/`Pull`/`Bad` + explicit `ParseState` for JTD incremental parity (§3.4).                                                                                                 |
| `lib/runtime/quote.ts`                                                                 | `src/runtime/quote.blood`                                                        | `std.json.push_str` + AJV escapable-scalar range pass (§3.5).                                                                                                                             |
| `lib/runtime/re2.ts`                                                                   | `src/runtime/re2.blood` (thin wrapper) + `Dep { name: "regex", source: .Blood }` | `regex.Matcher` / `parse_unicode` / `compile_pcre` (§3.6).                                                                                                                                |
| `lib/runtime/uri.ts`                                                                   | `src/runtime/uri.blood`                                                          | **Native RFC 3986 `UriResolver`**; `std.url` is WHATWG and cannot be used verbatim (§3.7).                                                                                                |
| `lib/runtime/validation_error.ts`                                                      | `src/runtime/validation_error.blood`                                             | Data struct + `fails`/`Result`, no exceptions (§3.8).                                                                                                                                     |
| `lib/compile/util.ts`                                                                  | `src/compile/util.blood`                                                         | Pointer/fragment escaping + schema predicate rewrites; codegen helpers (`useFunc`, `makeMergeEvaluated`, `Code` generation) adapt to direct `std.json.Value`/`std.Map` operations (§3.8). |
| `lib/compile/resolve.ts`                                                               | `src/compile/resolve.blood`                                                      | `getFullPath`/`normalizeId`/`resolveUrl` on RFC 3986; `getSchemaRefs` native `std.json.Value` traversal replacing `json-schema-traverse` (§3.7).                                          |
| `lib/compile/codegen/*`, `lib/compile/index.ts` (code emission), `require-from-string` | —                                                                                | JS-specific dynamic evaluation out of scope (`bajv-mto` map "Out of scope"); `inlineRef`/`countKeys` heuristics only matter if emitting Blood source.                                     |

**Summary of what needs a Blood-native rewrite:** semantic JSON deep equality; UTF-16 length variants; AJV's RFC 3339/JSON Pointer/fragment escaping; RFC 3986 URI resolution; JTD partial-parse state and AJV's extra string-escaping ranges; and `ValidationError` as data. **What is already provided:** `std.json.Value` (DOM, Eq/Show/Json, parse/encode, Cursor/Doc/Pull), `std.text`/`std.text.utf8`/`std.unicode`/`std.num`/`std.time`/`std.enc`/`std.path`/`std.url` (building blocks), `std.Map`/`OrderedMap`/`SecureMap`/`Set`, `std.json.Bad` diagnostics, and `pkg/regex`.

---

## 5. Immediate consequence for the first port ticket (`bajv-mto.4`)

`bajv-mto.4` ("Port AJV core types, compile utilities, and runtime helpers 1:1 into Blood", blocked by this ticket) should start by adopting `std.json.Value` for `AnySchema`/instance data and implementing `src/runtime/equal.blood` as semantic JSON equality (not derived `Eq`), `ucs2length` via `std.text.char_count` plus a `unicode: false` UTF-16 length variant, and `src/runtime/uri.blood` as an RFC 3986 `UriResolver` — while `package.blood` needs `Dep { name: "regex", source: .Blood }` before `re2.blood` can compile. Do not reuse `std.text.fmt_quoted` for JSON quoting or `std.url` as a drop-in `fast-uri` replacement.
