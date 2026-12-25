const test = require("node:test");
const assert = require("node:assert/strict");
const { Game, perft, validFen, parsePgn } = require("../chess.js")();

const play = (moves, fen) => {
  const g = new Game(fen);
  for (const m of moves.split(" ")) assert.ok(g.move(m), `illegal: ${m}`);
  return g;
};

for (const [fen, counts] of [
  [undefined, [20, 400, 8902, 197281]],
  ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
  ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
  ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467, 422333]],
  ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379]],
]) {
  test(`perft ${fen || "start"}`, () => {
    counts.forEach((n, i) => assert.equal(perft(new Game(fen), i + 1), n, `depth ${i + 1}`));
  });
}

test("checkmate and stalemate", () => {
  assert.deepEqual(play("f2f3 e7e5 g2g4 d8h4").status(), { over: true, result: "0-1", reason: "checkmate" });
  assert.equal(new Game("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").status().reason, "stalemate");
});

test("castling rules", () => {
  const ucis = (fen) => new Game(fen).legalMoves("e1").map((m) => m.to);
  assert.ok(ucis("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1").includes(6));
  assert.ok(!ucis("4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1").includes(6), "through check");
  assert.ok(!ucis("4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1").includes(6), "in check");
  assert.ok(ucis("1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1").includes(2), "b1 may be attacked");
  const g = play("h8h1", "4k2r/8/8/8/8/8/8/4K2R b Kk - 0 1");
  assert.ok(!g.fen().includes("K "), "right lost when rook captured");
});

test("en passant", () => {
  assert.ok(play("e2e4 a7a6 e4e5 d7d5").move("e5d6"));
  assert.equal(play("e2e4 a7a6 e4e5 d7d5 h2h3 a6a5").move("e5d6"), null);
  const pinned = play("e2e4", "8/8/8/8/k2p3R/8/4P3/4K3 w - - 0 1");
  assert.equal(pinned.move("d4e3"), null);
});

test("promotion", () => {
  const fen = "8/P6k/8/8/8/8/7K/8 w - - 0 1";
  for (const p of "qrbn") assert.ok(new Game(fen).move("a7a8" + p));
  assert.equal(new Game(fen).move("a7a8"), null);
});

test("threefold and fifty-move", () => {
  const shuffle = "g1f3 g8f6 f3g1 f6g8";
  assert.equal(play(`${shuffle} ${shuffle}`).status().reason, "threefold");
  assert.equal(play(shuffle).status().over, false);
  assert.equal(new Game("4k3/8/8/8/8/8/8/R3K3 w - - 100 60").status().reason, "fifty-move");
  assert.equal(new Game("R5k1/5ppp/8/8/8/8/8/4K3 b - - 100 60").status().reason, "checkmate");
});

test("insufficient material", () => {
  const reason = (fen) => new Game(fen).status().reason;
  for (const fen of ["4k3/8/8/8/8/8/8/4K3", "4k3/8/8/8/8/8/8/2B1K3", "4k3/8/8/8/8/8/8/1N2K3", "4kb2/8/8/8/8/8/8/2B1K3"]) {
    assert.equal(reason(fen + " w - - 0 1"), "insufficient", fen);
  }
  for (const fen of ["4k3/8/8/8/8/8/8/1NN1K3", "4k3/8/8/8/8/8/4P3/4K3"]) {
    assert.equal(reason(fen + " w - - 0 1"), null, fen);
  }
});

test("SAN, FEN and undo", () => {
  assert.equal(play("f2f3 e7e5 g2g4 d8h4").history().at(-1).san, "Qh4#");
  assert.equal(new Game("4k3/8/8/8/8/8/8/R4RK1 w - - 0 1").move("a1d1").san, "Rad1");
  const g = play("e2e4 c7c5 g1f3");
  assert.equal(g.fen(), "rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2");
  assert.deepEqual([g.lo, g.hi], g.computeHash());
  while (g.undo());
  assert.equal(g.fen(), new Game().fen());
  assert.equal(g.hash, new Game().hash);
});

test("PGN export", () => {
  const tags = { white: "You", black: "Computer", date: "2026.12.23" };
  const pgn = play("f2f3 e7e5 g2g4 d8h4").pgn({ ...tags, result: "0-1" });
  assert.ok(pgn.includes("1. f3 e5 2. g4 Qh4# 0-1"));
  assert.equal(pgn.match(/^\[/gm).length, 7);
  assert.ok(new Game().pgn(tags).endsWith("\n\n*\n"));
});

test("reads PGN with comments, variations and annotations", () => {
  const g = parsePgn(`[Event "x"]\n[Result "1-0"]\n\n1. e4 {best} e5 2. Bc4 $1 (2. Nf3 (2. d4) Nc6) Nc6 ; note\n3. Qh5!? Nf6?? 4. Qxf7# 1-0`);
  assert.equal(g.moves.length, 7);
  assert.equal(g.moves.at(-1), "h5f7");
  assert.equal(g.result, "1-0");
});

test("PGN round trip from a Black-to-move position", () => {
  const fen = "4k3/8/8/8/8/8/4P3/4K2R b K - 0 7";
  const g = play("e8d7 e1g1 d7d6 e2e4", fen);
  const pgn = g.pgn({ white: "a", black: "b", date: "?", fen });
  assert.ok(pgn.includes("7... Kd7 8. O-O Kd6 9. e4"));
  assert.deepEqual(parsePgn(pgn).moves, g.history().map((m) => m.uci));
  assert.deepEqual(parsePgn('[FEN "8/k3P3/8/8/8/8/8/4K2R w K - 0 1"] 1. e8Q Ka6 2. 0-0').moves, ["e7e8q", "a7a6", "e1g1"]);
});

test("rejects bad input", () => {
  assert.throws(() => parsePgn("1. e4 e5 2. Nf9"), /Move 2 \(Nf9\) is not legal/);
  assert.throws(() => parsePgn("hello"), /not legal/);
  for (const bad of ["", "8/8/8/8/8/8/8/8 w - - 0 1", "4k3/8/8/8/8/8/8/4K2P w - - 0 1", "4k3/4R3/8/8/8/8/8/4K3 w - - 0 1", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1"]) {
    assert.equal(validFen(bad), false, bad);
  }
  assert.ok(validFen(new Game().fen()));
});

test("PGN accepts long algebraic moves and e.p.", () => {
  const { parsePgn } = require("../chess.js")();
  assert.deepEqual(parsePgn("1. e2-e4 a6 2. e4-e5 d5 3. exd6 e.p.").moves, ["e2e4", "a7a6", "e4e5", "d7d5", "e5d6"]);
});

test("PGN import takes tags from the first game only", () => {
  const { parsePgn } = require("../chess.js")();
  const two = `1. e4 e5\n\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n1. e3 *`;
  assert.deepEqual(parsePgn(two).moves, ["e2e4", "e7e5"]);
});

test("PGN import accepts the half symbol and escape lines", () => {
  const { parsePgn } = require("../chess.js")();
  assert.equal(parsePgn("% made by a tool\n1. e4 e5 \u00bd-\u00bd").result, "1/2-1/2");
});

test("an en passant square on the wrong rank is ignored", () => {
  const { Game } = require("../chess.js")();
  assert.match(new Game("4k3/3P4/8/8/4p3/8/8/4K3 b - d6 0 1").fen(), / - 0 1$/);
});
