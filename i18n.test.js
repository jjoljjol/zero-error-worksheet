import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LANGS, DEFAULT_LANG, TRANSLATIONS, normalizeLang, detectLang, hasKey, t } from './i18n.js';
import { charLength, toChars } from './rng-core.js';

const root = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');
const themesJson = JSON.parse(readFileSync(join(root, 'data/themes.json'), 'utf8'));

test('EN and KR have exactly the same keys', () => {
  assert.deepEqual(LANGS, ['en', 'ko']);
  assert.equal(DEFAULT_LANG, 'en');
  const en = Object.keys(TRANSLATIONS.en).sort();
  const ko = Object.keys(TRANSLATIONS.ko).sort();
  assert.ok(en.length > 60);
  assert.deepEqual(en, ko);
  for (const lang of LANGS) {
    for (const [key, value] of Object.entries(TRANSLATIONS[lang])) {
      assert.equal(typeof value, 'string', `${lang}:${key}`);
      assert.ok(value.trim().length > 0, `${lang}:${key} is empty`);
    }
  }
});

test('every data-i18n key used by index.html exists in both languages, and each language uses its own text', () => {
  const attrs = ['data-i18n', 'data-i18n-placeholder', 'data-i18n-aria'];
  let count = 0;
  for (const attr of attrs) {
    const re = new RegExp(`${attr}="([^"]+)"`, 'g');
    for (const m of html.matchAll(re)) {
      const key = m[1];
      count += 1;
      assert.ok(hasKey('en', key), `missing en key: ${key}`);
      assert.ok(hasKey('ko', key), `missing ko key: ${key}`);
    }
  }
  assert.ok(count > 50);
  // Spot-check the language switch labels are static and visible.
  assert.match(html, /data-lang="ko">한국어</);
  assert.match(html, /data-lang="en">English</);
});

test('t() interpolates variables, falls back to EN and returns the key for unknown keys', () => {
  assert.equal(t('ko', 'status.seed', { seed: '42' }), 'Seed: 42');
  assert.equal(t('en', 'status.seed', { seed: '42' }), 'Seed: 42');
  assert.equal(t('en', 'kind.missing'), 'kind.missing');
  assert.equal(t('xx', 'actions.print'), TRANSLATIONS.en['actions.print']);
  assert.match(t('en', 'actions.print'), /Print/);
  assert.match(t('ko', 'actions.print'), /인쇄/);
  // JSON vars in index.html options are valid JSON and the keys exist
  for (const m of html.matchAll(/data-i18n="([^"]+)"[^>]*data-i18n-vars='([^']+)'/g)) {
    const vars = JSON.parse(m[2]);
    assert.ok(hasKey('en', m[1]) && hasKey('ko', m[1]), m[1]);
    const out = t('en', m[1], vars);
    assert.equal(/\{\w+\}/.test(out), false, `${m[1]} should fill its variables`);
  }
});

test('detectLang: ?lang= > saved > browser > default en', () => {
  assert.equal(normalizeLang('ko-KR'), 'ko');
  assert.equal(normalizeLang('en-US'), 'en');
  assert.equal(normalizeLang('fr'), '');
  assert.equal(normalizeLang(null), '');
  assert.equal(detectLang(), 'en');
  assert.equal(detectLang({ query: 'ko' }), 'ko');
  assert.equal(detectLang({ query: 'en', saved: 'ko' }), 'en');
  assert.equal(detectLang({ saved: 'ko', browser: 'en-US' }), 'ko');
  assert.equal(detectLang({ browser: 'ko-KR' }), 'ko');
  assert.equal(detectLang({ browser: 'ja-JP' }), 'en');
  assert.equal(detectLang({ query: '??', saved: 'xx', browser: 'de' }), 'en');
});

test('themes.json: 5 themes with 12 words each in ko and en that fit the word search grid', () => {
  assert.equal(themesJson.themes.length, 5);
  const ids = new Set();
  for (const theme of themesJson.themes) {
    assert.ok(theme.id && !ids.has(theme.id), `duplicate or missing id: ${theme.id}`);
    ids.add(theme.id);
    assert.ok(theme.name.ko && theme.name.en);
    assert.ok(theme.emoji);
    for (const lang of ['ko', 'en']) {
      const words = theme.words[lang];
      assert.equal(words.length, 12, `${theme.id}/${lang}`);
      assert.equal(new Set(words.map((w) => w.toUpperCase())).size, 12, `${theme.id}/${lang} duplicates`);
      for (const w of words) {
        const len = charLength(w);
        assert.ok(len >= 2 && len <= 9, `${theme.id}/${lang}:${w} length ${len}`);
        assert.ok(/^[A-Z]+$/.test(w) || /^[가-힣]+$/.test(w), `${theme.id}/${lang}:${w} must be letters only`);
        assert.equal(toChars(w).length, len);
      }
    }
  }
});
