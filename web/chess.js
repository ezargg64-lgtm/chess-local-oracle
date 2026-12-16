// Minimal chess rules: board state, legal move generation, FEN, SAN. No dependencies.

const FILES = 'abcdefgh';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function isWhite(p) { return p && p === p.toUpperCase(); }
function isBlack(p) { return p && p === p.toLowerCase(); }
function colorOf(p) { return !p ? null : (isWhite(p) ? 'w' : 'b'); }

function parseFen(fen) {
  const parts = fen.trim().split(/\s+/);
  const board = [];
  const rows = parts[0].split('/');
  for (let r = 0; r < 8; r++) {
    const row = [];
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) { for (let i = 0; i < +ch; i++) row.push(null); }
      else row.push(ch);
    }
    board.push(row);
  }
  return {
    board,
    turn: parts[1] || 'w',
    castling: parts[2] || '-',
    ep: parts[3] || '-',
    halfmove: +(parts[4] || 0),
    fullmove: +(parts[5] || 1),
  };
}

// board[r][c], r=0 is rank 8
function toFen(state) {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let s = '', empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) empty++;
      else { if (empty) { s += empty; empty = 0; } s += p; }
    }
    if (empty) s += empty;
    rows.push(s);
  }
  return `${rows.join('/')} ${state.turn} ${state.castling} ${state.ep} ${state.halfmove} ${state.fullmove}`;
}

function cloneState(st) {
  return {
    board: st.board.map(r => r.slice()),
    turn: st.turn,
    castling: st.castling,
    ep: st.ep,
    halfmove: st.halfmove,
    fullmove: st.fullmove,
  };
}

function squareName(r, c) { return FILES[c] + (8 - r); }

function inBoard(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }

const KNIGHT = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const BISHOP = [[-1,-1],[-1,1],[1,-1],[1,1]];
const ROOK = [[-1,0],[1,0],[0,-1],[0,1]];
const KING = [...BISHOP, ...ROOK];

function pseudoMoves(state, r, c, skipCastle) {
  const p = state.board[r][c];
  if (!p) return [];
  const me = colorOf(p);
  const moves = [];
  const type = p.toLowerCase();

  const push = (tr, tc, extra) => {
    if (!inBoard(tr, tc)) return false;
    const t = state.board[tr][tc];
    if (t && colorOf(t) === me) return false;
    moves.push({ from: [r, c], to: [tr, tc], ...(extra || {}) });
    return !t;
  };

  if (type === 'p') {
    const dir = me === 'w' ? -1 : 1;
    const startRank = me === 'w' ? 6 : 1;
    const promoRank = me === 'w' ? 0 : 7;
    const one = r + dir;
    if (inBoard(one, c) && !state.board[one][c]) {
      if (one === promoRank) for (const q of ['q','r','b','n']) moves.push({ from: [r,c], to: [one,c], promo: q });
      else {
        moves.push({ from: [r,c], to: [one,c] });
        if (r === startRank && !state.board[r + 2*dir][c]) moves.push({ from:[r,c], to:[r+2*dir,c], double: true });
      }
    }
    for (const dc of [-1, 1]) {
      const tr = r + dir, tc = c + dc;
      if (!inBoard(tr, tc)) continue;
      const t = state.board[tr][tc];
      if (t && colorOf(t) !== me) {
        if (tr === promoRank) for (const q of ['q','r','b','n']) moves.push({ from:[r,c], to:[tr,tc], promo:q, capture:true });
        else moves.push({ from:[r,c], to:[tr,tc], capture:true });
      } else if (!t && state.ep !== '-' && squareName(tr, tc) === state.ep) {
        moves.push({ from:[r,c], to:[tr,tc], ep:true, capture:true });
      }
    }
    return moves;
  }

  if (type === 'n') { for (const [dr,dc] of KNIGHT) push(r+dr, c+dc); return moves; }
  if (type === 'k') {
    for (const [dr,dc] of KING) push(r+dr, c+dc);
    const homeRow = me === 'w' ? 7 : 0;
    if (!skipCastle && r === homeRow && c === 4 && !inCheck(state, me)) {
      const rights = state.castling;
      const enemy = me === 'w' ? 'b' : 'w';
      if (rights.includes(me === 'w' ? 'K' : 'k') && !state.board[homeRow][5] && !state.board[homeRow][6]
          && !attacked(state, homeRow, 5, enemy) && !attacked(state, homeRow, 6, enemy)) moves.push({ from:[r,c], to:[homeRow,6], castle:'k' });
      if (rights.includes(me === 'w' ? 'Q' : 'q') && !state.board[homeRow][1] && !state.board[homeRow][2] && !state.board[homeRow][3]
          && !attacked(state, homeRow, 3, enemy) && !attacked(state, homeRow, 2, enemy)) moves.push({ from:[r,c], to:[homeRow,2], castle:'q' });
    }
    return moves;
  }

  const dirs = type === 'b' ? BISHOP : type === 'r' ? ROOK : KING;
  for (const [dr,dc] of dirs) {
    let tr = r + dr, tc = c + dc;
    while (inBoard(tr, tc)) {
      const t = state.board[tr][tc];
      if (t && colorOf(t) === me) break;
      moves.push({ from:[r,c], to:[tr,tc], capture: !!t });
      if (t) break;
      tr += dr; tc += dc;
    }
  }
  return moves;
}

function findKing(state, color) {
  const k = color === 'w' ? 'K' : 'k';
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (state.board[r][c] === k) return [r, c];
  return null;
}

function attacked(state, r, c, byColor) {
  for (let rr = 0; rr < 8; rr++) for (let cc = 0; cc < 8; cc++) {
    const p = state.board[rr][cc];
    if (!p || colorOf(p) !== byColor) continue;
    for (const m of pseudoMoves(state, rr, cc, true)) {
      if (m.to[0] === r && m.to[1] === c) return true;
    }
  }
  return false;
}

function inCheck(state, color) {
  const k = findKing(state, color);
  if (!k) return false;
  return attacked(state, k[0], k[1], color === 'w' ? 'b' : 'w');
}

function applyMove(state, move) {
  const st = cloneState(state);
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const p = st.board[fr][fc];
  const me = colorOf(p);

  st.board[fr][fc] = null;
  if (move.ep) st.board[fr][tc] = null;
  st.board[tr][tc] = move.promo ? (me === 'w' ? move.promo.toUpperCase() : move.promo) : p;

  if (move.castle === 'k') { st.board[tr][5] = st.board[tr][7]; st.board[tr][7] = null; }
  if (move.castle === 'q') { st.board[tr][3] = st.board[tr][0]; st.board[tr][0] = null; }

  let cast = st.castling;
  const drop = (s) => { cast = cast.replace(s, ''); };
  if (p === 'K') { drop('K'); drop('Q'); }
  if (p === 'k') { drop('k'); drop('q'); }
  if (fr === 7 && fc === 0) drop('Q');
  if (fr === 7 && fc === 7) drop('K');
  if (fr === 0 && fc === 0) drop('q');
  if (fr === 0 && fc === 7) drop('k');
  st.castling = cast || '-';

  st.ep = '-';
  if (p.toLowerCase() === 'p' && Math.abs(tr - fr) === 2) st.ep = squareName((fr + tr) / 2, fc);

  st.halfmove = (p.toLowerCase() === 'p' || move.capture) ? 0 : st.halfmove + 1;
  if (me === 'b') st.fullmove += 1;
  st.turn = me === 'w' ? 'b' : 'w';
  return st;
}

function legalMoves(state) {
  const me = state.turn;
  const out = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = state.board[r][c];
    if (!p || colorOf(p) !== me) continue;
    for (const m of pseudoMoves(state, r, c)) {
      const st = applyMove(state, m);
      if (!inCheck(st, me)) out.push(m);
    }
  }
  return out;
}

function moveToUci(m) {
  return squareName(m.from[0], m.from[1]) + squareName(m.to[0], m.to[1]) + (m.promo || '');
}

function findMove(state, uci) {
  const all = legalMoves(state);
  let best = null;
  for (const m of all) {
    if (moveToUci(m) === uci) { best = m; break; }
    if (!best && moveToUci(m).slice(0,4) === uci.slice(0,4)) best = m;
  }
  return best;
}

// SAN needs disambiguation, so compute it against the legal move list.
function toSan(state, move) {
  const p = state.board[move.from[0]][move.from[1]];
  const type = p.toLowerCase();
  const target = squareName(move.to[0], move.to[1]);
  const next = applyMove(state, move);
  const check = inCheck(next, next.turn);
  const mate = check && legalMoves(next).length === 0;

  if (move.castle === 'k') return check ? (mate ? 'O-O#' : 'O-O+') : 'O-O';
  if (move.castle === 'q') return check ? (mate ? 'O-O-O#' : 'O-O-O+') : 'O-O-O';

  let s = '';
  if (type !== 'p') {
    s += p.toUpperCase();
    const self = moveToUci(move);
    const others = legalMoves(state).filter(m => {
      if (moveToUci(m) === self) return false;
      const q = state.board[m.from[0]][m.from[1]];
      return q && q.toLowerCase() === type && m.to[0] === move.to[0] && m.to[1] === move.to[1];
    });
    if (others.length) {
      const sameFile = others.some(m => m.from[1] === move.from[1]);
      const sameRank = others.some(m => m.from[0] === move.from[0]);
      if (!sameFile) s += FILES[move.from[1]];
      else if (!sameRank) s += (8 - move.from[0]);
      else s += FILES[move.from[1]] + (8 - move.from[0]);
    }
    if (move.capture) s += 'x';
    s += target;
  } else {
    if (move.capture) s += FILES[move.from[1]] + 'x';
    s += target;
    if (move.promo) s += '=' + move.promo.toUpperCase();
  }
  if (check) s += mate ? '#' : '+';
  return s;
}

function gameStatus(state) {
  const moves = legalMoves(state);
  if (moves.length === 0) return inCheck(state, state.turn) ? 'checkmate' : 'stalemate';
  return inCheck(state, state.turn) ? 'check' : 'ok';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseFen, toFen, START_FEN, legalMoves, applyMove, findMove, moveToUci, toSan, gameStatus, squareName, inCheck, cloneState, colorOf };
}
