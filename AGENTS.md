# AGENTS.md

Blunderproof is a self-hosted chess trainer: repertoire decks drilled with spaced repetition, plus review of your own games. GPL-3.0.

- Work is tracked in GitHub issues; use `/issue` (repo rules in `.claude/issue.md`).
- Keep documentation light: README and this file only, a few lines each. No spec or design docs — plans and decisions live in issues.
- Stack: SvelteKit (adapter-node), chessground + chessops, Stockfish WASM, ts-fsrs, SQLite + Drizzle, pnpm.

## Workflow

1. **Mock up first.** Before changing functionality that shows in the UI, build the front end in the real app: real Svelte components and styles, with behavior left out or mocked data. No artifacts or standalone HTML. Send screenshots and wait for the user's OK before wiring it up.
2. **Show screenshots.** While working on a feature, send screenshots from the running app whenever something visible changes, and of the finished result.
3. **Ask to commit, then push to `main`.** When the work is done and checked, always end by asking whether to commit. Do not commit or push before a yes. A yes to the commit is also a yes to pushing it: push straight to `main` on `origin` (`git push origin HEAD:main`, rebasing first if `main` has moved) without asking again. No pull request, and no force-push to `main`.
4. **Ask to archive the session.** Once the feature is complete and the push to `main` has succeeded, send a short closing summary that ends by asking whether to archive this session. Do not archive before a yes; then do it as the last action (`get_session` gives its ID, `archive_session` archives it). Don't ask if the push failed, work is uncommitted, or part of the request or a question is still open. If those tools aren't available, say so instead.
