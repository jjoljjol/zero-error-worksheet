// Mental-math worksheet generator: problems and answers are created together, then re-checked
// with the inverse operation. Carry / borrow control for addition and subtraction.
import { createRng, normalizeSeed } from './rng-core.js';

export const OPS = Object.freeze(['add', 'sub', 'mul', 'div']);
export const OP_SYMBOL = Object.freeze({ add: '+', sub: '−', mul: '×', div: '÷' });

/** Grade presets (defaults when ops/digits/carry are not given). */
export const GRADE_PRESETS = Object.freeze({
  1: { ops: ['add', 'sub'], digits: 1, carry: 'any' },
  2: { ops: ['add', 'sub'], digits: 2, carry: 'any' },
  3: { ops: ['add', 'sub', 'mul'], digits: 1, carry: 'any' },
  4: { ops: ['add', 'sub', 'mul', 'div'], digits: 2, carry: 'any' },
});

export const MIN_COUNT = 4;
export const MAX_COUNT = 24;
export const MIN_DIGITS = 1;
export const MAX_DIGITS = 3;

export function digitsRange(digits) {
  if (digits <= 1) return [1, 9];
  const lo = 10 ** (digits - 1);
  return [lo, lo * 10 - 1];
}

/** True when adding a + b produces at least one carry. */
export function hasCarryAdd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  let carry = 0;
  while (x > 0 || y > 0) {
    const s = (x % 10) + (y % 10) + carry;
    if (s >= 10) return true;
    carry = 0;
    x = Math.floor(x / 10);
    y = Math.floor(y / 10);
  }
  return false;
}

/** True when subtracting a - b (a >= b) needs at least one borrow. */
export function hasBorrowSub(a, b) {
  if (a < b) return false;
  let x = a;
  let y = b;
  let borrow = 0;
  while (x > 0 || y > 0) {
    const da = x % 10;
    const db = y % 10;
    if (da - borrow < db) return true;
    borrow = 0;
    x = Math.floor(x / 10);
    y = Math.floor(y / 10);
  }
  return false;
}

function normalizeOps(ops, fallback) {
  const list = Array.isArray(ops) ? ops : String(ops || '').split(',');
  const clean = [];
  for (const op of list) {
    const o = String(op).trim().toLowerCase();
    if (OPS.includes(o) && !clean.includes(o)) clean.push(o);
  }
  if (clean.length) return clean;
  return fallback.slice();
}

function clampInt(value, lo, hi, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

export function normalizeOptions({ grade = 2, ops, digits, carry, count } = {}) {
  const g = [1, 2, 3, 4].includes(Number(grade)) ? Number(grade) : 2;
  const preset = GRADE_PRESETS[g];
  const cleanOps = normalizeOps(ops, preset.ops);
  const d = clampInt(digits == null ? preset.digits : digits, MIN_DIGITS, MAX_DIGITS, preset.digits);
  const c = ['any', 'with', 'without'].includes(carry) ? carry : preset.carry;
  const n = clampInt(count == null ? 12 : count, MIN_COUNT, MAX_COUNT, 12);
  return { grade: g, ops: cleanOps, digits: d, carry: c, count: n };
}

function carryOk(op, a, b, carry) {
  if (carry === 'any' || (op !== 'add' && op !== 'sub')) return true;
  const flag = op === 'add' ? hasCarryAdd(a, b) : hasBorrowSub(a, b);
  return carry === 'with' ? flag : !flag;
}

function pickProblem(op, digits, carry, rng) {
  const [lo, hi] = digitsRange(digits);
  if (op === 'add') {
    return { a: rng.range(lo, hi), b: rng.range(lo, hi) };
  }
  if (op === 'sub') {
    // With borrow + 1 digit, a two-digit minuend (10..18) minus a 1-digit subtrahend is needed,
    // because a non-negative 1-digit minus 1-digit never borrows.
    if (carry === 'with' && digits === 1) {
      return { a: rng.range(10, 18), b: rng.range(2, 9) };
    }
    let a = rng.range(lo, hi);
    let b = rng.range(lo, hi);
    if (a < b) [a, b] = [b, a];
    return { a, b };
  }
  if (op === 'mul') {
    const a = digits === 1 ? rng.range(2, 9) : rng.range(lo, hi);
    const b = rng.range(2, 9);
    return { a, b };
  }
  // div: build from the exact answer so the division has no remainder.
  const b = rng.range(2, 9);
  const q = digits === 1 ? rng.range(2, 9) : rng.range(lo, hi);
  return { a: b * q, b };
}

function answerFor(op, a, b) {
  if (op === 'add') return a + b;
  if (op === 'sub') return a - b;
  if (op === 'mul') return a * b;
  return a / b;
}

function makeProblem(op, a, b, carry) {
  if (op === 'sub' && a < b) [a, b] = [b, a];
  if (op === 'sub' && a === b) return null;
  const answer = answerFor(op, a, b);
  if (!Number.isInteger(answer) || answer < 0) return null;
  if (op === 'div' && (b === 0 || a % b !== 0)) return null;
  if (!carryOk(op, a, b, carry)) return null;
  return { op, a, b, answer };
}

export function generateMath({ seed, grade = 2, ops, digits, carry, count } = {}) {
  const safeSeed = normalizeSeed(seed);
  const opts = normalizeOptions({ grade, ops, digits, carry, count });
  const rng = createRng(`${safeSeed}:math:${opts.grade}:${opts.ops.join('+')}:${opts.digits}:${opts.carry}:${opts.count}`);
  const problems = [];
  const seen = new Set();
  const MAX_TRIES = 600;
  let opCursor = rng.int(opts.ops.length);
  for (let i = 0; i < opts.count; i += 1) {
    const op = opts.ops[opCursor % opts.ops.length];
    opCursor += 1;
    let problem = null;
    for (let t = 0; t < MAX_TRIES; t += 1) {
      const { a, b } = pickProblem(op, opts.digits, opts.carry, rng);
      const candidate = makeProblem(op, a, b, opts.carry);
      if (!candidate) continue;
      const k = `${candidate.op}:${candidate.a}:${candidate.b}`;
      if (seen.has(k) && t < MAX_TRIES - 1) continue;
      problem = candidate;
      seen.add(k);
      break;
    }
    if (!problem) throw new Error(`math-generate-failed:${op}:${opts.digits}:${opts.carry}`);
    problems.push(problem);
  }
  const math = {
    kind: 'math',
    seed: safeSeed,
    grade: opts.grade,
    ops: opts.ops,
    digits: opts.digits,
    carry: opts.carry,
    count: opts.count,
    problems,
  };
  math.verify = verifyMath(math);
  if (!math.verify.ok) throw new Error(`math-verify-failed: ${math.verify.errors.join('; ')}`);
  return math;
}

export function verifyMath(ws) {
  const errors = [];
  if (!ws || ws.kind !== 'math') return { ok: false, errors: ['not-a-math'] };
  const carry = ['any', 'with', 'without'].includes(ws.carry) ? ws.carry : 'any';
  if (!Array.isArray(ws.problems)) return { ok: false, errors: ['missing-problems'] };
  if (ws.problems.length === 0) errors.push('empty-problems');
  if (Number.isInteger(ws.count) && ws.problems.length !== ws.count) errors.push(`count-mismatch:${ws.problems.length}!=${ws.count}`);
  if (Array.isArray(ws.ops) && ws.ops.length) {
    for (const op of ws.ops) if (!OPS.includes(op)) errors.push(`bad-op-list:${op}`);
  }
  ws.problems.forEach((p, i) => {
    const tag = `p${i + 1}`;
    if (!p || !OPS.includes(p.op)) { errors.push(`${tag}:bad-op`); return; }
    const { op, a, b, answer } = p;
    if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(answer)) { errors.push(`${tag}:non-integer`); return; }
    if (a < 0 || b < 0 || answer < 0) errors.push(`${tag}:negative`);
    if (Array.isArray(ws.ops) && ws.ops.length && !ws.ops.includes(op)) errors.push(`${tag}:op-not-allowed`);
    let expected = null;
    if (op === 'add') {
      expected = a + b;
      if (expected !== answer) errors.push(`${tag}:wrong-answer`);
      if (answer - b !== a) errors.push(`${tag}:inverse-failed`);
    } else if (op === 'sub') {
      if (a < b) errors.push(`${tag}:negative-result`);
      expected = a - b;
      if (expected !== answer) errors.push(`${tag}:wrong-answer`);
      if (answer + b !== a) errors.push(`${tag}:inverse-failed`);
    } else if (op === 'mul') {
      expected = a * b;
      if (expected !== answer) errors.push(`${tag}:wrong-answer`);
      if (a !== 0 && answer / a !== b) errors.push(`${tag}:inverse-failed`);
    } else if (op === 'div') {
      if (b === 0) { errors.push(`${tag}:divide-by-zero`); return; }
      if (a % b !== 0) errors.push(`${tag}:not-exact`);
      expected = a / b;
      if (expected !== answer) errors.push(`${tag}:wrong-answer`);
      if (answer * b !== a) errors.push(`${tag}:inverse-failed`);
    }
    if ((op === 'add' || op === 'sub') && carry !== 'any') {
      const flag = op === 'add' ? hasCarryAdd(a, b) : hasBorrowSub(a, b);
      if (carry === 'with' && !flag) errors.push(`${tag}:carry-required`);
      if (carry === 'without' && flag) errors.push(`${tag}:carry-forbidden`);
    }
  });
  return { ok: errors.length === 0, errors };
}
