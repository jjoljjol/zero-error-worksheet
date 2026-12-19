// One entry point for all three worksheets. Every generator verifies itself before returning.
import { normalizeSeed } from './rng-core.js';
import { generateWordSearch, verifyWordSearch, sanitizeWords, sanitizeName, WS_DIFFICULTY, solutionCells, hasReversedWords, findWordOccurrences } from './wordsearch-core.js';
import { generateMaze, verifyMaze, MAZE_DIFFICULTY } from './maze-core.js';
import { generateMath, verifyMath, normalizeOptions, GRADE_PRESETS, OPS, OP_SYMBOL, digitsRange, hasCarryAdd, hasBorrowSub, MIN_COUNT, MAX_COUNT, MIN_DIGITS, MAX_DIGITS } from './math-core.js';

export const KINDS = Object.freeze(['wordsearch', 'maze', 'math']);

export const DEFAULTS = Object.freeze({
  kind: 'wordsearch',
  seed: '2026',
  name: '',
  difficulty: 'easy',
  theme: 'dinosaurs',
  customWords: '',
  braid: false,
  grade: 2,
  ops: ['add', 'sub'],
  digits: 2,
  carry: 'any',
  count: 12,
  fontSize: 'normal',
  lowInk: false,
  answers: true,
});

export function normalizeKind(kind) {
  const k = String(kind || '').trim().toLowerCase();
  if (k === 'words' || k === 'wordsearch' || k === 'word-search') return 'wordsearch';
  if (k === 'maze' || k === 'mazes') return 'maze';
  if (k === 'math' || k === 'arithmetic') return 'math';
  throw new Error(`unknown-kind:${kind}`);
}

export function generateWorksheet(config = {}) {
  const kind = normalizeKind(config.kind || DEFAULTS.kind);
  const seed = normalizeSeed(config.seed);
  let ws;
  if (kind === 'wordsearch') {
    ws = generateWordSearch({
      seed,
      difficulty: config.difficulty || DEFAULTS.difficulty,
      themeWords: config.themeWords || [],
      customWords: config.customWords || '',
      name: config.name || '',
      themeId: config.themeId || config.theme || '',
      locale: config.locale || 'en',
    });
  } else if (kind === 'maze') {
    ws = generateMaze({ seed, difficulty: config.difficulty || DEFAULTS.difficulty, braid: Boolean(config.braid) });
  } else {
    ws = generateMath({
      seed,
      grade: config.grade,
      ops: config.ops,
      digits: config.digits,
      carry: config.carry,
      count: config.count,
    });
  }
  const check = verifyWorksheet(ws);
  if (!check.ok) throw new Error(`${kind}-verify-failed: ${check.errors.join('; ')}`);
  ws.verified = true;
  return ws;
}

export function verifyWorksheet(ws) {
  if (!ws || !KINDS.includes(ws.kind)) return { ok: false, errors: ['unknown-kind'] };
  if (ws.kind === 'wordsearch') return verifyWordSearch(ws);
  if (ws.kind === 'maze') return verifyMaze(ws);
  return verifyMath(ws);
}

export {
  sanitizeWords, sanitizeName, solutionCells, WS_DIFFICULTY, MAZE_DIFFICULTY, hasReversedWords, findWordOccurrences,
  normalizeOptions, GRADE_PRESETS, OPS, OP_SYMBOL, digitsRange, hasCarryAdd, hasBorrowSub,
  MIN_COUNT, MAX_COUNT, MIN_DIGITS, MAX_DIGITS,
};
