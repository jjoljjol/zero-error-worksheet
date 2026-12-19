// Word search generator with built-in verification: every placed word is checked cell by cell.
import { createRng, normalizeSeed, toChars, charLength, isHangul } from './rng-core.js';

export const WS_DIFFICULTY = Object.freeze({
  easy: { size: 10, wordCount: 5, dirs: [[0, 1], [1, 0]] },
  medium: { size: 12, wordCount: 7, dirs: [[0, 1], [1, 0], [1, 1], [1, -1]] },
  hard: { size: 15, wordCount: 9, dirs: [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]] },
});

const HANGUL_FILL = toChars('가나다라마바사아자차카타파하고노도로모보소오조초코토포호구누두루무부수우주추쿠투푸후기니디리미비시이지치키티피히');
const LATIN_FILL = toChars('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
const MAX_CUSTOM = 12;
const MAX_WORDS = 13;
const ATTEMPTS = 150;
const UNIT_DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Keep only letters/numbers, upper-case Latin, 2..maxLength chars. Accepts an array or a free-text string. */
export function sanitizeWords(input, maxLength = 15) {
  const raw = Array.isArray(input) ? input.join(',') : String(input == null ? '' : input);
  const out = [];
  const seen = new Set();
  for (const part of raw.split(/[,\n;]+/)) {
    const cleaned = part.replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
    if (charLength(cleaned) < 2 || charLength(cleaned) > maxLength) continue;
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= MAX_CUSTOM) break;
  }
  return out;
}

/** Child's name -> bonus hidden word (letters only). Returns '' when it cannot be hidden. */
export function sanitizeName(name, maxLength = 15) {
  const cleaned = String(name == null ? '' : name).replace(/[^\p{L}]/gu, '').toUpperCase();
  if (charLength(cleaned) < 2 || charLength(cleaned) > maxLength) return '';
  return cleaned;
}

function buildWordList({ size, wordCount, themeWords, customWords, bonusWord }) {
  const list = [];
  const seen = new Set();
  const add = (word, bonus = false) => {
    const w = String(word || '').replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
    const len = charLength(w);
    if (len < 2 || len > size || seen.has(w)) return false;
    seen.add(w);
    list.push({ word: w, bonus });
    return true;
  };
  const tooLong = [];
  for (const w of sanitizeWords(customWords, 15)) {
    if (charLength(w) > size) tooLong.push(w);
    else add(w);
  }
  const target = Math.max(wordCount, list.length);
  for (const w of Array.isArray(themeWords) ? themeWords : []) {
    if (list.length >= target) break;
    add(w);
  }
  if (list.length > MAX_WORDS) list.length = MAX_WORDS;
  if (bonusWord) {
    const b = sanitizeName(bonusWord, size);
    if (b && !seen.has(b)) {
      seen.add(b);
      list.push({ word: b, bonus: true });
    }
  }
  return { list, tooLong };
}

function tryPlace(grid, size, word, dir) {
  const chars = toChars(word);
  const len = chars.length;
  const options = [];
  let bestOverlap = -1;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const er = r + dir[0] * (len - 1);
      const ec = c + dir[1] * (len - 1);
      if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
      let ok = true;
      let overlap = 0;
      for (let i = 0; i < len; i += 1) {
        const cell = grid[r + dir[0] * i][c + dir[1] * i];
        if (cell) {
          if (cell !== chars[i]) { ok = false; break; }
          overlap += 1;
        }
      }
      if (!ok) continue;
      if (overlap > bestOverlap) { bestOverlap = overlap; options.length = 0; }
      if (overlap === bestOverlap) options.push({ r, c, overlap });
    }
  }
  if (!options.length) return null;
  return { start: options, cells: null, dir };
}

function placeWord(grid, size, word, dir, rng) {
  const probe = tryPlace(grid, size, word, dir);
  if (!probe) return null;
  const chosen = probe.start[rng.int(probe.start.length)];
  const chars = toChars(word);
  const cells = [];
  for (let i = 0; i < chars.length; i += 1) {
    const r = chosen.r + dir[0] * i;
    const c = chosen.c + dir[1] * i;
    grid[r][c] = chars[i];
    cells.push({ r, c });
  }
  return cells;
}

/** Every occurrence of a word in the final grid, in all 8 directions (forward, reverse, diagonal). */
export function findWordOccurrences(rows, size, word) {
  const chars = toChars(word);
  const len = chars.length;
  const found = [];
  if (!Array.isArray(rows) || len < 2) return found;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      for (const [dr, dc] of UNIT_DIRS) {
        const er = r + dr * (len - 1);
        const ec = c + dc * (len - 1);
        if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
        let ok = true;
        for (let i = 0; i < len; i += 1) {
          if (!rows[r + dr * i] || rows[r + dr * i][c + dc * i] !== chars[i]) { ok = false; break; }
        }
        if (ok) found.push({ r, c, dr, dc });
      }
    }
  }
  return found;
}

/** True when at least one placed word runs backwards (right-to-left, bottom-to-top or diagonally up). */
export function hasReversedWords(ws) {
  for (const entry of (ws && ws.words) || []) {
    const a = entry.cells && entry.cells[0];
    const b = entry.cells && entry.cells[1];
    if (!a || !b) continue;
    if (b.r - a.r < 0 || b.c - a.c < 0) return true;
  }
  return false;
}

function buildOnce(list, size, dirs, rng) {
  const grid = Array.from({ length: size }, () => Array(size).fill(''));
  // Longer words first (ties keep deterministic rng shuffle).
  const ordered = list.map((w, idx) => ({ ...w, idx, len: charLength(w.word) }))
    .sort((a, b) => b.len - a.len || a.idx - b.idx)
    .map((w, i) => ({ w, key: rng.int(100000) + i }));
  ordered.sort((a, b) => b.w.len - a.w.len || a.key - b.key);
  const placed = [];
  for (const { w } of ordered) {
    let done = null;
    let usedDir = null;
    for (const dir of rng.shuffle(dirs)) {
      done = placeWord(grid, size, w.word, dir, rng);
      if (done) { usedDir = dir; break; }
    }
    if (!done) return null;
    placed.push({ word: w.word, bonus: Boolean(w.bonus), cells: done, dir: usedDir.map((n) => n) });
  }
  // Fill empty cells with a deterministic alphabet matching the script of the words.
  const anyHangul = placed.some((p) => toChars(p.word).some(isHangul));
  const pool = anyHangul ? HANGUL_FILL : LATIN_FILL;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!grid[r][c]) grid[r][c] = rng.pick(pool);
    }
  }
  return { grid, placed: placed.map(({ word, bonus, cells }) => ({ word, bonus, cells })) };
}

export function generateWordSearch({
  seed, difficulty = 'easy', themeWords = [], customWords = '', name = '', themeId = '', locale = 'en',
} = {}) {
  const cfg = WS_DIFFICULTY[difficulty] || WS_DIFFICULTY.easy;
  const safeSeed = normalizeSeed(seed);
  const diff = WS_DIFFICULTY[difficulty] ? difficulty : 'easy';
  const rng = createRng(`${safeSeed}:wordsearch:${diff}:${locale}`);
  const shuffledTheme = rng.shuffle(Array.isArray(themeWords) ? themeWords : []);
  const { list, tooLong } = buildWordList({
    size: cfg.size, wordCount: cfg.wordCount, themeWords: shuffledTheme, customWords, bonusWord: sanitizeName(name, cfg.size),
  });
  const requested = list.length;
  let best = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const trial = buildOnce(list, cfg.size, cfg.dirs, rng);
    if (!trial) continue;
    const unique = trial.placed.every((p) => findWordOccurrences(trial.grid, cfg.size, p.word).length === 1);
    if (unique) { best = trial; break; }
  }
  if (best) {
    return finish({
      seed: safeSeed, difficulty: diff, size: cfg.size, grid: best.grid, placed: best.placed, dropped: tooLong.slice(),
      requested, themeId, locale,
    });
  }
  {
    // Deterministic fallback: place as many words as fit in order, report the rest as dropped.
    // A word that appears more than once in the final grid is removed from that round and reported.
    const grid = Array.from({ length: cfg.size }, () => Array(cfg.size).fill(''));
    const candidates = [];
    const lost = [];
    for (const w of list) {
      let done = null;
      for (const dir of rng.shuffle(cfg.dirs)) {
        done = placeWord(grid, cfg.size, w.word, dir, rng);
        if (done) break;
      }
      if (done) candidates.push({ word: w.word, bonus: Boolean(w.bonus), cells: done });
      else lost.push(w.word);
    }
    const anyHangul = candidates.some((p) => toChars(p.word).some(isHangul));
    const pool = anyHangul ? HANGUL_FILL : LATIN_FILL;
    for (let r = 0; r < cfg.size; r += 1) {
      for (let c = 0; c < cfg.size; c += 1) if (!grid[r][c]) grid[r][c] = rng.pick(pool);
    }
    const kept = [];
    const duplicateLost = [];
    for (const p of candidates) {
      if (findWordOccurrences(grid, cfg.size, p.word).length === 1) kept.push(p);
      else duplicateLost.push(p.word);
    }
    return finish({
      seed: safeSeed, difficulty: diff, size: cfg.size, grid, placed: kept,
      dropped: tooLong.concat(lost, duplicateLost), requested, themeId, locale,
    });
  }
}

function finish({ seed, difficulty, size, grid, placed, dropped, requested, themeId, locale }) {
  const ws = {
    kind: 'wordsearch',
    seed,
    difficulty,
    locale,
    themeId,
    size,
    rows: grid,
    words: placed.map(({ word, bonus, cells }) => ({ word, bonus: Boolean(bonus), cells: cells.map(({ r, c }) => ({ r, c })) })),
    dropped,
    requested,
  };
  ws.verify = verifyWordSearch(ws);
  if (!ws.verify.ok) throw new Error(`wordsearch-verify-failed: ${ws.verify.errors.join('; ')}`);
  return ws;
}

export function verifyWordSearch(ws) {
  const errors = [];
  if (!ws || ws.kind !== 'wordsearch') return { ok: false, errors: ['not-a-wordsearch'] };
  const size = ws.size;
  if (!Number.isInteger(size) || size < 4) errors.push('bad-size');
  let gridReady = Array.isArray(ws.rows) && ws.rows.length === size;
  if (!Array.isArray(ws.rows) || ws.rows.length !== size) errors.push('bad-rows');
  else {
    for (let r = 0; r < size; r += 1) {
      const row = ws.rows[r];
      if (!Array.isArray(row) || row.length !== size) { errors.push(`bad-row-${r}`); gridReady = false; continue; }
      for (let c = 0; c < size; c += 1) {
        if (typeof row[c] !== 'string' || charLength(row[c]) !== 1) { errors.push(`bad-cell-${r}-${c}`); gridReady = false; }
      }
    }
  }
  if (!Array.isArray(ws.words)) errors.push('bad-words');
  else {
    const seenWords = new Set();
    for (const entry of ws.words) {
      const word = entry.word || '';
      const chars = toChars(word);
      const cells = entry.cells;
      if (seenWords.has(word)) errors.push(`duplicate-word:${word}`);
      else seenWords.add(word);
      if (chars.length < 2 || chars.length > size) { errors.push(`bad-word-length:${word}`); continue; }
      if (!Array.isArray(cells) || cells.length !== chars.length) { errors.push(`bad-cells:${word}`); continue; }
      const first = cells[0];
      const second = cells[1];
      if (!first || !second) { errors.push(`short-cells:${word}`); continue; }
      const dr = second.r - first.r;
      const dc = second.c - first.c;
      if (!UNIT_DIRS.some(([ur, uc]) => ur === dr && uc === dc)) { errors.push(`bad-direction:${word}`); continue; }
      for (let i = 0; i < chars.length; i += 1) {
        const cell = cells[i];
        const r = first.r + dr * i;
        const c = first.c + dc * i;
        if (!cell || cell.r !== r || cell.c !== c) { errors.push(`not-contiguous:${word}`); break; }
        if (r < 0 || r >= size || c < 0 || c >= size) { errors.push(`out-of-bounds:${word}`); break; }
        if (!ws.rows[r] || ws.rows[r][c] !== chars[i]) { errors.push(`letter-mismatch:${word}@${r},${c}`); break; }
      }
      if (gridReady) {
        const count = findWordOccurrences(ws.rows, size, word).length;
        if (count !== 1) errors.push(`occurrence-count:${word}:${count}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/** All cells of the placed words (deduplicated), used to highlight the answer key. */
export function solutionCells(ws) {
  const seen = new Set();
  const out = [];
  for (const w of ws.words || []) {
    for (const { r, c } of w.cells) {
      const k = `${r},${c}`;
      if (!seen.has(k)) { seen.add(k); out.push({ r, c }); }
    }
  }
  return out;
}
