// Board, game flow and review screen.
(() => {
  const chess = createChess();
  const $ = (id) => document.getElementById(id);
  const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const NAMES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
  const COLORS = { w: "White", b: "Black" };
  const SYMBOL = { forced: "□", best: "★", excellent: "✓", good: "·", inaccuracy: "?!", mistake: "?", blunder: "??" };
  const LABEL = { forced: "Forced", best: "Best", excellent: "Excellent", good: "Good", inaccuracy: "Inaccuracy", mistake: "Mistake", blunder: "Blunder" };
  const REASON = { checkmate: "checkmate", stalemate: "stalemate", threefold: "threefold repetition", "fifty-move": "the fifty-move rule", insufficient: "insufficient material", resign: "resignation" };
  const glyph = (type) => GLYPH[type] + "\uFE0E";

  let game = new chess.Game();
  let opts = { cpu: true, level: 3, human: "w" };
  let phase = "setup"; // setup | play | over | reviewing
  let result = null, selected = null, flipped = false;
  let report = null, ply = 0, job = 0, worker = null;

  // ---- Engine: a Blob worker, or the main thread if workers are unavailable ----
  function ask(message, onReply) {
    stopEngine();
    const id = ++job;
    const receive = (m) => { if (m.id === job) onReply(m); };
    try {
      const url = URL.createObjectURL(new Blob([workerSource([createChess, createEngine, createReview])], { type: "text/javascript" }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = (e) => receive(e.data);
      worker.onerror = (e) => receive({ id, type: "error", message: e.message });
      worker.postMessage({ ...message, id });
    } catch {
      // shortcut: the main thread stutters while searching; only used if the browser refuses workers.
      const handle = createHandler(chess, createEngine(chess), createReview(), receive,
        (step) => setTimeout(() => { if (id === job) step(); }, 30));
      setTimeout(() => { if (id === job) handle({ ...message, id }); }, 30);
    }
  }

  function stopEngine() {
    job++;
    worker?.terminate();
    worker = null;
  }

  // ---- Board ----
  const squares = new Map();
  function buildBoard() {
    $("board").replaceChildren();
    squares.clear();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const file = flipped ? 7 - col : col, rank = flipped ? row : 7 - row;
        const name = "abcdefgh"[file] + (rank + 1);
        const el = document.createElement("button");
        el.type = "button";
        el.dataset.square = name;
        el.dataset.dark = (file + rank) % 2 === 0 ? "1" : "";
        el.dataset.rank = col === 0 ? rank + 1 : "";
        el.dataset.file = row === 7 ? name[0] : "";
        squares.set(name, el);
        $("board").append(el);
      }
    }
  }

  // The position on screen: the live game, or a rebuilt one while reviewing.
  function shown() {
    if (!report) return { position: game, last: ply ? game.history()[ply - 1] : null };
    const showBest = $("showbest").checked && ply > 0;
    const count = showBest ? ply - 1 : ply;
    const position = new chess.Game();
    const history = game.history();
    for (let i = 0; i < count; i++) position.move(history[i].uci);
    return { position, last: count ? history[count - 1] : null, arrows: showBest ? report.moves[ply - 1] : null };
  }

  function render() {
    const { position, last, arrows } = shown();
    const targets = selected ? position.legalMoves(selected).map((m) => chess.name(m.to)) : [];
    const checked = position.inCheck();
    for (const [name, el] of squares) {
      const piece = position.pieceAt(name);
      el.className = "sq";
      el.classList.toggle("dark", !!el.dataset.dark);
      el.classList.toggle("occupied", !!piece);
      el.classList.toggle("selected", name === selected);
      el.classList.toggle("target", targets.includes(name));
      el.classList.toggle("last", !!last && (last.uci.startsWith(name) || last.uci.slice(2, 4) === name));
      el.classList.toggle("check", checked && piece?.type === "k" && piece.color === position.turn);
      el.setAttribute("aria-label", piece ? `${name}, ${COLORS[piece.color].toLowerCase()} ${NAMES[piece.type]}` : name);
      el.innerHTML =
        (piece ? `<span class="${piece.color}">${glyph(piece.type)}</span>` : "") +
        (el.dataset.rank ? `<span class="coord rank">${el.dataset.rank}</span>` : "") +
        (el.dataset.file ? `<span class="coord file">${el.dataset.file}</span>` : "");
    }
    drawArrows(arrows);
    renderPanel(position);
  }

  function drawArrows(move) {
    const point = (name) => {
      const file = name.charCodeAt(0) - 97, rank = Number(name[1]) - 1;
      return [(flipped ? 7 - file : file) + .5, (flipped ? rank : 7 - rank) + .5];
    };
    const arrow = (uci, color) => {
      const [x1, y1] = point(uci.slice(0, 2)), [x2, y2] = point(uci.slice(2, 4));
      const a = Math.atan2(y2 - y1, x2 - x1), at = (d, off) =>
        `${x2 - d * Math.cos(a) - off * Math.sin(a)},${y2 - d * Math.sin(a) + off * Math.cos(a)}`;
      return `<g opacity=".8" fill="${color}" stroke="${color}"><line x1="${x1}" y1="${y1}" x2="${x2 - .3 * Math.cos(a)}" y2="${y2 - .3 * Math.sin(a)}" stroke-width=".14"/><polygon stroke="none" points="${x2},${y2} ${at(.38, .24)} ${at(.38, -.24)}"/></g>`;
    };
    $("arrows").innerHTML = !move ? "" :
      (move.uci === move.best ? "" : arrow(move.uci, "#d9482f")) + arrow(move.best, "#2f7d32");
  }

  // ---- Side panel ----
  function renderPanel(position) {
    $("setup").hidden = phase !== "setup";
    $("panel").hidden = phase === "setup";
    if (phase === "setup") return;

    const history = game.history();
    const thinking = phase === "play" && opts.cpu && game.turn !== opts.human;
    if (phase === "play") {
      $("status").textContent = `${thinking ? "Computer is thinking…" : COLORS[game.turn] + " to move"}${game.inCheck() ? " (check)" : ""}`;
    } else if (result && !report && phase !== "reviewing") {
      $("status").textContent = result.result === "1/2-1/2"
        ? `Draw by ${REASON[result.reason]}`
        : `${result.result === "1-0" ? "White" : "Black"} wins by ${REASON[result.reason]}`;
    } else if (report) {
      $("status").textContent = `Review · ${result.result}`;
    }

    const taken = { w: [], b: [] };
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    for (const color of ["w", "b"]) {
      for (const [type, total] of Object.entries(start)) {
        let have = 0;
        for (const name of squares.keys()) {
          const piece = position.pieceAt(name);
          if (piece && piece.color === color && piece.type === type) have++;
        }
        for (let i = have; i < total; i++) taken[color].push(glyph(type));
      }
    }
    $("captured").textContent = [taken.b.join(""), taken.w.join("")].filter(Boolean).join("  |  ");
    $("captured").title = "Captured: black pieces | white pieces";

    $("moves").replaceChildren(...history.map((move, i) => {
      const item = document.createElement("li"), button = document.createElement("button");
      const label = report?.moves[i].label;
      button.type = "button";
      button.textContent = `${i % 2 ? "" : i / 2 + 1 + ". "}${move.san}${label ? " " + SYMBOL[label] : ""}`;
      if (label) { button.className = label; button.title = LABEL[label]; }
      button.disabled = !report;
      if (report && ply === i + 1) button.setAttribute("aria-current", "true");
      button.onclick = () => goTo(i + 1);
      item.append(button);
      return item;
    }));
    const current = $("moves").querySelector('[aria-current="true"]');
    const list = $("moves");
    if (!report) list.scrollTop = list.scrollHeight;
    else if (current) list.scrollTop = current.offsetTop - list.offsetTop - list.clientHeight / 2;

    $("summary").hidden = !report;
    $("evalbar").hidden = !report;
    if (report) renderReport();

    $("review").hidden = phase !== "over" || !!report || !history.length;
    $("undo").hidden = $("resign").hidden = phase !== "play";
    $("undo").disabled = !history.length || (opts.cpu && opts.human === "b" && history.length < 2);
  }

  function renderReport() {
    const evals = [report.startEval, ...report.moves.map((m) => m.evalWhite)];
    const x = (i) => (i / report.moves.length) * 300;
    const points = evals.map((v, i) => `${x(i)},${100 - v}`).join(" ");
    const dots = report.moves
      .filter((m) => m.label === "mistake" || m.label === "blunder")
      .map((m) => `<circle cx="${x(m.ply)}" cy="${100 - m.evalWhite}" r="3" fill="${m.label === "blunder" ? "#ff6f61" : "#f19a4b"}"/>`);
    $("graph").innerHTML =
      `<polygon points="0,100 ${points} 300,100" fill="#f2f0e6" opacity=".85"/>` +
      `<line x1="0" y1="50" x2="300" y2="50" stroke="#888" stroke-width=".5"/>` +
      `<line x1="${x(ply)}" y1="0" x2="${x(ply)}" y2="100" stroke="#e0a43a" stroke-width="1.5"/>` + dots.join("");

    $("evalfill").style.height = evals[ply] + "%";
    $("evalbar").classList.toggle("flipped", flipped);

    const percent = (v) => v === null ? "–" : v.toFixed(1) + "%";
    $("scores").innerHTML =
      `<tr><th></th><th>White</th><th>Black</th></tr>` +
      `<tr><td>Accuracy</td><td>${percent(report.accuracy.w)}</td><td>${percent(report.accuracy.b)}</td></tr>` +
      Object.keys(LABEL).map((key) =>
        `<tr><td class="${key}">${SYMBOL[key]} ${LABEL[key]}</td><td>${report.counts.w[key] || 0}</td><td>${report.counts.b[key] || 0}</td></tr>`).join("");

    const move = report.moves[ply - 1];
    $("verdict").innerHTML = !move ? "Start position. Step forward with ▶ or the arrow keys." :
      `<span class="${move.label}">${SYMBOL[move.label]} <b>${move.san}</b>: ${LABEL[move.label]}</span>` +
      (move.uci === move.best ? "" : `<br>Best was <b>${move.bestSan}</b>.`);
    $("showbest").disabled = !move;
  }

  // ---- Game flow ----
  function start(form) {
    stopEngine();
    const data = new FormData(form);
    const color = data.get("color");
    opts = {
      cpu: data.get("mode") === "cpu",
      level: Number(data.get("level")),
      human: color === "r" ? (Math.random() < .5 ? "w" : "b") : color,
    };
    game = new chess.Game();
    phase = "play";
    result = report = selected = null;
    ply = 0;
    flipped = opts.cpu && opts.human === "b";
    buildBoard();
    afterMove();
  }

  function play(uci) {
    if (!game.move(uci)) return;
    selected = null;
    afterMove();
  }

  function afterMove() {
    ply = game.history().length;
    const status = game.status();
    if (status.over) finish(status);
    render();
    if (phase === "play" && opts.cpu && game.turn !== opts.human) think();
  }

  function think() {
    const moves = game.history().map((m) => m.uci);
    const since = Date.now();
    ask({ type: "move", moves, level: opts.level }, (reply) => {
      if (reply.type === "error") { $("status").textContent = "Engine error: " + reply.message; return; }
      const id = job;
      // A short pause so instant replies can be followed.
      setTimeout(() => { if (id === job && phase === "play") play(reply.move); }, Math.max(0, 350 - (Date.now() - since)));
    });
  }

  function finish(outcome) {
    stopEngine();
    result = outcome;
    phase = "over";
    selected = null;
  }

  async function tryMove(from, to) {
    const options = game.legalMoves(from).filter((m) => chess.name(m.to) === to);
    if (!options.length) return false;
    let suffix = "";
    if (options[0].promotion) {
      const dialog = $("promotion");
      dialog.returnValue = "";
      const before = game, turns = game.history().length;
      dialog.showModal();
      await new Promise((done) => dialog.addEventListener("close", done, { once: true }));
      suffix = dialog.returnValue;
      if (!suffix || game !== before || game.history().length !== turns || phase !== "play") {
        selected = null;
        render();
        return true;
      }
    }
    play(from + to + suffix);
    return true;
  }

  const myTurn = () => phase === "play" && !$("promotion").open && (!opts.cpu || game.turn === opts.human);

  async function press(name) {
    if (!myTurn()) return;
    if (selected && selected !== name && await tryMove(selected, name)) return;
    const piece = game.pieceAt(name);
    selected = piece && piece.color === game.turn && selected !== name ? name : null;
    render();
  }

  // ---- Review ----
  function startReview() {
    phase = "reviewing";
    $("review").hidden = true;
    $("status").textContent = "Analysing…";
    ask({ type: "review", moves: game.history().map((m) => m.uci), timeMs: 300 }, (reply) => {
      if (reply.type === "progress") $("status").textContent = `Analysing position ${reply.done} of ${reply.total}…`;
      else if (reply.type === "error") { phase = "over"; render(); $("status").textContent = "Review failed: " + reply.message; }
      else {
        stopEngine();
        phase = "over";
        report = reply.result;
        ply = 0;
        render();
      }
    });
  }

  function goTo(target) {
    if (!report) return;
    ply = Math.max(0, Math.min(report.moves.length, target));
    render();
  }

  // ---- Events ----
  let dragFrom = null;
  const squareOf = (el) => el?.closest?.(".sq")?.dataset.square;
  $("board").addEventListener("pointerdown", (e) => {
    const name = squareOf(e.target);
    if (!name || e.button) return;
    dragFrom = name;
    press(name);
  });
  document.addEventListener("pointerup", (e) => {
    const name = squareOf(document.elementFromPoint(e.clientX, e.clientY));
    if (dragFrom && name && name !== dragFrom && selected === dragFrom && myTurn()) tryMove(dragFrom, name);
    dragFrom = null;
  });
  // Keyboard activation (pointer clicks are handled above).
  $("board").addEventListener("click", (e) => {
    const name = squareOf(e.target);
    if (name && e.detail === 0) press(name).then(() => squares.get(name).focus());
  });

  $("setup").addEventListener("submit", (e) => { e.preventDefault(); start(e.target); });
  $("setup").addEventListener("change", () => {
    const cpu = $("setup").elements.mode.value === "cpu";
    for (const el of document.querySelectorAll("[data-cpu]")) el.hidden = !cpu;
  });

  $("undo").onclick = () => {
    stopEngine();
    game.undo();
    if (opts.cpu && game.turn !== opts.human) game.undo();
    selected = null;
    afterMove();
  };
  $("resign").onclick = () => {
    const loser = opts.cpu ? opts.human : game.turn;
    if (!confirm(`Resign as ${COLORS[loser]}?`)) return;
    finish({ over: true, result: loser === "w" ? "0-1" : "1-0", reason: "resign" });
    render();
  };
  $("flip").onclick = () => { flipped = !flipped; buildBoard(); render(); };
  $("new").onclick = () => {
    if (phase === "play" && game.history().length && !confirm("Abandon this game?")) return;
    stopEngine();
    game = new chess.Game();
    phase = "setup";
    result = report = selected = null;
    ply = 0;
    render();
  };
  $("review").onclick = startReview;
  $("showbest").onchange = render;

  const step = { first: () => 0, prev: () => ply - 1, next: () => ply + 1, last: () => Infinity };
  for (const button of document.querySelectorAll("[data-step]")) button.onclick = () => goTo(step[button.dataset.step]());
  document.addEventListener("keydown", (e) => {
    const action = { ArrowLeft: "prev", ArrowRight: "next", Home: "first", End: "last" }[e.key];
    if (!report || !action) return;
    e.preventDefault();
    goTo(step[action]());
  });
  $("graph").addEventListener("click", (e) => {
    const box = $("graph").getBoundingClientRect();
    goTo(Math.round(((e.clientX - box.left) / box.width) * report.moves.length));
  });

  buildBoard();
  render();
})();
