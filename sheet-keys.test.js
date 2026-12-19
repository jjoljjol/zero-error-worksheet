import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LANGS, TRANSLATIONS, hasKey, t } from './i18n.js';
import { KINDS } from './worksheet-core.js';

const root = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(root, 'app.js'), 'utf8');

test('every sheet header key built in app.js exists in EN and KR (no raw i18n keys on a printed sheet)', () => {
  // Mirrors the dynamic keys app.js passes to t(): `sheet.${ws.kind}Instructions`, `kind.${kind}Hint`, `sheet.${kind}Title`.
  const instructionKey = (kind) => (kind === 'wordsearch' ? 'sheet.wsInstructions' : `sheet.${kind}Instructions`);
  for (const kind of KINDS) {
    const key = instructionKey(kind);
    assert.ok(hasKey('en', key), `missing en key ${key}`);
    assert.ok(hasKey('ko', key), `missing ko key ${key}`);
    for (const lang of ['en', 'ko']) {
      const text = t(lang, key);
      assert.notEqual(text, key, `${lang}:${key} must be translated, not returned as the raw key`);
      assert.equal(/^sheet\./.test(text), false, `${lang}:${key} leaks a raw key`);
    }
    assert.ok(hasKey('en', `kind.${kind}Hint`) && hasKey('ko', `kind.${kind}Hint`), `missing kind.${kind}Hint`);
  }
  // The app must not build the old, non-existent `sheet.wordsearchInstructions` key.
  assert.equal(app.includes('sheet.wordsearchInstructions'), false);
  assert.match(app, /ws\.kind === 'wordsearch' \? 'sheet\.wsInstructions'/);
});

test('reverse-reading hint and left-out-word note are bilingual and rendered in the sheet header', () => {
  for (const key of ['sheet.wsReverseHint', 'sheet.leftOut', 'name.clear']) {
    assert.ok(hasKey('en', key), `missing en key ${key}`);
    assert.ok(hasKey('ko', key), `missing ko key ${key}`);
    assert.notEqual(t('en', key), key);
    assert.notEqual(t('ko', key), key);
  }
  assert.match(t('ko', 'sheet.wsReverseHint'), /뒤에서부터/);
  assert.match(t('en', 'sheet.wsReverseHint'), /backwards/i);
  assert.match(t('ko', 'sheet.leftOut', { words: 'CAT' }), /CAT/);
  assert.match(t('en', 'sheet.leftOut', { words: 'CAT' }), /CAT/);
  assert.match(app, /hasReversedWords\(ws\)/);
  assert.match(app, /t\(lang, 'sheet\.wsReverseHint'\)/);
  assert.match(app, /'sheet-direction'/);
  assert.match(app, /'sheet\.leftOut'/);
  assert.match(app, /'sheet-left-out'/);
  assert.match(app, /ws\.dropped\.join\(', '\)/);
});

// Any i18n key shape such as `sheet.start` or `status.failed`.
const RAW_KEY_SHAPE = /^[a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)+$/;

function usedKeys() {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const keys = new Set();
  for (const attr of ['data-i18n', 'data-i18n-placeholder', 'data-i18n-aria']) {
    for (const m of html.matchAll(new RegExp(`${attr}="([^"]+)"`, 'g'))) keys.add(m[1]);
  }
  for (const m of app.matchAll(/\bt\(\s*[^,()]+,\s*['"]([a-zA-Z0-9_.]+)['"]/g)) keys.add(m[1]);
  // Dynamic keys built with template strings in app.js.
  for (const kind of KINDS) {
    keys.add(`kind.${kind}Hint`);
    keys.add(kind === 'wordsearch' ? 'sheet.wsInstructions' : `sheet.${kind}Instructions`);
  }
  return [...keys].sort();
}

test('every literal and dynamic i18n key used by app.js and index.html exists in KO and EN and never renders as a raw key', () => {
  const keys = usedKeys();
  assert.ok(keys.length > 80, `expected the scan to find keys, got ${keys.length}`);
  for (const key of keys) {
    for (const lang of LANGS) {
      assert.ok(hasKey(lang, key), `missing ${lang} key: ${key}`);
      const out = t(lang, key, { seed: '42', name: 'Minsu', title: 'T', words: 'CAT', n: 1, r: 1, c: 1, accuracy: '10', gate: '30' }).trim();
      assert.notEqual(out, key, `${lang}:${key} rendered as the raw key`);
      assert.equal(RAW_KEY_SHAPE.test(out), false, `${lang}:${key} rendered a key-shaped string: ${out}`);
      assert.equal(/\b(?:sheet|status|kind|print|actions|name|seed|preview|error)\.[A-Za-z]/.test(out), false, `${lang}:${key} leaked a raw key: ${out}`);
    }
  }
  // No translation value may itself look like an untranslated key.
  for (const lang of LANGS) {
    for (const [key, value] of Object.entries(TRANSLATIONS[lang])) {
      assert.equal(RAW_KEY_SHAPE.test(value.trim()), false, `${lang}:${key} value looks like a raw key: ${value}`);
      assert.equal(/\b(?:sheet|status|kind)\.[A-Za-z]/.test(value), false, `${lang}:${key} value mentions a raw key: ${value}`);
    }
  }
});

test('maze print labels (start / finish) are translated in EN and KO on both the sheet and the answer key', () => {
  for (const lang of LANGS) {
    for (const key of ['sheet.start', 'sheet.finish', 'status.failed']) {
      assert.ok(hasKey(lang, key), `missing ${lang} key ${key}`);
      assert.notEqual(t(lang, key), key, `${lang}:${key} rendered as the raw key`);
    }
  }
  assert.equal(t('en', 'sheet.start'), 'START');
  assert.equal(t('en', 'sheet.finish'), 'FINISH');
  assert.match(t('ko', 'sheet.start'), /^시작$/);
  assert.match(t('ko', 'sheet.finish'), /^도착$/);
  // The maze template renders both labels through t() and has no raw key text.
  assert.match(app, /startText\.textContent = t\(lang, 'sheet\.start'\)/);
  assert.match(app, /endText\.textContent = t\(lang, 'sheet\.finish'\)/);
  assert.match(app, /buildSheet\(ws, false\), buildSheet\(ws, true\)/, 'problem sheet and answer key both use the maze template');
  // KO maze copy matches the translated labels instead of English START/FINISH.
  assert.doesNotMatch(t('ko', 'sheet.mazeInstructions'), /START|FINISH/);
  assert.doesNotMatch(t('ko', 'kind.mazeHint'), /START|FINISH/);
  assert.match(t('ko', 'sheet.mazeInstructions'), /시작/);
  assert.match(t('ko', 'sheet.mazeInstructions'), /도착/);
});

test('print templates and static HTML/CSS do not expose raw i18n keys in KO or EN', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const css = readFileSync(join(root, 'styles.css'), 'utf8');
  // Visible text of index.html (strip scripts, styles and tags/attributes).
  const visible = html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  assert.equal(/\b(?:sheet|status|kind|print|actions|preview|error)\.[A-Za-z]/.test(visible), false, 'index.html shows a raw i18n key');
  // CSS generated content must not contain raw keys.
  for (const m of css.matchAll(/content:\s*['"]([^'"]*)['"]/g)) {
    assert.equal(/\b(?:sheet|status|kind|print|actions)\.[A-Za-z]/.test(m[1]), false, `styles.css content leaks a raw key: ${m[1]}`);
  }
  // app.js must not contain an unquoted-from-t() key literal as visible UI text.
  const directTextAssignments = [...app.matchAll(/\.textContent\s*=\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const text of directTextAssignments) {
    assert.equal(RAW_KEY_SHAPE.test(text.trim()), false, `app.js assigns a raw key to textContent: ${text}`);
  }
});
