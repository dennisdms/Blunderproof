# AGENTS.md

## Purpose
Blunderproof is a self-hosted chess trainer: game import (Lichess, Chess.com, PGN), Stockfish
review, personal mistake puzzles, and an SRS opening repertoire. The full spec lives in
`docs/SPEC.md`.

## Work tracking
- Work is tracked in GitHub issues on `dennisdms/Blunderproof`; use the `/issue` skill.
- Repo-specific issue rules are in `.claude/issue.md`.
- Roadmap phases map to GitHub milestones `M1`–`M5`.

## Notes for agents
- The app framework (SvelteKit vs Next.js) is not decided yet; don't scaffold until that issue is resolved.
- Keep everything GPL-3.0 compatible (chessground and Stockfish require it).
