# Blunderproof

Self-hosted chess training: build your opening repertoire as decks and drill them with spaced
repetition, then review your own games: find your mistakes, see why they lose, and what to play instead.

Pre-alpha. Work is tracked in [issues](https://github.com/dennisdms/Blunderproof/issues).

## Run

- Dev: `pnpm install && pnpm dev`
- Docker: `docker compose up`, then open http://localhost:3000 (data lives in the `data` volume)
- Image: every commit on `main` is published as `ghcr.io/dennisdms/blunderproof`, tagged
  `latest`, `sha-<sha>` and `main-<commit time>-<sha>`

Settings come from environment variables; see `.env.example`.

## AI clients (MCP)

The app serves an MCP server at `/mcp` with tools for everything it does: decks and practice, game
databases, analysis and reviews, engines and settings, all but MCP itself. Turn on **MCP** in Settings and run the command it shows, then `/mcp` in Claude Code to
authenticate: your browser opens Blunderproof, where you click **Connect**. Settings lists the
connected apps, to disconnect them.

Only apps on your own machine can connect. Blunderproof has no login, so anyone who can open it can
connect one: keep it on a network you trust. `ORIGIN` must be the address you open it at.

## License

[GPL-3.0](LICENSE)
