// Evaluation and search. createEngine must stay self-contained (see worker.js).
function createEngine(chess) {
  const MATE = 100000, WIN = 90000;
  const VALUE = [0, 100, 320, 330, 500, 900, 10000], VALUE_END = [0, 120, 310, 330, 530, 950, 0];
  const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14], BISHOP = [17, 15, -17, -15], ROOK = [16, 1, -16, -1];
  const QUEEN = [...BISHOP, ...ROOK], DIRS = [null, null, KNIGHT, BISHOP, ROOK, QUEEN];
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

  // Material plus square value, signed for White, indexed by piece * 128 + square.
  const MID = new Int16Array(2048), END = new Int16Array(2048);
  for (let type = 1; type <= 6; type++) for (const color of [0, 1]) for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) continue;
    const i = (color ? sq >> 4 : 7 - (sq >> 4)) * 8 + (sq & 7), at = (type | (color << 3)) * 128 + sq, sign = color ? -1 : 1;
    MID[at] = sign * (type === 6 ? KING_MID[i] : VALUE[type] + PST[type][i]);
    END[at] = sign * (type === 6 ? KING_END[i] : VALUE_END[type] + (type === 1 ? PST[1][i] >> 1 : PST[type][i]));
  }
  // Indexed by piece type: game phase, mobility per square, typical mobility, king attack weight.
  const PHASE = [0, 0, 1, 1, 2, 4, 0], MOVE_MID = [0, 0, 4, 4, 2, 1], MOVE_END = [0, 0, 4, 4, 4, 2];
  const MOVE_BASE = [0, 0, 4, 6, 7, 13], HIT = [0, 0, 2, 2, 3, 5];
  // Passed pawn bonus by rank from its own side.
  const PASS_MID = [0, 0, 5, 15, 30, 55, 90, 0], PASS_END = [0, 10, 20, 40, 70, 120, 190, 0];
  const pawns = new Uint8Array(20), list = new Uint8Array(32); // reused, so evaluate stays cheap
  const near = (d) => d >= -17 && d <= 17 && (d >= 15 || d <= -15 || (d >= -1 && d <= 1));

  function evaluate(game) {
    const b = game.board, bishops = [0, 0], units = [0, 0], hitters = [0, 0];
    let mid = 0, end = 0, phase = 0, n = 0, armies = 0;
    pawns.fill(0); // one byte per colour and file: which ranks hold a pawn
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq], type = p & 7, color = p >> 3;
      if (!p) continue;
      mid += MID[p * 128 + sq]; end += END[p * 128 + sq]; phase += PHASE[type];
      if (type !== 6) { list[n++] = sq; armies |= 1 << color; }
      if (type === 1) pawns[color * 10 + 1 + (sq & 7)] |= 1 << (sq >> 4);
      if (type === 3) bishops[color]++;
    }
    for (let i = 0; i < n; i++) {
      const sq = list[i], p = b[sq], type = p & 7, color = p >> 3, sign = color ? -1 : 1, rank = sq >> 4;
      const own = color * 10 + 1 + (sq & 7), foe = (color ^ 1) * 10 + 1 + (sq & 7);
      if (type === 1) {
        const ahead = color ? (1 << rank) - 1 : ~((2 << rank) - 1);
        if (pawns[own] & ahead) { mid -= sign * 8; end -= sign * 20; } // doubled
        if (!pawns[own - 1] && !pawns[own + 1]) { mid -= sign * 12; end -= sign * 14; } // isolated
        if (!((pawns[foe - 1] | pawns[foe] | pawns[foe + 1]) & ahead)) {
          const r = color ? 7 - rank : rank;
          mid += sign * PASS_MID[r]; end += sign * PASS_END[r];
        }
        continue;
      }
      let count = 0, hits = 0;
      const king = game.kings[color ^ 1];
      for (const d of DIRS[type]) {
        for (let to = sq + d; !(to & 0x88); to += d) {
          if (near(to - king)) hits++;
          const q = b[to];
          if (!q || q >> 3 !== color) count++;
          if (q || type === 2) break;
        }
      }
      mid += sign * MOVE_MID[type] * (count - MOVE_BASE[type]);
      end += sign * MOVE_END[type] * (count - MOVE_BASE[type]);
      if (hits) { hitters[color]++; units[color] += hits * HIT[type]; }
      if (type === 4 && !pawns[own]) { mid += sign * (pawns[foe] ? 10 : 22); end += sign * 8; } // open file
    }
    for (const color of [0, 1]) {
      const sign = color ? -1 : 1, file = game.kings[color] & 7;
      if (bishops[color] > 1) { mid += sign * 25; end += sign * 45; }
      if (hitters[color] > 1) mid += sign * Math.min(400, (units[color] * units[color]) >> 1);
      for (let f = Math.max(0, file - 1); f <= Math.min(7, file + 1); f++) {
        if (!pawns[color * 10 + 1 + f]) mid -= sign * (pawns[(color ^ 1) * 10 + 1 + f] ? 14 : 24);
      }
    }
    if (armies === 1 || armies === 2) { // a bare king: walk ours closer to mate it
      const [w, k] = game.kings;
      end += (armies === 1 ? 4 : -4) * (14 - Math.abs((w & 7) - (k & 7)) - Math.abs((w >> 4) - (k >> 4)));
    }
    phase = Math.min(phase, 24);
    const score = ((mid * phase + end * (24 - phase)) / 24) | 0;
    return (game.side ? -score : score) + 10; // 10 for having the move
  }

  const SIZE = 1 << 20; // the transposition table, about 18 MB
  const ttLo = new Int32Array(SIZE), ttHi = new Int32Array(SIZE), ttMove = new Int32Array(SIZE);
  const ttScore = new Int32Array(SIZE), ttDepth = new Int8Array(SIZE), ttBound = new Int8Array(SIZE);
  const evLo = new Int32Array(65536), evHi = new Int32Array(65536), evScore = new Int32Array(65536);
  const quietScore = new Int32Array(2048), killers = new Int32Array(256);
  // Late move reductions: the later a quiet move is tried, the shallower it is searched first.
  const LMR = Array.from({ length: 64 }, (_, d) => Array.from({ length: 64 }, (_, n) =>
    d && n ? Math.floor(0.6 + (Math.log(d) * Math.log(n)) / 2.2) : 0));
  const TIMEOUT = {};
  let nodes = 0, deadline = Infinity, rootMove = 0;
  const code = (m) => m.from * 1024 + m.to * 8 + m.promotion;

  function staticEval(game) {
    const i = game.lo & 65535;
    if (evLo[i] === (game.lo | 0) && evHi[i] === (game.hi | 0)) return evScore[i];
    evLo[i] = game.lo; evHi[i] = game.hi;
    return (evScore[i] = evaluate(game));
  }

  // Square of the least valuable attacker of `to`, or -1.
  function attacker(b, to, side) {
    const flag = side << 3;
    for (const d of side ? [15, 17] : [-15, -17]) if (!((to + d) & 0x88) && b[to + d] === (1 | flag)) return to + d;
    for (const d of KNIGHT) if (!((to + d) & 0x88) && b[to + d] === (2 | flag)) return to + d;
    let best = -1, low = 7;
    for (let i = 0; i < 8; i++) {
      const d = QUEEN[i];
      for (let f = to + d; !(f & 0x88); f += d) {
        const p = b[f], type = p & 7;
        if (!p) continue;
        if (p >> 3 === side && type < low && (type === 5 || type === (i < 4 ? 3 : 4) || (type === 6 && f === to + d))) { best = f; low = type; }
        break;
      }
    }
    return best;
  }

  // What `side` wins by capturing a piece worth `value` on `to`, best play by both.
  function exchange(b, to, side, value) {
    const from = attacker(b, to, side);
    if (from < 0) return 0;
    const p = b[from];
    b[from] = 0;
    const gain = value - exchange(b, to, side ^ 1, VALUE[p & 7]);
    b[from] = p;
    return Math.max(0, gain);
  }

  // Static exchange evaluation: material won or lost by a capture.
  function see(game, m) {
    const b = game.board;
    b[m.from] = 0;
    const gain = VALUE[m.captured & 7] - exchange(b, m.to, (m.piece >> 3) ^ 1, VALUE[m.piece & 7]);
    b[m.from] = m.piece;
    return gain;
  }

  // Order: hash move, good captures, killers, quiet moves by history, losing captures.
  function rate(game, moves, hashMove, ply) {
    for (const m of moves) {
      const c = code(m), mine = VALUE[m.piece & 7], theirs = VALUE[m.captured & 7];
      if (c === hashMove) m.score = 1e9;
      else if (m.captured || m.promotion) {
        const good = m.promotion ? m.promotion === 5 : mine <= theirs || see(game, m) >= 0;
        m.score = good ? 1e8 + theirs * 16 - (mine >> 4) + m.promotion : theirs - 1e8;
      } else m.score = c === killers[ply * 2] ? 9e7 : c === killers[ply * 2 + 1] ? 8e7 : quietScore[m.piece * 128 + m.to];
    }
    return moves;
  }

  // Selection sort one step at a time: most nodes cut off after a move or two.
  function pick(moves, i) {
    let k = i;
    for (let j = i + 1; j < moves.length; j++) if (moves[j].score > moves[k].score) k = j;
    const m = moves[k];
    moves[k] = moves[i];
    return (moves[i] = m);
  }

  function learn(m, bonus) {
    const i = m.piece * 128 + m.to;
    quietScore[i] += bonus - (quietScore[i] * Math.abs(bonus)) / 16384;
  }

  function tick() { if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT; }

  // Play out captures (and check evasions) so positions are only scored when quiet.
  function quiesce(game, alpha, beta, ply) {
    tick();
    const check = game.inCheck();
    let best = ply - MATE;
    if (!check || ply > 100) {
      best = staticEval(game);
      if (best >= beta || ply > 100) return best;
      alpha = Math.max(alpha, best);
    }
    const stand = best, moves = rate(game, game.pseudoMoves(!check), 0, ply);
    for (let i = 0; i < moves.length; i++) {
      const m = pick(moves, i);
      if (!check) {
        if (m.score < 0) break; // only losing captures are left
        if (m.promotion ? m.promotion !== 5 : stand + VALUE[m.captured & 7] + 150 <= alpha) continue;
      }
      if (!game.make(m)) continue;
      const score = -quiesce(game, -beta, -alpha, ply + 1);
      game.unmake();
      best = Math.max(best, score);
      alpha = Math.max(alpha, score);
      if (alpha >= beta) break;
    }
    return best;
  }

  // Principal variation search.
  function negamax(game, depth, alpha, beta, ply, allowNull) {
    tick();
    const check = game.inCheck();
    if (ply && (game.repetitions() > 1 || game.insufficient() || (game.half >= 100 && !check))) return 0;
    if (check && ply < 60) depth++;
    if (depth <= 0 || ply > 100) return quiesce(game, alpha, beta, ply);

    const pv = beta - alpha > 1, lo = game.lo | 0, hi = game.hi | 0, slot = lo & (SIZE - 1);
    let hashMove = 0;
    if (ttLo[slot] === lo && ttHi[slot] === hi) {
      hashMove = ttMove[slot];
      if (!pv && ttDepth[slot] >= depth) {
        const t = ttScore[slot], s = t > WIN ? t - ply : t < -WIN ? t + ply : t, bound = ttBound[slot];
        if (bound === 0 || (bound > 0 ? s >= beta : s <= alpha)) return s;
      }
    }
    if (!hashMove && depth >= 4) depth--;

    const still = check ? -MATE : staticEval(game);
    if (!pv && !check && Math.abs(beta) < WIN) {
      if (depth <= 6 && still - 80 * depth >= beta) return still;
      if (allowNull && depth >= 3 && still >= beta && hasPieces(game)) {
        game.makeNull();
        const score = -negamax(game, depth - 3 - (depth >> 2), -beta, 1 - beta, ply + 1, false);
        game.unmakeNull();
        if (score >= beta) return score > WIN ? beta : score;
      }
    }

    const start = alpha, tried = [], moves = rate(game, game.pseudoMoves(), hashMove, ply);
    let best = -Infinity, bestMove = 0, legal = 0;
    for (let i = 0; i < moves.length; i++) {
      const m = pick(moves, i), c = code(m), quiet = !m.captured && !m.promotion;
      // Near the leaves, skip quiet moves that come late or cannot lift a bad position.
      if (quiet && !pv && !check && depth <= 4 && best > -WIN &&
          (tried.length > 3 + depth * depth || still + 90 * depth + 60 <= alpha)) continue;
      if (!game.make(m)) continue;
      legal++;
      let score;
      if (legal === 1) score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let r = 0;
        if (depth >= 3 && legal > 3 && quiet && !check) {
          r = LMR[Math.min(depth, 63)][Math.min(legal, 63)] - (pv ? 1 : 0) - (m.score >= 8e7 ? 1 : 0);
          r = Math.max(0, Math.min(r, depth - 2));
        }
        score = -negamax(game, depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (r && score > alpha) score = -negamax(game, depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (score > alpha && score < beta) score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, true);
      }
      game.unmake();
      best = Math.max(best, score);
      if (score > alpha) {
        alpha = score; bestMove = c;
        if (!ply) rootMove = c;
      }
      if (alpha >= beta) {
        if (quiet) {
          if (killers[ply * 2] !== c) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = c; }
          const bonus = Math.min(depth * depth * 16, 2000);
          learn(m, bonus);
          for (const other of tried) learn(other, -bonus);
        }
        break;
      }
      if (quiet) tried.push(m);
    }
    if (!legal) return check ? ply - MATE : 0;

    ttLo[slot] = lo; ttHi[slot] = hi; ttMove[slot] = bestMove || hashMove; ttDepth[slot] = depth;
    ttScore[slot] = best > WIN ? best + ply : best < -WIN ? best - ply : best;
    ttBound[slot] = best >= beta ? 1 : best <= start ? -1 : 0;
    return best;
  }

  function hasPieces(game) {
    for (let sq = 0; sq < 120; sq++) {
      const p = game.board[sq];
      if (!(sq & 0x88) && p && p >> 3 === game.side && (p & 7) > 1 && (p & 7) < 6) return true;
    }
    return false;
  }

  // The expected continuation as SAN, read back from the table.
  function line(game, first, max = 6) {
    const out = [];
    for (let c = first; c && out.length < max;) {
      const legal = game.legalMoves(), m = legal.find((o) => code(o) === c);
      if (!m) break;
      out.push(game.san(m, legal));
      game.make(m);
      const slot = game.lo & (SIZE - 1);
      const known = ttLo[slot] === (game.lo | 0) && ttHi[slot] === (game.hi | 0) && game.repetitions() < 2;
      c = known ? ttMove[slot] : 0;
    }
    for (let i = 0; i < out.length; i++) game.unmake();
    return out;
  }

  // Score for the side to move; mate is a signed move count or null.
  function search(game, { maxDepth = 64, timeMs = Infinity } = {}) {
    const limit = Date.now() + timeMs, base = game.stack.length, legal = game.legalMoves();
    if (!legal.length) return { best: null, cp: game.inCheck() ? -MATE : 0, mate: null, depth: 0, line: [] };
    killers.fill(0);
    quietScore.fill(0);
    let best = code(legal[0]), cp = 0, reached = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
      deadline = depth === 1 ? Infinity : limit; // depth 1 always completes
      rootMove = 0;
      // Guess a narrow window around the last score and widen it on a miss.
      let width = depth >= 4 && Math.abs(cp) < 1000 ? 25 : Infinity, low = cp - width, high = cp + width;
      try {
        for (;;) {
          const score = negamax(game, depth, low, high, 0, false);
          if (score <= low) low = (width *= 4) > 1000 ? -Infinity : score - width;
          else if (score >= high) high = (width *= 4) > 1000 ? Infinity : score + width;
          else { cp = score; break; }
        }
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        while (game.stack.length > base) {
          if (game.stack[game.stack.length - 1].m) game.unmake(); else game.unmakeNull();
        }
        best = rootMove || best; // the previous best is searched first, so a partial result is safe
        break;
      }
      best = rootMove || best;
      reached = depth;
      if (MATE - Math.abs(cp) <= depth || Date.now() >= limit) break;
    }
    const mate = Math.abs(cp) > WIN ? Math.sign(cp) * Math.ceil((MATE - Math.abs(cp)) / 2) : null;
    return { best: chess.uciOf(legal.find((m) => code(m) === best)), cp, mate, depth: reached, line: line(game, best) };
  }

  // Levels 1-5 are shown as 500-2500 Elo. The ratings are estimates, not measured.
  // Levels 1-3 pick at random among moves within `slack` of the best at a fixed depth.
  const LEVELS = [
    { depth: 1, slack: 350 },
    { depth: 1, slack: 130 },
    { depth: 2, slack: 90 },
    { depth: 6, timeMs: 2000 },
    { timeMs: 5000 },
  ];

  function pickMove(game, level = 3, budgetMs = Infinity) {
    const moves = game.legalMoves();
    if (!moves.length) return null;
    if (moves.length === 1) return chess.uciOf(moves[0]);
    const { depth, slack, timeMs } = LEVELS[level - 1];
    if (!slack) return search(game, { maxDepth: depth, timeMs: Math.min(timeMs, budgetMs) }).best;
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

  const clear = () => { for (const a of [ttLo, ttHi, ttMove, ttDepth]) a.fill(0); };

  return { evaluate, search, pickMove, see, clear };
}

if (typeof module !== "undefined") module.exports = createEngine;
