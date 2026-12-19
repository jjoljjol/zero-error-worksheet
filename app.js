// zero-error-worksheet UI: deterministic worksheet builder, preview, print / PDF and EN+KR toggle.
// No upload, no account. The only fetch is the same-origin static theme list (./data/themes.json).
import { BRAND, formatPageTitle } from './app-core.js';
import {
  DEFAULTS, KINDS, GRADE_PRESETS, MAZE_DIFFICULTY, WS_DIFFICULTY,
  generateWorksheet, verifyWorksheet, solutionCells, sanitizeName, hasReversedWords, MAX_COUNT, MIN_COUNT, OP_SYMBOL,
} from './worksheet-core.js';
import { detectLang, t } from './i18n.js';

const SETTINGS_KEY = 'zero-error-worksheet:settings';
const LANG_KEY = 'zero-error-worksheet:lang';
const $ = (id) => document.getElementById(id);

const state = {
  lang: 'en',
  config: { ...DEFAULTS, ops: DEFAULTS.ops.slice() },
  themes: null,
  themeError: false,
  ws: null,
};

// ---------- small DOM helpers (textContent only: no HTML injection) ----------

function mk(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function mkSvg(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
  return node;
}

// ---------- storage (localStorage only, guarded) ----------

function readStore(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode: settings do not persist */ }
}

function loadConfig() {
  const out = { ...DEFAULTS, ops: DEFAULTS.ops.slice() };
  try {
    const saved = JSON.parse(readStore(SETTINGS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (KINDS.includes(saved.kind)) out.kind = saved.kind;
      if (typeof saved.seed === 'string' && saved.seed.trim()) out.seed = saved.seed.trim().slice(0, 40);
      if (typeof saved.name === 'string') out.name = saved.name.slice(0, 20);
      if (['easy', 'medium', 'hard'].includes(saved.difficulty)) out.difficulty = saved.difficulty;
      if (typeof saved.theme === 'string') out.theme = saved.theme;
      if (typeof saved.customWords === 'string') out.customWords = saved.customWords.slice(0, 300);
      out.braid = saved.braid === true;
      if ([1, 2, 3, 4].includes(Number(saved.grade))) out.grade = Number(saved.grade);
      if (Array.isArray(saved.ops)) {
        const ops = saved.ops.filter((o) => ['add', 'sub', 'mul', 'div'].includes(o));
        if (ops.length) out.ops = ops;
      }
      if ([1, 2, 3].includes(Number(saved.digits))) out.digits = Number(saved.digits);
      if (['any', 'with', 'without'].includes(saved.carry)) out.carry = saved.carry;
      if (Number.isInteger(saved.count)) out.count = Math.max(MIN_COUNT, Math.min(MAX_COUNT, saved.count));
      if (['normal', 'large', 'xlarge'].includes(saved.fontSize)) out.fontSize = saved.fontSize;
      out.lowInk = saved.lowInk === true;
      out.answers = saved.answers !== false;
    }
  } catch { /* ignore corrupt settings */ }
  return out;
}

function saveConfig() {
  writeStore(SETTINGS_KEY, JSON.stringify(state.config));
}

// ---------- language ----------

function applyI18n() {
  const lang = state.lang;
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll('[data-i18n]')) {
    let vars = {};
    if (node.dataset.i18nVars) {
      try { vars = JSON.parse(node.dataset.i18nVars); } catch { vars = {}; }
    }
    node.textContent = t(lang, node.dataset.i18n, vars);
  }
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) {
    node.setAttribute('placeholder', t(lang, node.dataset.i18nPlaceholder));
  }
  for (const node of document.querySelectorAll('[data-i18n-aria]')) {
    node.setAttribute('aria-label', t(lang, node.dataset.i18nAria));
  }
  for (const btn of document.querySelectorAll('[data-lang]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang));
  }
  document.title = formatPageTitle(t(lang, 'app.title'));
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', t(lang, 'seo.desc'));
  populateThemeSelect();
}

function setLang(lang, { save = true } = {}) {
  state.lang = lang === 'ko' ? 'ko' : 'en';
  if (save) writeStore(LANG_KEY, state.lang);
  applyI18n();
  generate();
}

// ---------- themes (same-origin static JSON) ----------

function themeList() {
  return Array.isArray(state.themes) ? state.themes : [];
}

function getTheme() {
  const list = themeList();
  if (!list.length) return null;
  return list.find((th) => th.id === state.config.theme) || list[0];
}

function themeName(theme) {
  if (!theme || !theme.name) return '';
  return theme.name[state.lang] || theme.name.en || theme.id;
}

function populateThemeSelect() {
  const sel = $('theme-select');
  if (!sel) return;
  const list = themeList();
  sel.textContent = '';
  for (const th of list) {
    const opt = mk('option', '', `${th.emoji ? th.emoji + ' ' : ''}${themeName(th)}`);
    opt.value = th.id;
    sel.append(opt);
  }
  if (list.length && !list.some((th) => th.id === state.config.theme)) state.config.theme = list[0].id;
  if (list.length) sel.value = state.config.theme;
}

async function loadThemes() {
  try {
    const res = await fetch('./data/themes.json');
    if (!res.ok) throw new Error('themes-http');
    const data = await res.json();
    if (!data || !Array.isArray(data.themes) || !data.themes.length) throw new Error('themes-shape');
    state.themes = data.themes;
    state.themeError = false;
  } catch {
    state.themes = null;
    state.themeError = true;
  }
  populateThemeSelect();
}

// ---------- controls <-> config ----------

function syncControls() {
  const c = state.config;
  $('seed-input').value = c.seed;
  $('name-input').value = c.name;
  $('difficulty-select').value = c.difficulty;
  $('custom-words').value = c.customWords;
  $('braid-check').checked = c.braid;
  $('grade-select').value = String(c.grade);
  $('op-add').checked = c.ops.includes('add');
  $('op-sub').checked = c.ops.includes('sub');
  $('op-mul').checked = c.ops.includes('mul');
  $('op-div').checked = c.ops.includes('div');
  $('digits-select').value = String(c.digits);
  $('carry-select').value = c.carry;
  $('count-input').value = String(c.count);
  $('font-select').value = c.fontSize;
  $('lowink-check').checked = c.lowInk;
  $('answers-check').checked = c.answers;
  for (const btn of document.querySelectorAll('.kind-btn')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.kind === c.kind));
  }
  for (const kind of KINDS) {
    const panel = $(`panel-${kind}`);
    if (panel) panel.hidden = kind !== c.kind;
  }
  $('kind-hint').textContent = t(state.lang, `kind.${c.kind}Hint`);
  const dh = $('difficulty-hint');
  if (c.kind === 'wordsearch') dh.textContent = t(state.lang, 'kind.wordsearchHint');
  else if (c.kind === 'maze') dh.textContent = t(state.lang, 'maze.sizeHint');
  else dh.textContent = t(state.lang, 'kind.mathHint');
  applySheetClasses();
}

function applySheetClasses() {
  const sheets = $('sheets');
  if (!sheets) return;
  sheets.classList.remove('size-normal', 'size-large', 'size-xlarge');
  sheets.classList.add(`size-${state.config.fontSize}`);
  sheets.classList.toggle('low-ink', Boolean(state.config.lowInk));
  const ans = sheets.querySelector('.sheet-answer');
  if (ans) ans.hidden = !state.config.answers;
}

function readOps() {
  const ops = [];
  if ($('op-add').checked) ops.push('add');
  if ($('op-sub').checked) ops.push('sub');
  if ($('op-mul').checked) ops.push('mul');
  if ($('op-div').checked) ops.push('div');
  return ops.length ? ops : ['add'];
}

function applyGradePreset() {
  const preset = GRADE_PRESETS[state.config.grade] || GRADE_PRESETS[2];
  state.config.ops = preset.ops.slice();
  state.config.digits = preset.digits;
  state.config.carry = preset.carry;
  $('op-add').checked = state.config.ops.includes('add');
  $('op-sub').checked = state.config.ops.includes('sub');
  $('op-mul').checked = state.config.ops.includes('mul');
  $('op-div').checked = state.config.ops.includes('div');
  $('digits-select').value = String(state.config.digits);
  $('carry-select').value = state.config.carry;
}

// ---------- generate + status ----------

function setStatus(ok, ws) {
  const badge = $('verify-badge');
  badge.textContent = ok ? `✅ ${t(state.lang, 'status.verified')}` : `❌ ${t(state.lang, 'status.failed')}`;
  badge.classList.toggle('ok', ok);
  badge.classList.toggle('err', !ok);
  $('seed-note').textContent = ws ? t(state.lang, 'status.seed', { seed: ws.seed }) : '';
  const dropped = $('dropped-note');
  if (ws && ws.dropped && ws.dropped.length) {
    dropped.hidden = false;
    dropped.textContent = `${t(state.lang, 'status.dropped', { n: ws.dropped.length })} (${ws.dropped.join(', ')})`;
  } else if (state.themeError && state.config.kind === 'wordsearch') {
    dropped.hidden = false;
    dropped.textContent = t(state.lang, 'error.themes');
  } else {
    dropped.hidden = true;
    dropped.textContent = '';
  }
}

function showEmpty(message) {
  $('sheets').textContent = '';
  const empty = $('preview-empty');
  empty.hidden = false;
  empty.textContent = message || t(state.lang, 'preview.empty');
}

function generate() {
  const c = state.config;
  const theme = getTheme();
  const themeWords = theme && theme.words ? (theme.words[state.lang] || theme.words.en || []) : [];
  let ws;
  try {
    ws = generateWorksheet({
      kind: c.kind,
      seed: c.seed,
      difficulty: c.difficulty,
      themeWords,
      customWords: c.customWords,
      name: c.name,
      themeId: theme ? theme.id : '',
      locale: state.lang,
      braid: c.braid,
      grade: c.grade,
      ops: c.ops,
      digits: c.digits,
      carry: c.carry,
      count: c.count,
    });
  } catch (err) {
    state.ws = null;
    setStatus(false, null);
    showEmpty(`${t(state.lang, 'status.failed')}: ${err && err.message ? err.message : ''}`);
    return;
  }
  state.ws = ws;
  if (ws.kind === 'wordsearch' && ws.words.length === 0) {
    showEmpty(t(state.lang, 'error.themes'));
    setStatus(true, ws);
    return;
  }
  const check = ws.verify || verifyWorksheet(ws);
  renderPreview(ws);
  setStatus(Boolean(check.ok), ws);
  saveConfig();
}

// ---------- preview rendering ----------

function sheetHeader(ws, { answer = false } = {}) {
  const lang = state.lang;
  const titleKey = ws.kind === 'wordsearch' ? 'sheet.wsTitle' : ws.kind === 'maze' ? 'sheet.mazeTitle' : 'sheet.mathTitle';
  const base = t(lang, titleKey);
  const name = String(state.config.name || '').trim();
  const head = mk('header', 'sheet-head');
  let title = base;
  if (answer) title = `${base} · ${t(lang, 'sheet.answerTitle')}`;
  else if (name) title = t(lang, 'sheet.titleFor', { name, title: base });
  head.append(mk('h2', 'sheet-title', title));
  const sub = mk('div', 'sheet-sub');
  if (ws.kind === 'wordsearch') {
    const theme = getTheme();
    if (theme) sub.append(mk('span', 'sheet-theme', `${theme.emoji || ''} ${themeName(theme)}`.trim()));
  }
  if (!answer) {
    const instrKey = ws.kind === 'wordsearch' ? 'sheet.wsInstructions' : `sheet.${ws.kind}Instructions`;
    sub.append(mk('span', 'sheet-instr', t(lang, instrKey)));
  } else if (name) {
    sub.append(mk('span', 'sheet-theme', t(lang, 'sheet.forName', { name })));
  }
  head.append(sub);
  if (!answer && ws.kind === 'wordsearch' && hasReversedWords(ws)) {
    head.append(mk('p', 'sheet-direction', t(lang, 'sheet.wsReverseHint')));
  }
  if (!answer) {
    const meta = mk('div', 'sheet-meta');
    meta.append(mk('span', '', `${t(lang, 'sheet.nameLabel')}: ____________________`));
    meta.append(mk('span', '', `${t(lang, 'sheet.dateLabel')}: ______________`));
    head.append(meta);
    if (ws.kind === 'wordsearch') {
      const bonus = ws.words.find((w) => w.bonus);
      if (bonus) head.append(mk('p', 'sheet-bonus', t(lang, 'sheet.bonus', { name: bonus.word })));
    }
  }
  if (ws.dropped && ws.dropped.length) {
    head.append(mk('p', 'sheet-left-out', t(lang, 'sheet.leftOut', { words: ws.dropped.join(', ') })));
  }
  return head;
}

function wsSheetBody(ws, answer) {
  const lang = state.lang;
  const wrap = mk('div', 'ws-wrap');
  const grid = mk('div', 'ws-grid');
  grid.style.setProperty('--n', String(ws.size));
  grid.setAttribute('role', 'img');
  grid.setAttribute('aria-label', `${t(lang, 'sheet.wsTitle')} ${ws.size}×${ws.size}`);
  const found = new Set(answer ? solutionCells(ws).map((c) => `${c.r},${c.c}`) : []);
  for (let r = 0; r < ws.size; r += 1) {
    for (let c = 0; c < ws.size; c += 1) {
      const cell = mk('div', 'ws-cell', ws.rows[r][c]);
      if (found.has(`${r},${c}`)) cell.classList.add('found');
      grid.append(cell);
    }
  }
  wrap.append(grid);
  const wordsBox = mk('div', 'ws-words');
  wordsBox.append(mk('h3', '', t(lang, 'sheet.wordsToFind')));
  const ul = mk('ul', 'word-bank');
  for (const w of ws.words) {
    const li = mk('li', w.bonus ? 'bonus' : '');
    li.append(mk('span', 'word', w.word + (w.bonus ? ' ★' : '')));
    if (answer) {
      const start = w.cells[0];
      li.append(mk('span', 'coord', ` · ${t(lang, 'sheet.coords', { r: start.r + 1, c: start.c + 1 })}`));
      const end = w.cells[w.cells.length - 1];
      if (end) li.append(mk('span', 'coord', ` → (${end.r + 1},${end.c + 1})`));
    }
    ul.append(li);
  }
  wordsBox.append(ul);
  wrap.append(wordsBox);
  return wrap;
}

function mazeSheetBody(maze, answer) {
  const lang = state.lang;
  const pad = 1.7;
  const svg = mkSvg('svg', {
    viewBox: `${-pad} ${-pad} ${maze.cols + pad * 2} ${maze.rows + pad * 2}`,
    class: 'maze-svg',
    role: 'img',
    'aria-label': `${t(lang, 'sheet.mazeTitle')} ${maze.rows}×${maze.cols}`,
  });
  const walls = mkSvg('g', { class: 'maze-walls' });
  const line = (x1, y1, x2, y2) => walls.append(mkSvg('line', { x1, y1, x2, y2 }));
  for (let r = 0; r < maze.rows; r += 1) {
    for (let c = 0; c < maze.cols; c += 1) {
      const cell = maze.cells[r][c];
      if (!cell.n) line(c, r, c + 1, r);
      if (!cell.w) line(c, r, c, r + 1);
      if (c === maze.cols - 1 && !cell.e) line(c + 1, r, c + 1, r + 1);
      if (r === maze.rows - 1 && !cell.s) line(c, r + 1, c + 1, r + 1);
    }
  }
  svg.append(walls);
  if (answer && maze.path && maze.path.length > 1) {
    const pts = maze.path.map((p) => `${p.c + 0.5},${p.r + 0.5}`).join(' ');
    svg.append(mkSvg('polyline', { points: pts, class: 'maze-solution' }));
  }
  const arrowStart = mkSvg('polygon', {
    points: `0.5,${-0.75} 0.18,${-1.15} 0.82,${-1.15}`, class: 'maze-arrow',
  });
  const arrowEnd = mkSvg('polygon', {
    points: `${maze.cols - 0.5},${maze.rows + 0.75} ${maze.cols - 0.82},${maze.rows + 1.15} ${maze.cols - 0.18},${maze.rows + 1.15}`,
    class: 'maze-arrow',
  });
  svg.append(arrowStart, arrowEnd);
  const startText = mkSvg('text', { x: 1.15, y: -0.95, class: 'maze-label', 'text-anchor': 'start' });
  startText.textContent = t(lang, 'sheet.start');
  const endText = mkSvg('text', { x: maze.cols - 1.15, y: maze.rows + 1.1, class: 'maze-label', 'text-anchor': 'end' });
  endText.textContent = t(lang, 'sheet.finish');
  svg.append(startText, endText);
  const wrap = mk('div', 'maze-wrap');
  wrap.append(svg);
  if (answer) wrap.append(mk('p', 'hint maze-note', t(lang, 'sheet.solutionNote')));
  return wrap;
}

function mathSheetBody(ws, answer) {
  const list = mk('ol', 'math-list');
  if (answer) list.classList.add('answers');
  const sym = OP_SYMBOL;
  for (const p of ws.problems) {
    const li = mk('li', 'math-item');
    const blank = answer ? String(p.answer) : '________';
    const eq = mk('span', 'math-eq', `${p.a} ${sym[p.op]} ${p.b} = ${blank}`);
    if (answer) eq.classList.add('solved');
    li.append(eq);
    list.append(li);
  }
  return list;
}

function buildSheet(ws, answer) {
  const sheet = mk('section', `sheet${answer ? ' sheet-answer' : ''}`);
  sheet.append(sheetHeader(ws, { answer }));
  if (ws.kind === 'wordsearch') sheet.append(wsSheetBody(ws, answer));
  else if (ws.kind === 'maze') sheet.append(mazeSheetBody(ws, answer));
  else sheet.append(mathSheetBody(ws, answer));
  return sheet;
}

function renderPreview(ws) {
  const sheets = $('sheets');
  sheets.textContent = '';
  const empty = $('preview-empty');
  empty.hidden = true;
  sheets.append(buildSheet(ws, false), buildSheet(ws, true));
  applySheetClasses();
}

// ---------- events ----------

function debounce(fn, ms) {
  let timer = null;
  const wrapped = (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, ms);
  };
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return wrapped;
}

function bind() {
  for (const btn of document.querySelectorAll('.lang-btn')) {
    btn.addEventListener('click', () => {
      if (btn.dataset.lang && btn.dataset.lang !== state.lang) setLang(btn.dataset.lang);
    });
  }
  for (const btn of document.querySelectorAll('.kind-btn')) {
    btn.addEventListener('click', () => {
      if (!KINDS.includes(btn.dataset.kind)) return;
      state.config.kind = btn.dataset.kind;
      syncControls();
      generate();
    });
  }
  $('seed-input').addEventListener('change', (e) => {
    state.config.seed = String(e.target.value || '').trim().slice(0, 40) || '1';
    e.target.value = state.config.seed;
    generate();
  });
  $('new-seed-btn').addEventListener('click', () => {
    let seed = Math.random().toString(36).slice(2, 8).toUpperCase();
    if (seed.length < 4) seed = 'SEED' + seed;
    state.config.seed = seed;
    $('seed-input').value = seed;
    generate();
  });
  const onName = debounce((value) => {
    state.config.name = String(value || '').slice(0, 20);
    generate();
  }, 180);
  $('name-input').addEventListener('input', (e) => onName(e.target.value));
  $('name-clear-btn').addEventListener('click', () => {
    onName.cancel();
    state.config.name = '';
    $('name-input').value = '';
    generate();
    $('name-input').focus();
  });
  $('difficulty-select').addEventListener('change', (e) => {
    if (['easy', 'medium', 'hard'].includes(e.target.value)) state.config.difficulty = e.target.value;
    generate();
  });
  $('theme-select').addEventListener('change', (e) => {
    state.config.theme = e.target.value;
    generate();
  });
  const onWords = debounce((value) => {
    state.config.customWords = String(value || '').slice(0, 300);
    generate();
  }, 250);
  $('custom-words').addEventListener('input', (e) => onWords(e.target.value));
  $('braid-check').addEventListener('change', (e) => {
    state.config.braid = e.target.checked;
    generate();
  });
  $('grade-select').addEventListener('change', (e) => {
    const g = Number(e.target.value);
    if ([1, 2, 3, 4].includes(g)) {
      state.config.grade = g;
      applyGradePreset();
      generate();
    }
  });
  for (const id of ['op-add', 'op-sub', 'op-mul', 'op-div']) {
    $(id).addEventListener('change', () => {
      state.config.ops = readOps();
      generate();
    });
  }
  $('digits-select').addEventListener('change', (e) => {
    const d = Number(e.target.value);
    if ([1, 2, 3].includes(d)) state.config.digits = d;
    generate();
  });
  $('carry-select').addEventListener('change', (e) => {
    if (['any', 'with', 'without'].includes(e.target.value)) state.config.carry = e.target.value;
    generate();
  });
  $('count-input').addEventListener('change', (e) => {
    const n = Number.parseInt(e.target.value, 10);
    state.config.count = Number.isFinite(n) ? Math.max(MIN_COUNT, Math.min(MAX_COUNT, n)) : DEFAULTS.count;
    e.target.value = String(state.config.count);
    generate();
  });
  $('font-select').addEventListener('change', (e) => {
    if (['normal', 'large', 'xlarge'].includes(e.target.value)) state.config.fontSize = e.target.value;
    applySheetClasses();
    saveConfig();
  });
  $('lowink-check').addEventListener('change', (e) => {
    state.config.lowInk = e.target.checked;
    applySheetClasses();
    saveConfig();
  });
  $('answers-check').addEventListener('change', (e) => {
    state.config.answers = e.target.checked;
    applySheetClasses();
    saveConfig();
  });
  $('generate-btn').addEventListener('click', () => generate());
  $('print-btn').addEventListener('click', () => window.print());
}

// ---------- start-up ----------

async function init() {
  for (const node of document.querySelectorAll('[data-brand]')) node.textContent = BRAND;
  state.config = loadConfig();
  const query = new URLSearchParams(location.search).get('lang');
  state.lang = detectLang({ saved: readStore(LANG_KEY), query, browser: navigator.language });
  applyI18n();
  syncControls();
  bind();
  showEmpty(t(state.lang, 'preview.empty'));
  await loadThemes();
  // A theme id from the URL is optional and only applied when it exists.
  syncControls();
  generate();
  if ('serviceWorker' in navigator) {
    const registerSw = () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); };
    if (document.readyState === 'complete') registerSw();
    else window.addEventListener('load', registerSw, { once: true });
  }
}

init();
