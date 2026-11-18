# Issue extension — Blunderproof

- Forge: GitHub (`gh`), repo `dennisdms/Blunderproof`.

## Extra labels

| Label | Kind | Meaning |
|---|---|---|
| `chore` | type | Tooling, packaging, docs, or a decision — no user-visible behavior |

## Rules

- Every issue belongs to one roadmap milestone (`M1`–`M5`, see `docs/SPEC.md`).
- Dependencies go in the body as `Depends on #N`. For **Next**, treat an issue as blocked while any
  of those is open, even without the `blocked` label.
- Commits: short imperative subject; end with `Closes #N` when finishing an issue.
