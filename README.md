# Chess with free game review

A chess game that runs entirely in your browser. No install, no account, no dependencies.

**To play:** double-click `index.html`.

## Features

- Full rules: check, checkmate, stalemate, castling, en passant, promotion, threefold repetition, fifty-move rule, insufficient material
- Two players on one screen, or against the computer (five levels)
- Click or drag to move, undo, resign, flip board
- Free game review after every game: move labels (best to blunder), accuracy for each side, evaluation graph, the best move with an arrow

## Notes

- The review uses the built-in engine, which suits casual games. It is much weaker than Stockfish, so it can misjudge deep tactics. Accuracy numbers will not match other sites.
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
| `review.js` | Review scoring |
| `worker.js` | Runs the engine off the main thread |
| `app.js` | Board and screens |
