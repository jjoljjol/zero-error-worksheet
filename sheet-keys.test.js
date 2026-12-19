import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { hasKey, t } from './i18n.js';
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
