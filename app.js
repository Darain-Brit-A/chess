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
  let cursor = "e2", drag = null;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const EASE = "cubic-bezier(.23,1,.32,1)";

  // ---- Saved game and sound ----
  const store = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const save = () => store("chess.game", { moves: game.history().map((m) => m.uci), opts, flipped, result });
  let audible = load("chess.sound") !== false, audio = null;

  function knock(freq, at) {
    const tone = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime + at;
    tone.type = "triangle";
    tone.frequency.setValueAtTime(freq, t);
    tone.frequency.exponentialRampToValueAtTime(freq / 3, t + .07);
    gain.gain.setValueAtTime(.3, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + .07);
    tone.connect(gain).connect(audio.destination);
    tone.start(t);
    tone.stop(t + .08);
  }

  function sound(kind) {
    if (!audible) return;
    const notes = { move: [[420, 0]], capture: [[520, 0], [300, .05]], check: [[420, 0], [880, .09]], end: [[520, 0], [390, .16]] };
    try {
      audio ??= new AudioContext();
      audio.resume();
      for (const [freq, at] of notes[kind]) knock(freq, at);
    } catch {}
  }

  function showSound() {
    $("sound").setAttribute("aria-pressed", audible);
  }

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
        el.setAttribute("role", "gridcell");
        squares.set(name, el);
        if (col === 0) {
          const line = document.createElement("div");
          line.setAttribute("role", "row");
          line.style.display = "contents";
          $("board").append(line);
        }
        $("board").lastElementChild.append(el);
      }
    }
  }

  // Grid offset between two squares as drawn, so it is right when flipped.
  function offset(from, to) {
    const names = [...squares.keys()], a = names.indexOf(from), b = names.indexOf(to);
    return [(a % 8) - (b % 8), Math.floor(a / 8) - Math.floor(b / 8)];
  }

  function slide(from, to) {
    const piece = squares.get(to)?.querySelector(".piece");
    if (!piece || reduced.matches) return;
    const [dx, dy] = offset(from, to);
    squares.get(to).classList.add("lift");
    piece.animate([{ transform: `translate(${dx * 100}%, ${dy * 100}%)` }, { transform: "none" }], { duration: 180, easing: EASE });
  }

  // The losing king tips over, as at a real board.
  function loser() {
    if (phase !== "over" || report || result.result === "1/2-1/2") return null;
    const color = result.result === "1-0" ? "b" : "w";
    return [...squares.keys()].find((n) => { const p = game.pieceAt(n); return p?.type === "k" && p.color === color; });
  }

  function tip() {
    const piece = squares.get(loser())?.querySelector(".piece");
    if (piece && !reduced.matches) piece.animate([{ transform: "none" }, { transform: "rotate(65deg)" }], { duration: 240, easing: EASE });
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
    const fallen = loser();
    for (const [name, el] of squares) {
      const piece = position.pieceAt(name);
      el.className = "sq";
      el.classList.toggle("dark", !!el.dataset.dark);
      el.classList.toggle("occupied", !!piece);
      el.classList.toggle("selected", name === selected);
      el.classList.toggle("target", targets.includes(name));
      el.classList.toggle("last", !!last && (last.uci.startsWith(name) || last.uci.slice(2, 4) === name));
      el.classList.toggle("check", checked && piece?.type === "k" && piece.color === position.turn);
      el.classList.toggle("lost", name === fallen);
      el.tabIndex = name === cursor ? 0 : -1;
      el.setAttribute("aria-selected", name === selected);
      el.setAttribute("aria-label", (piece ? `${name}, ${COLORS[piece.color].toLowerCase()} ${NAMES[piece.type]}` : name) +
        (targets.includes(name) ? ", legal move" : ""));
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
    $("result").hidden = phase !== "over" || !!report;
    if (phase === "setup") return;
    $("result").textContent = result?.result === "1/2-1/2" ? "\u00bd-\u00bd" : result?.result ?? "";
    // Progress updates would flood a screen reader.
    $("status").setAttribute("aria-live", phase === "reviewing" ? "off" : "polite");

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

    // What was really captured, so promotions do not confuse the tray.
    const taken = { w: [], b: [] };
    for (const { m } of position.stack) {
      if (m?.captured) taken[m.captured >> 3 ? "b" : "w"].push(" pnbrqk"[m.captured & 7]);
    }
    for (const list of Object.values(taken)) list.sort((x, y) => "pnbrq".indexOf(x) - "pnbrq".indexOf(y));
    $("captured").innerHTML = ["b", "w"].map((c) => `<span>${taken[c].map((t) => pieceSvg(t, c)).join("")}</span>`).join("");
    $("captured").setAttribute("aria-label",
      `Captured: ${taken.b.length} black and ${taken.w.length} white pieces`);

    const hadFocus = $("moves").contains(document.activeElement);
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
    if (hadFocus) current?.focus({ preventScroll: true });
    if (!report) list.scrollTop = list.scrollHeight;
    else if (current) list.scrollTop = current.offsetTop - list.offsetTop - list.clientHeight / 2;

    $("summary").hidden = $("scores").hidden = !report;
    $("evalbar").hidden = !report;
    if (report) renderReport();

    $("review").hidden = phase === "play" || !!report || !history.length;
    $("review").textContent = phase === "reviewing" ? "Stop review" : "Review game";
    $("pgn").hidden = phase !== "over" || !history.length;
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
    const bad = mistakes();
    $("nextbad").disabled = !bad.length;
    const count = (label) => {
      const n = bad.filter((m) => m.label === label).length;
      return n ? `${n} ${label}${n > 1 ? "s" : ""}` : "";
    };
    const found = [count("mistake"), count("blunder")].filter(Boolean).join(" and ");
    $("verdict").innerHTML = !move ? (found ? `${opts.cpu ? "You made" : "This game had"} ${found}. Press ?? to jump to each.` : "No mistakes or blunders.") :
      `<span class="${move.label}">${SYMBOL[move.label]} <b>${move.san}</b>: ${LABEL[move.label]}</span>` +
      (move.uci === move.best ? "" : `<br>Best was <b>${move.bestSan}</b>.`);
    $("showbest").disabled = !move;
  }

  // Against the computer only your own mistakes are worth jumping to.
  const mistakes = () => report.moves.filter((m) =>
    (m.label === "mistake" || m.label === "blunder") && (!opts.cpu || m.color === opts.human));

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
    cursor = opts.human === "b" && opts.cpu ? "e7" : "e2";
    buildBoard();
    afterMove();
  }

  function play(uci, animate = true) {
    const mover = game.turn, before = game.stack.length;
    const record = game.move(uci);
    if (!record) return;
    selected = null;
    const captured = game.stack[before].m.captured;
    afterMove();
    sound(phase === "over" ? "end" : game.inCheck() ? "check" : captured ? "capture" : "move");
    $("said").textContent = `${COLORS[mover]} played ${record.san}`;
    if (animate) slide(uci.slice(0, 2), uci.slice(2, 4));
    if (record.san.startsWith("O-O")) {
      const rank = uci[3], long = record.san.startsWith("O-O-O");
      slide((long ? "a" : "h") + rank, (long ? "d" : "f") + rank);
    }
    if (phase === "over") tip();
  }

  function afterMove() {
    ply = game.history().length;
    const status = game.status();
    if (status.over) finish(status);
    save();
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
      setTimeout(() => { if (id === job && phase === "play") play(reply.move, true); }, Math.max(0, 350 - (Date.now() - since)));
    });
  }

  function finish(outcome) {
    stopEngine();
    result = outcome;
    phase = "over";
    selected = null;
  }

  async function tryMove(from, to, animate = true) {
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
    play(from + to + suffix, animate);
    return true;
  }

  const myTurn = () => phase === "play" && !$("promotion").open && (!opts.cpu || game.turn === opts.human);

  async function press(name, animate = true) {
    if (!myTurn()) return;
    if (selected && selected !== name && await tryMove(selected, name, animate)) return;
    const piece = game.pieceAt(name);
    selected = piece && piece.color === game.turn && selected !== name ? name : null;
    render();
  }

  // ---- Review ----
  function startReview() {
    if (phase === "reviewing") { stopEngine(); phase = "over"; render(); return; }
    phase = "reviewing";
    render();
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
  const squareOf = (el) => el?.closest?.(".sq")?.dataset.square;

  $("board").addEventListener("pointerdown", (e) => {
    const name = squareOf(e.target);
    if (!name || !e.isPrimary || e.button) return;
    // Pressing the selected piece deselects only if it is released without dragging.
    drag = { id: e.pointerId, name, x: e.clientX, y: e.clientY, again: selected === name, piece: null, moved: false };
    if (!drag.again) press(name);
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id || selected !== drag.name || !myTurn()) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    drag.piece ??= squares.get(drag.name).querySelector(".piece");
    if (!drag.piece) return;
    squares.get(drag.name).classList.add("lift");
    $("board").classList.add("dragging");
    drag.piece.style.transform = `translate(${dx}px, ${dy}px)`;
  });
  const release = async (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { name: from, again, moved, piece } = drag;
    drag = null;
    $("board").classList.remove("dragging");
    const to = squareOf(document.elementFromPoint(e.clientX, e.clientY));
    if (e.type === "pointerup" && to === from && again && !moved) press(from);
    else if (e.type === "pointerup" && to && to !== from && selected === from && myTurn()) tryMove(from, to, false);
    if (piece?.isConnected) {
      const held = piece.style.transform;
      piece.style.transform = "";
      if (held && !reduced.matches) piece.animate([{ transform: held }, { transform: "none" }], { duration: 150, easing: EASE });
    }
  };
  document.addEventListener("pointerup", release);
  document.addEventListener("pointercancel", release);

  // Keyboard: Enter or Space presses, arrows move around the board.
  $("board").addEventListener("click", (e) => {
    const name = squareOf(e.target);
    if (name && e.detail === 0) press(name, false).then(() => squares.get(name).focus());
  });
  $("board").addEventListener("focusin", (e) => {
    const name = squareOf(e.target);
    if (!name) return;
    squares.get(cursor).tabIndex = -1;
    cursor = name;
    e.target.tabIndex = 0;
  });
  $("board").addEventListener("keydown", (e) => {
    if (report || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape" && selected) { selected = null; render(); squares.get(cursor).focus(); return; }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!delta) return;
    e.preventDefault();
    const names = [...squares.keys()], at = names.indexOf(cursor);
    const col = Math.max(0, Math.min(7, (at % 8) + delta[0])), row = Math.max(0, Math.min(7, Math.floor(at / 8) + delta[1]));
    squares.get(names[row * 8 + col]).focus();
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
    save();
    render();
    sound("end");
    tip();
  };
  $("flip").onclick = () => {
    flipped = !flipped;
    buildBoard();
    render();
    if (phase !== "setup") save();
  };
  $("new").onclick = () => {
    if (phase === "play" && game.history().length && !confirm("Abandon this game?")) return;
    stopEngine();
    game = new chess.Game();
    phase = "setup";
    result = report = selected = null;
    ply = 0;
    store("chess.game", null);
    faceChosenColor();
  };
  $("review").onclick = startReview;
  $("showbest").onchange = render;

  const step = { first: () => 0, prev: () => ply - 1, next: () => ply + 1, last: () => Infinity };
  for (const button of document.querySelectorAll("[data-step]")) {
    button.onclick = () => {
      const from = ply;
      goTo(step[button.dataset.step]());
      // Only a single step forward slides; arrow keys never animate.
      if (button.dataset.step === "next" && ply === from + 1 && !$("showbest").checked) {
        const { uci } = report.moves[ply - 1];
        slide(uci.slice(0, 2), uci.slice(2, 4));
      }
    };
  }
  $("nextbad").onclick = () => {
    const bad = mistakes();
    goTo((bad.find((m) => m.ply > ply) ?? bad[0]).ply);
  };
  $("pgn").onclick = async () => {
    const computer = `Computer (${opts.level * 500})`;
    const name = (color) => !opts.cpu ? COLORS[color] : color === opts.human ? "You" : computer;
    const text = game.pgn({ white: name("w"), black: name("b"), result: result.result, date: new Date().toISOString().slice(0, 10).replaceAll("-", ".") });
    try {
      await navigator.clipboard.writeText(text);
      $("pgn").textContent = "Copied";
      setTimeout(() => { $("pgn").textContent = "Copy PGN"; }, 1500);
    } catch {
      prompt("Copy this PGN", text);
    }
  };
  $("sound").onclick = () => { audible = !audible; store("chess.sound", audible); showSound(); };

  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const action = { ArrowLeft: "prev", ArrowRight: "next", Home: "first", End: "last" }[e.key];
    if (!report || !action) return;
    e.preventDefault();
    goTo(step[action]());
  });
  $("graph").addEventListener("click", (e) => {
    const box = $("graph").getBoundingClientRect();
    goTo(Math.round(((e.clientX - box.left) / box.width) * report.moves.length));
  });

  // Bring back the game that was on screen before a refresh.
  function restore() {
    const saved = load("chess.game");
    if (!saved) return false;
    const { moves, opts: o } = saved;
    const next = new chess.Game();
    if (!Array.isArray(moves) || !o || ![1, 2, 3, 4, 5].includes(o.level) || !["w", "b"].includes(o.human) || !moves.every((m) => next.move(m))) {
      store("chess.game", null);
      return false;
    }
    game = next;
    opts = o;
    flipped = !!saved.flipped;
    phase = "play";
    ply = moves.length;
    buildBoard();
    if (saved.result?.reason === "resign") { finish(saved.result); render(); } else afterMove();
    return true;
  }

  showSound();
  if (!restore()) { buildBoard(); render(); }
})();
