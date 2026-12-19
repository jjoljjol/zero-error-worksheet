import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { t } from './i18n.js';

const root = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');
const sw = readFileSync(join(root, 'sw.js'), 'utf8');

const EXPECTED = [
  ['https://primary.ebs.co.kr', 'EBS 초등'],
  ['https://mid.ebs.co.kr', 'EBS 중학프리미엄'],
  ['https://aig.edunet.net', '짜잔수학'],
  ['https://www.kice.re.kr', '평가원 기출'],
];

function resourcesSection() {
  const start = html.indexOf('id="free-resources"');
  assert.ok(start >= 0, 'free-resources section is missing');
  const end = html.indexOf('</section>', start);
  return html.slice(start, end);
}

test('free official resources section links all four official sites in a new tab', () => {
  const section = resourcesSection();
  const links = [...section.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  assert.equal(links.length, 4, 'exactly four official resource links');
  for (const [href, koLabel] of EXPECTED) {
    const link = links.find((m) => m[1] === href);
    assert.ok(link, `missing link to ${href}`);
    const tag = link[0].slice(0, link[0].indexOf('>'));
    assert.match(tag, /target="_blank"/, `${href} should open in a new tab`);
    assert.match(tag, /rel="noopener noreferrer"/, `${href} should be rel=noopener noreferrer`);
    assert.ok(link[2].includes(koLabel), `${href} should be labelled ${koLabel}`);
  }
  // Order: EBS elementary, EBS middle premium, Jjajan Math, KICE past exams
  assert.deepEqual(links.map((m) => m[1]), EXPECTED.map(([href]) => href));
});

test('section states that only links are shared (no copying) and names the EBS free pass', () => {
  const section = resourcesSection();
  assert.match(section, /data-i18n="resources\.title"/);
  assert.match(section, /data-i18n="resources\.note"/);
  assert.match(t('ko', 'resources.note'), /원문을 복제|재배포하지/);
  assert.match(t('en', 'resources.note'), /do not copy or repost/i);
  assert.match(t('ko', 'resources.ebsMid.desc'), /프리패스 무료신청/);
  assert.match(t('en', 'resources.ebsMid.desc'), /free pass/i);
  assert.match(t('en', 'resources.ebsMid.desc'), /프리패스 무료신청/);
  // No ad slot or script inside the resources card, and it stays out of print.
  assert.equal(/ad-slot|adsbygoogle|<script/i.test(section), false, 'resources card must not carry ads or scripts');
  assert.match(section.slice(0, section.indexOf('>')), /no-print/);
});

test('service worker cache is newer than v0.2.0 so the new section reaches returning visitors', () => {
  const m = sw.match(/const CACHE = 'aiorsi-zero-error-worksheet-v(\d+)\.(\d+)\.(\d+)';/);
  assert.ok(m, 'CACHE constant is missing');
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
  assert.ok(major > 0 || minor > 2 || (minor === 2 && patch >= 1), `CACHE must be newer than v0.2.0, got v${m[1]}.${m[2]}.${m[3]}`);
});
