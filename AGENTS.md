# AGENTS.md

Blunderproof is a self-hosted chess trainer: repertoire decks drilled with spaced repetition, plus review of your own games. GPL-3.0.

- Work is tracked in GitHub issues; use `/issue` (repo rules in `.claude/issue.md`).
- Keep documentation light: README and this file only, a few lines each. No spec or design docs — plans and decisions live in issues.
- Stack: SvelteKit (adapter-node), chessground + chessops, Stockfish WASM, ts-fsrs, SQLite + Drizzle, pnpm.
