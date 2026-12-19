import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  KINDS, DEFAULTS, normalizeKind, generateWorksheet, verifyWorksheet,
  sanitizeWords, sanitizeName, hasCarryAdd, hasBorrowSub, normalizeOptions, GRADE_PRESETS,
  MIN_COUNT, MAX_COUNT, WS_DIFFICULTY, MAZE_DIFFICULTY, findWordOccurrences, hasReversedWords,
} from './worksheet-core.js';

const root = dirname(fileURLToPath(import.meta.url));
const SEEDS = Array.from({ length: 100 }, (_, i) => String(i + 1));
const themes = JSON.parse(readFileSync(join(root, 'data/themes.json'), 'utf8')).themes;
const themeById = (id) => themes.find((th) => th.id === id);
const DIFFS = ['easy', 'medium', 'hard'];
const ALL_DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Independent occurrence counter: every 8-direction match in the final grid.
function countOccurrences(rows, size, word) {
  const chars = Array.from(word);
  let count = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      for (const [dr, dc] of ALL_DIRS) {
        const er = r + dr * (chars.length - 1);
        const ec = c + dc * (chars.length - 1);
        if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
        let ok = true;
        for (let i = 0; i < chars.length; i += 1) {
          if (rows[r + dr * i][c + dc * i] !== chars[i]) { ok = false; break; }
        }
        if (ok) count += 1;
      }
    }
  }
  return count;
}

function configFor(kind, seed, index) {
  const difficulty = DIFFS[index % 3];
  if (kind === 'wordsearch') {
    const lang = index % 2 === 0 ? 'en' : 'ko';
    const theme = themes[index % themes.length];
    return {
      kind, seed, difficulty, locale: lang, themeId: theme.id, themeWords: theme.words[lang],
      customWords: '', name: index % 5 === 0 ? (lang === 'ko' ? '민수' : 'Minsu') : '',
    };
  }
  if (kind === 'maze') return { kind, seed, difficulty, braid: index % 4 === 0 };
  const presets = [1, 2, 3, 4];
  return {
    kind, seed, difficulty, grade: presets[index % 4], count: [4, 8, 12, 16, 20, 24][index % 6],
    carry: ['any', 'with', 'without'][index % 3],
  };
}

for (const kind of KINDS) {
  test(`${kind}: seeds 1..100 generate and verify with 0 errors`, () => {
    for (let i = 0; i < SEEDS.length; i += 1) {
      const config = configFor(kind, SEEDS[i], i);
      const ws = generateWorksheet(config);
      assert.equal(ws.kind, kind);
      assert.equal(ws.seed, SEEDS[i]);
      assert.equal(ws.verified, true);
      const check = verifyWorksheet(ws);
      assert.deepEqual(check, { ok: true, errors: [] }, `${kind} seed ${SEEDS[i]}: ${check.errors.join(', ')}`);
    }
  });

  test(`${kind}: same config gives the same worksheet (deterministic)`, () => {
    for (const seed of ['1', '42', 'abc', '2026']) {
      const config = configFor(kind, seed, 1);
      const a = generateWorksheet(config);
      const b = generateWorksheet({ ...config });
      assert.deepEqual(a, b);
    }
  });
}

test('wordsearch: difficulty sizes and direction limits are respected', () => {
  for (const difficulty of DIFFS) {
    const spec = WS_DIFFICULTY[difficulty];
    const allowed = new Set(spec.dirs.map(([dr, dc]) => `${dr},${dc}`));
    for (const seed of ['1', '2', '3', '4', '5', '77']) {
      const theme = themeById('dinosaurs');
      const ws = generateWorksheet({
        kind: 'wordsearch', seed, difficulty, themeWords: theme.words.en, locale: 'en',
      });
      assert.equal(ws.size, spec.size);
      assert.equal(ws.rows.length, spec.size);
      assert.ok(ws.rows.every((row) => row.length === spec.size));
      assert.ok(ws.words.length > 0);
      for (const w of ws.words) {
        const dr = w.cells[1].r - w.cells[0].r;
        const dc = w.cells[1].c - w.cells[0].c;
        assert.ok(allowed.has(`${dr},${dc}`), `${difficulty} must not use direction ${dr},${dc}`);
      }
    }
  }
  // hard includes reversed directions over a sample of seeds
  let reversed = 0;
  for (let i = 1; i <= 20; i += 1) {
    const ws = generateWorksheet({
      kind: 'wordsearch', seed: String(i), difficulty: 'hard', themeWords: themeById('space').words.en, locale: 'en',
    });
    for (const w of ws.words) {
      const dr = w.cells[1].r - w.cells[0].r;
      const dc = w.cells[1].c - w.cells[0].c;
      if (dr < 0 || dc < 0) reversed += 1;
    }
  }
  assert.ok(reversed > 0, 'hard word search should use reversed directions');
});

test('wordsearch: custom words and Korean text work, name becomes a bonus hidden word', () => {
  const ws = generateWorksheet({
    kind: 'wordsearch', seed: '7', difficulty: 'medium', locale: 'ko',
    customWords: '지우, 축구, 로봇, SOCCER', name: '지우', themeWords: themeById('food').words.ko, themeId: 'food',
  });
  const words = ws.words.map((w) => w.word);
  assert.ok(words.includes('축구') && words.includes('로봇') && words.includes('SOCCER'));
  assert.equal(words.filter((w) => w === '지우').length, 1, 'name word must not be duplicated');
  const first = ws.words.find((w) => w.word === '축구');
  assert.equal(first.bonus, false);
  const ws2 = generateWorksheet({
    kind: 'wordsearch', seed: '8', difficulty: 'easy', locale: 'ko', customWords: '축구', name: '민수', themeWords: [],
  });
  const bonus = ws2.words.find((w) => w.bonus);
  assert.ok(bonus, 'name should be added as a bonus word');
  assert.equal(bonus.word, '민수');
  assert.equal(ws2.words.length, 2);
  for (let i = 0; i < ws2.words.length; i += 1) {
    const w = ws2.words[i];
    assert.equal(w.cells.map((c) => ws2.rows[c.r][c.c]).join(''), w.word);
  }
});

test('wordsearch: words that do not fit are reported in dropped, not hidden', () => {
  const ws = generateWorksheet({
    kind: 'wordsearch', seed: '3', difficulty: 'easy', locale: 'en',
    customWords: 'ABCDEFGHIJK, CAT', themeWords: [],
  });
  assert.ok(ws.dropped.includes('ABCDEFGHIJK'), '11-letter word must be dropped in a 10x10 grid');
  assert.ok(ws.words.some((w) => w.word === 'CAT'));
  assert.equal(verifyWorksheet(ws).ok, true);
});

test('wordsearch: 100 rounds — every placed word appears exactly once in the final grid', () => {
  for (let i = 0; i < 100; i += 1) {
    const difficulty = DIFFS[i % 3];
    const lang = i % 2 === 0 ? 'en' : 'ko';
    const theme = themes[i % themes.length];
    const custom = i % 7 === 0 ? (lang === 'ko' ? '별똥별' : 'ROCKET') : '';
    const config = {
      kind: 'wordsearch', seed: String(i + 1), difficulty, locale: lang, themeId: theme.id,
      themeWords: theme.words[lang], customWords: custom, name: i % 5 === 0 ? (lang === 'ko' ? '지우' : 'Jiu') : '',
    };
    const ws = generateWorksheet(config);
    assert.equal(ws.verify.ok, true, `round ${i + 1}: ${ws.verify.errors.join(', ')}`);
    for (const entry of ws.words) {
      const independent = countOccurrences(ws.rows, ws.size, entry.word);
      const exported = findWordOccurrences(ws.rows, ws.size, entry.word).length;
      assert.equal(independent, 1, `round ${i + 1} word ${entry.word} appears ${independent} times`);
      assert.equal(exported, 1, `round ${i + 1} word ${entry.word} exported count ${exported}`);
      const cells = entry.cells;
      assert.equal(cells.map((c) => ws.rows[c.r][c.c]).join(''), entry.word);
    }
    // Dropped words are reported and never silently listed as findable.
    for (const word of ws.dropped) assert.equal(ws.words.some((w) => w.word === word), false);
  }
});

test('wordsearch: duplicate occurrence fails verification; impossible duplicate is dropped and reported', () => {
  const manual = {
    kind: 'wordsearch', size: 4,
    rows: [['C', 'A', 'T', 'X'], ['C', 'A', 'T', 'Y'], ['A', 'B', 'C', 'D'], ['E', 'F', 'G', 'H']],
    words: [{ word: 'CAT', bonus: false, cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }] }],
  };
  const res = verifyWorksheet(manual);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e === 'occurrence-count:CAT:2'), res.errors.join(', '));

  // A palindrome always matches in two directions, so the fallback removes it from the round.
  const ws = generateWorksheet({
    kind: 'wordsearch', seed: '1', difficulty: 'easy', locale: 'en', customWords: 'AA, CAT', themeWords: [],
  });
  assert.equal(ws.words.some((w) => w.word === 'AA'), false);
  assert.ok(ws.dropped.includes('AA'), 'excluded word must be visible in dropped');
  assert.ok(ws.words.some((w) => w.word === 'CAT'));
  assert.equal(ws.verify.ok, true);
});

test('wordsearch: reversed word flag matches directions and only appears when needed', () => {
  let reversedRounds = 0;
  for (let i = 1; i <= 30; i += 1) {
    const ws = generateWorksheet({
      kind: 'wordsearch', seed: String(i), difficulty: 'hard', themeWords: themeById('space').words.en, locale: 'en',
    });
    const expected = ws.words.some((w) => {
      const a = w.cells[0];
      const b = w.cells[1];
      return (b.r - a.r < 0) || (b.c - a.c < 0);
    });
    assert.equal(hasReversedWords(ws), expected, `seed ${i}`);
    if (expected) reversedRounds += 1;
  }
  assert.ok(reversedRounds > 0, 'hard should include reversed words in some rounds');
  for (let i = 1; i <= 10; i += 1) {
    const easy = generateWorksheet({
      kind: 'wordsearch', seed: String(i), difficulty: 'easy', themeWords: themeById('space').words.en, locale: 'en',
    });
    assert.equal(hasReversedWords(easy), false, 'easy uses only right/down words');
  }
});

test('wordsearch: tampering with the grid or a word fails verification', () => {
  const ws = generateWorksheet({
    kind: 'wordsearch', seed: '11', difficulty: 'medium', themeWords: themeById('ocean').words.en, locale: 'en',
  });
  assert.equal(verifyWorksheet(ws).ok, true);
  const bad = JSON.parse(JSON.stringify(ws));
  const w = bad.words[0];
  const cell = w.cells[0];
  bad.rows[cell.r][cell.c] = bad.rows[cell.r][cell.c] === 'Z' ? 'A' : 'Z';
  const res = verifyWorksheet(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.startsWith('letter-mismatch')));
  const bad2 = JSON.parse(JSON.stringify(ws));
  bad2.words.pop();
  bad2.rows[0][0] = '';
  assert.equal(verifyWorksheet(bad2).ok, false);
});

test('maze: sizes, perfect property and unique path per difficulty', () => {
  for (const difficulty of DIFFS) {
    const spec = MAZE_DIFFICULTY[difficulty];
    for (const seed of ['1', '2', '3', '42', '99']) {
      const m = generateWorksheet({ kind: 'maze', seed, difficulty });
      assert.equal(m.rows, spec.rows);
      assert.equal(m.cols, spec.cols);
      assert.equal(m.perfect, true);
      assert.equal(m.braid, false);
      assert.deepEqual(m.path[0], { r: 0, c: 0 });
      assert.deepEqual(m.path[m.path.length - 1], { r: spec.rows - 1, c: spec.cols - 1 });
      let edges = 0;
      for (let r = 0; r < m.rows; r += 1) {
        for (let c = 0; c < m.cols; c += 1) {
          if (c < m.cols - 1 && m.cells[r][c].e) edges += 1;
          if (r < m.rows - 1 && m.cells[r][c].s) edges += 1;
        }
      }
      assert.equal(edges, spec.rows * spec.cols - 1, 'perfect maze is a spanning tree');
    }
  }
});

test('maze: braid adds loops (not perfect) but stays solvable and verifies', () => {
  let loops = 0;
  for (let i = 1; i <= 20; i += 1) {
    const m = generateWorksheet({ kind: 'maze', seed: String(i), difficulty: 'medium', braid: true });
    assert.equal(m.perfect, false);
    assert.equal(verifyWorksheet(m).ok, true);
    let edges = 0;
    for (let r = 0; r < m.rows; r += 1) {
      for (let c = 0; c < m.cols; c += 1) {
        if (c < m.cols - 1 && m.cells[r][c].e) edges += 1;
        if (r < m.rows - 1 && m.cells[r][c].s) edges += 1;
      }
    }
    if (edges > m.rows * m.cols - 1) loops += 1;
  }
  assert.ok(loops > 0, 'braid should create at least some loops');
});

test('maze: breaking a wall or the path fails verification', () => {
  const m = generateWorksheet({ kind: 'maze', seed: '5', difficulty: 'easy' });
  const bad = JSON.parse(JSON.stringify(m));
  bad.cells[0][0].e = !bad.cells[0][0].e;
  let res = verifyWorksheet(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.startsWith('asym')));
  const badPath = JSON.parse(JSON.stringify(m));
  badPath.path = badPath.path.slice(0, -1);
  res = verifyWorksheet(badPath);
  assert.equal(res.ok, false);
  const badStart = JSON.parse(JSON.stringify(m));
  badStart.cells[0][0].n = false;
  const resStart = verifyWorksheet(badStart);
  assert.equal(resStart.ok, false);
  assert.ok(resStart.errors.includes('no-entrance') || resStart.errors.some((e) => e.startsWith('asym')));
});

test('math: carry and borrow flags are computed correctly', () => {
  assert.equal(hasCarryAdd(27, 35), true);
  assert.equal(hasCarryAdd(21, 34), false);
  assert.equal(hasCarryAdd(9, 1), true);
  assert.equal(hasCarryAdd(4, 5), false);
  assert.equal(hasBorrowSub(42, 17), true);
  assert.equal(hasBorrowSub(42, 31), false);
  assert.equal(hasBorrowSub(12, 7), true);
  assert.equal(hasBorrowSub(18, 9), true);
});

test('math: addition/subtraction carry control holds for all generated problems', () => {
  for (const carry of ['with', 'without']) {
    for (const digits of [1, 2, 3]) {
      for (const op of ['add', 'sub']) {
        for (const seed of ['1', '2', '3', '4', '5', '6', '7', '8']) {
          const ws = generateWorksheet({
            kind: 'math', seed, grade: 2, ops: [op], digits, carry, count: 24,
          });
          assert.equal(ws.problems.length, 24);
          assert.equal(verifyWorksheet(ws).ok, true);
          for (const p of ws.problems) {
            assert.equal(p.op, op);
            const flag = op === 'add' ? hasCarryAdd(p.a, p.b) : hasBorrowSub(p.a, p.b);
            assert.equal(flag, carry === 'with', `${op} digits=${digits} carry=${carry}: ${p.a},${p.b}`);
            if (op === 'sub') {
              assert.ok(p.a >= p.b && p.answer === p.a - p.b);
              if (carry === 'with' && digits === 1) assert.ok(p.a >= 10 && p.a <= 18 && p.b >= 2 && p.b <= 9);
            } else if (digits === 1) {
              assert.ok(p.a >= 1 && p.a <= 9 && p.b >= 1 && p.b <= 9);
            }
          }
        }
      }
    }
  }
});

test('math: grade presets, ops mix, limits and inverse verification', () => {
  assert.deepEqual(GRADE_PRESETS[1].ops, ['add', 'sub']);
  assert.deepEqual(GRADE_PRESETS[3].ops, ['add', 'sub', 'mul']);
  assert.deepEqual(GRADE_PRESETS[4].ops, ['add', 'sub', 'mul', 'div']);
  assert.equal(MAX_COUNT, 24);
  const ws = generateWorksheet({ kind: 'math', seed: '31', grade: 4, ops: ['add', 'sub', 'mul', 'div'], digits: 2, carry: 'any', count: 24 });
  const ops = new Set(ws.problems.map((p) => p.op));
  assert.deepEqual(ops, new Set(['add', 'sub', 'mul', 'div']));
  for (const p of ws.problems) {
    if (p.op === 'add') assert.equal(p.answer - p.b, p.a);
    if (p.op === 'sub') { assert.equal(p.answer + p.b, p.a); assert.ok(p.answer >= 0); }
    if (p.op === 'mul') assert.equal(p.answer / p.a, p.b);
    if (p.op === 'div') { assert.equal(p.answer * p.b, p.a); assert.equal(p.a % p.b, 0); }
    assert.ok(Number.isInteger(p.answer));
  }
  // only addition -> division problems are never generated even if requested mix changes
  const addOnly = generateWorksheet({ kind: 'math', seed: '5', grade: 1, ops: ['add'], digits: 1, carry: 'with', count: 6 });
  assert.ok(addOnly.problems.every((p) => p.op === 'add' && hasCarryAdd(p.a, p.b)));
  // clamp limits
  const clamped = normalizeOptions({ grade: 9, ops: ['nope'], digits: 99, carry: 'x', count: 999 });
  assert.equal(clamped.grade, 2);
  assert.deepEqual(clamped.ops, GRADE_PRESETS[2].ops);
  assert.equal(clamped.digits, 3);
  assert.equal(clamped.carry, GRADE_PRESETS[2].carry);
  assert.equal(clamped.count, MAX_COUNT);
  assert.equal(normalizeOptions({ count: 0 }).count, MIN_COUNT);
  // empty ops falls back to the preset
  const fallback = generateWorksheet({ kind: 'math', seed: '9', grade: 3, ops: [], count: 4 });
  assert.deepEqual(fallback.ops, GRADE_PRESETS[3].ops);
  assert.equal(verifyWorksheet(fallback).ok, true);
});

test('math: tampered answers and carry violations fail verification', () => {
  const ws = generateWorksheet({ kind: 'math', seed: '17', grade: 2, ops: ['add', 'sub'], digits: 2, carry: 'any', count: 10 });
  assert.equal(verifyWorksheet(ws).ok, true);
  const bad = JSON.parse(JSON.stringify(ws));
  bad.problems[0].answer += 1;
  const res = verifyWorksheet(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('wrong-answer') || e.includes('inverse-failed')));
  const badCarry = JSON.parse(JSON.stringify(ws));
  badCarry.carry = 'with';
  const list = JSON.parse(JSON.stringify(ws));
  list.carry = 'with';
  list.problems = [{ op: 'add', a: 21, b: 34, answer: 55 }];
  list.count = 1;
  const res2 = verifyWorksheet(list);
  assert.equal(res2.ok, false);
  assert.ok(res2.errors.some((e) => e === 'p1:carry-required'));
  // div by zero / non-exact division
  const badDiv = { kind: 'math', seed: '1', ops: ['div'], digits: 1, carry: 'any', count: 1, problems: [{ op: 'div', a: 10, b: 3, answer: 3 }] };
  const res3 = verifyWorksheet(badDiv);
  assert.equal(res3.ok, false);
  // missing problems
  assert.equal(verifyWorksheet({ kind: 'math', problems: [] }).ok, false);
});

test('dispatch: kinds, aliases, unknown kind, verify rejects non-worksheet', () => {
  assert.deepEqual(KINDS, ['wordsearch', 'maze', 'math']);
  assert.equal(normalizeKind('words'), 'wordsearch');
  assert.equal(normalizeKind('MAZE'), 'maze');
  assert.equal(normalizeKind('arithmetic'), 'math');
  assert.throws(() => normalizeKind('coloring'), /unknown-kind/);
  assert.throws(() => generateWorksheet({ kind: 'coloring' }), /unknown-kind/);
  assert.equal(verifyWorksheet(null).ok, false);
  assert.equal(verifyWorksheet({ kind: 'nope' }).ok, false);
  const fallbackKind = generateWorksheet({ kind: '', seed: '1', themeWords: themeById('animals').words.en, locale: 'en' });
  assert.equal(fallbackKind.kind, 'wordsearch');
  assert.equal(DEFAULTS.kind, 'wordsearch');
});

test('sanitizers: words, names and Hangul handling', () => {
  assert.deepEqual(sanitizeWords(' cat, DOG; cat\n 1123, a! '), ['CAT', 'DOG', '1123']);
  assert.deepEqual(sanitizeWords(['민수', '민수', '축구']), ['민수', '축구']);
  assert.equal(sanitizeWords('x'.repeat(40)).length, 0);
  assert.equal(sanitizeWords(Array.from({ length: 20 }, (_, i) => `word${String.fromCharCode(97 + i)}`).join(',')).length, 12);
  assert.equal(sanitizeName('Min-su 2'), 'MINSU');
  assert.equal(sanitizeName('지우'), '지우');
  assert.equal(sanitizeName('a'), '');
  assert.equal(sanitizeName('x'.repeat(16)), '');
});
