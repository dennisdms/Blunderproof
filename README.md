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

The app serves an MCP server at `/mcp` with tools to list, create, edit and delete decks and their
lines. Set `MCP_TOKEN` to require a bearer token, then connect e.g. Claude Code:

```sh
claude mcp add --transport http blunderproof http://localhost:3000/mcp --header "Authorization: Bearer $MCP_TOKEN"
```

## License

[GPL-3.0](LICENSE)
