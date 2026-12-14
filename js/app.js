import * as store from './store.js';
import * as ai from './ai.js';
import { searchFoods } from './foods.js';

const VERSION = '2.1.0';
const $ = id => document.getElementById(id);
const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
const fmt = n => Math.round((Number(n) || 0) * 10) / 10;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const asDate = s => new Date(s + 'T12:00:00');
const shift = (s, n) => { const d = asDate(s); d.setDate(d.getDate() + n); return localDate(d); };
const sum = (items = []) => items.reduce((a, b) => { for (const x of 'kpfc') a[x] += Number(b[x]) || 0; return a; }, { k: 0, p: 0, f: 0, c: 0 });
const money = v => Math.round(v || 0).toLocaleString('ru-RU') + ' Rp';
const MACROS = [['p', 'Белки', 'var(--p)'], ['f', 'Жиры', 'var(--f)'], ['c', 'Углеводы', 'var(--c)']];
const CATEGORIES = ['кафе', 'продукты', 'доставка', 'добавки', 'другое'];

let state, selected = localDate(), period = 7;

// ---------- infra ----------
function persist() { store.save(state); }
function toast(t, ms = 3000) {
  const n = $('toast'); n.textContent = t; n.hidden = false; n.classList.remove('show'); void n.offsetWidth; n.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => { n.hidden = true; }, ms);
}
window.addEventListener('fuel:save-error', () => toast('Не удалось сохранить. Сделай экспорт данных.', 5000));
function openSheet(d) { if (!d.open) d.showModal(); d.querySelector('.sheetbody').scrollTop = 0; }
function closeSheet(d) { if (d.open) d.close(); }

// ---------- navigation ----------
const PAGES = ['track', 'memory', 'lab', 'eco', 'stats', 'settings'];
function go(page, { push = true } = {}) {
  if (!PAGES.includes(page)) page = 'track';
  for (const p of PAGES) $('page-' + p).hidden = p !== page;
  document.querySelectorAll('.tabbar [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === page));
  if (push && location.hash.slice(1) !== page) history.replaceState(null, '', '#' + page);
  renderPage(page);
  scrollTo(0, 0);
}
function current() { return PAGES.find(p => !$('page-' + p).hidden) || 'track'; }
function renderPage(p = current()) {
  ({ track: renderTrack, memory: renderMemory, lab: renderLab, eco: renderEco, stats: renderStats, settings: renderSettings })[p]();
}
addEventListener('hashchange', () => go(location.hash.slice(1), { push: false }));

// ---------- TRACK ----------
function dayText(d) {
  const t = localDate();
  const base = asDate(d).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
  return d === t ? 'Сегодня, ' + base.split(', ').slice(1).join(', ') : d === shift(t, -1) ? 'Вчера, ' + base.split(', ').slice(1).join(', ') : base;
}
function renderTrack() {
  const items = state.days[selected] || [], s = sum(items), g = state.goals;
  $('day').value = selected; $('dayText').textContent = dayText(selected);
  $('dayLabel').textContent = selected === localDate() ? 'Сегодня · дневная цель' : 'Дневная цель';
  $('total').textContent = Math.round(s.k);
  $('goalText').textContent = 'из ' + g.k + ' ккал';
  $('remainLabel').textContent = s.k > g.k ? 'Сверх цели' : 'Осталось';
  $('remain').textContent = Math.round(Math.abs(g.k - s.k));
  $('percent').textContent = Math.round(s.k / g.k * 100) + '% цели';
  $('ring').setAttribute('stroke-dasharray', `${Math.min(s.k / g.k, 1) * 408.4} 408.4`);
  $('ring').setAttribute('stroke', s.k > g.k * 1.05 ? 'var(--f)' : 'var(--accent)');
  $('ring').style.opacity = s.k > 0 ? 1 : 0;
  const mac = $('macros'); mac.replaceChildren();
  for (const [key, name, color] of MACROS) {
    const a = el('div', 'macro'); a.append(el('span', 'small', name));
    const b = el('strong', '', fmt(s[key]) + ' '); b.append(el('small', '', '/ ' + g[key] + ' г')); a.append(b);
    const t = el('div', 'track'), f = el('i'); f.style.width = Math.min(100, s[key] / g[key] * 100) + '%'; f.style.background = color; t.append(f);
    a.append(t, el('div', 'small', s[key] >= g[key] ? '✓ цель' : 'ещё ' + fmt(g[key] - s[key]) + ' г')); mac.append(a);
  }
  $('count').textContent = items.length ? items.length + ' ' + plural(items.length, 'запись', 'записи', 'записей') : '';
  const box = $('meals'); box.replaceChildren();
  if (!items.length) box.append(el('p', 'emptymsg', 'Пока ничего. Добавь первый приём пищи — фото, голосом или текстом.'));
  for (const m of items) {
    const r = el('button', 'row'); r.type = 'button';
    let pic; if (m.photo) { pic = el('img', 'thumb'); pic.src = m.photo; pic.alt = ''; } else pic = el('div', 'thumb', m.icon || '🍽');
    const n = el('div', 'rowmain'); n.append(el('b', '', m.name), el('small', '', `Б ${fmt(m.p)} · Ж ${fmt(m.f)} · У ${fmt(m.c)}${m.approx ? ' · ≈' : ''}`));
    r.append(pic, n, el('span', 'rowend', Math.round(m.k) + ' ккал'), el('span', 'chev', '›'));
    r.addEventListener('click', () => openMeal('edit', m.id));
    box.append(r);
  }
  $('aiStatusNote').textContent = ai.aiReady() ? 'AI подключён: фото, голос и текст распознаются автоматически. Оценки приблизительные — проверяй.' : 'AI-сервер не подключён: используй шаблоны, базу продуктов или ChatGPT вручную. Подключение — в ⚙.';
}
function plural(n, a, b, c) { n = Math.abs(n) % 100; const d = n % 10; return n > 10 && n < 20 ? c : d > 1 && d < 5 ? b : d === 1 ? a : c; }

// ---------- MEAL SHEET ----------
const meal = { editing: null, mode: 'text', photo: '', base: null, recorder: null, dictation: null, ctl: null };
function setMode(mode) {
  meal.mode = mode;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  document.querySelectorAll('#mealSheet [data-pane]').forEach(p => { p.hidden = !p.dataset.pane.split(' ').includes(mode); });
  if (mode !== 'voice') stopVoice(true);
  if (mode === 'db') { renderDbResults(); }
  updateAiBtn();
}
function updateAiBtn() {
  const btn = $('aiBtn'), ready = ai.aiReady();
  btn.querySelector('span').textContent = ready ? (meal.mode === 'photo' ? 'Распознать фото' : 'Рассчитать AI') : 'AI не подключён';
  btn.classList.toggle('primary', ready); btn.classList.toggle('ghost', !ready);
  $('manualAI').open = !ready && meal.mode === 'photo';
}
function openMeal(mode, id) {
  meal.editing = id || null; meal.photo = ''; meal.base = null;
  $('mealForm').reset(); $('approx').checked = true; $('aiResult').hidden = true; $('aiJson').value = '';
  $('preview').hidden = true; $('preview').removeAttribute('src'); $('qtyBox').hidden = true; $('dbResults').hidden = true; $('dbQuery').value = '';
  $('deleteMeal').hidden = !meal.editing; $('toMemory').closest('label').hidden = !!meal.editing;
  $('modeSeg').hidden = !!meal.editing;
  $('mealTitle').textContent = meal.editing ? 'Запись' : 'Добавить еду';
  if (meal.editing) {
    const m = (state.days[selected] || []).find(x => x.id === id); if (!m) return;
    for (const x of ['name', 'k', 'p', 'f', 'c', 'description']) $(x).value = m[x] ?? '';
    $('approx').checked = !!m.approx; meal.photo = m.photo || '';
    if (m.base) { setBase(m.base, m.qty ?? m.base.per, false); }
    if (meal.photo) { $('preview').src = meal.photo; $('preview').hidden = false; }
    setMode('text');
    document.querySelectorAll('#mealSheet [data-pane]').forEach(p => p.hidden = !p.dataset.pane.includes('text'));
    $('preview').hidden = !meal.photo; if (meal.photo) $('preview').closest('[data-pane]').hidden = false;
    document.querySelector('#mealSheet .dropzone').hidden = true;
  } else {
    document.querySelector('#mealSheet .dropzone').hidden = false;
    setMode(mode);
  }
  openSheet($('mealSheet'));
  if (mode === 'text' && !id) setTimeout(() => $('description').focus({ preventScroll: true }), 300);
}
function fill(v, approx = true) {
  if (v.name !== undefined) $('name').value = v.name;
  for (const x of 'kpfc') $(x).value = fmt(v[x]);
  $('approx').checked = approx;
}
function setBase(base, qty, apply = true) {
  meal.base = base;
  $('qtyBox').hidden = false;
  $('qtyUnit').textContent = base.unit || 'г';
  $('qtyLabel').textContent = base.unit === 'г' ? `Вес, г (данные на ${base.per} г)` : 'Количество';
  $('qty').value = qty ?? base.per;
  if (apply) applyQty();
}
function applyQty() {
  const b = meal.base; if (!b) return;
  const q = Number($('qty').value); if (!Number.isFinite(q) || q < 0) return;
  const factor = q / (b.per || 1);
  const v = {}; for (const x of 'kpfc') v[x] = b[x] * factor;
  const suffix = b.unit === 'г' ? ` · ${fmt(q)} г` : q !== 1 ? ` × ${fmt(q)}` : '';
  v.name = b.name + suffix;
  fill(v, $('approx').checked);
}
$('qty').addEventListener('input', applyQty);

// photo
async function readPhoto(file) {
  if (!file) return;
  try {
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, 1024 / Math.max(im.width, im.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(im.width * scale); cv.height = Math.round(im.height * scale);
    cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
    meal.photo = cv.toDataURL('image/jpeg', .72);
    $('preview').src = meal.photo; $('preview').hidden = false;
    if (ai.aiReady()) runAI();
    else toast('Фото добавлено. Подключи AI или посчитай через ChatGPT.');
  } catch { toast('Не удалось открыть фото'); }
}
for (const id of ['photoCam', 'photoLib']) $(id).addEventListener('change', e => { readPhoto(e.target.files[0]); e.target.value = ''; });

// AI
function memoryRules() { return state.memory.filter(m => m.note).map(m => `${m.name}: ${m.note}`).slice(0, 30); }
async function runAI() {
  if (!ai.aiReady()) { $('manualAI').open = true; toast('Подключи AI-сервер в настройках или используй ChatGPT вручную'); return; }
  const text = $('description').value.trim();
  if (!text && !meal.photo) { toast('Добавь фото или описание'); return; }
  const btn = $('aiBtn'); btn.disabled = true; const label = btn.querySelector('span').textContent;
  btn.querySelector('span').replaceChildren(el('span', 'spinner'), document.createTextNode(' Считаю…'));
  try {
    const r = await ai.analyze({ text, image: meal.mode === 'photo' || meal.photo ? meal.photo : '', rules: memoryRules() });
    showAIResult(r);
  } catch (e) { toast(e.message || 'Ошибка AI', 4500); }
  finally { btn.disabled = false; btn.querySelector('span').textContent = label; }
}
function showAIResult(r) {
  const t = r.total || sum(r.items || []);
  const box = $('aiResult'); box.replaceChildren(); box.hidden = false;
  const head = el('div'); head.append(el('b', '', r.name || 'Результат'), el('span', 'small', `  · уверенность: ${({ high: 'высокая', medium: 'средняя', low: 'низкая' })[r.confidence] || r.confidence || '—'}`));
  box.append(head);
  if (r.items?.length) {
    const ul = el('ul', 'result');
    for (const it of r.items) { const li = el('li'); li.append(el('span', '', it.name + (it.grams ? ` · ${fmt(it.grams)} г` : '')), el('span', 'small', `${Math.round(it.k)} ккал · Б${fmt(it.p)} Ж${fmt(it.f)} У${fmt(it.c)}`)); ul.append(li); }
    box.append(ul);
  }
  if (r.notes) box.append(el('p', 'note', r.notes));
  setBase({ name: r.name || 'Блюдо', unit: 'порция', per: 1, k: t.k, p: t.p, f: t.f, c: t.c }, 1);
  $('approx').checked = true;
}

// voice
async function toggleVoice() {
  if (meal.recorder) {
    const rec = meal.recorder; meal.recorder = null; setRec(false, 'Расшифровываю…');
    try {
      const blob = await rec.stop();
      const { text } = await ai.transcribe(blob);
      if (!text) throw new Error('Не удалось разобрать речь');
      $('description').value = ($('description').value ? $('description').value + ' ' : '') + text;
      $('recHint').textContent = 'Готово. Считаю КБЖУ…';
      await runAI();
      $('recHint').textContent = 'Можно дополнить и записать ещё раз';
    } catch (e) { $('recHint').textContent = 'Нажми и скажи, что съел'; toast(e.message, 4500); }
    return;
  }
  if (meal.dictation) { meal.dictation.stop(); return; }
  if (ai.aiReady() && ai.canRecord()) {
    try { meal.recorder = await ai.startRecording(); setRec(true, 'Говори… нажми ещё раз, чтобы закончить'); }
    catch { toast('Нет доступа к микрофону. Разреши его в настройках Safari.', 5000); }
    return;
  }
  meal.dictation = ai.browserDictation(t => { $('description').value = ($('description').value ? $('description').value + ' ' : '') + t; },
    ok => { meal.dictation = null; setRec(false, ok ? 'Проверь текст и нажми «По шаблонам» или заполни КБЖУ' : 'Нажми и скажи, что съел'); });
  if (meal.dictation) setRec(true, 'Слушаю…');
  else { $('description').focus(); toast('Используй 🎙 на клавиатуре iPhone для диктовки', 4000); }
}
function setRec(on, hint) { $('recBtn').classList.toggle('live', on); $('recBtn').querySelector('use').setAttribute('href', on ? '#i-stop' : '#i-mic'); if (hint) $('recHint').textContent = hint; }
function stopVoice(cancel) {
  if (meal.recorder) { if (cancel) meal.recorder.cancel(); meal.recorder = null; }
  if (meal.dictation) { try { meal.dictation.abort(); } catch {} meal.dictation = null; }
  setRec(false, 'Нажми и скажи, что съел');
}
$('recBtn').addEventListener('click', toggleVoice);

// templates (local, offline): "грудка 150 г, капучино 2, LPN"
function stem(s) { return s.toLowerCase().replace(/[^a-zа-яё0-9 ]/gi, ' ').split(/\s+/).filter(w => w.length > 2).map(w => w.slice(0, Math.max(4, w.length - 2))); }
function estimateFromTemplates() {
  const t = $('description').value.trim(); if (!t) return toast('Опиши, что съел');
  const parts = t.split(/[,;\n+]|\sи\s/i).map(s => s.trim()).filter(Boolean);
  const pool = state.memory.filter(m => Number.isFinite(m.k));
  const found = [], missing = [];
  for (const part of parts) {
    const low = part.toLowerCase();
    const m = pool.find(x => stem(x.name).some(w => low.includes(w)));
    if (!m) { missing.push(part); continue; }
    const unit = m.unit || 'порция', per = m.per || (unit === 'г' ? 100 : 1);
    const g = low.match(/(\d+(?:[.,]\d+)?)\s*(?:грамм[а-яё]*|гр?)(?![а-яё])/i), n = low.match(/(?:^|\s|×|x|х)(\d+(?:[.,]\d+)?)(?!\s*(?:\d|[.,]\d|г(?:р|рамм[а-яё]*)?(?![а-яё])|мл))/i);
    let q = unit === 'г' ? (g ? +g[1].replace(',', '.') : null) : n ? +n[1].replace(',', '.') : /(^|\s)дв[аеу](?![а-яё])/.test(low) ? 2 : /(^|\s)три(?![а-яё])/.test(low) ? 3 : 1;
    if (q == null) { missing.push(part + ' (укажи граммы)'); continue; }
    found.push({ m, q, factor: q / per });
  }
  if (!found.length) return toast('Нет подходящих шаблонов в Memory. Попробуй AI или базу продуктов.', 4000);
  if (found.length === 1 && !missing.length) {
    const { m, q } = found[0]; setBase({ name: m.name, unit: m.unit || 'порция', per: m.per || 1, k: m.k, p: m.p, f: m.f, c: m.c }, q);
  } else {
    const v = { k: 0, p: 0, f: 0, c: 0 }; for (const { m, factor } of found) for (const x of 'kpfc') v[x] += m[x] * factor;
    v.name = found.map(({ m, q }) => m.name + (m.unit === 'г' ? ` ${q} г` : q !== 1 ? ` × ${q}` : '')).join(' + ');
    meal.base = null; $('qtyBox').hidden = true; fill(v);
  }
  toast(missing.length ? 'Не нашёл: ' + missing.join(', ') + '. Добавь вручную.' : 'Посчитано по шаблонам. Проверь значения.', 4500);
}

// product database / memory picker
let dbSrc = 'memory';
document.querySelectorAll('#dbSeg button').forEach(b => b.addEventListener('click', () => {
  dbSrc = b.dataset.src; document.querySelectorAll('#dbSeg button').forEach(x => x.classList.toggle('on', x === b));
  $('dbQuery').placeholder = dbSrc === 'off' ? 'Название или штрихкод' : 'Поиск в твоих шаблонах';
  renderDbResults();
}));
$('dbForm').addEventListener('submit', e => { e.preventDefault(); renderDbResults(); });
$('dbQuery').addEventListener('input', () => { if (dbSrc === 'memory') renderDbResults(); });
async function renderDbResults() {
  const box = $('dbResults'), q = $('dbQuery').value.trim();
  const show = list => {
    box.replaceChildren(); box.hidden = false;
    if (!list.length) { box.append(el('p', 'emptymsg', q ? 'Ничего не найдено' : 'Шаблонов пока нет')); return; }
    for (const it of list.slice(0, 24)) {
      const r = el('button', 'row'); r.type = 'button';
      const n = el('div', 'rowmain'); n.append(el('b', '', it.name), el('small', '', [it.brand, `${fmt(it.k)} ккал · Б${fmt(it.p)} Ж${fmt(it.f)} У${fmt(it.c)} на ${it.per} ${it.unit}`].filter(Boolean).join(' · ')));
      r.append(n, el('span', 'chev', '＋'));
      r.addEventListener('click', () => pickFood(it));
      box.append(r);
    }
  };
  if (dbSrc === 'memory') {
    const ql = q.toLowerCase();
    return show(state.memory.filter(m => Number.isFinite(m.k) && (!ql || m.name.toLowerCase().includes(ql))).map(m => ({ ...m, unit: m.unit || 'порция', per: m.per || 1 })));
  }
  if (!q) { box.hidden = true; return; }
  box.hidden = false; box.replaceChildren(el('p', 'emptymsg', 'Ищу в Open Food Facts…'));
  meal.ctl?.abort(); meal.ctl = new AbortController();
  try { show(await searchFoods(q, { signal: meal.ctl.signal })); }
  catch (e) { if (e.name !== 'AbortError') box.replaceChildren(el('p', 'emptymsg', navigator.onLine ? (e.message || 'База недоступна') : 'Нет интернета')); }
}
function pickFood(it) {
  const qty = it.unit === 'г' ? (it.serving || it.per) : 1;
  setBase({ name: it.name + (it.brand ? ` (${it.brand})` : ''), unit: it.unit, per: it.per, k: it.k, p: it.p, f: it.f, c: it.c }, qty);
  $('approx').checked = it.source === 'off' ? false : !!it.approx;
  $('qty').focus({ preventScroll: true }); $('qty').select?.();
  $('qtyBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

$('mealForm').addEventListener('submit', e => {
  e.preventDefault();
  const arr = state.days[selected] || [], old = arr.find(x => x.id === meal.editing);
  const m = { id: meal.editing || uid(), name: $('name').value.trim(), description: $('description').value.trim(), approx: $('approx').checked, photo: meal.photo, icon: old?.icon || '🍽', t: old?.t || Date.now() };
  for (const x of 'kpfc') m[x] = Number($(x).value);
  if (!m.name || !'kpfc'.split('').every(x => Number.isFinite(m[x]) && m[x] >= 0)) return toast('Заполни название и КБЖУ');
  if (meal.base) { m.base = meal.base; m.qty = Number($('qty').value); }
  state.days[selected] = meal.editing ? arr.map(x => x.id === meal.editing ? m : x) : [...arr, m];
  if ($('toMemory').checked) {
    const b = meal.base && meal.base.unit === 'г' ? meal.base : { name: m.name, unit: 'порция', per: 1, k: m.k, p: m.p, f: m.f, c: m.c };
    state.memory.push({ id: uid(), name: b.name, note: m.description, unit: b.unit, per: b.per, k: fmt(b.k), p: fmt(b.p), f: fmt(b.f), c: fmt(b.c) });
  }
  persist(); store.requestPersist(); renderTrack(); closeSheet($('mealSheet'));
  toast(meal.editing ? 'Запись обновлена' : 'Добавлено: ' + Math.round(m.k) + ' ккал');
});
$('deleteMeal').addEventListener('click', () => {
  if (!meal.editing || !confirm('Удалить запись?')) return;
  state.days[selected] = (state.days[selected] || []).filter(x => x.id !== meal.editing);
  if (!state.days[selected].length) delete state.days[selected];
  persist(); renderTrack(); closeSheet($('mealSheet')); toast('Удалено');
});
$('mealSheet').addEventListener('close', () => { stopVoice(true); meal.ctl?.abort(); });
document.querySelectorAll('#modeSeg button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

function applyJSON() {
  try {
    const m = JSON.parse($('aiJson').value.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    if (typeof m.name !== 'string' || !m.name.trim() || !'kpfc'.split('').every(x => typeof m[x] === 'number' && m[x] >= 0)) throw 0;
    setBase({ name: m.name, unit: 'порция', per: 1, k: m.k, p: m.p, f: m.f, c: m.c }, 1); toast('КБЖУ заполнены');
  } catch { toast('Нужен JSON с name, k, p, f, c'); }
}
async function copyPrompt() {
  const txt = ai.chatgptPrompt($('description').value.trim(), memoryRules());
  try { await navigator.clipboard.writeText(txt); toast('Запрос скопирован'); } catch { window.prompt('Скопируй запрос для ChatGPT', txt); }
}

// ---------- generic form sheet ----------
function formSheet(title, fields, onSubmit, extra) {
  $('formTitle').textContent = title;
  const f = $('genericForm'); f.replaceChildren();
  for (const a of fields) {
    const id = 'gf-' + a.name, l = el('label', 'f', a.label); l.htmlFor = id;
    let v;
    if (a.type === 'select') { v = el('select'); for (const o of a.options) { const op = el('option', '', o); op.value = o; v.append(op); } }
    else { v = el(a.type === 'textarea' ? 'textarea' : 'input'); if (a.type !== 'textarea') v.type = a.type || 'text'; }
    v.id = id; v.name = a.name; v.value = a.value ?? '';
    if (a.required) v.required = true; if (a.min !== undefined) v.min = a.min; if (a.max !== undefined) v.max = a.max;
    if (a.type === 'number') { v.step = a.step || 'any'; v.inputMode = 'decimal'; }
    if (a.placeholder) v.placeholder = a.placeholder;
    f.append(l, v);
  }
  const row = el('div', 'btnrow'); row.style.marginTop = '16px';
  const b = el('button', 'btn primary', 'Сохранить'); b.type = 'submit'; row.append(b);
  if (extra) { const d = el('button', 'btn danger', extra.label); d.type = 'button'; d.onclick = () => { if (extra.run() !== false) { persist(); renderPage(); closeSheet($('formSheet')); } }; row.append(d); }
  f.append(row);
  f.onsubmit = e => { e.preventDefault(); if (onSubmit(Object.fromEntries(new FormData(f))) === false) return; persist(); renderPage(); closeSheet($('formSheet')); };
  openSheet($('formSheet'));
}
const confirmRemove = (key, id) => () => { if (!confirm('Удалить?')) return false; state[key] = state[key].filter(a => a.id !== id); };

// ---------- MEMORY ----------
function renderMemory() {
  const box = $('memoryList'); box.replaceChildren();
  if (!state.memory.length) box.append(el('p', 'emptymsg', 'Память пуста. Добавь любимые блюда и правила.'));
  for (const a of state.memory) {
    const r = el('div', 'row');
    const n = el('div', 'rowmain'); n.append(el('b', '', a.name));
    n.append(el('small', '', Number.isFinite(a.k) ? `${fmt(a.k)} ккал · Б${fmt(a.p)} Ж${fmt(a.f)} У${fmt(a.c)} на ${a.per || 1} ${a.unit || 'порция'}` : 'Правило'));
    if (a.note) n.append(el('small', '', a.note));
    n.style.cursor = 'pointer'; n.onclick = () => openMemory(a.id);
    r.append(n);
    if (Number.isFinite(a.k)) { const add = el('button', 'btn tinted sm', '＋ В дневник'); add.type = 'button'; add.onclick = () => useMemory(a); r.append(add); }
    box.append(r);
  }
}
function openMemory(id) {
  const m = state.memory.find(a => a.id === id) || {};
  formSheet(id ? 'Шаблон' : 'Новая запись памяти', [
    { name: 'name', label: 'Название', required: true, value: m.name },
    { name: 'note', label: 'Правило или состав (учитывается AI)', type: 'textarea', value: m.note, placeholder: 'Например: грудку взвешиваю сырой' },
    { name: 'unit', label: 'Единица', type: 'select', options: ['порция', 'г', 'шт', 'мл'], value: m.unit || 'порция' },
    { name: 'per', label: 'КБЖУ указаны на (кол-во единиц)', type: 'number', min: 0.01, value: m.per ?? 1 },
    ...'kpfc'.split('').map((x, i) => ({ name: x, label: ['Ккал', 'Белки, г', 'Жиры, г', 'Углеводы, г'][i] + ' (необязательно)', type: 'number', min: 0, value: m[x] })),
  ], v => {
    const a = { id: id || uid(), name: v.name.trim(), note: v.note.trim(), unit: v.unit, per: Number(v.per) || 1 };
    if ('kpfc'.split('').every(x => v[x] !== '')) for (const x of 'kpfc') a[x] = Number(v[x]);
    const i = state.memory.findIndex(x => x.id === a.id);
    if (i >= 0) state.memory[i] = a; else state.memory.push(a);
  }, id ? { label: 'Удалить', run: confirmRemove('memory', id) } : null);
}
function useMemory(m) {
  selected = localDate();
  go('track');
  openMeal('db');
  setBase({ name: m.name, unit: m.unit || 'порция', per: m.per || 1, k: m.k, p: m.p, f: m.f, c: m.c }, m.per || 1);
  $('description').value = m.note || '';
}

// ---------- LAB ----------
function renderLab() {
  const l = $('labList'); l.replaceChildren();
  if (!state.lab.length) {
    const r = el('div', 'card glass');
    r.append(el('b', '', 'Начни с одного изменения'), el('p', 'note', 'Например, 14 дней без вечернего кофе и ежедневная оценка сна. Не меняй несколько привычек одновременно.'));
    const b = el('button', 'btn primary block', 'Создать эксперимент'); b.type = 'button'; b.onclick = () => openLab(); r.append(b); l.append(r);
  }
  const today = localDate();
  for (const a of state.lab) {
    const r = el('div', 'card glass'), end = shift(a.start, a.duration - 1);
    const logs = Object.entries(a.logs || {}).filter(([d]) => d >= a.start && d <= end).sort();
    const n = logs.length, avg = n ? logs.reduce((s, [, v]) => s + v.score, 0) / n : null;
    const status = today > end ? 'Завершён' : today < a.start ? 'Запланирован' : `День ${Math.floor((asDate(today) - asDate(a.start)) / 864e5) + 1} из ${a.duration}`;
    r.append(el('span', 'tag', status), el('h2', '', a.name));
    r.lastChild.style.cssText = 'margin:10px 0 2px;font-size:20px;letter-spacing:-.5px';
    r.append(el('p', 'note', `${a.metric} · ${a.start.split('-').reverse().join('.')} — ${end.split('-').reverse().join('.')} · ${n}/${a.duration} отметок`));
    const bar = el('div', 'progress'), fill = el('i'); fill.style.width = Math.min(100, n / a.duration * 100) + '%'; bar.append(fill); r.append(bar);
    const met = el('div', 'metrics');
    for (const [k, v] of [['До', a.baseline ?? '—'], ['Среднее', avg === null ? '—' : fmt(avg)], ['Изменение', avg !== null && a.baseline != null ? (avg - a.baseline > 0 ? '+' : '') + fmt(avg - a.baseline) : '—'], ['Соблюдение', n ? Math.round(logs.filter(([, v]) => v.adherence === 'да').length / n * 100) + '%' : '—']]) {
      const q = el('div', 'metric glass'); q.append(el('small', '', k), el('b', '', String(v))); met.append(q);
    }
    r.append(met);
    if (n) { const sp = el('div', 'spark'); for (const [d, v] of logs) { const i = el('i'); i.style.height = Math.max(8, v.score * 10) + '%'; i.title = d + ': ' + v.score; sp.append(i); } r.append(sp); }
    if (a.note) r.append(el('p', 'note', a.note));
    const last = Object.entries(a.logs || {}).sort().reverse().slice(0, 3);
    for (const [d, v] of last) { const row = el('div', 'entry'); row.append(el('b', '', `${d.split('-').reverse().join('.')} · ${v.score}/10 · ${v.adherence}`)); if (v.note) row.append(el('p', '', v.note)); row.style.cursor = 'pointer'; row.onclick = () => logLab(a.id, d); r.append(row); }
    const acts = el('div', 'btnrow'); acts.style.marginTop = '12px';
    const b1 = el('button', 'btn primary', 'Отметить день'); b1.type = 'button'; b1.onclick = () => logLab(a.id);
    const b2 = el('button', 'btn ghost', 'Изменить'); b2.type = 'button'; b2.onclick = () => openLab(a.id);
    acts.append(b1, b2); r.append(acts); l.append(r);
  }
  if (state.lab.length) { const b = el('button', 'btn tinted block', '＋ Новый эксперимент'); b.type = 'button'; b.onclick = () => openLab(); l.append(b); }
}
function openLab(id) {
  const a = state.lab.find(x => x.id === id) || {};
  formSheet(id ? 'Эксперимент' : 'Новый эксперимент', [
    { name: 'name', label: 'Что меняю', required: true, value: a.name, placeholder: 'Без кофе после 14:00' },
    { name: 'metric', label: 'Что оцениваю 0–10 (10 — лучше)', required: true, value: a.metric, placeholder: 'Качество сна' },
    { name: 'start', label: 'Дата начала', type: 'date', required: true, value: a.start || localDate() },
    { name: 'duration', label: 'Длительность, дней', type: 'number', min: 1, max: 365, step: 1, required: true, value: a.duration || 14 },
    { name: 'baseline', label: 'Оценка до начала (0–10)', type: 'number', min: 0, max: 10, value: a.baseline },
    { name: 'note', label: 'Что оставляю неизменным', type: 'textarea', value: a.note },
  ], v => {
    const b = { ...a, id: id || uid(), name: v.name.trim(), metric: v.metric.trim(), start: v.start, duration: Math.max(1, Math.round(Number(v.duration))), baseline: v.baseline === '' ? null : Number(v.baseline), note: v.note, logs: a.logs || {} };
    const i = state.lab.findIndex(x => x.id === b.id); if (i >= 0) state.lab[i] = b; else state.lab.push(b);
  }, id ? { label: 'Удалить', run: confirmRemove('lab', id) } : null);
}
function logLab(id, date) {
  const a = state.lab.find(x => x.id === id); if (!a) return;
  const d = date || localDate(), old = a.logs[d] || {};
  formSheet('Отметка · ' + a.name, [
    { name: 'date', label: 'Дата', type: 'date', required: true, value: d },
    { name: 'score', label: a.metric + ' (0–10)', type: 'number', min: 0, max: 10, step: 1, required: true, value: old.score },
    { name: 'adherence', label: 'Следовал плану?', type: 'select', options: ['да', 'частично', 'нет'], value: old.adherence || 'да' },
    { name: 'note', label: 'Заметки', type: 'textarea', value: old.note },
  ], v => { if (v.date !== d) delete a.logs[d]; a.logs[v.date] = { score: Number(v.score), adherence: v.adherence, note: v.note }; },
  date ? { label: 'Удалить', run: () => { delete a.logs[d]; } } : null);
}

// ---------- ECONOMICS ----------
function renderEco() {
  const today = localDate(), month = today.slice(0, 7);
  const monthCosts = state.costs.filter(a => a.date.startsWith(month));
  const total = monthCosts.reduce((s, a) => s + a.amount, 0), daily = state.costs.filter(a => a.date === today).reduce((s, a) => s + a.amount, 0);
  const dayN = Number(today.slice(8));
  const box = $('costSummary'); box.replaceChildren();
  box.append(el('div', 'eyebrow', asDate(today).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }) + ' · IDR'), el('div', 'bigmetric', money(total)));
  const sub = el('div', 'chips'); sub.append(el('span', 'pill', 'Сегодня ' + money(daily)), el('span', 'pill', 'В среднем ' + money(total / dayN) + '/день'));
  const kcalMonth = Object.entries(state.days).filter(([d]) => d.startsWith(month)).reduce((s, [, arr]) => s + sum(arr).k, 0);
  if (kcalMonth && total) sub.append(el('span', 'pill accent', money(total / kcalMonth * 1000) + ' / 1000 ккал'));
  box.append(sub);
  const cats = {}; for (const a of monthCosts) cats[a.category] = (cats[a.category] || 0) + a.amount;
  for (const [k, v] of Object.entries(cats).sort((a, b) => b[1] - a[1])) {
    const r = el('div', 'kv'); r.append(el('span', '', k), el('b', '', money(v) + ` · ${Math.round(v / total * 100)}%`)); box.append(r);
  }
  const cl = $('costList'); cl.replaceChildren();
  if (!state.costs.length) cl.append(el('p', 'emptymsg', 'Расходов пока нет. Нажми ＋ сверху.'));
  for (const a of [...state.costs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60)) {
    const r = el('button', 'row'); r.type = 'button';
    const n = el('div', 'rowmain'); n.append(el('b', '', a.name), el('small', '', a.date.split('-').reverse().join('.') + ' · ' + a.category));
    r.append(n, el('span', 'rowend', money(a.amount)), el('span', 'chev', '›')); r.onclick = () => openCost(a.id); cl.append(r);
  }
  const cp = $('compareList'); cp.replaceChildren();
  const per25 = a => a.price * 2500 / (a.weight * a.protein);
  const sorted = [...state.comparisons].sort((a, b) => per25(a) - per25(b));
  sorted.forEach((a, i) => {
    const r = el('div', 'row'); const n = el('div', 'rowmain');
    n.append(el('b', '', (i === 0 && sorted.length > 1 ? '🏆 ' : '') + a.name), el('small', '', `${money(a.price)} · ${a.weight} г · ${a.protein} г белка/100 г`));
    const del = el('button', 'x', '✕'); del.type = 'button'; del.setAttribute('aria-label', 'Удалить'); del.onclick = () => { if (confirm('Удалить сравнение?')) { state.comparisons = state.comparisons.filter(x => x.id !== a.id); persist(); renderEco(); } };
    r.append(n, el('span', 'rowend', money(per25(a)) + ' / 25 г'), del); cp.append(r);
  });
}
function openCost(id) {
  const a = state.costs.find(x => x.id === id) || {};
  formSheet(id ? 'Расход' : 'Расход на еду', [
    { name: 'name', label: 'Название', required: true, value: a.name, placeholder: 'Обед в кафе' },
    { name: 'amount', label: 'Сумма, IDR', type: 'number', min: 0, required: true, value: a.amount },
    { name: 'date', label: 'Дата', type: 'date', required: true, value: a.date || localDate() },
    { name: 'category', label: 'Категория', type: 'select', options: [...new Set([...CATEGORIES, ...(a.category ? [a.category] : [])])], value: a.category || 'кафе' },
  ], v => {
    const b = { id: id || uid(), name: v.name.trim(), date: v.date, amount: Number(v.amount), category: v.category };
    const i = state.costs.findIndex(x => x.id === b.id); if (i >= 0) state.costs[i] = b; else state.costs.push(b);
  }, id ? { label: 'Удалить', run: confirmRemove('costs', id) } : null);
}
$('compareForm').addEventListener('submit', e => {
  e.preventDefault();
  state.comparisons.push({ id: uid(), name: $('cmpName').value.trim(), price: Number($('cmpPrice').value), weight: Number($('cmpWeight').value), protein: Number($('cmpProtein').value) });
  e.target.reset(); persist(); renderEco(); toast('Добавлено в сравнение');
});

// ---------- ANALYTICS ----------
function renderStats() {
  document.querySelectorAll('#periodSeg button').forEach(b => b.classList.toggle('on', +b.dataset.period === period));
  const end = localDate();
  const dates = Array.from({ length: period }, (_, i) => shift(end, i - period + 1));
  const data = dates.map(d => ({ d, items: state.days[d] || [], s: sum(state.days[d] || []) }));
  const valid = data.filter(x => x.items.length), g = state.goals;
  const max = Math.max(g.k * 1.15, ...data.map(x => x.s.k), 1);
  const bars = $('bars'); bars.replaceChildren();
  const H = 128;
  const line = el('div', 'goalline'); line.style.bottom = (g.k / max * H + 22) + 'px'; bars.append(line);
  for (const x of data) {
    const b = el('div', 'bar'), v = el('i', x.items.length ? (x.s.k > g.k * 1.05 ? 'over' : '') : 'empty');
    v.style.height = (x.items.length ? Math.max(4, x.s.k / max * H) : 4) + 'px';
    if (period > 7) b.style.minWidth = period > 30 ? '9px' : '18px';
    b.title = x.d + ' · ' + (x.items.length ? Math.round(x.s.k) + ' ккал' : 'нет данных');
    b.append(el('span', '', period <= 7 && x.items.length ? Math.round(x.s.k) : ''), v, el('span', '', period <= 30 ? (period <= 7 ? asDate(x.d).toLocaleDateString('ru-RU', { weekday: 'short' }) : x.d.slice(8)) : (x.d.slice(8) === '01' ? x.d.slice(5, 7) : '')));
    b.style.cursor = x.items.length ? 'pointer' : 'default';
    if (x.items.length) b.onclick = () => { selected = x.d; go('track'); };
    bars.append(b);
  }
  if (period > 7) requestAnimationFrame(() => { bars.scrollLeft = bars.scrollWidth; });
  const avg = k => valid.length ? valid.reduce((a, b) => a + b.s[k], 0) / valid.length : null;
  let streak = 0; for (let d = end; state.days[d]?.length; d = shift(d, -1)) streak++;
  const spend = state.costs.filter(c => c.date >= dates[0] && c.date <= end).reduce((s, c) => s + c.amount, 0);
  const m = $('metrics'); m.replaceChildren();
  for (const [n, v] of [
    ['Средние ккал', avg('k') === null ? '—' : Math.round(avg('k'))],
    ['Средний белок', avg('p') === null ? '—' : fmt(avg('p')) + ' г'],
    ['Дней с записями', `${valid.length}/${period}`],
    ['Серия', streak + ' ' + plural(streak, 'день', 'дня', 'дней')],
    ['В цели ккал ±10%', valid.filter(x => Math.abs(x.s.k - g.k) <= g.k * .1).length],
    ['Цель по белку', valid.filter(x => x.s.p >= g.p).length + ' ' + plural(valid.filter(x => x.s.p >= g.p).length, 'день', 'дня', 'дней')],
    ['Расходы за период', money(spend)],
    ['Расход в день', valid.length || spend ? money(spend / period) : '—'],
  ]) { const q = el('div', 'metric glass'); q.append(el('small', '', n), el('b', '', String(v))); m.append(q); }
  const ma = $('macroAvg'); ma.replaceChildren(el('div', 'eyebrow', 'Средние БЖУ vs цель'));
  for (const [key, name, color] of MACROS) {
    const a = avg(key), r = el('div'); r.style.margin = '12px 0 4px';
    const top = el('div', 'kv'); top.style.cssText = 'border:0;padding:0 0 6px'; top.append(el('span', '', name), el('b', '', a === null ? '—' : `${fmt(a)} / ${g[key]} г`));
    const t = el('div', 'track'), f = el('i'); f.style.width = (a ? Math.min(100, a / g[key] * 100) : 0) + '%'; f.style.background = color; t.append(f);
    r.append(top, t); ma.append(r);
  }
  const h = $('history'); h.replaceChildren();
  if (!valid.length) h.append(el('p', 'emptymsg', 'За период записей нет.'));
  for (const x of [...valid].reverse()) {
    const b = el('button', 'row'); b.type = 'button';
    const n = el('div', 'rowmain'); n.append(el('b', '', dayText(x.d)), el('small', '', `Б ${fmt(x.s.p)} · Ж ${fmt(x.s.f)} · У ${fmt(x.s.c)} · ${x.items.length} зап.`));
    b.append(n, el('span', 'rowend', Math.round(x.s.k) + ' ккал'), el('span', 'chev', '›'));
    b.onclick = () => { selected = x.d; go('track'); }; h.append(b);
  }
}
document.querySelectorAll('#periodSeg button').forEach(b => b.addEventListener('click', () => { period = +b.dataset.period; renderStats(); }));

// ---------- SETTINGS ----------
async function renderSettings() {
  for (const x of 'kpfc') $('g' + x).value = state.goals[x];
  goalCheck();
  const s = store.getSettings(); $('aiUrl').value = s.aiUrl || ''; $('aiToken').value = s.aiToken || '';
  $('aiState').textContent = ai.aiReady() ? 'Сервер указан. Нажми «Проверить».' : 'Не подключено.';
  const info = await store.storageInfo();
  const days = Object.keys(state.days).length, meals = Object.values(state.days).reduce((a, b) => a + b.length, 0);
  $('storageInfo').textContent = `Хранится на этом устройстве (${info.backend === 'indexeddb' ? 'IndexedDB' : 'localStorage'}${info.persisted ? ', защищено от автоочистки' : ''}). ${meals} ${plural(meals, 'запись', 'записи', 'записей')} за ${days} ${plural(days, 'день', 'дня', 'дней')}` + (info.usage != null ? `, занято ${(info.usage / 1048576).toFixed(1)} МБ.` : '.') + ' Делай экспорт раз в неделю — это твоя резервная копия.';
  $('version').textContent = 'FUEL ' + VERSION;
}
function goalCheck() {
  const k = +$('gk').value, kk = 4 * +$('gp').value + 9 * +$('gf').value + 4 * +$('gc').value;
  $('goalCheck').textContent = kk ? `БЖУ по формуле 4/9/4 = ${Math.round(kk)} ккал${Math.abs(kk - k) > k * .05 ? ` (цель ${k} — расхождение ${Math.round(kk - k)})` : ' ✓ совпадает с целью'}` : '';
}
for (const x of 'kpfc') $('g' + x).addEventListener('input', goalCheck);
$('goalsForm').addEventListener('submit', e => { e.preventDefault(); for (const x of 'kpfc') state.goals[x] = Number($('g' + x).value); persist(); toast('Цели сохранены'); });
$('aiForm').addEventListener('submit', e => {
  e.preventDefault();
  let url = $('aiUrl').value.trim(); if (url && !/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) url = 'https://' + url.replace(/^\w+:\/\//, '');
  store.setSettings({ ...store.getSettings(), aiUrl: url, aiToken: $('aiToken').value.trim() });
  $('aiUrl').value = url; toast(url ? 'Сохранено' : 'AI отключён'); testAI();
});
async function testAI() {
  if (!ai.aiReady()) { $('aiState').textContent = 'Не подключено.'; return; }
  $('aiState').textContent = 'Проверяю…';
  try { const h = await ai.health(); $('aiState').textContent = `✓ Подключено · модели: ${h.vision || '?'} / ${h.transcribe || '?'}`; }
  catch (e) { $('aiState').textContent = '✕ ' + e.message; }
}
async function exportData() {
  await store.flush();
  const name = 'fuel-backup-' + localDate() + '.json', blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'FUEL backup' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const url = URL.createObjectURL(blob), a = el('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
$('importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const x = JSON.parse(await file.text());
    if (!store.validateBackup(x)) throw 0;
    if (!confirm('Заменить текущие данные данными из файла?')) return;
    state = store.normalize(x); await store.save(state, { now: true }); toast('Данные импортированы'); renderSettings();
  } catch { toast('Не удалось прочитать резервную копию'); }
});
async function wipeAll() {
  if (!confirm('Стереть дневник, память, эксперименты и расходы на этом устройстве? Это нельзя отменить.')) return;
  await store.wipe(); state = store.blankState(); await store.save(state, { now: true }); toast('Данные стёрты'); go('track');
}
async function shareApp() {
  const url = location.href.split('#')[0];
  if (navigator.share) { try { await navigator.share({ title: 'FUEL.', text: 'Дневник питания FUEL.', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Ссылка скопирована'); } catch { window.prompt('Ссылка', url); }
}

// ---------- events ----------
const ACTIONS = {
  'day-prev': () => { selected = shift(selected, -1); renderTrack(); },
  'day-next': () => { selected = shift(selected, 1); renderTrack(); },
  'memory-new': () => openMemory(), 'lab-new': () => openLab(), 'cost-new': () => openCost(),
  'ai-analyze': runAI, templates: estimateFromTemplates, 'copy-prompt': copyPrompt, 'apply-json': applyJSON,
  'ai-test': testAI, export: exportData, wipe: wipeAll, 'share-app': shareApp,
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],[data-go],[data-add],[data-close]'); if (!t) return;
  if (t.dataset.go) go(t.dataset.go);
  else if (t.dataset.add) { if (current() !== 'track') go('track'); openMeal(t.dataset.add); }
  else if (t.hasAttribute('data-close')) closeSheet(t.closest('dialog'));
  else ACTIONS[t.dataset.act]?.();
});
$('day').addEventListener('change', e => { if (e.target.value) { selected = e.target.value; renderTrack(); } });
// tap on backdrop closes a sheet
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) closeSheet(d); });
// midnight rollover while app stays open
let lastToday = localDate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && localDate() !== lastToday) { if (selected === lastToday) selected = localDate(); lastToday = localDate(); renderPage(); } });

// ---------- boot ----------
(async () => {
  state = await store.load();
  await store.save(state, { now: true });
  go(location.hash.slice(1) || 'track', { push: false });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'activated' && hadController) toast('FUEL обновлён до новой версии'); }); });
    }).catch(() => {});
  }
  window.__fuel = { get state() { return state; }, store, VERSION };
})();
