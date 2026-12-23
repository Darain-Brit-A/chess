// Evaluation and search. createEngine must stay self-contained (see worker.js).
function createEngine(chess) {
  const MATE = 100000, WIN = 90000;
  const VALUE = [0, 100, 320, 330, 500, 900, 0];
  // Piece-square tables from White's side, rank 8 first.
  const rows = (s) => s.trim().split(/\s+/).map(Number);
  const PST = [null,
    rows(`0 0 0 0 0 0 0 0  50 50 50 50 50 50 50 50  10 10 20 30 30 20 10 10  5 5 10 25 25 10 5 5
          0 0 0 20 20 0 0 0  5 -5 -10 0 0 -10 -5 5  5 10 10 -20 -20 10 10 5  0 0 0 0 0 0 0 0`),
    rows(`-50 -40 -30 -30 -30 -30 -40 -50  -40 -20 0 0 0 0 -20 -40  -30 0 10 15 15 10 0 -30
          -30 5 15 20 20 15 5 -30  -30 0 15 20 20 15 0 -30  -30 5 10 15 15 10 5 -30
          -40 -20 0 5 5 0 -20 -40  -50 -40 -30 -30 -30 -30 -40 -50`),
    rows(`-20 -10 -10 -10 -10 -10 -10 -20  -10 0 0 0 0 0 0 -10  -10 0 5 10 10 5 0 -10  -10 5 5 10 10 5 5 -10
          -10 0 10 10 10 10 0 -10  -10 10 10 10 10 10 10 -10  -10 5 0 0 0 0 5 -10  -20 -10 -10 -10 -10 -10 -10 -20`),
    rows(`0 0 0 0 0 0 0 0  5 10 10 10 10 10 10 5  -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5
          -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5  0 0 0 5 5 0 0 0`),
    rows(`-20 -10 -10 -5 -5 -10 -10 -20  -10 0 0 0 0 0 0 -10  -10 0 5 5 5 5 0 -10  -5 0 5 5 5 5 0 -5
          0 0 5 5 5 5 0 -5  -10 5 5 5 5 5 0 -10  -10 0 5 0 0 0 0 -10  -20 -10 -10 -5 -5 -10 -10 -20`),
  ];
  const KING_MID = rows(`-30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30
    -30 -40 -40 -50 -50 -40 -40 -30  -20 -30 -30 -40 -40 -30 -30 -20  -10 -20 -20 -20 -20 -20 -20 -10
    20 20 0 0 0 0 20 20  20 30 10 0 0 10 30 20`);
  const KING_END = rows(`-50 -40 -30 -20 -20 -30 -40 -50  -30 -20 -10 0 0 -10 -20 -30  -30 -10 20 30 30 20 -10 -30
    -30 -10 30 40 40 30 -10 -30  -30 -10 30 40 40 30 -10 -30  -30 -10 20 30 30 20 -10 -30
    -30 -30 0 0 0 0 -30 -30  -50 -30 -30 -30 -30 -30 -30 -50`);

  function evaluate(game) {
    let score = 0, phase = 0;
    const bishops = [0, 0], pawns = [[], []], kings = [0, 0];
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88 || !game.board[sq]) continue;
      const p = game.board[sq], type = p & 7, color = p >> 3, rank = sq >> 4, file = sq & 7;
      const index = (color ? rank : 7 - rank) * 8 + file;
      const sign = color ? -1 : 1;
      if (type === 6) { kings[color] = index; continue; }
      score += sign * (VALUE[type] + PST[type][index]);
      if (type === 1) pawns[color].push([file, color ? 7 - rank : rank]);
      else phase += type === 5 ? 4 : type === 4 ? 2 : 1;
      if (type === 3) bishops[color]++;
    }
    const mid = Math.min(phase, 24) / 24;
    for (const color of [0, 1]) {
      const sign = color ? -1 : 1;
      score += sign * (KING_MID[kings[color]] * mid + KING_END[kings[color]] * (1 - mid));
      if (bishops[color] >= 2) score += sign * 30;
      const own = pawns[color], foe = pawns[color ^ 1];
      for (const [file, rank] of own) {
        if (own.some(([f, r]) => f === file && r > rank)) score -= sign * 12;
        if (!own.some(([f]) => Math.abs(f - file) === 1)) score -= sign * 12;
        // Ranks are counted from each side's own end, so the enemy rank is mirrored.
        if (!foe.some(([f, r]) => Math.abs(f - file) <= 1 && 7 - r > rank)) score += sign * rank * rank * 3;
      }
    }
    return Math.round(game.side ? -score : score);
  }

  const table = new Map();
  let killers = [], history = new Map(), nodes = 0, deadline = Infinity;
  const TIMEOUT = {};

  const key = (m) => m.from * 128 + m.to;
  const same = (m, code) => m.from * 1024 + m.to * 8 + m.promotion === code;
  const code = (m) => m.from * 1024 + m.to * 8 + m.promotion;

  function order(moves, hashMove, ply) {
    for (const m of moves) {
      m.score = same(m, hashMove) ? 1e9
        : m.captured || m.promotion ? 1e8 + VALUE[m.captured & 7] * 10 - VALUE[m.piece & 7] + VALUE[m.promotion]
        : killers[ply]?.includes(code(m)) ? 1e7
        : history.get(key(m)) || 0;
    }
    return moves.sort((a, b) => b.score - a.score);
  }

  function tick() {
    if ((++nodes & 2047) === 0 && Date.now() > deadline) throw TIMEOUT;
  }

  function quiesce(game, alpha, beta, ply) {
    tick();
    const check = game.inCheck();
    if (!check) {
      const stand = evaluate(game);
      if (stand >= beta || ply > 40) return stand;
      alpha = Math.max(alpha, stand);
    }
    let legal = 0;
    for (const m of order(game.pseudoMoves(!check), 0, ply)) {
      if (!game.make(m)) continue;
      legal++;
      const score = -quiesce(game, -beta, -alpha, ply + 1);
      game.unmake();
      if (score >= beta) return score;
      alpha = Math.max(alpha, score);
    }
    return check && !legal ? ply - MATE : alpha;
  }

  function negamax(game, depth, alpha, beta, ply, allowNull) {
    tick();
    if (game.repetitions() > 1 || game.insufficient()) return 0;
    const check = game.inCheck();
    if (check && ply < 40) depth++;
    if (game.half >= 100 && !check) return 0;
    if (depth <= 0) return quiesce(game, alpha, beta, ply);

    const hash = game.hash, entry = table.get(hash);
    let hashMove = 0;
    if (entry) {
      hashMove = entry.move;
      if (entry.depth >= depth) {
        const s = entry.score > WIN ? entry.score - ply : entry.score < -WIN ? entry.score + ply : entry.score;
        if (entry.bound === 0 || (entry.bound > 0 && s >= beta) || (entry.bound < 0 && s <= alpha)) return s;
      }
    }

    if (allowNull && !check && depth >= 3 && beta < WIN && hasPieces(game) && evaluate(game) >= beta) {
      game.makeNull();
      const score = -negamax(game, depth - 3, -beta, 1 - beta, ply + 1, false);
      game.unmakeNull();
      if (score >= beta) return beta;
    }

    const start = alpha;
    let best = -Infinity, bestMove = 0, legal = 0;
    for (const m of order(game.pseudoMoves(), hashMove, ply)) {
      if (!game.make(m)) continue;
      legal++;
      const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, true);
      game.unmake();
      if (score > best) { best = score; bestMove = code(m); }
      alpha = Math.max(alpha, score);
      if (alpha >= beta) {
        if (!m.captured) {
          killers[ply] = [code(m), killers[ply]?.[0]];
          history.set(key(m), (history.get(key(m)) || 0) + depth * depth);
        }
        break;
      }
    }
    if (!legal) return check ? ply - MATE : 0;

    if (table.size > 500000) table.clear();
    const stored = best > WIN ? best + ply : best < -WIN ? best - ply : best;
    table.set(hash, { depth, score: stored, move: bestMove, bound: best >= beta ? 1 : best <= start ? -1 : 0 });
    return best;
  }

  function hasPieces(game) {
    for (let sq = 0; sq < 120; sq++) {
      const p = game.board[sq];
      if (!(sq & 0x88) && p && p >> 3 === game.side && (p & 7) > 1 && (p & 7) < 6) return true;
    }
    return false;
  }

  // Score for the side to move; mate is a signed move count or null.
  function search(game, { maxDepth = 64, timeMs = Infinity } = {}) {
    const limit = Date.now() + timeMs, base = game.stack.length;
    const moves = game.legalMoves();
    if (!moves.length) return { best: null, cp: game.inCheck() ? -MATE : 0, mate: null, depth: 0 };
    killers = [];
    history = new Map();
    let best = moves[0], cp = 0, reached = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
      deadline = depth === 1 ? Infinity : limit; // depth 1 always completes
      let alpha = -Infinity, found = null;
      try {
        for (const m of order(moves, code(best), 0)) {
          game.make(m);
          const score = -negamax(game, depth - 1, -Infinity, -alpha, 1, true);
          game.unmake();
          if (score > alpha) { alpha = score; found = m; }
        }
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        while (game.stack.length > base) {
          if (game.stack[game.stack.length - 1].m) game.unmake(); else game.unmakeNull();
        }
        break;
      }
      best = found; cp = alpha; reached = depth;
      if (Math.abs(cp) > WIN || Date.now() >= limit) break;
    }
    const mate = Math.abs(cp) > WIN ? Math.sign(cp) * Math.ceil((MATE - Math.abs(cp)) / 2) : null;
    return { best: chess.uciOf(best), cp, mate, depth: reached };
  }

  // Levels 1-5 are shown as 500-2500 Elo. The ratings are estimates, not measured.
  const LEVELS = [
    { depth: 1, slack: 350 },
    { depth: 2, slack: 80 },
    { depth: 3, slack: 25 },
    { timeMs: 500 },
    { timeMs: 5000 },
  ];

  function pickMove(game, level = 3) {
    const moves = game.legalMoves();
    if (!moves.length) return null;
    if (moves.length === 1) return chess.uciOf(moves[0]);
    const { depth, slack, timeMs } = LEVELS[level - 1];
    if (timeMs) return search(game, { timeMs }).best;
    deadline = Infinity;
    const scored = moves.map((m) => {
      game.make(m);
      const score = -negamax(game, depth - 1, -Infinity, Infinity, 1, false);
      game.unmake();
      return { m, score };
    });
    const top = Math.max(...scored.map((s) => s.score));
    const mateNow = level >= 2 && top === MATE - 1;
    const pool = scored.filter((s) => s.score >= top - (mateNow ? 0 : slack));
    return chess.uciOf(pool[Math.floor(Math.random() * pool.length)].m);
  }

  return { evaluate, search, pickMove, clear: () => table.clear() };
}

if (typeof module !== "undefined") module.exports = createEngine;
