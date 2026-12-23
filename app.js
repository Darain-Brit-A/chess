// Board, game flow and review screen.
(() => {
  const chess = createChess();
  const $ = (id) => document.getElementById(id);
  // Our own piece drawings (45x45). Later paths cover the outlines of earlier ones.
  const BASE = "M13 34h19a2 2 0 0 1 2 2v3.5H11V36a2 2 0 0 1 2-2z";
  const FOOT = "M15.5 29.5h14l1.5 4.5H14z";
  const BAND = "M14 27h17a1.25 1.25 0 0 1 0 2.5H14a1.25 1.25 0 0 1 0-2.5z";
  const PIECE = {
    p: [BASE, "M19 21.5h7c.4 5.5 2 9.5 5 12.5H14c3-3 4.6-7 5-12.5z",
      "M22.5 8a5.75 5.75 0 1 1 0 11.5a5.75 5.75 0 1 1 0-11.5z",
      "M16.5 19h12a1.25 1.25 0 0 1 0 2.5h-12a1.25 1.25 0 0 1 0-2.5z"],
    r: [BASE, "M15.5 19h14l1.5 15H14z", "M12 8h5v3.5h3V8h5v3.5h3V8h5v8l-3 3H15l-3-3z"],
    n: [BASE, "M14 34c0-4.5 2.2-7 5-9.4 1.2-1 1.8-2.2 1.8-3.6-2 1.6-4 2-6 2.2l-2.2 2.3c-1 .9-2.4.7-3.1-.4l-1-1.7c-.5-.9-.4-1.9.2-2.7l5.2-7.2c.5-3 2.2-5.3 4.8-6.6L19.5 4l4.3 2.9c6 1.4 9.2 6.6 9.2 13.6 0 5-.8 9.3-2 13.5z",
      "M17.5 13.2a.8 .8 0 1 1 0 1.6a.8 .8 0 1 1 0-1.6z", "M25 11.5c3 2.2 4.3 5.4 4.2 9.8"],
    b: [BASE, "M18.5 24h8c.3 4.5 1.8 7.5 4.5 10H14c2.7-2.5 4.2-5.5 4.5-10z",
      "M22.5 4.5a2 2 0 1 1 0 4a2 2 0 1 1 0-4z",
      "M22.5 8c4.5 3.2 7 6.6 7 9.8 0 2.4-1 4.2-2.5 5.2h-9c-1.5-1-2.5-2.8-2.5-5.2 0-3.2 2.5-6.6 7-9.8z",
      "M27.2 12.6l-4.2 5.4", "M17 22h11a1.25 1.25 0 0 1 0 2.5H17a1.25 1.25 0 0 1 0-2.5z"],
    q: [BASE, FOOT, "M14 27L9.5 13l6.8 6L22.5 8.5l6.2 10.5 6.8-6L31 27z",
      "M9.5 9.5a2 2 0 1 1 0 4a2 2 0 1 1 0-4z", "M22.5 5a2 2 0 1 1 0 4a2 2 0 1 1 0-4z",
      "M35.5 9.5a2 2 0 1 1 0 4a2 2 0 1 1 0-4z", BAND],
    k: [BASE, FOOT, "M21.25 4h2.5v2.75h2.75v2.5h-2.75V13h-2.5V9.25H18.5v-2.5h2.75z",
      "M14 27L11.5 17c-.4-2 .8-3.5 2.8-3.9 5.4-1.1 11-1.1 16.4 0 2 .4 3.2 1.9 2.8 3.9L31 27z", BAND],
  };
  const pieceSvg = (type, color) =>
    `<svg class="piece ${color}" viewBox="0 0 45 45" aria-hidden="true">${PIECE[type].map((d) => `<path d="${d}"/>`).join("")}</svg>`;
  const NAMES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
  const COLORS = { w: "White", b: "Black" };
  const SYMBOL = { forced: "□\uFE0E", best: "★\uFE0E", excellent: "✓\uFE0E", good: "", inaccuracy: "?!", mistake: "?", blunder: "??" };
  const LABEL = { forced: "Forced", best: "Best", excellent: "Excellent", good: "Good", inaccuracy: "Inaccuracy", mistake: "Mistake", blunder: "Blunder" };
  const REASON = { checkmate: "checkmate", stalemate: "stalemate", threefold: "threefold repetition", "fifty-move": "the fifty-move rule", insufficient: "insufficient material", resign: "resignation" };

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
        (piece ? pieceSvg(piece.type, piece.color) : "") +
        (el.dataset.rank ? `<span class="coord rank">${el.dataset.rank}</span>` : "") +
        (el.dataset.file ? `<span class="coord file">${el.dataset.file}</span>` : "");
    }
    $("board").classList.toggle("live", myTurn());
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
      const shaft = `x1="${x1}" y1="${y1}" x2="${x2 - .3 * Math.cos(a)}" y2="${y2 - .3 * Math.sin(a)}"`;
      const casing = `M${x1} ${y1}L${x2 - .3 * Math.cos(a)} ${y2 - .3 * Math.sin(a)}`;
      return `<g opacity=".9"><path d="${casing}" stroke="#fff" stroke-width=".22"/>` +
        `<polygon fill="${color}" stroke="#fff" stroke-width=".08" points="${x2},${y2} ${at(.38, .24)} ${at(.38, -.24)}"/>` +
        `<line ${shaft} stroke="${color}" stroke-width=".14"/></g>`;
    };
    $("arrows").innerHTML = !move ? "" :
      (move.uci === move.best ? "" : arrow(move.uci, "#c4281c")) + arrow(move.best, "#1d4e9e");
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
      const outcome = { "1-0": "White won 1-0", "0-1": "Black won 0-1", "1/2-1/2": "draw" }[result.result];
      $("status").textContent = `Review, ${outcome}`;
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
        for (let i = have; i < total; i++) taken[color].push(type);
      }
    }
    $("captured").innerHTML = ["b", "w"].map((c) => `<span>${taken[c].map((t) => pieceSvg(t, c)).join("")}</span>`).join("");
    $("captured").setAttribute("aria-label",
      `Captured: ${taken.b.length} black and ${taken.w.length} white pieces`);

    $("moves").replaceChildren(...history.map((move, i) => {
      const item = document.createElement("li"), button = document.createElement("button");
      const label = report?.moves[i].label;
      button.type = "button";
      button.textContent = `${move.san} ${label ? SYMBOL[label] : ""}`.trim();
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

    $("summary").hidden = $("scores").hidden = !report;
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
      .map((m) => `<path d="M${x(m.ply)} ${100 - m.evalWhite}h.01" stroke="${m.label === "blunder" ? "#e0443a" : "#e08a2e"}" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`);
    $("graph").innerHTML =
      `<polygon points="0,100 ${points} 300,100" fill="#f1f4ef"/>` +
      `<line x1="0" y1="50" x2="300" y2="50" stroke="#7c8784" vector-effect="non-scaling-stroke"/>` +
      `<line x1="${x(ply)}" y1="0" x2="${x(ply)}" y2="100" stroke="#3f7bd9" stroke-width="2" vector-effect="non-scaling-stroke"/>` + dots.join("");

    $("evalfill").style.transform = `scaleY(${evals[ply] / 100})`;
    $("evalbar").classList.toggle("flipped", flipped);

    const percent = (v) => v === null ? "–" : v.toFixed(1) + "%";
    const keys = Object.keys(LABEL).filter((key) => key !== "forced" || report.counts.w.forced || report.counts.b.forced);
    $("scores").innerHTML =
      `<tr><th>Accuracy</th><th>White</th><th>Black</th></tr>` +
      `<tr class="accuracy"><td></td><td>${percent(report.accuracy.w)}</td><td>${percent(report.accuracy.b)}</td></tr>` +
      keys.map((key) =>
        `<tr><td class="${key}">${SYMBOL[key]} ${LABEL[key]}</td><td>${report.counts.w[key] || 0}</td><td>${report.counts.b[key] || 0}</td></tr>`).join("");

    const move = report.moves[ply - 1];
    $("verdict").innerHTML = !move ? "Start position. Step through the game with the buttons below." :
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
      for (const button of dialog.querySelectorAll("button")) button.innerHTML = pieceSvg(button.value, game.turn);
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

  // Before a game starts, the board faces the colour picked in the form.
  function faceChosenColor() {
    const form = $("setup").elements;
    flipped = form.mode.value === "cpu" && form.color.value === "b";
    buildBoard();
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
    faceChosenColor();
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
    faceChosenColor();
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
