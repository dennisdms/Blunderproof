# Issue extension — Blunderproof

- Forge: GitHub (`gh`), repo `dennisdms/Blunderproof`.

## Extra labels

| Label   | Kind | Meaning                                                            |
| ------- | ---- | ------------------------------------------------------------------ |
| `chore` | type | Tooling, packaging, docs, or a decision — no user-visible behavior |

## Rules

- Every issue belongs to one roadmap milestone (`M1`–`M4`), except `idea` issues parked for later.
- Dependencies go in the body as `Depends on #N`. For **Next**, treat an issue as blocked while any
  of those is open, even without the `blocked` label.
- Commits: short imperative subject; end with `Closes #N` when finishing an issue.
- **Shape** in bulk: draft with the recommended default for each open choice, list those under
  `## Assumed`, and save as `ready` without per-issue sign-off. Ask only when there's no sensible
  default. The user reviews afterwards and flags disagreements.
