# Differential corpus provenance and skips

- **Cases:** `ajv_cases.ndjson` (799 lines); canonical outcomes `ajv_oracle.ndjson` (799 lines).
- **Oracle:** unmodified AJV `8.20.0` (`5ead5fd1`) via `require("./ajv/dist/ajv.js")`, Node 26.13.1.
  One-off Node invocation; no oracle script is committed.
- **Source:** first 46 pinned cases (24 curated AJV fixtures + 22 pinned suite cases, `options: {}`),
  then all `ajv/spec/JSON-Schema-Test-Suite/tests/draft7/*.json` core files in filename order with
  `options: {"strict": false}` (AJV's own suite-runner setting; strict-mode error cases stay in
  the curated slice). Stable IDs: `<suite path>#<group>/<test>`.
- **Excluded files:** `optional/*` (out-of-slice optional vocabularies) and `refRemote.json`
  (HTTP remote `$ref` fixtures requiring a network server).

## Documented skips (3 cases)

| Case IDs                                                                      | Reason                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JSON-Schema-Test-Suite/tests/draft7/unknownKeyword.json#0/0`, `#0/1`, `#0/2` | AJV 8.20.0 rejects the whole schema at compile time with `reference "https://localhost:1234/unknownKeyword/my_identifier.json" resolves to more than one schema` (duplicate `$id` across unknown keywords and a real definition). No option setting avoids this compile error, so there is no canonical validation outcome to compare; multi-schema `$id` registry is out of this vertical slice. |

## Known oracle behavior (not skips)

- `format.json` cases run under `strict: false` with no `ajv-formats` registry, so AJV ignores
  unknown formats; format validation is covered by a later slice.
