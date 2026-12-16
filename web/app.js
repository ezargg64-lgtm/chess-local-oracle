// Chess Assist Mobile: board UI, engine wiring, analysis, history.

const PIECE_GLYPH = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};

const $ = (id) => document.getElementById(id);

// ---------- state ----------
let state = parseFen(START_FEN);
let history = [];          // { san, uci, fenBefore, fenAfter }
let historyIndex = 0;       // how many moves of history are applied
let selected = null;       // [r,c]
let legalForSelected = [];
let lastMove = null;       // { from, to }
let hintMove = null;
let flipped = false;
let lines = [];            // engine lines
let bestMoveUci = null;
let settings = {
  skill: 20, movetime: 800, lines: 3, arrows: true, speak: false,
};
let thinking = false;
const rawLog = [];

// ---------- engine ----------
const engine = new Worker('engine-worker.js');
let engineReady = false;
const pending = [];

engine.onerror = (e) => {
  $('engineBadge').textContent = 'engine error';
  const el = $('lines');
  if (el) el.innerHTML = '<div class="line"><span class="score neg">!</span><span class="pv">' +
    (e.message || 'worker failed') + '</span></div>';
};

engine.onmessage = (e) => {
  const msg = e.data || {};
  if (msg.type === 'ready') {
    engineReady = true;
    $('engineBadge').textContent = 'engine ready';
    $('engineBadge').classList.add('ready');
    while (pending.length) pending.shift()();
    analyze();
    return;
  }
  if (msg.type === 'line') { rawLog.push(msg.line); if (rawLog.length > 6) rawLog.shift(); handleEngineLine(msg.line); }
};

function post(cmd) {
  if (engineReady) engine.postMessage({ type: 'cmd', cmd });
  else pending.push(() => engine.postMessage({ type: 'cmd', cmd }));
}

// ---------- engine output parsing ----------
let curLines = {};

function scoreToText(score) {
  if (!score) return '0.00';
  if (score.type === 'mate') return (score.value > 0 ? '#' : '#-') + Math.abs(score.value);
  const v = score.value / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

function scoreToCp(score) {
  if (!score) return 0;
  if (score.type === 'mate') return score.value > 0 ? 10000 : -10000;
  return score.value;
}

function handleEngineLine(line) {
  if (/^info /.test(line) && / pv /.test(line)) {
    const depth = /depth (\d+)/.exec(line);
    const multipv = /multipv (\d+)/.exec(line);
    const cp = /score cp (-?\d+)/.exec(line);
    const mate = /score mate (-?\d+)/.exec(line);
    const pv = / pv (.+)$/.exec(line);
    const idx = multipv ? +multipv[1] : 1;
    curLines[idx] = {
      depth: depth ? +depth[1] : 0,
      score: mate ? { type: 'mate', value: +mate[1] } : cp ? { type: 'cp', value: +cp[1] } : null,
      pv: pv ? pv[1].trim() : '',
    };
  } else if (/^bestmove/.test(line)) {
    const bm = /^bestmove (\S+)/.exec(line);
    bestMoveUci = bm ? bm[1] : null;
    thinking = false;

    // Convert the UCI PV into SAN for display, and keep the best line.
    const st = parseFen(toFen(state));
    const arr = Object.keys(curLines)
      .sort((a, b) => +a - +b)
      .map((k) => {
        const l = curLines[k];
        let s = st;
        const sanPv = [];
        for (const u of l.pv.split(' ').slice(0, 10)) {
          if (!u) continue;
          const mv = findMove(s, u);
          if (!mv) break;
          sanPv.push(toSan(s, mv));
          s = applyMove(s, mv);
        }
        return { ...l, sanPv };
      });

    if (arr.length) lines = arr;
    renderLines();
    renderEval();
    renderArrows();
    renderBoard();
    if (settings.speak && lines[0] && lines[0].sanPv.length) speak(lines[0].sanPv[0]);
    return;
  }
}

// ---------- analysis ----------
function analyze() {
  if (!engineReady) return;
  const status = gameStatus(state);
  if (status === 'checkmate' || status === 'stalemate') { lines = []; renderLines(); return; }
  curLines = {};
  thinking = true;
  post('setoption name MultiPV value ' + settings.lines);
  post('setoption name Skill Level value ' + settings.skill);
  post('position fen ' + toFen(state));
  post('go movetime ' + settings.movetime);
}

// ---------- rendering ----------
function renderBoard() {
  const boardEl = $('board');
  boardEl.innerHTML = '';
  const rows = flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
  const cols = flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];

  const checkSquare = inCheck(state, state.turn) ? findKing(state, state.turn) : null;
  const targets = new Map();
  for (const m of legalForSelected) {
    const key = m.to[0] + ',' + m.to[1];
    targets.set(key, m.capture ? 'cap' : 'move');
  }

  for (const r of rows) {
    for (const c of cols) {
      const sq = document.createElement('div');
      sq.className = 'sq ' + ((r + c) % 2 === 0 ? 'light' : 'dark');
      sq.dataset.r = r;
      sq.dataset.c = c;

      if (selected && selected[0] === r && selected[1] === c) sq.classList.add('sel');
      if (lastMove && ((lastMove.from[0] === r && lastMove.from[1] === c) || (lastMove.to[0] === r && lastMove.to[1] === c))) sq.classList.add('last');
      if (hintMove && ((hintMove.from[0] === r && hintMove.from[1] === c) || (hintMove.to[0] === r && hintMove.to[1] === c))) sq.classList.add('hint');
      if (checkSquare && checkSquare[0] === r && checkSquare[1] === c) sq.classList.add('check');

      const p = state.board[r][c];
      if (p) {
        const span = document.createElement('span');
        span.className = 'piece ' + (p === p.toUpperCase() ? 'piece-w' : 'piece-b');
        span.textContent = PIECE_GLYPH[p] || p;
        sq.appendChild(span);
      }

      const t = targets.get(r + ',' + c);
      if (t === 'move') {
        const d = document.createElement('div'); d.className = 'dot'; sq.appendChild(d);
      } else if (t === 'cap') {
        const d = document.createElement('div'); d.className = 'capring'; sq.appendChild(d);
      }

      // coordinates on edge squares
      const rankEdge = flipped ? r === 7 : r === 0;
      const fileEdge = flipped ? c === 7 : c === 0;
      if (fileEdge) {
        const s = document.createElement('span');
        s.className = 'coord rank'; s.textContent = 8 - r; sq.appendChild(s);
      }
      if (rankEdge) {
        const s = document.createElement('span');
        s.className = 'coord file'; s.textContent = 'abcdefgh'[c]; sq.appendChild(s);
      }

      sq.addEventListener('click', () => onSquare(r, c));
      boardEl.appendChild(sq);
    }
  }
}

function renderEval() {
  const best = lines[0];
  const cp = best ? scoreToCp(best.score) : 0;
  const text = best ? scoreToText(best.score) : '0.00';
  $('evalText').textContent = text;
  const fill = $('evalFill');
  const clamped = Math.max(-1000, Math.min(1000, cp));
  const pct = Math.abs(clamped) / 20; // 1000cp -> 50%
  if (clamped >= 0) { fill.style.left = '50%'; fill.style.width = pct + '%'; fill.classList.remove('neg'); }
  else { fill.style.left = (50 - pct) + '%'; fill.style.width = pct + '%'; fill.classList.add('neg'); }
}

function renderLines() {
  const el = $('lines');
  el.innerHTML = '';
  if (!lines.length) { el.innerHTML = '<div class="line"><span class="score">–</span><span class="pv">No analysis yet</span></div>'; return; }
  lines.forEach((l, i) => {
    const d = document.createElement('div');
    d.className = 'line' + (i === 0 ? ' best' : '');
    const sc = scoreToText(l.score);
    const neg = scoreToCp(l.score) < 0;
    d.innerHTML = `<span class="score ${neg ? 'neg' : 'pos'}">${sc}</span>` +
      `<span class="pv"><b>${l.sanPv[0] || ''}</b> ${l.sanPv.slice(1).join(' ')}</span>`;
    el.appendChild(d);
  });
}

function renderStatus() {
  const st = gameStatus(state);
  const who = state.turn === 'w' ? 'White' : 'Black';
  $('turnDot').className = 'turn-dot ' + state.turn;
  let text = who + ' to move';
  if (st === 'check') text = who + ' is in check';
  if (st === 'checkmate') text = (state.turn === 'w' ? 'Black' : 'White') + ' wins by checkmate';
  if (st === 'stalemate') text = 'Stalemate — draw';
  $('statusText').textContent = text;
}

function renderMoves() {
  const el = $('moves');
  el.innerHTML = '';
  if (!history.length) { el.innerHTML = '<span class="empty">No moves yet</span>'; return; }
  history.forEach((h, i) => {
    if (i % 2 === 0) {
      const n = document.createElement('span');
      n.className = 'num'; n.textContent = (i / 2 + 1) + '.';
      el.appendChild(n);
    }
    const b = document.createElement('span');
    b.className = 'mv' + (i === historyIndex - 1 ? ' cur' : '');
    b.textContent = h.san;
    b.addEventListener('click', () => gotoIndex(i + 1));
    el.appendChild(b);
  });
}

function renderArrows() {
  const canvas = $('arrowLayer');
  const wrap = canvas.parentElement;
  const size = wrap.clientWidth;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = size * dpr; canvas.height = size * dpr;
  canvas.style.width = size + 'px'; canvas.style.height = size + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  if (!settings.arrows || !lines.length) return;

  const cell = size / 8;
  const colors = ['#7aa2f7', '#bb9af7', '#9ece6a', '#e0af68', '#f7768e'];

  lines.forEach((l, i) => {
    if (!l.sanPv.length) return;
    // resolve first move of the PV back to coordinates from the current state
    const mv = findMove(state, l.pv.split(' ')[0]);
    if (!mv) return;
    drawArrow(ctx, mv.from, mv.to, cell, colors[i % colors.length], i === 0 ? 1 : 0.55);
  });
}

function drawArrow(ctx, from, to, cell, color, alpha) {
  const pt = (rc) => {
    const [r, c] = rc;
    const rr = flipped ? 7 - r : r;
    const cc = flipped ? 7 - c : c;
    return [(cc + 0.5) * cell, (rr + 0.5) * cell];
  };
  const [x1, y1] = pt(from);
  const [x2, y2] = pt(to);
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const head = cell * 0.42;
  const shaftEndX = x2 - ux * head * 0.9;
  const shaftEndY = y2 - uy * head * 0.9;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(3, cell * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();
  // arrow head
  const px = -uy, py = ux;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(shaftEndX + px * head * 0.55, shaftEndY + py * head * 0.55);
  ctx.lineTo(shaftEndX - px * head * 0.55, shaftEndY - py * head * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------- interaction ----------
function onSquare(r, c) {
  const p = state.board[r][c];
  if (selected) {
    const mv = legalForSelected.find((m) => m.to[0] === r && m.to[1] === c);
    if (mv) { makeMove(mv); return; }
  }
  if (p && colorOf(p) === state.turn) {
    selected = [r, c];
    legalForSelected = legalMoves(state).filter((m) => m.from[0] === r && m.from[1] === c);
  } else {
    selected = null;
    legalForSelected = [];
  }
  hintMove = null;
  renderBoard();
}

function makeMove(mv) {
  const san = toSan(state, mv);
  const uci = moveToUci(mv);
  const fenBefore = toFen(state);
  state = applyMove(state, mv);
  history = history.slice(0, historyIndex);
  history.push({ san, uci, fenBefore, fenAfter: toFen(state) });
  historyIndex = history.length;
  afterMove();
}

function afterMove() {
  selected = null;
  legalForSelected = [];
  hintMove = null;
  lastMove = historyIndex > 0 ? historyMove(historyIndex - 1) : null;
  renderAll();
  analyze();
}

function historyMove(i) {
  const h = history[i];
  const st = parseFen(h.fenBefore);
  const mv = findMove(st, h.uci);
  return mv ? { from: mv.from, to: mv.to } : null;
}

function gotoIndex(i) {
  historyIndex = Math.max(0, Math.min(history.length, i));
  state = historyIndex === 0 ? parseFen(START_FEN) : parseFen(history[historyIndex - 1].fenAfter);
  selected = null; legalForSelected = []; hintMove = null;
  lastMove = historyIndex > 0 ? historyMove(historyIndex - 1) : null;
  renderAll();
  analyze();
}

function renderAll() {
  renderBoard();
  renderStatus();
  renderMoves();
  renderEval();
  renderLines();
  renderArrows();
}

// ---------- speech ----------
function speak(text) {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[+#]/g, ''));
    u.rate = 1.1; u.volume = 1; u.pitch = 1;
    window.speechSynthesis.speak(u);
  } catch (e) {}
}

// ---------- controls ----------
$('flipBtn').onclick = () => { flipped = !flipped; renderBoard(); renderArrows(); };
$('hintBtn').onclick = () => {
  if (!lines.length) { analyze(); return; }
  const mv = findMove(state, lines[0].pv.split(' ')[0]);
  hintMove = mv ? { from: mv.from, to: mv.to } : null;
  renderBoard(); renderArrows();
};
$('playBtn').onclick = () => {
  if (!lines.length) return;
  const mv = findMove(state, lines[0].pv.split(' ')[0]);
  if (mv) makeMove(mv);
};
$('undoBtn').onclick = () => gotoIndex(historyIndex - 1);
$('resetBtn').onclick = () => {
  state = parseFen(START_FEN); history = []; historyIndex = 0;
  lastMove = null; lines = []; selected = null; legalForSelected = []; hintMove = null;
  renderAll(); analyze();
};
$('prevBtn').onclick = () => gotoIndex(historyIndex - 1);
$('nextBtn').onclick = () => gotoIndex(historyIndex + 1);

// ---------- settings sheet ----------
function openSheet() { $('sheet').hidden = false; $('sheetBackdrop').hidden = false; }
function closeSheet() { $('sheet').hidden = true; $('sheetBackdrop').hidden = true; }
$('settingsBtn').onclick = openSheet;
$('sheetClose').onclick = closeSheet;
$('sheetBackdrop').onclick = closeSheet;

$('skill').oninput = (e) => {
  settings.skill = +e.target.value;
  $('skillVal').textContent = settings.skill === 20 ? 'Max' : settings.skill;
};
$('movetime').oninput = (e) => { settings.movetime = +e.target.value; $('movetimeVal').textContent = settings.movetime + ' ms'; };
$('linesCount').oninput = (e) => { settings.lines = +e.target.value; $('linesVal').textContent = settings.lines; analyze(); };
$('showArrows').onchange = (e) => { settings.arrows = e.target.checked; renderArrows(); };
$('speakMove').onchange = (e) => { settings.speak = e.target.checked; };

$('loadFen').onclick = () => {
  try {
    state = parseFen($('fenInput').value.trim());
    history = []; historyIndex = 0; lastMove = null; lines = [];
    selected = null; legalForSelected = []; hintMove = null;
    renderAll(); analyze(); closeSheet();
  } catch (err) { alert('Invalid FEN'); }
};

$('loadPgn').onclick = () => {
  const txt = $('pgnBox').value;
  try { loadPgn(txt); closeSheet(); } catch (e) { alert('Could not parse PGN: ' + e.message); }
};

$('copyFen').onclick = async () => {
  const fen = toFen(state);
  try { await navigator.clipboard.writeText(fen); $('copyFen').textContent = 'Copied!'; setTimeout(() => $('copyFen').textContent = 'Copy FEN', 1200); }
  catch (e) { $('fenInput').value = fen; }
};

$('copyPgn').onclick = async () => {
  const pgn = buildPgn();
  try { await navigator.clipboard.writeText(pgn); $('copyPgn').textContent = 'Copied!'; setTimeout(() => $('copyPgn').textContent = 'Copy PGN', 1200); }
  catch (e) { $('pgnBox').value = pgn; }
};

$('selfTest').onclick = () => {
  const out = $('selfTestOut');
  out.classList.add('show');
  const res = runSelfTest();
  out.textContent = res.join('\n');
};

// ---------- PGN ----------
function buildPgn() {
  let s = '';
  history.forEach((h, i) => {
    if (i % 2 === 0) s += (i / 2 + 1) + '. ';
    s += h.san + ' ';
  });
  return s.trim();
}

function stripPgnTags(txt) {
  return txt.replace(/\[[^\]]*\]\s*/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ');
}

function loadPgn(txt) {
  const body = stripPgnTags(txt).replace(/\d+\.(\.\.)?/g, ' ').trim();
  const tokens = body.split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));

  let st = parseFen(START_FEN);
  const newHist = [];
  for (const tok of tokens) {
    const clean = tok.replace(/[!?]+$/, '');
    const candidates = legalMoves(st);
    let found = null;
    for (const m of candidates) {
      if (toSan(st, m) === clean || toSan(st, m).replace(/[+#]/g, '') === clean.replace(/[+#]/g, '')) { found = m; break; }
    }
    if (!found) throw new Error('illegal move: ' + tok);
    const san = toSan(st, found);
    const fenBefore = toFen(st);
    st = applyMove(st, found);
    newHist.push({ san, uci: moveToUci(found), fenBefore, fenAfter: toFen(st) });
  }
  history = newHist; historyIndex = history.length; state = st;
  lastMove = historyIndex > 0 ? historyMove(historyIndex - 1) : null;
  lines = []; selected = null; legalForSelected = []; hintMove = null;
  renderAll(); analyze();
}

// ---------- self test ----------
function runSelfTest() {
  const out = [];
  const perft = (s, d) => {
    if (d === 0) return 1;
    const ms = legalMoves(s);
    if (d === 1) return ms.length;
    let n = 0;
    for (const m of ms) n += perft(applyMove(s, m), d - 1);
    return n;
  };
  const checks = [
    ['perft(2) start = 400', perft(parseFen(START_FEN), 2), 400],
    ['perft(3) start = 8902', perft(parseFen(START_FEN), 3), 8902],
    ['perft(2) kiwipete = 2039', perft(parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 2), 2039],
  ];
  for (const [name, got, want] of checks) out.push((got === want ? 'PASS ' : 'FAIL ') + name + (got === want ? '' : ' (got ' + got + ')'));
  return out;
}

// ---------- init ----------
function init() {
  $('fenInput').value = toFen(state);
  renderAll();
  engine.postMessage({ type: 'init' });
}

window.addEventListener('resize', () => { renderArrows(); });
window.addEventListener('orientationchange', () => setTimeout(renderArrows, 150));

init();
