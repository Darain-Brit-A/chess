// Talks to Stockfish (UCI) and answers the same messages as the built-in engine in worker.js.

// Turns the engine's text output into one search result.
// port: { send(command), listen(callback for each output line) }
function createStockfishSearch(port) {
  let done = null, info = null, ready = null;
  port.listen((text) => {
    const line = String(text);
    if (line === "uciok") return ready?.();
    if (line.startsWith("info ") && !/ (lowerbound|upperbound)/.test(line)) {
      const score = / score (cp|mate) (-?\d+)/.exec(line), pv = / pv (.+)$/.exec(line);
      if (score && pv) {
        info = { cp: score[1] === "cp" ? Number(score[2]) : 0, mate: score[1] === "mate" ? Number(score[2]) : null, pv: pv[1].trim().split(" ") };
      }
    } else if (line.startsWith("bestmove ") && done) {
      done({ ...info, best: line.split(" ")[1] });
      done = null;
    }
  });
  return {
    send: (command) => port.send(command),
    start: () => new Promise((resolve) => { ready = resolve; port.send("uci"); }),
    search: (position, movetime) => new Promise((resolve) => {
      done = resolve;
      info = { cp: 0, mate: null, pv: [] };
      port.send(position);
      port.send(`go movetime ${Math.round(movetime)}`);
    }),
  };
}

// Playing strength for levels 3 to 5. Stockfish cannot be set below 1320 Elo.
const STOCKFISH_LEVELS = { 3: { elo: 1500, ms: 600 }, 4: { elo: 2000, ms: 1200 }, 5: { elo: 2500, ms: 2500 }, 6: { elo: 1320, ms: 200 } };

async function stockfishHandle(chess, review, engine, msg, post) {
  const { id, type } = msg;
  const game = new chess.Game(msg.fen);
  for (const uci of msg.moves) if (!game.move(uci)) throw new Error("illegal move " + uci);
  const position = () => `position fen ${msg.fen || chess.START}` +
    (game.played.length ? ` moves ${game.played.map((m) => m.uci).join(" ")}` : "");
  const strength = (elo) => {
    engine.send(`setoption name UCI_LimitStrength value ${!!elo}`);
    if (elo) engine.send(`setoption name UCI_Elo value ${elo}`);
  };

  if (type === "move") {
    const { elo, ms } = STOCKFISH_LEVELS[msg.level];
    strength(elo);
    const found = await engine.search(position(), Math.min(ms, msg.budgetMs ?? ms));
    return post({ id, type, move: found.best });
  }

  strength(0);
  const analyse = async (last) => {
    const legal = game.legalMoves();
    if (!legal.length) return { terminal: game.inCheck() ? "checkmate" : "draw" };
    if (game.insufficient() || (last && game.status().over)) return { terminal: "draw" };
    const found = await engine.search(position(), msg.timeMs);
    // Spell the expected line in SAN, then take the moves back.
    const line = [];
    let made = 0;
    for (const uci of (found.pv.length ? found.pv : [found.best]).slice(0, 6)) {
      const moves = game.legalMoves(), m = moves.find((o) => chess.uciOf(o) === uci);
      if (!m) break;
      line.push(game.san(m, moves));
      game.make(m);
      made++;
    }
    while (made--) game.unmake();
    return { cp: found.cp, mate: found.mate, best: found.best, bestSan: line[0], line };
  };
  if (type === "judge") return post({ id, type, position: await analyse(true) });

  engine.send("ucinewgame"); // forget earlier games
  const history = game.history(), positions = [], moves = [];
  for (let i = history.length; i >= 0; i--) {
    positions[i] = await analyse(i === history.length);
    if (i < history.length) moves[i] = { ...history[i], color: game.turn, forced: game.legalMoves().length === 1 };
    post({ id, type: "progress", done: history.length - i + 1, total: history.length + 1 });
    if (i) game.undo();
  }
  post({ id, type, result: review.buildReview(positions, moves) });
}

// Browser only. A page opened from disk cannot fetch the engine's .wasm, so the
// worker is built in memory and handed the bytes directly.
function startStockfish(bundle, onFail) {
  const source = `const DATA = Uint8Array.from(atob("${bundle.wasm}"), (c) => c.charCodeAt(0));
self.fetch = async () => new Response(DATA, { headers: { "content-type": "application/wasm" } });
${bundle.js}`;
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  const worker = new Worker(url);
  let receive = () => {};
  const engine = createStockfishSearch({ send: (c) => worker.postMessage(c), listen: (f) => { receive = f; } });
  let timer;
  const ready = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Stockfish did not start")), 10000);
    worker.onerror = (e) => { clearTimeout(timer); reject(new Error(e.message)); onFail(); };
    worker.onmessage = (e) => receive(e.data);
    engine.start().then(() => { clearTimeout(timer); resolve(); });
  });
  // A stopped engine never becomes ready, and must not report that as a failure later.
  return { ...engine, ready, terminate: () => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); } };
}

if (typeof module !== "undefined") module.exports = { createStockfishSearch, stockfishHandle };
