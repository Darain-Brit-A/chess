# Chess with free game review

A chess game that runs entirely in your browser. No install, no account. Stockfish is included.

**To play:** double-click `index.html`.

## Features

- Full rules: check, checkmate, stalemate, castling, en passant, promotion, threefold repetition, fifty-move rule, insufficient material
- Two players on one screen, or against the computer (500 to 2500 Elo; Stockfish plays the 1500, 2000 and 2500 levels)
- Click, drag or use the keyboard (arrows and Enter) to move; undo, resign, flip board
- Sounds with a mute button, and your game is kept if you refresh the page
- Copy a finished game as PGN, or paste any PGN to review it and any FEN to play from it
- Chess clocks: 3+2, 10+0 or 15+10
- An opening book, with opening names shown
- In review, see the engine's expected line and retry your mistakes
- In review, jump straight to each mistake
- Free game review after every game: move labels (best to blunder), accuracy for each side, evaluation graph, the best move with an arrow

## Notes

- The Elo numbers are approximate. 1500 to 2500 use Stockfish's own strength setting; 500 and 1000 use the built-in engine and are labels only.
- The review uses Stockfish (lite build). If it cannot start, the weaker built-in engine is used. Accuracy numbers will not match other sites.
- Threefold repetition and the fifty-move rule end the game automatically (official rules require a player to claim them).

## Tests

```
node --test
```

## Files

| File | What it does |
|---|---|
| `chess.js` | Rules and move generation |
| `engine.js` | Computer opponent |
| `openings.js` | Opening book and names |
| `stockfish/` | Stockfish engine (GPL v3, see `stockfish/NOTICE.md`) |
| `bench.js` | Measures engine strength: `node bench.js <git ref>` |
| `review.js` | Review scoring |
| `worker.js` | Runs the engine off the main thread |
| `app.js` | Board and screens |
