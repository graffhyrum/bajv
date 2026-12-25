This is a Blood package (`package.blood` + `.blood` files).
Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
Run `blood check` and `blood test` after edits (both auto-sync disk).

## Quality gates

All gate logic lives in Blood under `src/gates/`, invoked by `.githooks/pre-commit` via `blood run bajv.gates.gate.main`. No compiled hook binaries are tracked in git.

- `bajv.gates.gate.main` is the single chokepoint: canonical format check, no hardcoded `/home/<user>/` paths, `blood check --all-errors`, `blood lint --dead --all-errors` with every finding (warning/advice included) promoted to an error by `bajv.gates.strict_lint.violations`, `blood test --all-reaching`, `blood build`, `native/libbajv.so` cdylib build, and optional `br` tracker hygiene when `.beads/beads.db` and `br` are present.
- `blood-lint.json` enables `lexicon` with `allow: []` (no suppressed rules).
- `.blood` files auto-format on edit via `.zed/settings.json` (`format_on_save`), using `bajv.gates.fmt.main`.
- Enable hooks with `git config core.hooksPath .githooks`.
- See `QUALITY_GATES.md` for details.

## Decision discipline

- `[FM-005]` Never ask the human to negotiate a compatibility boundary, scope carve-out, or exception that their stated goal already settles. "100% drop-in replacement for AJV" means every AJV feature is in scope; implement JS-host-specific behavior through the npm shim + Blood cdylib bridge rather than asking for permission to omit it.
