// Plays one engine against another to measure strength.
//   node bench.js [ref] [ms] [workers]   working tree against a git ref (default HEAD)
//   node bench.js --ladder [from] [to]   each level against the one below it
const { execFileSync, fork } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const createOpenings = fs.existsSync(path.join(__dirname, "openings.js")) ? require("./openings.js") : null;

const OPENINGS = createOpenings
  ? createOpenings().lines.map((l) => l.split(" ")).filter((l) => l.length >= 6).slice(0, 24).map((l) => l.slice(0, 6))
  : ["e2e4 e7e5 g1f3 b8c6 f1b5 a7a6", "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4", "d2d4 d7d5 c2c4 e7e6 b1c3 g8f6",
    "d2d4 g8f6 c2c4 g7g6 b1c3 f8g7", "e2e4 e7e6 d2d4 d7d5 b1c3 g8f6", "e2e4 c7c6 d2d4 d7d5 b1c3 d5e4",
    "c2c4 e7e5 b1c3 g8f6 g1f3 b8c6", "g1f3 d7d5 g2g3 g8f6 f1g2 e7e6"].map((l) => l.split(" "));

function load(ref) {
  const read = (file) => ref
    ? execFileSync("git", ["show", `${ref}:${file}`], { cwd: __dirname, encoding: "utf8" })
    : fs.readFileSync(path.join(__dirname, file), "utf8");
  const compile = (file, name) => new Function("module", `${read(file)}\nreturn ${name};`)({});
  const chess = compile("chess.js", "createChess")();
  return { chess, engine: compile("engine.js", "createEngine")(chess) };
}

// Result from the point of view of player `a`: 1, 0.5 or 0.
function playGame(a, b, opening, aIsWhite) {
  const players = aIsWhite ? [a, b] : [b, a];
  const boards = players.map((p) => new p.chess.Game());
  players.forEach((p) => p.engine.clear());
  const push = (uci) => boards.forEach((g) => { if (!g.move(uci)) throw new Error("illegal move " + uci); });
  opening.forEach(push);
  const score = (whiteScore) => (aIsWhite ? whiteScore : 1 - whiteScore);
  for (let ply = opening.length; ply < 240; ply++) {
    const side = ply % 2, status = boards[side].status();
    if (status.over) return score(status.result === "1-0" ? 1 : status.result === "0-1" ? 0 : 0.5);
    const { move, lost } = players[side].pick(boards[side]);
    if (lost) return score(side);
    push(move);
  }
  return 0.5;
}

const timed = (side, ms) => ({
  ...side,
  pick: (game) => {
    const found = side.engine.search(game, { timeMs: ms });
    return { move: found.best, lost: found.cp < -1200 };
  },
});
const levelled = (side, level) => ({
  ...side,
  pick: (game) => ({ move: level === 5 ? side.engine.search(game, { timeMs: 1000 }).best : side.engine.pickMove(game, level) }),
});

function report(label, results) {
  const n = results.length, w = results.filter((r) => r === 1).length, l = results.filter((r) => r === 0).length, d = n - w - l;
  const p = (w + d / 2) / n;
  const margin = 1.96 * Math.sqrt((w * (1 - p) ** 2 + d * (0.5 - p) ** 2 + l * p ** 2) / n / n);
  const elo = (x) => Math.round(-400 * Math.log10(1 / Math.min(0.99, Math.max(0.01, x)) - 1));
  console.log(`${label}: ${w} wins, ${d} draws, ${l} losses; ${elo(p)} Elo (95% range ${elo(p - margin)} to ${elo(p + margin)})`);
}

if (process.argv[2] === "--play") {
  const [index, workers] = process.argv.slice(3, 5).map(Number);
  const [mode, x, y] = process.argv.slice(5);
  const [a, b] = mode === "ladder"
    ? [levelled(load(), Number(x) + 1), levelled(load(), Number(x))]
    : [timed(load(), Number(y)), timed(load(x), Number(y))];
  const results = [];
  for (let i = index; i < OPENINGS.length * 2; i += workers) {
    results.push(playGame(a, b, OPENINGS[i >> 1], i % 2 === 0));
  }
  process.send(results);
} else {
  const ladder = process.argv[2] === "--ladder";
  const ref = (!ladder && process.argv[2]) || "HEAD";
  const ms = Number(process.argv[3]) || 100;
  const workers = Number(process.argv[4]) || 8;
  const match = (args) => Promise.all(Array.from({ length: workers }, (_, i) => new Promise((resolve, reject) => {
    const child = fork(__filename, ["--play", i, workers, ...args]);
    child.on("message", resolve);
    child.on("error", reject);
    child.on("exit", (code) => code && reject(new Error("worker failed")));
  }))).then((parts) => parts.flat());
  (async () => {
    if (ladder) {
      console.log("Built-in engine only: the app uses Stockfish from 1500 up. Level 5 gets 1 second a move here.");
      const [from = 1, to = 5] = process.argv.slice(3).map(Number);
      for (let level = from; level < to; level++) report(`level ${level + 1} against ${level}`, await match(["ladder", level]));
    } else {
      report(`working tree against ${ref}, ${ms} ms a move`, await match(["ref", ref, ms]));
    }
  })();
}
