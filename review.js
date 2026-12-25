// Post-game scoring. No searching here. createReview must stay self-contained (see worker.js).
function createReview() {
  function winPct(cp, mate = null) {
    if (mate !== null) return mate > 0 ? 100 : 0;
    const c = Math.max(-1000, Math.min(1000, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
  }

  function moveAccuracy(loss) {
    return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  }

  function classify({ loss, isBest, forced }) {
    if (forced) return "forced";
    if (isBest) return "best";
    if (loss <= 2) return "excellent";
    if (loss <= 5) return "good";
    if (loss <= 10) return "inaccuracy";
    if (loss <= 20) return "mistake";
    return "blunder";
  }

  function sideAccuracy(list) {
    if (!list.length) return null;
    const mean = list.reduce((a, b) => a + b, 0) / list.length;
    const harmonic = list.length / list.reduce((a, b) => a + 1 / Math.max(1, b), 0);
    return (mean + harmonic) / 2;
  }

  // Win chance for the side to move in one analysed position.
  const winOf = (p) => p.terminal ? (p.terminal === "checkmate" ? 0 : 50) : winPct(p.cp, p.mate);

  // Winning chance given up by a move; `after` is the analysed position it led to.
  const lossAfter = (winBefore, after) => Math.max(0, winBefore - (100 - winOf(after)));

  // Centipawns for the side to move, with mates and finished games on the same scale.
  const scoreOf = (p) => p.terminal ? (p.terminal === "checkmate" ? -3000 : 0)
    : p.mate !== null && p.mate !== undefined ? (p.mate > 0 ? 3000 : -3000) : Math.max(-2000, Math.min(2000, p.cp));

  // Label one move from the positions before and after it. Winning chances alone let a
  // missed mate or a lost queen pass when the game is already decided, hence the floors.
  function grade(before, after, { isBest = false, forced = false } = {}) {
    const best = isBest || after.terminal === "checkmate";
    const loss = best ? 0 : lossAfter(winOf(before), after);
    const missedMate = !best && before.mate > 0 && before.mate <= 3 && !(after.mate < 0) ? before.mate : null;
    let label = classify({ loss, isBest: best, forced });
    if (missedMate && ["excellent", "good", "inaccuracy"].includes(label)) label = "mistake";
    const kept = -scoreOf(after);
    if (["excellent", "good"].includes(label) && scoreOf(before) - kept >= 300 && kept < 600) label = "inaccuracy";
    return { label, loss, isBest: best, missedMate };
  }

  // An evaluation in words or pawns, from White's side.
  function evalText(p, turn) {
    const side = (color) => color === "w" ? "White" : "Black", other = turn === "w" ? "b" : "w";
    if (p.terminal) return p.terminal === "checkmate" ? "checkmate" : "draw";
    if (p.mate !== null && p.mate !== undefined) return `${side(p.mate > 0 ? turn : other)} mates in ${Math.abs(p.mate)}`;
    const pawns = (turn === "w" ? p.cp : -p.cp) / 100;
    return (pawns > 0.05 ? "+" : "") + (Math.abs(pawns) < 0.05 ? 0 : pawns).toFixed(1);
  }

  // positions: one per board state (moves.length + 1), moves: {uci, san, color, forced}
  function buildReview(positions, moves) {
    const lists = { w: [], b: [] }, counts = { w: {}, b: {} };
    const white = (i) => {
      const color = i < moves.length ? moves[i].color : moves[i - 1].color === "w" ? "b" : "w";
      return color === "w" ? winOf(positions[i]) : 100 - winOf(positions[i]);
    };
    const out = moves.map((m, i) => {
      const before = positions[i];
      const after = positions[i + 1], other = m.color === "w" ? "b" : "w";
      // Delivering mate is always a best move, whichever mate the engine preferred.
      const { label, loss, isBest, missedMate } = grade(before, after, { isBest: m.uci === before.best, forced: m.forced });
      const accuracy = moveAccuracy(loss);
      if (!m.forced) lists[m.color].push(accuracy);
      counts[m.color][label] = (counts[m.color][label] || 0) + 1;
      return {
        ply: i + 1, san: m.san, uci: m.uci, color: m.color, label, loss, accuracy,
        // A drawn position that was played on has no engine move.
        best: isBest || !before.best ? m.uci : before.best, bestSan: isBest || !before.best ? m.san : before.bestSan, evalWhite: white(i + 1),
        line: isBest ? [] : before.line || [], missedMate,
        evalBefore: evalText(before, m.color), evalAfter: evalText(after, other),
        reply: after.line || [], allowsMate: !isBest && after.mate > 0 ? after.mate : null,
        before: { cp: before.cp, mate: before.mate },
      };
    });
    return {
      moves: out,
      startEval: moves.length ? white(0) : 50,
      accuracy: { w: sideAccuracy(lists.w), b: sideAccuracy(lists.b) },
      counts,
    };
  }

  return { winPct, moveAccuracy, classify, lossAfter, grade, evalText, buildReview };
}

if (typeof module !== "undefined") module.exports = createReview;
