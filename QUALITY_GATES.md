# Quality gates

All gate logic lives in Blood under `src/gates/`. `.githooks/pre-commit` is a thin POSIX wrapper that runs `blood run bajv.gates.gate.main` without checking compiled binaries into git.

## Entry point

`bajv.gates.gate.main` runs every check in order:

| Step            | Check                                                                            |
| --------------- | -------------------------------------------------------------------------------- |
| Config          | `blood-lint.json` must set `{"lexicon": true, "allow": []}`                      |
| Format          | `bajv.gates.fmt.check_files` on `git ls-files '*.blood'`                         |
| Paths           | Rejects hardcoded `/home/<user>/` paths in tracked text files                    |
| Types/ownership | `blood check --all-errors`                                                       |
| Lint            | `blood lint --dead --all-errors --json` + `bajv.gates.strict_lint.violations`    |
| Unit tests      | `blood test --all-reaching`                                                      |
| Binary          | `blood build`                                                                    |
| Native cdylib   | `blood build bajv --emit cdylib --emit-header native/bajv.h -o native/libbajv.so` |
| Tracker         | When `.beads/beads.db` exists and `br` is installed: `sync`, `doctor`, `cycles`  |

Blood `0.0.22` has no `fmt` verb, no LSP formatting provider, and no warnings-as-errors switch:

- `bajv.gates.fmt.format_text` normalizes indentation (4 spaces), trailing whitespace, statement-terminating semicolons, blank-line runs, and the final newline outside literals/comments. It never rewrites tokens.
- `bajv.gates.strict_lint.violations` inspects `blood lint --json` with `std.json.Cursor` and treats every finding (error, warning, advice, diagnostic, dead code, test-only definition) as a hard failure. Do not add rules to `allow` to silence findings; fix the source.

## Working with the gates

```sh
git config core.hooksPath .githooks
blood run bajv.gates.gate.main
blood run bajv.gates.fmt.main -- --write <files.blood>
set -e; blood lint --dead --all-errors --json | blood run bajv.gates.strict_lint.main
```

`.zed/settings.json` formats `.blood` files on save via `blood run bajv.gates.fmt.main -- --stdin`. Commit messages follow `<type>[scope]: <description>` (imperative, <= 50 chars).
