// Nonogram solver: exact line DP propagation + deterministic backtracking search.
// One program answers all 10 instances of a set in a single run.
// Input:  /input/<id>/puzzle.txt  (or $MAKEFUN_INPUT_DIR)
// Output: /output/<id>/solution.txt (or $MAKEFUN_OUTPUT_DIR)
// Deterministic: no clock, no randomness, no environment reads. Work is budgeted
// by a fixed search-node count, never by wall time, so two runs agree byte for byte.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Count cap for placement counting (keeps the branching heuristic cheap and exact
// enough: anything above the cap is simply "many").
const CAP = 1000000;
// Deterministic work budget: maximum search nodes (propagate calls) per puzzle.
const MAX_NODES_PER_PUZZLE = 200;

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// Scratch buffers for the line DP, reused across calls (single-threaded, and
// solveLine never calls itself, so reuse is safe). Sized for n, m <= 70.
const MAXN = 70;
const MAXW = MAXN + 1;
const _f = new Uint8Array((MAXN + 1) * MAXW);
const _b = new Uint8Array((MAXN + 1) * MAXW);
const _A = new Float64Array((MAXN + 1) * MAXW);
const _B = new Float64Array((MAXN + 1) * MAXW);
const _prefE = new Int32Array(MAXN + 1);

// ---------------------------------------------------------------- line solver
// Solve one line of length n with block clues against the known cells.
// known[p] is UNKNOWN / FILLED / EMPTY.
// Returns null on contradiction, else:
//   { total, fillWays: Float64Array, emptyWays: Float64Array }
// fillWays[p] / emptyWays[p] = capped number of consistent placements with
// cell p filled / empty. A cell is forced when exactly one of them is zero.
function solveLine(clues, known, n) {
  const m = clues.length;
  const W = n + 1;
  // Column 0: only zero blocks fit in zero cells (stale scratch otherwise).
  for (let j = 0; j <= m; j++) { _f[j * W] = j === 0 ? 1 : 0; _A[j * W] = j === 0 ? 1 : 0; }
  for (let i = 0; i < n; i++) _prefE[i + 1] = _prefE[i] + (known[i] === EMPTY ? 1 : 0);
  const blockOk = (s, c) => _prefE[s + c] - _prefE[s] === 0;

  // f[j][i]: first j blocks fit in cells [0, i).
  _f[0] = 1;
  for (let i = 1; i <= n; i++) _f[i] = _f[i - 1] && known[i - 1] !== FILLED ? 1 : 0;
  for (let j = 1; j <= m; j++) {
    const c = clues[j - 1];
    const base = j * W;
    const pbase = (j - 1) * W;
    for (let i = 1; i <= n; i++) {
      let v = 0;
      if (_f[base + i - 1] && known[i - 1] !== FILLED) v = 1;
      else {
        const s = i - c;
        if (s >= 0 && blockOk(s, c)) {
          if (s === 0) { if (j === 1) v = 1; }
          else if (_f[pbase + s - 1] && known[s - 1] !== FILLED) v = 1;
        }
      }
      _f[base + i] = v;
    }
  }
  if (!_f[m * W + n]) return null;

  // b[j][i]: blocks j..m-1 fit in cells [i, n). (b[j][n] is 0 for j < m.)
  for (let j = 0; j < m; j++) { _b[j * W + n] = 0; _B[j * W + n] = 0; }
  _b[m * W + n] = 1;
  for (let i = n - 1; i >= 0; i--) _b[m * W + i] = _b[m * W + i + 1] && known[i] !== FILLED ? 1 : 0;
  for (let j = m - 1; j >= 0; j--) {
    const c = clues[j];
    const base = j * W;
    const nbase = (j + 1) * W;
    for (let i = n - 1; i >= 0; i--) {
      let v = 0;
      if (_b[base + i + 1] && known[i] !== FILLED) v = 1;
      else if (blockOk(i, c)) {
        const e = i + c;
        if (e === n) { if (j === m - 1) v = 1; }
        else if (known[e] !== FILLED && _b[nbase + e + 1]) v = 1;
      }
      _b[base + i] = v;
    }
  }

  // Capped placement counts, same recurrences as f / b.
  const capAdd = (a, v) => { const s = a + v; return s > CAP ? CAP : s; };
  _A[0] = 1;
  for (let i = 1; i <= n; i++) _A[i] = known[i - 1] !== FILLED ? _A[i - 1] : 0;
  for (let j = 1; j <= m; j++) {
    const c = clues[j - 1];
    const base = j * W;
    const pbase = (j - 1) * W;
    for (let i = 1; i <= n; i++) {
      let v = known[i - 1] !== FILLED ? _A[base + i - 1] : 0;
      const s = i - c;
      if (s >= 0 && blockOk(s, c)) {
        if (s === 0) { if (j === 1) v = capAdd(v, 1); }
        else if (known[s - 1] !== FILLED) v = capAdd(v, _A[pbase + s - 1]);
      }
      _A[base + i] = v;
    }
  }
  _B[m * W + n] = 1;
  for (let i = n - 1; i >= 0; i--) _B[m * W + i] = known[i] !== FILLED ? _B[m * W + i + 1] : 0;
  for (let j = m - 1; j >= 0; j--) {
    const c = clues[j];
    const base = j * W;
    const nbase = (j + 1) * W;
    for (let i = n - 1; i >= 0; i--) {
      let v = known[i] !== FILLED ? _B[base + i + 1] : 0;
      if (blockOk(i, c)) {
        const e = i + c;
        if (e === n) { if (j === m - 1) v = capAdd(v, 1); }
        else if (known[e] !== FILLED) v = capAdd(v, _B[nbase + e + 1]);
      }
      _B[base + i] = v;
    }
  }

  const fillWays = new Float64Array(n);
  const emptyWays = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    let ew = 0;
    for (let j = 0; j <= m; j++) {
      const a = _A[j * W + p];
      if (a) ew = capAdd(ew, Math.min(CAP, a * _B[j * W + p + 1]));
    }
    emptyWays[p] = ew;
    let fw = 0;
    for (let j = 0; j < m; j++) {
      const c = clues[j];
      const sMin = Math.max(0, p - c + 1);
      const sMax = Math.min(p, n - c);
      const pbase = j * W;
      const nbase = (j + 1) * W;
      for (let s = sMin; s <= sMax; s++) {
        if (!blockOk(s, c)) continue;
        const pre = s === 0 ? (j === 0 ? 1 : 0) : (known[s - 1] !== FILLED ? _A[pbase + s - 1] : 0);
        if (!pre) continue;
        const e = s + c;
        const post = e === n ? (j === m - 1 ? 1 : 0) : (known[e] !== FILLED ? _B[nbase + e + 1] : 0);
        if (!post) continue;
        fw = capAdd(fw, Math.min(CAP, pre * post));
      }
    }
    fillWays[p] = fw;
  }
  return { total: _A[m * W + n], fillWays, emptyWays };
}

// ------------------------------------------------------------------- puzzle
function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => {
    const t = (l ?? '').trim();
    if (t === '' || t === '0') return [];
    return t.split(/\s+/).map(Number);
  };
  const rows = [];
  const cols = [];
  for (let y = 0; y < height; y++) rows.push(clue(lines[1 + y]));
  for (let x = 0; x < width; x++) cols.push(clue(lines[1 + height + x]));
  return { width, height, rows, cols };
}

const LINE_MAX = 8192;
// Maximum candidate cells tested in one probing pass.
const PROBE_LIMIT = 64;

// Enumerate every placement of a line's clues consistent with its known
// cells (each placement a Uint8Array of FILLED/EMPTY), up to `cap` of them.
// Returns fewer than the true count when the cap is hit.
function enumPlacements(clues, known, n, cap) {
  const out = [];
  const cur = new Uint8Array(n);
  const m = clues.length;
  const remMin = new Int32Array(m + 1);
  for (let j = m - 1; j >= 0; j--) remMin[j] = remMin[j + 1] + clues[j] + 1;
  const rec = (j, pos) => {
    if (out.length >= cap) return;
    if (j === m) {
      for (let p = pos; p < n; p++) {
        if (known[p] === FILLED) return;
        cur[p] = EMPTY;
      }
      out.push(cur.slice());
      return;
    }
    const c = clues[j];
    const last = n - remMin[j] + 1;
    for (let s = pos; s <= last; s++) {
      let ok = true;
      for (let p = pos; p < s; p++) if (known[p] === FILLED) { ok = false; break; }
      if (!ok) break;
      for (let p = s; p < s + c; p++) if (known[p] === EMPTY) { ok = false; break; }
      if (!ok) continue;
      if (s + c < n && known[s + c] === FILLED) continue;
      for (let p = pos; p < s; p++) cur[p] = EMPTY;
      for (let p = s; p < s + c; p++) cur[p] = FILLED;
      if (s + c < n) cur[s + c] = EMPTY; // mandatory separator after the block
      rec(j + 1, s + c + 1);
      if (out.length >= cap) return;
    }
  };
  rec(0, 0);
  return out;
};

class Puzzle {
  constructor(p) {
    this.W = p.width;
    this.H = p.height;
    this.rowClues = p.rows;
    this.colClues = p.cols;
    this.rows = Array.from({ length: this.H }, () => new Uint8Array(this.W));
    this.cols = Array.from({ length: this.W }, () => new Uint8Array(this.H));
    this.rowRes = new Array(this.H).fill(undefined);
    this.colRes = new Array(this.W).fill(undefined);
    this.nodes = 0;
  }
  clone() {
    const q = new Puzzle({ width: this.W, height: this.H, rows: this.rowClues, cols: this.colClues });
    q.rows = this.rows.map((r) => r.slice());
    q.cols = this.cols.map((c) => c.slice());
    q.rowRes = this.rowRes.slice();
    q.colRes = this.colRes.slice();
    q.nodes = this.nodes;
    return q;
  }
  setCell(x, y, v) {
    this.rows[y][x] = v;
    this.cols[x][y] = v;
    this.rowRes[y] = undefined;
    this.colRes[x] = undefined;
  }
  isSolved() {
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) if (this.rows[y][x] === UNKNOWN) return false;
    return true;
  }
  // Propagate forced cells until fixpoint. seedRows/seedCols are the lines to
  // queue initially (null = every line); a single changed cell seeds its row
  // and column, a whole assigned line seeds itself plus every perpendicular
  // line. Returns false on contradiction.
  propagate(seedRows, seedCols) {
    this.nodes++;
    const rowQ = [];
    const colQ = [];
    const rowIn = new Uint8Array(this.H);
    const colIn = new Uint8Array(this.W);
    const pushRow = (y) => { if (!rowIn[y]) { rowQ.push(y); rowIn[y] = 1; } };
    const pushCol = (x) => { if (!colIn[x]) { colQ.push(x); colIn[x] = 1; } };
    if (seedRows === null) { for (let y = 0; y < this.H; y++) pushRow(y); } else for (const y of seedRows) pushRow(y);
    if (seedCols === null) { for (let x = 0; x < this.W; x++) pushCol(x); } else for (const x of seedCols) pushCol(x);
    while (rowQ.length || colQ.length) {
      while (rowQ.length) {
        const y = rowQ.pop();
        rowIn[y] = 0;
        const r = solveLine(this.rowClues[y], this.rows[y], this.W);
        if (!r) return false;
        this.rowRes[y] = r;
        for (let x = 0; x < this.W; x++) {
          if (this.rows[y][x] !== UNKNOWN) continue;
          const fw = r.fillWays[x];
          const ew = r.emptyWays[x];
          if (fw === 0 && ew === 0) return false;
          if (fw === 0 || ew === 0) {
            this.setCell(x, y, fw === 0 ? EMPTY : FILLED);
            pushCol(x);
            pushRow(y);
          }
        }
      }
      while (colQ.length) {
        const x = colQ.pop();
        colIn[x] = 0;
        const r = solveLine(this.colClues[x], this.cols[x], this.H);
        if (!r) return false;
        this.colRes[x] = r;
        for (let y = 0; y < this.H; y++) {
          if (this.cols[x][y] !== UNKNOWN) continue;
          const fw = r.fillWays[y];
          const ew = r.emptyWays[y];
          if (fw === 0 && ew === 0) return false;
          if (fw === 0 || ew === 0) {
            this.setCell(x, y, fw === 0 ? EMPTY : FILLED);
            pushRow(y);
            pushCol(x);
          }
        }
      }
    }
    return true;
  }
  // Pick the branching cell from the cached line results (all current after
  // propagate): the line with the fewest consistent placements, and inside it
  // the unknown cell whose two values are most evenly balanced.
  pickBranch() {
    let best = null;
    const consider = (isRow, idx, res, n) => {
      if (!res || res.total <= 1) return;
      for (let p = 0; p < n; p++) {
        const known = isRow ? this.rows[idx][p] : this.cols[idx][p];
        if (known !== UNKNOWN) continue;
        const fw = res.fillWays[p];
        const ew = res.emptyWays[p];
        if (fw === 0 || ew === 0) continue;
        const score = Math.min(fw, ew);
        if (!best || res.total < best.total || (res.total === best.total && score > best.score)) {
          best = {
            total: res.total, score,
            x: isRow ? p : idx, y: isRow ? idx : p,
            val: fw >= ew ? FILLED : EMPTY,
          };
        }
      }
    };
    for (let y = 0; y < this.H; y++) consider(true, y, this.rowRes[y], this.W);
    for (let x = 0; x < this.W; x++) consider(false, x, this.colRes[x], this.H);
    return best;
  }
  search() {
    if (!this.propagate(null, null)) return false;
    // Probe at the root only: per-node probing costs more than it saves.
    for (let round = 0; round < 200; round++) {
      if (this.isSolved()) return true;
      if (this.nodes > MAX_NODES_PER_PUZZLE) return false;
      const pr = this.probe();
      if (pr === false) return false;
      if (pr === null) break;
    }
    return this.searchRest();
  }
  // Probing (single-cell lookahead): for unknown cells of the most
  // constrained line, test both values with propagation. A value that
  // contradicts forces the other; both contradicting is a contradiction.
  // Returns false on contradiction, true when a cell was forced,
  // null when probing found nothing.
  probe() {
    let line = null;
    for (let y = 0; y < this.H; y++) {
      const r = this.rowRes[y];
      if (r && r.total > 1 && (!line || r.total < line.total)) line = { isRow: true, idx: y, total: r.total };
    }
    for (let x = 0; x < this.W; x++) {
      const r = this.colRes[x];
      if (r && r.total > 1 && (!line || r.total < line.total)) line = { isRow: false, idx: x, total: r.total };
    }
    if (!line) return null;
    const n = line.isRow ? this.W : this.H;
    const forced = [];
    let tested = 0;
    for (let p = 0; p < n && tested < PROBE_LIMIT; p++) {
      if (this.nodes > MAX_NODES_PER_PUZZLE) return null;
      const x = line.isRow ? p : line.idx;
      const y = line.isRow ? line.idx : p;
      if (this.rows[y][x] !== UNKNOWN) continue;
      tested++;
      const q1 = this.clone();
      q1.setCell(x, y, FILLED);
      const okF = q1.propagate([y], [x]);
      this.nodes = q1.nodes;
      const q2 = this.clone();
      q2.setCell(x, y, EMPTY);
      const okE = q2.propagate([y], [x]);
      this.nodes = q2.nodes;
      if (!okF && !okE) return false;
      if (!okF) forced.push([x, y, EMPTY]);
      else if (!okE) forced.push([x, y, FILLED]);
    }
    if (!forced.length) return null;
    for (const [x, y, v] of forced) this.setCell(x, y, v);
    const sRows = [...new Set(forced.map((f) => f[1]))];
    const sCols = [...new Set(forced.map((f) => f[0]))];
    if (!this.propagate(sRows, sCols)) return false;
    return true;
  }
  // Recursion after the initial propagate: branch on a whole line when one
  // has few placements, else on a single cell.
  searchRest() {
    if (this.isSolved()) return true;
    if (this.nodes > MAX_NODES_PER_PUZZLE) return false;
    // Line branching: the line with the fewest placements (>1), if enumerable.
    let lb = null;
    for (let y = 0; y < this.H; y++) {
      const r = this.rowRes[y];
      if (r && r.total > 1 && r.total <= LINE_MAX && (!lb || r.total < lb.total)) lb = { isRow: true, idx: y, total: r.total };
    }
    for (let x = 0; x < this.W; x++) {
      const r = this.colRes[x];
      if (r && r.total > 1 && r.total <= LINE_MAX && (!lb || r.total < lb.total)) lb = { isRow: false, idx: x, total: r.total };
    }
    if (lb) {
      const clues = lb.isRow ? this.rowClues[lb.idx] : this.colClues[lb.idx];
      const known = lb.isRow ? this.rows[lb.idx] : this.cols[lb.idx];
      const n = lb.isRow ? this.W : this.H;
      const placements = enumPlacements(clues, known, n, LINE_MAX);
      for (const pl of placements) {
        if (this.nodes > MAX_NODES_PER_PUZZLE) return false;
        const q = this.clone();
        if (lb.isRow) { for (let x = 0; x < n; x++) q.setCell(x, lb.idx, pl[x]); }
        else { for (let y = 0; y < n; y++) q.setCell(lb.idx, y, pl[y]); }
        const allCols = Array.from({ length: this.W }, (_, i) => i);
        const allRows = Array.from({ length: this.H }, (_, i) => i);
        const ok = lb.isRow ? q.propagate([lb.idx], allCols) : q.propagate(allRows, [lb.idx]);
        if (ok && q.searchRest()) {
          this.rows = q.rows; this.cols = q.cols;
          this.rowRes = q.rowRes; this.colRes = q.colRes;
          this.nodes = q.nodes;
          return true;
        }
        this.nodes = q.nodes;
      }
      return false;
    }
    const b = this.pickBranch();
    if (!b) return false;
    for (const v of [b.val, b.val === FILLED ? EMPTY : FILLED]) {
      if (this.nodes > MAX_NODES_PER_PUZZLE) return false;
      const q = this.clone();
      q.setCell(b.x, b.y, v);
      if (q.propagate([b.y], [b.x]) && q.searchRest()) {
        this.rows = q.rows;
        this.cols = q.cols;
        this.rowRes = q.rowRes;
        this.colRes = q.colRes;
        this.nodes = q.nodes;
        return true;
      }
      this.nodes = q.nodes;
    }
    return false;
  }
  toText() {
    const out = [];
    for (let y = 0; y < this.H; y++) {
      let s = '';
      for (let x = 0; x < this.W; x++) s += this.rows[y][x] === FILLED ? '#' : '.';
      out.push(s);
    }
    return out.join('\n') + '\n';
  }
}

// ---------------------------------------------------------------------- main
for (const id of readdirSync(I).sort()) {
  const p = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const puz = new Puzzle(p);
  puz.search(); // on failure the partial grid is still written in valid format
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), puz.toText());
}
