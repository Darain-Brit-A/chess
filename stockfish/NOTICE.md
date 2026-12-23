# Stockfish

`bundle.js` in this folder contains **Stockfish.js 19.0.1** (lite, single-threaded), unchanged, packed into a script.

- Stockfish.js © Chess.com, LLC: https://github.com/nmrugg/stockfish.js
- Stockfish © its authors: https://github.com/official-stockfish/Stockfish
- License: **GNU GPL v3**: https://www.gnu.org/licenses/gpl-3.0.html
- Source code for this build: https://github.com/nmrugg/stockfish.js/tree/v19.0.1

If you share or publish this game, you must include the GPL v3 license text and offer the source code, and the game as a whole will likely need to be released under the GPL.

## Rebuilding

Download `stockfish-19-lite-single.js` and `stockfish-19-lite-single.wasm` from
https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.1 into a folder, then run:

```
node stockfish/build.js <that folder>
```

`build.js` checks both files against the release checksums.
