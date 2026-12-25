const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const createChess = require("../chess.js");
const createEngine = require("../engine.js");
const createReview = require("../review.js");
const { createHandler, workerSource } = require("../worker.js");

const chess = createChess(), engine = createEngine(chess), review = createReview();
const { Game } = chess;

test("finds mates and free material", () => {
  assert.equal(engine.search(new Game("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1"), { maxDepth: 3 }).best, "a1a8");
  const two = engine.search(new Game("7k/8/8/8/8/8/R7/1R2K3 w - - 0 1"), { maxDepth: 6 });
  assert.equal(two.mate, 2);
  assert.equal(engine.search(new Game("4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1"), { maxDepth: 3 }).best, "d1d5");
});

test("every level plays a legal move and finished games give none", () => {
  for (let level = 1; level <= 5; level++) {
    const g = new Game();
    assert.ok(g.move(engine.pickMove(g, level)), `level ${level}`);
  }
  assert.equal(engine.pickMove(new Game("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"), 3), null);
});

test("time limit is respected and the game is left unchanged", () => {
  const g = new Game(), fen = g.fen(), start = Date.now();
  engine.search(g, { timeMs: 200 });
  assert.ok(Date.now() - start < 800);
  assert.equal(g.fen(), fen);
  assert.equal(g.stack.length, 0);
});

test("evaluation mirrors between colours", () => {
  const white = new Game("4k3/8/8/8/8/2N5/PP6/4K3 w - - 0 1");
  const black = new Game("4k3/pp6/2n5/8/8/8/8/4K3 b - - 0 1");
  assert.equal(engine.evaluate(white), engine.evaluate(black));
});

test("scoring formulas", () => {
  assert.equal(review.winPct(0), 50);
  assert.ok(Math.abs(review.winPct(200) + review.winPct(-200) - 100) < 1e-9);
  assert.ok(review.moveAccuracy(0) > 99.9);
  assert.ok(review.moveAccuracy(10) > review.moveAccuracy(20));
  const label = (loss) => review.classify({ loss });
  assert.deepEqual([2, 5, 10, 20, 21].map(label), ["excellent", "good", "inaccuracy", "mistake", "blunder"]);
});

const run = (moves) => {
  let result;
  createHandler(chess, engine, review, (m) => { if (m.result) result = m.result; if (m.message) assert.fail(m.message); },
    (f) => f())({ id: 1, type: "review", moves, timeMs: 100 });
  return result;
};

test("review flags the blunder that allows mate", () => {
  const r = run(["f2f3", "e7e5", "g2g4", "d8h4"]);
  assert.equal(r.moves[2].label, "blunder");
  assert.equal(r.moves[3].label, "best");
  assert.equal(r.moves[3].loss, 0);
  assert.equal(r.moves[3].evalWhite, 0);
  assert.ok(r.accuracy.b > r.accuracy.w);
});

test("one-move game", () => {
  const r = run(["e2e4"]);
  assert.equal(r.moves.length, 1);
  assert.equal(r.accuracy.b, null);
});

test("worker source is self-contained", () => {
  const sent = [];
  const context = vm.createContext({ postMessage: (m) => sent.push(m), setTimeout: (f) => f() });
  vm.runInContext(workerSource([createChess, createEngine, createReview]), context);
  context.onmessage({ data: { id: 7, type: "move", moves: [], level: 1 } });
  assert.equal(sent[0].type, "move", sent[0].message);
  assert.ok(sent[0].move);
});

test("delivering mate counts as best even if another mate was preferred", () => {
  const r = review.buildReview([{ cp: 99999, mate: 1, best: "a1a8", bestSan: "Ra8#" }, { terminal: "checkmate" }],
    [{ uci: "d1d8", san: "Qd8#", color: "w", forced: false }]);
  assert.equal(r.moves[0].label, "best");
  assert.equal(r.moves[0].best, "d1d8");
});

test("a single legal move is played at once", () => {
  const start = Date.now();
  assert.equal(engine.pickMove(new Game("k7/8/8/8/8/8/r7/K6q w - - 0 1"), 5), "a1a2");
  assert.ok(Date.now() - start < 500);
});

test("static exchange evaluation", () => {
  const take = (fen) => {
    const g = new Game(fen);
    return engine.see(g, g.legalMoves("e1").find((m) => chess.uciOf(m) === "e1e5"));
  };
  assert.equal(take("4k3/8/3p4/4p3/8/8/8/4RK2 w - - 0 1"), -400);
  assert.equal(take("4k3/8/8/4p3/8/8/8/4RK2 w - - 0 1"), 100);
});

test("a timed-out search leaves the position alone and returns a playable line", () => {
  const g = new Game("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
  const fen = g.fen(), hash = g.hash;
  const found = engine.search(g, { timeMs: 150 });
  assert.equal(g.fen(), fen);
  assert.equal(g.hash, hash);
  assert.equal(g.stack.length, 0);
  assert.equal(g.move(found.best).san, found.line[0]);
});

for (const [name, fen] of [["queen", "8/8/8/4k3/8/8/8/KQ6 w - - 0 1"], ["rook", "8/8/8/4k3/8/8/8/KR6 w - - 0 1"]]) {
  test(`checkmates with a lone ${name}`, () => {
    const g = new Game(fen);
    engine.clear();
    while (!g.status().over && g.played.length < 100) g.move(engine.search(g, { maxDepth: 8 }).best);
    assert.equal(g.status().reason, "checkmate");
  });
}

const ask = (message) => {
  const sent = [];
  createHandler(chess, engine, review, (m) => sent.push(m), (f) => f())({ id: 1, timeMs: 100, ...message });
  return sent.at(-1);
};

test("judge scores one tried move", () => {
  const moves = "e2e4 e7e5 f1c4 b8c6 d1h5".split(" ");
  const good = ask({ type: "judge", moves: [...moves, "g7g6"] }).position;
  const bad = ask({ type: "judge", moves: [...moves, "g8f6"] }).position;
  assert.ok(review.lossAfter(50, good) < 15, "g6");
  assert.ok(review.lossAfter(50, bad) > 40, "Nf6");
});

test("a game played on past a repetition is still analysed", () => {
  const shuffle = "g1f3 g8f6 f3g1 f6g8";
  const r = ask({ type: "review", moves: `${shuffle} ${shuffle} e2e4`.split(" ") }).result;
  assert.ok(r.moves.every((m) => m.best && m.bestSan));
});

test("a small clock budget is respected", () => {
  const start = Date.now();
  engine.pickMove(new Game(), 5, 80);
  assert.ok(Date.now() - start < 400);
});

test("a missed mate is not a good move", () => {
  const before = { cp: 99999, mate: 1 }, after = { cp: -900, mate: null };
  const g = review.grade(before, after);
  assert.equal(g.label, "mistake");
  assert.equal(g.missedMate, 1);
});

test("throwing away material counts even in a lost game", () => {
  assert.equal(review.grade({ cp: -600, mate: null }, { cp: 1500, mate: null }).label, "inaccuracy");
  assert.equal(review.grade({ cp: 1500, mate: null }, { cp: -1100, mate: null }).label, "excellent");
});

test("evaluations are written from White's side", () => {
  assert.equal(review.evalText({ cp: 120, mate: null }, "b"), "-1.2");
  assert.equal(review.evalText({ cp: 0, mate: 2 }, "b"), "Black mates in 2");
});

test("a position with no engine move still names one", () => {
  const r = review.buildReview([{ terminal: "draw" }, { terminal: "draw" }], [{ uci: "e1e2", san: "Ke2", color: "w" }]);
  assert.deepEqual([r.moves[0].best, r.moves[0].bestSan], ["e1e2", "Ke2"]);
});

test("review reports what a move allows", () => {
  const r = review.buildReview(
    [{ cp: 20, mate: null, best: "a2a3", bestSan: "a3" }, { cp: 99999, mate: 2, best: "d8h4", line: ["Qh4"] }],
    [{ uci: "f2f3", san: "f3", color: "w" }]);
  assert.equal(r.moves[0].allowsMate, 2);
  assert.equal(r.moves[0].evalAfter, "Black mates in 2");
  assert.deepEqual(r.moves[0].reply, ["Qh4"]);
});
