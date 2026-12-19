import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));

test('no network calls in app code; only app.js fetches the static theme list', () => {
  const files = readdirSync(root).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js') && f !== 'sw.js');
  for (const required of ['app.js', 'i18n.js', 'rng-core.js', 'wordsearch-core.js', 'maze-core.js', 'math-core.js', 'worksheet-core.js']) {
    assert.ok(files.includes(required), `${required} should exist`);
  }
  const banned = /XMLHttpRequest|sendBeacon|new\s+WebSocket|new\s+EventSource|importScripts|navigator\.connection|navigator\.sendBeacon|\.innerHTML\s*=|outerHTML|document\.write/;
  for (const file of files) {
    const src = readFileSync(join(root, file), 'utf8');
    assert.equal(banned.test(src), false, `${file} must not use network APIs or HTML injection`);
    const fetches = [...src.matchAll(/\bfetch\s*\(/g)];
    if (file === 'app.js') {
      assert.equal(fetches.length, 1, 'app.js must fetch exactly one same-origin static file');
      assert.match(src, /fetch\('\.\/data\/themes\.json'\)/);
    } else {
      assert.equal(fetches.length, 0, `${file} must not call fetch`);
    }
    assert.equal(/https?:\/\//.test(src.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), false, `${file} must not reference remote URLs`);
  }
});

test('deterministic cores do not use Math.random, Date.now or timers', () => {
  for (const file of ['rng-core.js', 'wordsearch-core.js', 'maze-core.js', 'math-core.js', 'worksheet-core.js']) {
    const src = readFileSync(join(root, file), 'utf8');
    assert.equal(/Math\.random|Date\.now|new Date|performance\.now|setTimeout|setInterval/.test(src), false, `${file} must be deterministic`);
  }
  // app.js uses Math.random only to suggest a new seed in the UI
  const app = readFileSync(join(root, 'app.js'), 'utf8');
  const rand = [...app.matchAll(/Math\.random/g)];
  assert.equal(rand.length, 1, 'app.js should use Math.random only for the new seed button');
});

test('index.html: no form, no upload, only the AdSense script is external, bilingual SEO tags', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.equal(/<form\b/i.test(html), false);
  assert.equal(/action\s*=\s*["']https?:/i.test(html), false);
  const externalScripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(externalScripts.length, 2);
  assert.ok(externalScripts.some((src) => src === 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9123074917105769'));
  assert.ok(externalScripts.some((src) => src.startsWith('./app.js?v=')));
  assert.equal(/fetch\s*\(|XMLHttpRequest/.test(html), false);
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /name="google-adsense-account" content="ca-pub-9123074917105769"/);
  assert.match(html, /<title>[^<]*AIorSI/);
  assert.match(html, /<meta name="description" content="[^"]{60,}"/);
  assert.match(html, /rel="canonical" href="https:\/\/jjoljjol\.github\.io\/zero-error-worksheet\/"/);
  assert.match(html, /hreflang="ko"/);
  assert.match(html, /hreflang="en"/);
  assert.match(html, /hreflang="x-default"/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /property="og:description"/);
  assert.match(html, /rel="manifest"/);
  assert.equal(/<script[^>]+src="https?:\/\/(?!pagead2\.googlesyndication\.com)/.test(html), false);
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(jsonLd, 'JSON-LD block is missing');
  const data = JSON.parse(jsonLd[1]);
  const types = data['@graph'].map((n) => n['@type']);
  assert.ok(types.includes('WebApplication') && types.includes('FAQPage') && types.includes('HowTo'), `JSON-LD types: ${types.join(', ')}`);
  const faq = data['@graph'].find((n) => n['@type'] === 'FAQPage');
  assert.ok(faq.mainEntity.length >= 4);
});

test('ads are hidden placeholder slots only (2 slots, no ad unit ids)', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const slots = [...html.matchAll(/data-ad-slot="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(slots, ['below-summary', 'below-content']);
  assert.equal(/data-ad-slot="[^"]+"[^>]*hidden|hidden[^>]*data-ad-slot/g.test(html), true);
  assert.equal((html.match(/data-ad-slot=/g) || []).length, 2);
  assert.equal(/data-ad-client|data-ad-slot="\d+"|adsbygoogle\.push/.test(html), false, 'no live ad units');
  assert.equal(/<aside class="ad-slot" hidden/g.test(html), true);
});

test('service worker caches the whole shell from its own origin', () => {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  assert.match(sw, /req\.method !== 'GET'/);
  assert.match(sw, /new URL\(req\.url\)\.origin !== self\.location\.origin/);
  assert.equal(/XMLHttpRequest|sendBeacon|WebSocket/.test(sw), false);
  assert.match(sw, /caches\.keys\(\)/);
  for (const asset of [
    './index.html', './styles.css?v=0.2.0', './app.js?v=0.2.1', './app-core.js', './i18n.js',
    './rng-core.js', './wordsearch-core.js', './maze-core.js', './math-core.js', './worksheet-core.js',
    './data/themes.json', './manifest.webmanifest', './privacy.html', './terms.html',
  ]) {
    assert.ok(sw.includes(`'${asset}'`), `sw shell should include ${asset}`);
  }
});

test('source contains no real name, personal email, phone number or remote fonts', () => {
  const files = readdirSync(root).filter((f) => /\.(js|html|css|md|txt|xml|webmanifest|json)$/.test(f) && !f.endsWith('.test.js'));
  const allowedEmail = /AIorSI|noreply|example/;
  for (const file of files) {
    const src = readFileSync(join(root, file), 'utf8');
    assert.equal(/JB\s*Park/i.test(src), false, `${file} leaks a real name`);
    for (const m of src.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) {
      assert.match(m[0], allowedEmail, `${file} contains an email address: ${m[0]}`);
    }
    assert.equal(/fonts\.googleapis\.com|fonts\.gstatic\.com|@import\s+url\(/.test(src), false, `${file} must not load remote fonts`);
  }
});

test('print CSS, PWA manifest and discovery files are present', () => {
  const css = readFileSync(join(root, 'styles.css'), 'utf8');
  assert.match(css, /@media print/);
  assert.match(css, /@page\s*\{\s*size:\s*A4/);
  assert.match(css, /\.no-print/);
  assert.match(css, /\.low-ink/);
  assert.match(css, /\.maze-solution/);
  assert.match(css, /\.ws-grid/);
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.icons.length, 2);
  for (const icon of manifest.icons) assert.ok(readdirSync(root).includes(icon.src.replace('./', '')), `${icon.src} missing`);
  const robots = readFileSync(join(root, 'robots.txt'), 'utf8');
  assert.match(robots, /Sitemap: https:\/\/jjoljjol\.github\.io\/zero-error-worksheet\/sitemap\.xml/);
  const sitemap = readFileSync(join(root, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/jjoljjol\.github\.io\/zero-error-worksheet\/<\/loc>/);
  for (const page of ['privacy.html', 'terms.html']) {
    assert.ok(readdirSync(root).includes(page));
    const src = readFileSync(join(root, page), 'utf8');
    assert.equal(/<script/.test(src), false, `${page} should not load scripts`);
    assert.match(src, /English summary/);
  }
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  assert.equal(/Phase 0 공통 스캐폴딩|Phase 1·2에서 구현/.test(readme), false, 'README must not claim the app is still a scaffold');
});
