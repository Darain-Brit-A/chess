// Chess rules. createChess must stay self-contained: the app copies its source into a Web Worker.
function createChess() {
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  const LETTERS = " pnbrqk";
  const CAPTURE = 1, DOUBLE = 2, EP = 4, CASTLE_K = 8, CASTLE_Q = 16;
  const DIRS = {
    2: [33, 31, 18, 14, -33, -31, -18, -14],
    3: [17, 15, -17, -15],
    4: [16, 1, -16, -1],
    5: [17, 15, -17, -15, 16, 1, -16, -1],
    6: [17, 15, -17, -15, 16, 1, -16, -1],
  };
  // Castling rights bits lost when a piece leaves or lands on a square.
  const RIGHTS = new Int8Array(128).fill(15);
  RIGHTS[0] = 13; RIGHTS[4] = 12; RIGHTS[7] = 14;
  RIGHTS[112] = 7; RIGHTS[116] = 3; RIGHTS[119] = 11;

  let seed = 0x2545f491;
  const rand = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return seed >>> 0;
  };
  const table = (n) => Array.from({ length: n }, () => [rand(), rand()]);
  const Z_PIECE = table(15 * 128), Z_CASTLE = table(16), Z_EP = table(8), Z_SIDE = table(1)[0];

  const name = (sq) => "abcdefgh"[sq & 7] + ((sq >> 4) + 1);
  const square = (s) => (s.charCodeAt(1) - 49) * 16 + (s.charCodeAt(0) - 97);
  const uciOf = (m) => name(m.from) + name(m.to) + (m.promotion ? LETTERS[m.promotion] : "");

  class Game {
    constructor(fen = START) {
      const [placement, side, castling, ep, half = "0", full = "1"] = fen.trim().split(/\s+/);
      this.board = new Int8Array(128);
      this.kings = [-1, -1];
      placement.split("/").forEach((row, i) => {
        let file = 0;
        for (const ch of row) {
          if (ch >= "1" && ch <= "8") { file += Number(ch); continue; }
          const type = LETTERS.indexOf(ch.toLowerCase());
          const color = ch === ch.toLowerCase() ? 1 : 0;
          const sq = (7 - i) * 16 + file++;
          this.board[sq] = type | (color << 3);
          if (type === KING) this.kings[color] = sq;
        }
      });
      this.side = side === "b" ? 1 : 0;
      this.castling = [..."KQkq"].reduce((bits, c, i) => bits | (castling.includes(c) ? 1 << i : 0), 0);
      this.ep = ep !== "-" && this.canTakeEp(square(ep), this.side) ? square(ep) : -1;
      this.half = Number(half);
      this.full = Number(full);
      this.stack = [];
      this.played = [];
      [this.lo, this.hi] = this.computeHash();
    }

    get turn() { return this.side ? "b" : "w"; }
    get hash() { return this.hi * 2097152 + (this.lo >>> 11); }

    computeHash() {
      let lo = 0, hi = 0;
      const mix = (z) => { lo ^= z[0]; hi ^= z[1]; };
      for (let sq = 0; sq < 120; sq++) {
        if (!(sq & 0x88) && this.board[sq]) mix(Z_PIECE[this.board[sq] * 128 + sq]);
      }
      mix(Z_CASTLE[this.castling]);
      if (this.ep >= 0) mix(Z_EP[this.ep & 7]);
      if (this.side) mix(Z_SIDE);
      return [lo >>> 0, hi >>> 0];
    }

    pieceAt(s) {
      const p = this.board[square(s)];
      return p ? { color: p >> 3 ? "b" : "w", type: LETTERS[p & 7] } : null;
    }

    attacked(sq, by) {
      const b = this.board, flag = by << 3;
      for (const d of by ? [15, 17] : [-15, -17]) {
        const f = sq + d;
        if (!(f & 0x88) && b[f] === (PAWN | flag)) return true;
      }
      for (const type of [KNIGHT, KING]) {
        for (const d of DIRS[type]) {
          const f = sq + d;
          if (!(f & 0x88) && b[f] === (type | flag)) return true;
        }
      }
      for (const [dirs, slider] of [[DIRS[BISHOP], BISHOP], [DIRS[ROOK], ROOK]]) {
        for (const d of dirs) {
          for (let f = sq + d; !(f & 0x88); f += d) {
            if (!b[f]) continue;
            if (b[f] === (slider | flag) || b[f] === (QUEEN | flag)) return true;
            break;
          }
        }
      }
      return false;
    }

    inCheck() { return this.attacked(this.kings[this.side], this.side ^ 1); }

    // Is there a legal en passant capture by `side` onto `target`?
    canTakeEp(target, side) {
      if (target >> 4 !== (side ? 2 : 5)) return false; // only rank 3 for Black, rank 6 for White
      const b = this.board, pawnSq = target + (side ? 16 : -16);
      if (b[pawnSq] !== (PAWN | ((side ^ 1) << 3))) return false;
      for (const df of [-1, 1]) {
        const from = pawnSq + df;
        if (from & 0x88 || b[from] !== (PAWN | (side << 3))) continue;
        const pawn = b[from], taken = b[pawnSq];
        b[from] = 0; b[pawnSq] = 0; b[target] = pawn;
        const legal = !this.attacked(this.kings[side], side ^ 1);
        b[from] = pawn; b[pawnSq] = taken; b[target] = 0;
        if (legal) return true;
      }
      return false;
    }

    pseudoMoves(capturesOnly = false) {
      const b = this.board, side = this.side, moves = [];
      const add = (from, to, flags, promotion = 0) => {
        const captured = flags & EP ? PAWN | ((side ^ 1) << 3) : b[to];
        moves.push({ from, to, piece: b[from], captured, promotion, flags: flags | (captured ? CAPTURE : 0) });
      };
      for (let from = 0; from < 120; from++) {
        const p = b[from];
        if (from & 0x88 || !p || p >> 3 !== side) continue;
        const type = p & 7;
        if (type === PAWN) {
          const fwd = side ? -16 : 16, last = side ? 0 : 7, home = side ? 6 : 1;
          const push = (to, flags) => {
            if (to >> 4 === last) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) add(from, to, flags, pr);
            else add(from, to, flags);
          };
          const one = from + fwd;
          if (!b[one] && (!capturesOnly || one >> 4 === last)) {
            push(one, 0);
            if (from >> 4 === home && !b[one + fwd] && !capturesOnly) add(from, one + fwd, DOUBLE);
          }
          for (const to of [one - 1, one + 1]) {
            if (to & 0x88) continue;
            if (b[to] && b[to] >> 3 !== side) push(to, 0);
            else if (to === this.ep) add(from, to, EP);
          }
          continue;
        }
        const slides = type >= BISHOP && type <= QUEEN;
        for (const d of DIRS[type]) {
          for (let to = from + d; !(to & 0x88); to += d) {
            if (b[to]) {
              if (b[to] >> 3 !== side) add(from, to, 0);
              break;
            }
            if (!capturesOnly) add(from, to, 0);
            if (!slides) break;
          }
        }
        if (type === KING && !capturesOnly) {
          const base = side ? 112 : 0, foe = side ^ 1, rights = this.castling >> (side * 2);
          const rook = ROOK | (side << 3);
          if (from !== base + 4 || !(rights & 3) || this.attacked(from, foe)) continue;
          if (rights & 1 && b[base + 7] === rook && !b[base + 5] && !b[base + 6] &&
              !this.attacked(base + 5, foe) && !this.attacked(base + 6, foe)) add(from, base + 6, CASTLE_K);
          if (rights & 2 && b[base] === rook && !b[base + 1] && !b[base + 2] && !b[base + 3] &&
              !this.attacked(base + 3, foe) && !this.attacked(base + 2, foe)) add(from, base + 2, CASTLE_Q);
        }
      }
      return moves;
    }

    // Returns false (and changes nothing) if the move leaves the mover's king attacked.
    make(m) {
      const b = this.board, side = this.side;
      this.stack.push({ m, castling: this.castling, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi });
      let lo = this.lo, hi = this.hi;
      const mix = (z) => { lo ^= z[0]; hi ^= z[1]; };
      const toggle = (p, sq) => mix(Z_PIECE[p * 128 + sq]);
      if (this.ep >= 0) mix(Z_EP[this.ep & 7]);
      mix(Z_CASTLE[this.castling]);

      if (m.captured) {
        const at = m.flags & EP ? m.to + (side ? 16 : -16) : m.to;
        toggle(m.captured, at);
        b[at] = 0;
      }
      const placed = m.promotion ? m.promotion | (side << 3) : m.piece;
      b[m.from] = 0; b[m.to] = placed;
      toggle(m.piece, m.from); toggle(placed, m.to);
      if ((m.piece & 7) === KING) this.kings[side] = m.to;
      if (m.flags & (CASTLE_K | CASTLE_Q)) {
        const [rf, rt] = m.flags & CASTLE_K ? [m.to + 1, m.to - 1] : [m.to - 2, m.to + 1];
        const rook = b[rf];
        b[rf] = 0; b[rt] = rook;
        toggle(rook, rf); toggle(rook, rt);
      }
      this.castling &= RIGHTS[m.from] & RIGHTS[m.to];
      mix(Z_CASTLE[this.castling]);
      this.half = (m.piece & 7) === PAWN || m.captured ? 0 : this.half + 1;
      if (side) this.full++;
      this.side = side ^ 1;
      mix(Z_SIDE);
      const passed = (m.from + m.to) >> 1;
      this.ep = m.flags & DOUBLE && this.canTakeEp(passed, this.side) ? passed : -1;
      if (this.ep >= 0) mix(Z_EP[this.ep & 7]);
      this.lo = lo >>> 0; this.hi = hi >>> 0;

      if (this.attacked(this.kings[side], this.side)) { this.unmake(); return false; }
      return true;
    }

    unmake() {
      const s = this.stack.pop(), m = s.m, b = this.board;
      this.side ^= 1;
      const side = this.side;
      if (side) this.full--;
      b[m.from] = m.piece;
      b[m.to] = 0;
      if (m.captured) b[m.flags & EP ? m.to + (side ? 16 : -16) : m.to] = m.captured;
      if ((m.piece & 7) === KING) this.kings[side] = m.from;
      if (m.flags & (CASTLE_K | CASTLE_Q)) {
        const [rf, rt] = m.flags & CASTLE_K ? [m.to + 1, m.to - 1] : [m.to - 2, m.to + 1];
        b[rf] = b[rt]; b[rt] = 0;
      }
      this.castling = s.castling; this.ep = s.ep; this.half = s.half; this.lo = s.lo; this.hi = s.hi;
    }

    // Pass the turn (used by the engine's null-move pruning).
    makeNull() {
      this.stack.push({ m: null, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi });
      if (this.ep >= 0) { this.lo = (this.lo ^ Z_EP[this.ep & 7][0]) >>> 0; this.hi = (this.hi ^ Z_EP[this.ep & 7][1]) >>> 0; }
      this.ep = -1;
      this.half = 0;
      this.side ^= 1;
      this.lo = (this.lo ^ Z_SIDE[0]) >>> 0; this.hi = (this.hi ^ Z_SIDE[1]) >>> 0;
    }

    unmakeNull() {
      const s = this.stack.pop();
      this.side ^= 1;
      this.ep = s.ep; this.half = s.half; this.lo = s.lo; this.hi = s.hi;
    }

    // How many times the current position has occurred, including now.
    repetitions() {
      let count = 1;
      const n = this.stack.length;
      for (let i = n - 1; i >= 0 && n - i <= this.half; i--) {
        if (this.stack[i].lo === this.lo && this.stack[i].hi === this.hi) count++;
      }
      return count;
    }

    legalMoves(from) {
      const only = from === undefined ? -1 : square(from);
      return this.pseudoMoves().filter((m) => {
        if (only >= 0 && m.from !== only) return false;
        if (!this.make(m)) return false;
        this.unmake();
        return true;
      });
    }

    insufficient() {
      let knights = 0;
      const bishopColors = new Set();
      let bishops = 0;
      for (let sq = 0; sq < 120; sq++) {
        if (sq & 0x88) continue;
        const type = this.board[sq] & 7;
        if (type === PAWN || type === ROOK || type === QUEEN) return false;
        if (type === KNIGHT) knights++;
        if (type === BISHOP) { bishops++; bishopColors.add(((sq >> 4) + (sq & 7)) & 1); }
      }
      return knights + bishops <= 1 || (!knights && bishopColors.size === 1);
    }

    status() {
      const end = (result, reason) => ({ over: true, result, reason });
      if (!this.legalMoves().length) {
        return this.inCheck() ? end(this.side ? "1-0" : "0-1", "checkmate") : end("1/2-1/2", "stalemate");
      }
      if (this.insufficient()) return end("1/2-1/2", "insufficient");
      if (this.half >= 100) return end("1/2-1/2", "fifty-move");
      if (this.repetitions() >= 3) return end("1/2-1/2", "threefold");
      return { over: false, result: null, reason: null };
    }

    san(m, legal = this.legalMoves()) {
      let s;
      if (m.flags & CASTLE_K) s = "O-O";
      else if (m.flags & CASTLE_Q) s = "O-O-O";
      else {
        const type = m.piece & 7, from = name(m.from);
        s = type === PAWN ? "" : LETTERS[type].toUpperCase();
        if (type !== PAWN) {
          const twins = legal.filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
          if (twins.length) {
            if (!twins.some((o) => (o.from & 7) === (m.from & 7))) s += from[0];
            else if (!twins.some((o) => o.from >> 4 === m.from >> 4)) s += from[1];
            else s += from;
          }
        }
        if (m.captured) s += (type === PAWN ? from[0] : "") + "x";
        s += name(m.to);
        if (m.promotion) s += "=" + LETTERS[m.promotion].toUpperCase();
      }
      this.make(m);
      if (this.inCheck()) s += this.legalMoves().length ? "+" : "#";
      this.unmake();
      return s;
    }

    // Play a UCI move such as "e2e4" or "e7e8q". Returns null if illegal.
    move(uci) {
      const legal = this.legalMoves();
      const m = legal.find((o) => uciOf(o) === uci);
      if (!m) return null;
      const record = { uci, san: this.san(m, legal) };
      this.make(m);
      this.played.push(record);
      return record;
    }

    undo() {
      if (!this.played.length) return false;
      this.played.pop();
      this.unmake();
      return true;
    }

    history() { return this.played.slice(); }

    // fen: the starting position, when it is not the usual one.
    pgn({ white, black, result = "*", date, fen }) {
      const tags = { Event: "Casual game", Site: "?", Date: date, Round: "-", White: white, Black: black, Result: result };
      if (fen) Object.assign(tags, { SetUp: "1", FEN: fen });
      const [, side = "w", , , , full = "1"] = fen ? fen.split(" ") : [];
      const offset = side === "b" ? 1 : 0;
      const text = this.played.map((m, i) => {
        const half = i + offset, number = Number(full) + Math.floor(half / 2);
        return (half % 2 === 0 ? `${number}. ` : i === 0 ? `${number}... ` : "") + m.san;
      }).join(" ");
      return Object.entries(tags).map(([k, v]) => `[${k} "${v}"]`).join("\n") + `\n\n${text ? text + " " : ""}${result}\n`;
    }

    fen() {
      const rows = [];
      for (let r = 7; r >= 0; r--) {
        let row = "", empty = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.board[r * 16 + f];
          if (!p) { empty++; continue; }
          if (empty) row += empty;
          empty = 0;
          row += p >> 3 ? LETTERS[p & 7] : LETTERS[p & 7].toUpperCase();
        }
        rows.push(row + (empty || ""));
      }
      const castling = [..."KQkq"].filter((_, i) => this.castling & (1 << i)).join("") || "-";
      return `${rows.join("/")} ${this.turn} ${castling} ${this.ep < 0 ? "-" : name(this.ep)} ${this.half} ${this.full}`;
    }
  }

  // Is this a position the engine can safely play from?
  function validFen(fen) {
    if (typeof fen !== "string") return false;
    const [placement = "", side, castling = "", ep = "", half = "0", full = "1", ...rest] = fen.trim().split(/\s+/);
    const ranks = placement.split("/");
    if (rest.length || ranks.length !== 8 || !["w", "b"].includes(side) || !/^(-|K?Q?k?q?)$/.test(castling) || !castling) return false;
    if (!/^(-|[a-h][36])$/.test(ep) || !/^\d+$/.test(half) || !/^\d+$/.test(full)) return false;
    const width = (rank) => [...rank].reduce((n, c) => n + (/[1-8]/.test(c) ? Number(c) : /[pnbrqk]/i.test(c) ? 1 : 9), 0);
    if (ranks.some((r) => width(r) !== 8) || /p/i.test(ranks[0] + ranks[7])) return false;
    for (const [king, army] of [["K", /[A-Z]/g], ["k", /[a-z]/g]]) {
      if (placement.split(king).length !== 2 || (placement.match(army) || []).length > 16) return false;
    }
    const game = new Game(fen), waiting = game.side ^ 1;
    return !game.attacked(game.kings[waiting], game.side);
  }

  // Reads the first game of a PGN. Throws an Error with a readable message.
  function parsePgn(text) {
    if (text.length > 200000) throw new Error("That text is too long");
    const tags = {};
    let body = text.replace(/^%.*$/gm, " ").replace(/\u00bd-\u00bd/g, "1/2-1/2");
    // The first run of tags, unless moves come before it, in which case it belongs to a later game.
    const header = /(?:\[\w+\s+"(?:\\.|[^"\\])*"\]\s*)+/.exec(body);
    if (header && !/\b[a-h][1-8]\b|O-O/.test(body.slice(0, header.index))) {
      for (const [, key, value] of header[0].matchAll(/\[(\w+)\s+"((?:\\.|[^"\\])*)"\]/g)) tags[key] ??= value;
      body = body.slice(header.index + header[0].length);
    }
    body = body.replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ").split(/\[\w+\s+"/)[0];
    for (let previous; previous !== body;) { previous = body; body = body.replace(/\([^()]*\)/g, " "); }
    const fen = tags.FEN;
    if (fen && !validFen(fen)) throw new Error("The starting position is not valid");
    const game = new Game(fen), moves = [];
    let result = tags.Result || "*";
    for (const token of body.replace(/\$\d+|\be\.p\./g, " ").replace(/\d+\s*\.+/g, " ").split(/\s+/)) {
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) { result = token; break; }
      const word = token.replace(/[!?+#]+$/g, "");
      if (!word) continue;
      const legal = game.legalMoves();
      let found = [];
      const castle = /^[O0]-[O0](-[O0])?$/.exec(word);
      const parts = /^([NBRQK])?([a-h])?([1-8])?[x-]?([a-h][1-8])(?:=?([NBRQ]))?$/.exec(word);
      if (castle) found = legal.filter((m) => m.flags & (castle[1] ? CASTLE_Q : CASTLE_K));
      else if (parts) {
        const [, piece = "P", file, rank, to, promotion = ""] = parts;
        found = legal.filter((m) => LETTERS[m.piece & 7].toUpperCase() === piece && name(m.to) === to &&
          (!file || name(m.from)[0] === file) && (!rank || name(m.from)[1] === rank) &&
          (m.promotion ? LETTERS[m.promotion].toUpperCase() : "") === promotion);
      }
      if (found.length !== 1) throw new Error(`Move ${game.full} (${token.slice(0, 12)}) is not legal`);
      moves.push(uciOf(found[0]));
      game.make(found[0]);
    }
    if (!moves.length) throw new Error("No moves found. Paste a PGN or a FEN.");
    return { tags, fen, moves, result: /^(1-0|0-1|1\/2-1\/2)$/.test(result) ? result : "*" };
  }

  function perft(game, depth) {
    if (!depth) return 1;
    let nodes = 0;
    for (const m of game.pseudoMoves()) {
      if (!game.make(m)) continue;
      nodes += perft(game, depth - 1);
      game.unmake();
    }
    return nodes;
  }

  return { Game, perft, uciOf, name, START, validFen, parsePgn };
}

if (typeof module !== "undefined") module.exports = createChess;
