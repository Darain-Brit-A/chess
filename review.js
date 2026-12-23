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

  // positions: one per board state (moves.length + 1), moves: {uci, san, color, forced}
  function buildReview(positions, moves) {
    const lists = { w: [], b: [] }, counts = { w: {}, b: {} };
    const white = (i) => {
      const color = i < moves.length ? moves[i].color : moves[i - 1].color === "w" ? "b" : "w";
      return color === "w" ? winOf(positions[i]) : 100 - winOf(positions[i]);
    };
    const out = moves.map((m, i) => {
      const before = positions[i];
      // Delivering mate is always a best move, whichever mate the engine preferred.
      const isBest = m.uci === before.best || positions[i + 1].terminal === "checkmate";
      const loss = isBest ? 0 : lossAfter(winOf(before), positions[i + 1]);
      const label = classify({ loss, isBest, forced: m.forced });
      const accuracy = moveAccuracy(loss);
      if (!m.forced) lists[m.color].push(accuracy);
      counts[m.color][label] = (counts[m.color][label] || 0) + 1;
      return {
        ply: i + 1, san: m.san, uci: m.uci, color: m.color, label, loss, accuracy,
        best: isBest ? m.uci : before.best, bestSan: isBest ? m.san : before.bestSan, evalWhite: white(i + 1),
        line: isBest ? [] : before.line || [], winBefore: winOf(before),
      };
    });
    return {
      moves: out,
      startEval: moves.length ? white(0) : 50,
      accuracy: { w: sideAccuracy(lists.w), b: sideAccuracy(lists.b) },
      counts,
    };
  }

  return { winPct, moveAccuracy, classify, lossAfter, buildReview };
}

if (typeof module !== "undefined") module.exports = createReview;
