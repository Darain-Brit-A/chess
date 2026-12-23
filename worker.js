// Message handling for the engine, plus the source for a Blob Web Worker
// (a worker loaded from a file is blocked when index.html is opened from disk).
function createHandler(chess, engine, review, post, schedule) {
  return function handle(msg) {
    const { id, type } = msg;
    try {
      const game = new chess.Game(msg.fen);
      for (const uci of msg.moves) if (!game.move(uci)) throw new Error("illegal move " + uci);
      if (type === "move") return post({ id, type, move: engine.pickMove(game, msg.level, msg.budgetMs) });

      // Score the position on the board. A finished game needs no search; a drawn one that
      // was played on (an imported game) still gets a best move.
      const analyse = (timeMs, last) => {
        const legal = game.legalMoves();
        if (!legal.length) return { terminal: game.inCheck() ? "checkmate" : "draw" };
        if (game.insufficient() || (last && game.status().over)) return { terminal: "draw" };
        const found = engine.search(game, { timeMs });
        return { cp: found.cp, mate: found.mate, best: found.best, bestSan: found.line[0], line: found.line };
      };
      if (type === "judge") return post({ id, type, position: analyse(msg.timeMs, true) });

      // Analyse last to first so what is learned late in the game helps earlier positions.
      const history = game.history(), positions = [], moves = [];
      engine.clear();
      let i = history.length;
      const step = () => {
        positions[i] = analyse(msg.timeMs, i === history.length);
        if (i < history.length) {
          moves[i] = { ...history[i], color: game.turn, forced: game.legalMoves().length === 1 };
        }
        post({ id, type: "progress", done: history.length - i + 1, total: history.length + 1 });
        if (i === 0) return post({ id, type, result: review.buildReview(positions, moves) });
        game.undo();
        i--;
        schedule(step);
      };
      schedule(step);
    } catch (e) {
      post({ id, type: "error", message: String(e.message || e) });
    }
  };
}

function workerSource(factories) {
  return `${factories.join("\n")}
const chess = createChess();
const handle = (${createHandler})(chess, createEngine(chess), createReview(),
  (m) => postMessage(m), (f) => setTimeout(f, 0));
onmessage = (e) => handle(e.data);`;
}

if (typeof module !== "undefined") module.exports = { createHandler, workerSource };
