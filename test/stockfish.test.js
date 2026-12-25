const test = require("node:test");
const assert = require("node:assert/strict");
const chess = require("../chess.js")();
const review = require("../review.js")();
const { createStockfishSearch, stockfishHandle } = require("../stockfish/client.js");

// A stand-in engine that answers each "go" with the scripted lines.
function fake(replies) {
  const sent = [];
  let listener;
  const engine = createStockfishSearch({
    listen: (f) => { listener = f; },
    send: (c) => { sent.push(c); if (c.startsWith("go")) replies.shift().forEach(listener); },
  });
  return { engine, sent };
}

const run = async (message, replies) => {
  const { engine, sent } = fake(replies), posted = [];
  await stockfishHandle(chess, review, engine, { id: 1, timeMs: 10, moves: [], ...message }, (m) => posted.push(m));
  return { posted, sent };
};

test("limits strength by level", async () => {
  const { posted, sent } = await run({ type: "move", level: 4 }, [["bestmove e2e4 ponder e7e5"]]);
  assert.equal(posted[0].move, "e2e4");
  assert.ok(sent.includes("setoption name UCI_Elo value 2000"));
});

test("review reads scores and lines at full strength", async () => {
  const { posted, sent } = await run({ type: "review", moves: ["f2f3", "e7e5", "g2g4", "d8h4"] }, [
    // Searched from the last position back; the mated one needs no search.
    ["info depth 9 score mate 1 pv d8h4", "bestmove d8h4"],
    ["info depth 9 score cp -40 pv d2d4 e5d4", "info depth 10 score cp 900 lowerbound pv a2a3", "bestmove d2d4"],
    ["info depth 9 score cp -50 pv e7e5", "bestmove e7e5"],
    ["info depth 9 score cp 30 pv e2e4 e7e5", "bestmove e2e4"],
  ]);
  const r = posted.at(-1).result;
  assert.ok(sent.includes("setoption name UCI_LimitStrength value false"));
  assert.equal(r.moves[2].label, "blunder");
  assert.equal(r.moves[2].bestSan, "d4");
  assert.deepEqual(r.moves[2].line, ["d4", "exd4"]);
  assert.equal(r.moves[3].label, "best");
});

test("uses the starting position, the clock budget and the 1250 strength", async () => {
  const fen = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
  const { sent } = await run({ type: "move", level: 6, fen, budgetMs: 50 }, [["bestmove e2e4"]]);
  assert.ok(sent.includes(`position fen ${fen}`));
  assert.ok(sent.includes("go movetime 50"));
  assert.ok(sent.includes("setoption name UCI_Elo value 1320"));
});

test("judges one position, and calls bare kings a draw without searching", async () => {
  const judged = await run({ type: "judge", moves: ["e2e4"] }, [["info depth 8 score cp -30 pv e7e5", "bestmove e7e5"]]);
  assert.equal(judged.posted[0].position.cp, -30);
  const drawn = await run({ type: "judge", fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 1" }, []);
  assert.equal(drawn.posted[0].position.terminal, "draw");
});
