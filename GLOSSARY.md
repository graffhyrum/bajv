# Glossary

**Schema** — A JSON Schema description of constraints on a JSON value. A schema may be a boolean or an object of keywords, and may reference other schemas.

**Instance** — The JSON value being validated against a Schema.

**Keyword** — A named constraint inside a Schema object (for example `type`, `properties`, `$ref`) with a defined validation behavior.

**Vocabulary** — A set of Keywords and associated meta-schema recognized together under a JSON Schema dialect.

**Dialect** — A version of JSON Schema (Draft-07, 2019-09, 2020-12) or JTD that fixes which Vocabularies and semantics apply.

**Validator** — The result of compiling a Schema: a callable that checks an Instance and reports whether it is valid.

**Validation error** — A structured report of one failed constraint, identifying where in the Instance and Schema it occurred and what was expected.

**Meta-schema** — A Schema that describes valid Schemas for a Dialect.

**Drop-in replacement** — A library that existing callers can use in place of another library without changing their code or observable behavior.
