This is a Blood package (`package.blood` + `.blood` files).
Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
Run `blood check` and `blood test` after edits (both auto-sync disk).

## Quality gates

All gate logic lives in Blood under `src/gates/`; hooks execute compiled Blood binaries in `.githooks/`. No shell or Python scripts.

- `bajv.gates.gate.main` (`.githooks/bajv-gate`) is the single chokepoint: canonical format check, `blood check --all-errors`, `blood lint --dead --all-errors` with every finding (warning/advice included) promoted to an error by `bajv.gates.strict_lint.violations`, `blood test --all-reaching`, `blood build`, hook binary rebuild, and `br` tracker hygiene.
- `blood-lint.json` enables `lexicon` with `allow: []` (no suppressed rules).
- `.blood` files auto-format on edit via `.zed/settings.json` (`format_on_save`) and `.claude/settings.json` (`PostToolUse`), using `bajv.gates.fmt.main`.
- `.githooks/pre-commit` (enabled via `core.hooksPath`) and the `Stop` hook enforce gate passage and a commit at least every ~5 changed files of completed work; `git commit --no-verify` is blocked.
- See `QUALITY_GATES.md` for details.

## Decision discipline

- `[FM-005]` Never ask the human to negotiate a compatibility boundary, scope carve-out, or exception that their stated goal already settles. "100% drop-in replacement for AJV" means every AJV feature is in scope; implement JS-host-specific behavior through the npm shim + Blood cdylib bridge rather than asking for permission to omit it.
