// Maze generator: DFS backtracking (perfect maze) with optional braid, BFS path verification.
import { createRng, normalizeSeed } from './rng-core.js';

export const MAZE_DIFFICULTY = Object.freeze({
  easy: { rows: 8, cols: 8 },
  medium: { rows: 12, cols: 12 },
  hard: { rows: 16, cols: 16 },
});

const DIRS = [
  { dr: -1, dc: 0, wall: 'n', opp: 's' },
  { dr: 1, dc: 0, wall: 's', opp: 'n' },
  { dr: 0, dc: 1, wall: 'e', opp: 'w' },
  { dr: 0, dc: -1, wall: 'w', opp: 'e' },
];

function passageCount(cell) {
  return (cell.n ? 1 : 0) + (cell.e ? 1 : 0) + (cell.s ? 1 : 0) + (cell.w ? 1 : 0);
}

function bfsPath(cells, rows, cols, start, exit) {
  const key = (r, c) => r * cols + c;
  const prev = new Map();
  const q = [start];
  const seen = new Set([key(start.r, start.c)]);
  const head = { i: 0 };
  while (head.i < q.length) {
    const cur = q[head.i];
    head.i += 1;
    if (cur.r === exit.r && cur.c === exit.c) break;
    const cell = cells[cur.r][cur.c];
    const nexts = [];
    if (cell.n && cur.r > 0) nexts.push({ r: cur.r - 1, c: cur.c });
    if (cell.s && cur.r < rows - 1) nexts.push({ r: cur.r + 1, c: cur.c });
    if (cell.e && cur.c < cols - 1) nexts.push({ r: cur.r, c: cur.c + 1 });
    if (cell.w && cur.c > 0) nexts.push({ r: cur.r, c: cur.c - 1 });
    for (const nx of nexts) {
      const k = key(nx.r, nx.c);
      if (seen.has(k)) continue;
      seen.add(k);
      prev.set(k, cur);
      q.push(nx);
    }
  }
  const exitKey = key(exit.r, exit.c);
  if (!seen.has(exitKey)) return null;
  const path = [];
  let cur = exit;
  const guard = rows * cols + 2;
  for (let i = 0; i < guard; i += 1) {
    path.push({ r: cur.r, c: cur.c });
    if (cur.r === start.r && cur.c === start.c) break;
    cur = prev.get(key(cur.r, cur.c));
    if (!cur) return null;
  }
  path.reverse();
  return { path, visitedCount: seen.size };
}

export function generateMaze({ seed, difficulty = 'easy', braid = false } = {}) {
  const diff = MAZE_DIFFICULTY[difficulty] ? difficulty : 'easy';
  const { rows, cols } = MAZE_DIFFICULTY[diff];
  const safeSeed = normalizeSeed(seed);
  const rng = createRng(`${safeSeed}:maze:${diff}:${braid ? 'braid' : 'perfect'}`);
  const cells = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ n: false, e: false, s: false, w: false })));
  const visited = Array.from({ length: rows }, () => Array(cols).fill(false));

  // Iterative randomized DFS -> spanning tree (every cell reachable, exactly cells-1 passages).
  visited[0][0] = true;
  const stack = [{ r: 0, c: 0 }];
  let visitedCount = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS.filter(({ dr, dc }) => {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      return nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc];
    });
    if (!options.length) { stack.pop(); continue; }
    const { dr, dc, wall, opp } = rng.pick(options);
    const nr = cur.r + dr;
    const nc = cur.c + dc;
    cells[cur.r][cur.c][wall] = true;
    cells[nr][nc][opp] = true;
    visited[nr][nc] = true;
    visitedCount += 1;
    stack.push({ r: nr, c: nc });
  }

  if (braid) {
    // Braid: connect dead ends to a random neighbor (adds loops, fewer dead ends). Never removes passages.
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (passageCount(cells[r][c]) !== 1) continue;
        const candidates = DIRS.filter(({ dr, dc, wall }) => {
          const nr = r + dr;
          const nc = c + dc;
          return nr >= 0 && nr < rows && nc >= 0 && nc < cols && !cells[r][c][wall];
        });
        if (!candidates.length) continue;
        const { dr, dc, wall, opp } = rng.pick(candidates);
        cells[r][c][wall] = true;
        cells[r + dr][c + dc][opp] = true;
      }
    }
  }

  // Entrance at top-left (open north wall), exit at bottom-right (open south wall).
  cells[0][0].n = true;
  cells[rows - 1][cols - 1].s = true;

  const start = { r: 0, c: 0 };
  const exit = { r: rows - 1, c: cols - 1 };
  const found = bfsPath(cells, rows, cols, start, exit);
  const maze = {
    kind: 'maze',
    seed: safeSeed,
    difficulty: diff,
    rows,
    cols,
    cells,
    start,
    exit,
    path: found ? found.path : [],
    perfect: !braid,
    braid: Boolean(braid),
  };
  maze.verify = verifyMaze(maze);
  if (!maze.verify.ok) throw new Error(`maze-verify-failed: ${maze.verify.errors.join('; ')}`);
  return maze;
}

export function verifyMaze(maze) {
  const errors = [];
  if (!maze || maze.kind !== 'maze') return { ok: false, errors: ['not-a-maze'] };
  const { rows, cols, cells, start, exit, path } = maze;
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 2 || cols < 2) errors.push('bad-size');
  if (!cells || cells.length !== rows || !cells.every((row) => Array.isArray(row) && row.length === cols)) {
    return { ok: false, errors: errors.concat('bad-cells') };
  }
  if (!start || !exit) return { ok: false, errors: errors.concat('missing-start-exit') };
  // Wall symmetry and bounds.
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cell = cells[r][c];
      if (!cell || typeof cell.n !== 'boolean' || typeof cell.e !== 'boolean' || typeof cell.s !== 'boolean' || typeof cell.w !== 'boolean') {
        errors.push(`bad-cell-${r}-${c}`);
        continue;
      }
      if (c < cols - 1) { if (cell.e !== cells[r][c + 1].w) errors.push(`asym-e-${r}-${c}`); }
      else if (cell.e) errors.push(`open-right-${r}-${c}`);
      if (r < rows - 1) { if (cell.s !== cells[r + 1][c].n) errors.push(`asym-s-${r}-${c}`); }
      else if (cell.s && !(exit.r === rows - 1 && exit.c === c)) errors.push(`open-bottom-${r}-${c}`);
      if (r === 0 && cell.n && !(start.r === 0 && start.c === c)) errors.push(`open-top-${r}-${c}`);
      if (c === 0 && cell.w) errors.push(`open-left-${r}-${c}`);
    }
  }
  if (errors.length) return { ok: false, errors };
  if (!cells[start.r][start.c].n) errors.push('no-entrance');
  if (!cells[exit.r][exit.c].s) errors.push('no-exit');

  // Interior passage count (tree <=> cells-1 edges).
  let edges = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (c < cols - 1 && cells[r][c].e) edges += 1;
      if (r < rows - 1 && cells[r][c].s) edges += 1;
    }
  }
  const cellsTotal = rows * cols;
  if (maze.perfect && edges !== cellsTotal - 1) errors.push(`not-perfect:${edges}`);

  // Reachability from start.
  const key = (r, c) => r * cols + c;
  const seen = new Set([key(start.r, start.c)]);
  const queue = [start];
  for (let i = 0; i < queue.length; i += 1) {
    const cur = queue[i];
    const cell = cells[cur.r][cur.c];
    const nexts = [];
    if (cell.n && cur.r > 0) nexts.push({ r: cur.r - 1, c: cur.c });
    if (cell.s && cur.r < rows - 1) nexts.push({ r: cur.r + 1, c: cur.c });
    if (cell.e && cur.c < cols - 1) nexts.push({ r: cur.r, c: cur.c + 1 });
    if (cell.w && cur.c > 0) nexts.push({ r: cur.r, c: cur.c - 1 });
    for (const nx of nexts) {
      const k = key(nx.r, nx.c);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push(nx);
    }
  }
  if (seen.size !== cellsTotal) errors.push(`unreachable-cells:${cellsTotal - seen.size}`);
  if (!seen.has(key(exit.r, exit.c))) errors.push('exit-unreachable');

  // Solution path must be a contiguous open-passage path from start to exit.
  if (!Array.isArray(path) || path.length < 2) errors.push('missing-path');
  else {
    const first = path[0];
    const last = path[path.length - 1];
    if (!first || first.r !== start.r || first.c !== start.c) errors.push('path-start');
    if (!last || last.r !== exit.r || last.c !== exit.c) errors.push('path-exit');
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1];
      const b = path[i];
      const dr = b.r - a.r;
      const dc = b.c - a.c;
      if (Math.abs(dr) + Math.abs(dc) !== 1) { errors.push(`path-gap-${i}`); break; }
      const open = (dr === -1 && cells[a.r][a.c].n) || (dr === 1 && cells[a.r][a.c].s)
        || (dc === 1 && cells[a.r][a.c].e) || (dc === -1 && cells[a.r][a.c].w);
      if (!open) { errors.push(`path-wall-${i}`); break; }
    }
    // In a perfect maze the path must be the unique simple path, so it equals the BFS path.
    const bfs = bfsPath(cells, rows, cols, start, exit);
    if (!bfs) errors.push('no-bfs-path');
    else if (maze.perfect && bfs.path.length !== path.length) errors.push('path-not-unique');
  }
  return { ok: errors.length === 0, errors };
}
