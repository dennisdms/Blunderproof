# Blunderproof — Spec

Assumed inputs: games from the Lichess and Chess.com APIs, plus PGN paste. TypeScript stack.

## Stack

- **App:** SvelteKit or Next.js (TS) — undecided. Single repo, one Docker container.
- **Board:** [chessground](https://github.com/lichess-org/chessground) (Lichess board) + [chess.js](https://github.com/jhlywa/chess.js) (rules).
- **Engine:** Stockfish WASM in a Web Worker (client-side, free, no server CPU). Optional native Stockfish on the server for batch analysis.
- **DB:** SQLite + Drizzle. Self-host = `docker compose up`, data in a volume.
- **SRS:** [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (modern Anki algorithm).
- **License:** GPL-3.0 (required anyway by chessground and Stockfish).

## Feature 1: Repertoire (Anki-style)

- Build a move tree per color: click moves, or import PGN / Lichess study.
- Each position where it's your turn = 1 card. Show the position, you play the move, then grade it.
- Modes: single-position cards (SRS due queue) and full-line drill.
- **Key differentiator:** scan imported games to find where you left the book
  ("you played 6...e5, your rep says 6...Nc6"). Auto-flag that card due.

## Feature 2: Game review

- Analyze each move: eval → win% via the Lichess formula
  `50 + 50 * (2 / (1 + e^(-0.00368 * cp)) - 1)`.
- Classify by win% drop: inaccuracy ≥ 10, mistake ≥ 20, blunder ≥ 30. Accuracy score per game.
- **"Find it" mode:** "You made 2 blunders, 3 mistakes. Find them." The user scrubs the game and
  guesses where it went wrong. Then, from the pre-mistake position, the user finds the best move,
  with progressive hints (piece, then square).
- Missed moves become personal puzzles in the SRS queue (your own mistakes, not generic puzzles).
- Tips from heuristics:
  - Hung piece
  - Missed fork / pin
  - Time trouble (`%clk` in PGN)
  - Game phase
  - Failing to convert a winning position
- Dashboard across games: opening / tactics / endgame / time / conversion / resourcefulness scores
  (similar to Aimchess).

## Data model

| Entity | Fields |
|---|---|
| `Game` | pgn, source, analyzed |
| `MoveEval` | game, ply, fen, cp, best, class |
| `RepNode` | fen, move, parent, color |
| `Card` | ref to `RepNode` or mistake FEN, FSRS state |
| `ReviewLog` | review history per card |
| `Insight` | aggregated stats |

## Roadmap

1. Import, analyze, annotated review
2. Find-it mode + mistake puzzles in SRS
3. Repertoire builder + drill
4. Linking games to repertoire + insight dashboard
5. Docker packaging, docs, release
