# Quality gates

All gate logic is written in Blood (`src/gates/`) and executed as compiled Blood binaries in `.githooks/`. There are no shell or Python scripts in this project.

## Entry point

`bajv.gates.gate.main`, built as `.githooks/bajv-gate`, runs every check in order:

| Step            | Check                                                                            |
| --------------- | -------------------------------------------------------------------------------- |
| Config          | `blood-lint.json` must set `{"lexicon": true, "allow": []}`                      |
| Format          | `bajv.gates.fmt.check_files` on `git ls-files '*.blood'`                         |
| Types/ownership | `blood check --all-errors`                                                       |
| Lint            | `blood lint --dead --all-errors --json` + `bajv.gates.strict_lint.violations`    |
| Unit tests      | `blood test --all-reaching`                                                      |
| Binary          | `blood build`                                                                    |
| Hooks           | rebuilds `.githooks/bajv-*` from `src/gates/`; fails if tracked binaries changed |
| Tracker         | `br sync --flush-only`, `br doctor`, `br dep cycles`                             |

Blood 0.0.22 has no `fmt` verb, no LSP formatting provider, and no warnings-as-errors switch:

- `bajv.gates.fmt.format_text` normalizes indentation (4 spaces), trailing whitespace, statement-terminating semicolons, blank-line runs, and the final newline outside literals/comments. It never rewrites tokens.
- `bajv.gates.strict_lint.violations` inspects `blood lint --json` with `std.json.Cursor` and treats every finding — error, warning, advice, diagnostic, dead code, test-only definition — as a hard failure. Do not add rules to `allow` to silence findings; fix the source.

## Hooks (compiled Blood binaries)

- **On edit (Zed)**: `.zed/settings.json` runs `.githooks/bajv-fmt --stdin` with `format_on_save: "on"`.
- **On edit (Claude Code)**: `.claude/settings.json` `PostToolUse` on `Edit|Write|NotebookEdit` runs `.githooks/bajv-on-edit` — formats the `.blood` file, runs the full gate, blocks with diagnostics on regression, and reminds to commit after ~5 uncommitted changes.
- **Before shell (OpenCode)**: `.opencode/plugins/block-python3.ts` rejects `python3` in agent shell commands and tells the agent to use Blood for scripting instead.
- **On edit (OpenCode)**: `.opencode/plugins/format.ts` formats `.blood` files with `.githooks/bajv-fmt --write` and other supported files with `bun fmt`.
- **On finish (OpenCode)**: `.opencode/plugins/gate-on-finish.ts` runs `.githooks/bajv-gate` at the end of each agent turn and reprompts the agent to fix failures (up to 3 attempts per session).
- **Pre-commit**: `.githooks/pre-commit` (enabled by `git config core.hooksPath .githooks`) refuses unstaged edits to staged `.blood` files or `.beads/issues.jsonl`, then runs the gate.
- **Before commit (agents)**: `PreToolUse` on `Bash` runs `.githooks/bajv-pre-bash`, blocking `git commit --no-verify` and changes to `core.hooksPath`.
- **On stop (agents)**: `.githooks/bajv-on-stop` runs the gate and blocks if checks fail or uncommitted work remains, forcing regular commits of completed units of work.

## Working with the gates

```sh
~/.blood/bin/blood run bajv.gates.gate.main
~/.blood/bin/blood run bajv.gates.fmt.main -- --write <files.blood>
set -e; ~/.blood/bin/blood lint --dead --all-errors --json | ~/.blood/bin/blood run bajv.gates.strict_lint.main
```

Hook binaries are rebuilt by the gate itself; when they change, stage `.githooks/` and re-commit. Commit messages follow `<type>[scope]: <description>` (imperative, <= 50 chars). Setting `BAJV_GATES_ALLOW_UNCOMMITTED=1` lets an agent finish with intentional uncommitted work; pre-commit still enforces the gate.
