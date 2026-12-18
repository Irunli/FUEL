import * as store from './store.js?v=252';
import * as ai from './ai.js?v=252';
import { searchFoods } from './foods.js?v=252';

const VERSION = '2.5.2';
const $ = id => document.getElementById(id);
const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined && txt !== null) n.textContent = txt; return n; };
const btn = (cls, txt, fn) => { const b = el('button', cls, txt); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; };
const fmt = n => Math.round((Number(n) || 0) * 10) / 10;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const asDate = s => new Date(s + 'T12:00:00');
const shift = (s, n) => { const d = asDate(s); d.setDate(d.getDate() + n); return localDate(d); };
const sum = (items = []) => items.reduce((a, b) => { for (const x of 'kpfc') a[x] += Number(b[x]) || 0; return a; }, { k: 0, p: 0, f: 0, c: 0 });
const money = v => Math.round(v || 0).toLocaleString('ru-RU') + ' Rp';
const plural = (n, a, b, c) => { n = Math.abs(Math.round(n)) % 100; const d = n % 10; return n > 10 && n < 20 ? c : d > 1 && d < 5 ? b : d === 1 ? a : c; };
const num = v => { const x = Number(String(v).replace(',', '.')); return Number.isFinite(x) && x >= 0 ? x : 0; };
const MACROS = [['p', 'Белки', 'var(--p)'], ['f', 'Жиры', 'var(--f)'], ['c', 'Углеводы', 'var(--c)']];
const MT = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' };
const MT_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'];
const CATEGORIES = ['кафе', 'продукты', 'доставка', 'добавки', 'другое'];
const LAB_CHANGES = ['Без молочки', 'Без сахара', 'Без кофе после 14:00', 'Без глютена', 'Без алкоголя', 'Больше белка'];
const LAB_METRICS = ['Кожа', 'Сон', 'Энергия', 'Настроение', 'Пищеварение', 'Вздутие', 'Тяга к сладкому'];

let state, selected = localDate(), period = 7;
const undoMap = new Map();

// ---------- infra ----------
const persist = () => store.save(state);
function toast(t, opts = {}) {
  const n = $('toast'), a = $('toastAct');
  $('toastText').textContent = t; n.hidden = false; n.classList.remove('show'); void n.offsetWidth; n.classList.add('show');
  a.hidden = !opts.action; a.textContent = opts.action || ''; a.onclick = opts.action ? () => { n.hidden = true; opts.fn(); } : null;
  clearTimeout(toast.t); toast.t = setTimeout(() => { n.hidden = true; }, opts.ms || (opts.action ? 5000 : 2800));
}
window.addEventListener('fuel:save-error', () => toast('Не удалось сохранить. Сделай экспорт данных.', { ms: 5000 }));
function sheet(title, build) {
  $('sheetTitle').textContent = title;
  const c = $('sheetContent'); c.replaceChildren(); build(c);
  const d = $('sheet'); if (!d.open) d.showModal(); d.querySelector('.sheetbody').scrollTop = 0;
  return c;
}
const closeSheet = () => { const d = $('sheet'); if (d.open) d.close(); d.style.bottom = ''; d.querySelector('.sheetbody').style.maxHeight = ''; };
function field(label, input) { const w = el('div'); const l = el('label', 'f', label); if (input.id) l.htmlFor = input.id; w.append(l, input); return w; }
function inp(type, value, attrs = {}) { const i = el('input'); i.type = type; if (value !== undefined && value !== null) i.value = value; Object.assign(i, attrs); if (type === 'number') { i.inputMode = 'decimal'; i.step = attrs.step || 'any'; } return i; }
function seg(options, value, onChange) {
  const s = el('div', 'seg glass');
  for (const [v, label] of options) { const b = btn(v === value ? 'on' : '', label, () => { s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); s.value = v; onChange?.(v); }); s.append(b); }
  s.value = value; return s;
}
function chips(options, selectedSet, { multi = true, onChange } = {}) {
  const w = el('div', 'qchips');
  for (const o of options) {
    const b = btn(selectedSet.has(o) ? 'on' : '', o, () => {
      if (multi) { selectedSet.has(o) ? selectedSet.delete(o) : selectedSet.add(o); b.classList.toggle('on'); }
      else { selectedSet.clear(); selectedSet.add(o); w.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }
      onChange?.();
    });
    w.append(b);
  }
  return w;
}
async function compress(file, max, q) {
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const draw = m => { const s = Math.min(1, m / Math.max(im.width, im.height)); const cv = document.createElement('canvas'); cv.width = Math.round(im.width * s); cv.height = Math.round(im.height * s); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q); };
  return { full: draw(max), mid: draw(Math.min(max, 900)), thumb: draw(360) };
}

// ---------- navigation ----------
const PAGES = ['track', 'dishes', 'lab', 'eco', 'stats', 'settings'];
function go(page, { push = true } = {}) {
  if (page === 'memory') page = 'dishes';
  if (page !== 'chat' && !PAGES.includes(page)) page = 'chat';
  const isChat = page === 'chat';
  for (const p of PAGES) $('page-' + p).hidden = isChat || p !== page;
  $('chat').hidden = !isChat; document.body.classList.toggle('chathome', isChat);
  document.querySelectorAll('.tabbar [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === page));
  $('dock').hidden = !(isChat || page === 'track');
  if (isChat) { $('mini').hidden = true; if (push && location.hash !== '#chat') history.replaceState(null, '', '#chat'); renderChat(); return; }
  if (page !== 'track') $('mini').hidden = true;
  if (push && location.hash.slice(1) !== page) history.replaceState(null, '', '#' + page);
  renderPage(page);
  scrollTo(0, 0);
}
const current = () => PAGES.find(p => !$('page-' + p).hidden) || 'track';
function renderPage(p = current()) {
  ({ track: renderTrack, dishes: renderDishes, lab: renderLab, eco: renderEco, stats: renderStats, settings: renderSettings })[p]();
}
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h.startsWith('health')) return importHealth(h); go(h, { push: false }); });

// ---------- TODAY ----------
function dayText(d) {
  const t = localDate(), base = asDate(d).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
  const tail = base.split(', ').slice(1).join(', ');
  return d === t ? 'Сегодня, ' + tail : d === shift(t, -1) ? 'Вчера, ' + tail : base;
}
const dayMeals = (d = selected) => state.days[d] || [];
function renderTrack() {
  const items = dayMeals(), s = sum(items), g = state.goals;
  $('day').value = selected; $('dayText').textContent = dayText(selected);
  $('total').textContent = Math.round(s.k);
  const over = s.k > g.k;
  $('remainLabel').textContent = over ? 'Сверх цели' : 'Осталось';
  $('remain').textContent = Math.round(Math.abs(g.k - s.k)).toLocaleString('ru-RU');
  $('goalText').textContent = 'ккал из ' + g.k.toLocaleString('ru-RU');
  $('ring').setAttribute('stroke-dasharray', `${Math.min(s.k / g.k, 1) * 408.4} 408.4`);
  $('ring').setAttribute('stroke', s.k > g.k * 1.05 ? 'var(--f)' : 'var(--accent)');
  $('ring').style.opacity = s.k > 0 ? 1 : 0;
  const mac = $('macros'); mac.replaceChildren();
  for (const [key, name, color] of MACROS) {
    const a = el('div', 'macro'); a.append(el('span', 'small', name));
    const b = el('strong', '', Math.round(s[key]) + ' '); b.append(el('small', '', '/ ' + g[key] + ' г')); a.append(b);
    const t = el('div', 'track'), f = el('i'); f.style.width = Math.min(100, s[key] / g[key] * 100) + '%'; f.style.background = color; t.append(f); a.append(t); mac.append(a);
  }
  $('miniK').textContent = `${Math.round(s.k)} / ${g.k} ккал`;
  $('miniM').textContent = `Б ${Math.round(s.p)}/${g.p} · Ж ${Math.round(s.f)}/${g.f} · У ${Math.round(s.c)}/${g.c}`;
  $('miniR').textContent = over ? `+${Math.round(s.k - g.k)}` : `−${Math.round(g.k - s.k)}`;
  $('miniRing').setAttribute('stroke-dasharray', `${Math.min(s.k / g.k, 1) * 94.2} 94.2`);
  renderNudges(); renderQuick();
  const box = $('meals'); box.replaceChildren();
  for (const mt of MT_ORDER) {
    const list = items.filter(m => (m.meal || 'snack') === mt);
    const card = el('div', 'card tight glass mealcard'), head = el('div', 'mhead');
    const ttl = el('div', 'mt'); ttl.append(el('b', '', MT[mt]), el('span', '', list.length ? Math.round(sum(list).k) + ' ккал' : ''));
    const plus = btn('mplus', '', () => openManual('', mt)); plus.innerHTML = '<svg><use href="#i-plus"/></svg>'; plus.setAttribute('aria-label', 'Добавить в ' + MT[mt].toLowerCase());
    head.append(ttl, plus); card.append(head);
    for (const m of list) card.append(swipeable(mealRow(m, () => openMealEdit(m.id)), () => deleteWithUndo(m)));
    box.append(card);
  }
  if (!items.length) box.append(el('p', 'note center', 'Сфоткай или надиктуй внизу — тренер сам разложит по приёмам. Или жми ＋ у нужного приёма.'));
  const chat = state.chats[selected] || [], last = [...chat].reverse().find(x => x.role === 'ai' && !x.error);
  $('chatLink').hidden = !chat.length;
  $('chatLinkText').textContent = last ? last.text : 'Чат с тренером';
}
function mealRow(m, onClick) {
  const r = el('button', 'row'); r.type = 'button';
  let pic; if (m.photo) { pic = el('img', 'thumb'); pic.src = m.photo; pic.alt = ''; } else pic = el('div', 'thumb', m.icon || ({ ai: '✨', dish: '★', off: '▦' })[m.source] || '🍽');
  const n = el('div', 'rowmain'); n.append(el('b', '', m.name), el('small', '', `Б ${Math.round(m.p)} · Ж ${Math.round(m.f)} · У ${Math.round(m.c)}${m.approx ? ' · ≈' : ''}`));
  r.append(pic, n, el('span', 'rowend', Math.round(m.k) + ' ккал'), el('span', 'chev', '›'));
  r.addEventListener('click', onClick); return r;
}
function deleteWithUndo(m) {
  const date = selected, snap = { ...m };
  removeMeal(m.id, date);
  toast('Удалено: ' + m.name, { action: 'Вернуть', fn: () => { (state.days[date] ||= []).push(snap); state.days[date].sort((a, b) => (a.t || 0) - (b.t || 0)); persist(); renderPage(); } });
}
let openSwipe = null;
function swipeable(row, onDelete) {
  const w = el('div', 'swipe'); const del = btn('swdel', 'Удалить', () => { w.classList.add('gone'); setTimeout(onDelete, 180); });
  w.append(del, row);
  let x0 = 0, y0 = 0, dx = 0, base = 0, drag = false, decided = false, moved = false;
  const set = (v, anim) => {
    row.style.transition = anim ? 'transform .22s cubic-bezier(.2,.9,.25,1)' : 'none'; row.style.transform = v ? `translateX(${v}px)` : '';
    del.style.opacity = Math.min(1, Math.max(0, -v / 70)); w.classList.toggle('act', v < 0);
  };
  const close = () => { set(0, true); base = 0; if (openSwipe === close) openSwipe = null; };
  row.addEventListener('touchstart', e => { if (openSwipe && openSwipe !== close) openSwipe(); const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; drag = false; decided = false; moved = false; }, { passive: true });
  row.addEventListener('touchmove', e => {
    const t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
    if (!decided) { if (Math.abs(mx) < 8 && Math.abs(my) < 8) return; decided = true; drag = Math.abs(mx) > Math.abs(my) * 1.2; }
    if (!drag) return; e.preventDefault(); moved = true;
    dx = Math.min(0, base + mx); set(dx < -96 ? -96 + (dx + 96) * .6 : dx);
  }, { passive: false });
  row.addEventListener('touchend', () => {
    if (!drag) return;
    if (dx < -170) { set(-w.offsetWidth, true); w.classList.add('gone'); setTimeout(onDelete, 200); }
    else if (dx < -45) { set(-96, true); base = -96; openSwipe = close; }
    else close();
  });
  row.addEventListener('click', e => { if (moved || base) { e.stopImmediatePropagation(); e.preventDefault(); moved = false; if (base) close(); } }, true);
  return w;
}
function renderNudges() {
  const box = $('nudges'); box.replaceChildren();
  const today = localDate();
  if (selected !== today) return;
  // gentle return after a break — no streaks, no guilt
  const dates = Object.keys(state.days).filter(d => state.days[d]?.length && d < today).sort();
  const lastD = dates[dates.length - 1];
  if (!dayMeals().length && lastD && (asDate(today) - asDate(lastD)) / 864e5 >= 3) {
    const n = el('div', 'nudge glass'); const ic = el('div', 'ic', '👋'); const t = el('div');
    t.append(el('b', '', 'С возвращением'), el('small', '', 'Пропуски не считаются нулём и ничего не портят. Начни с того, что съел сегодня.')); n.append(ic, t); box.append(n);
  }
  for (const l of state.lab) {
    const end = shift(l.start, l.duration - 1);
    if (today < l.start || today > end || l.logs[today]) continue;
    const n = btn('nudge glass'); const ic = el('div', 'ic'); ic.innerHTML = '<svg><use href="#i-lab"/></svg>';
    const t = el('div'); t.append(el('b', '', 'Lab · ' + l.name), el('small', '', 'Как сегодня ' + l.metrics.map(m => m.name.toLowerCase()).join(', ') + '? 10 секунд'));
    n.append(ic, t, el('span', 'chev', '›')); n.onclick = () => openCheckin(l.id); box.append(n);
  }
}
function renderQuick() {
  const row = $('quick'); row.replaceChildren();
  const y = dayMeals(shift(selected, -1));
  if (y.length && dayMeals().length < y.length) {
    const c = btn('chip glass'); c.innerHTML = '<svg><use href="#i-repeat"/></svg>'; c.append('Как вчера ', el('small', '', Math.round(sum(y).k) + ' ккал'));
    c.onclick = repeatYesterday; row.append(c);
  }
  const dishes = state.memory.filter(d => Number.isFinite(d.k)).sort((a, b) => (b.uses || 0) - (a.uses || 0) || (b.lastUsed || 0) - (a.lastUsed || 0)).slice(0, 8);
  for (const d of dishes) {
    const q = d.lastQty ?? d.per, kk = Math.round(d.k * q / (d.per || 1));
    const c = btn('chip glass', '＋ ' + d.name + ' '); c.append(el('small', '', kk + ''));
    const byWeight = d.unit === 'г' || d.unit === 'мл';
    c.onclick = byWeight ? () => portionForm({ ...d, kind: 'dish' }, null) : () => { const id = addFromDish(d, q); toast(`${d.name} · ${kk} ккал`, { action: 'Отменить', fn: () => removeMeal(id) }); };
    row.append(c);
  }
  row.hidden = !row.children.length;
}
function addMeal(m, date = selected) {
  const entry = { id: uid(), t: Date.now(), meal: store.mealTypeByTime(), approx: true, ...m };
  for (const x of 'kpfc') entry[x] = fmt(entry[x]);
  state.days[date] = [...(state.days[date] || []), entry];
  persist(); store.requestPersist();
  if (current() === 'track') renderTrack();
  return entry.id;
}
function removeMeal(id, date = selected) {
  state.days[date] = (state.days[date] || []).filter(x => x.id !== id);
  if (!state.days[date].length) delete state.days[date];
  persist(); renderPage();
}
function addFromDish(d, q, meal) {
  const f = q / (d.per || 1);
  d.uses = (d.uses || 0) + 1; d.lastQty = q; d.lastUsed = Date.now();
  const suffix = d.unit === 'г' || d.unit === 'мл' ? ` · ${fmt(q)} ${d.unit}` : q !== 1 ? ` × ${fmt(q)}` : '';
  return addMeal({ name: d.name + suffix, k: d.k * f, p: d.p * f, f: d.f * f, c: d.c * f, source: 'dish', dishId: d.id, approx: false,
    base: { name: d.name, unit: d.unit, per: d.per, k: d.k, p: d.p, f: d.f, c: d.c }, qty: q, ...(d.photo ? { photo: d.photo } : {}), ...(meal ? { meal } : {}) });
}
function repeatYesterday() {
  const y = dayMeals(shift(selected, -1)); const ids = [];
  for (const m of y) { const { id, t, ...rest } = m; ids.push(addMeal({ ...rest })); }
  toast(`Добавил ${y.length} ${plural(y.length, 'запись', 'записи', 'записей')} как вчера`, { action: 'Отменить', fn: () => { state.days[selected] = dayMeals().filter(m => !ids.includes(m.id)); persist(); renderTrack(); } });
}

// ---------- COMPOSER ----------
const comp = { images: [], recorder: null, dictation: null, timer: null, busy: false };
const msg = $('msg');
function syncComposer() {
  const has = msg.value.trim() || comp.images.length;
  $('sendBtn').hidden = !has || !!comp.recorder;
  $('micBtn').hidden = !!msg.value.trim() && !comp.recorder;
  const a = $('attach'); a.replaceChildren(); a.hidden = !comp.images.length;
  comp.images.forEach((im, i) => { const th = el('div', 'th'); const img = el('img'); img.src = im.thumb; img.alt = ''; th.append(img, btn('rm', '✕', () => { comp.images.splice(i, 1); syncComposer(); })); a.append(th); });
  msg.style.height = 'auto'; msg.style.height = Math.min(132, msg.scrollHeight) + 'px';
}
msg.addEventListener('input', syncComposer);
msg.addEventListener('focus', () => { if ($('chat').hidden) openChat(); });
msg.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendFromComposer(); } });
$('photoIn').addEventListener('change', e => { addPhotos([...e.target.files]); e.target.value = ''; });
async function addPhotos(list) {
  closeSheet();
  const files = list.slice(0, 4 - comp.images.length);
  for (const f of files) { try { comp.images.push(await compress(f, 1536, .85)); } catch { toast('Не удалось открыть фото'); } }
  syncComposer();
  if (comp.images.length && !msg.value.trim()) toast(ai.aiReady() ? 'Добавь голосом или текстом, что это, или сразу отправь' : 'Фото добавлено');
}
$('sendBtn').addEventListener('click', () => sendFromComposer());
$('micBtn').addEventListener('click', toggleMic);
function sendFromComposer(extraText = '') {
  let text = [msg.value.trim(), extraText.trim()].filter(Boolean).join(' ');
  if (!text && !comp.images.length) return;
  if (comp.mealHint) { text = `(${MT[comp.mealHint]}) ` + text; comp.mealHint = null; }
  const images = comp.images.splice(0); msg.value = ''; syncComposer();
  send({ text, images });
}
async function toggleMic() {
  if (comp.starting) return;
  if (comp.recorder) return stopRecording(true);
  if (comp.dictation) { comp.dictation.stop(); return; }
  if (ai.aiReady() && ai.canRecord()) {
    setRecUI(true, 'Включаю микрофон…'); comp.starting = true;
    try { comp.recorder = await ai.startRecording(); } catch { comp.starting = false; setRecUI(false); toast('Разреши доступ к микрофону в настройках Safari', { ms: 5000 }); return; }
    comp.starting = false;
    if (comp.cancelStart) { comp.cancelStart = false; comp.recorder.cancel(); comp.recorder = null; setRecUI(false); return; }
    $('recHint').textContent = 'Говори, что съел… потом ↑ — отправить';
    const t0 = Date.now(); comp.timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $('recTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s >= 120) stopRecording(true); }, 250);
    return;
  }
  comp.dictation = ai.browserDictation(t => { msg.value = t; }, () => { comp.dictation = null; setRecUI(false); syncComposer(); });
  if (comp.dictation) setRecUI(true, 'Слушаю… потом ↑');
  else { msg.focus(); toast('Нажми 🎙 на клавиатуре iPhone и надиктуй', { ms: 4000 }); }
}
function setRecUI(on, hint) {
  $('recbar').hidden = !on; msg.hidden = on; $('recTime').textContent = '0:00';
  if (hint) $('recHint').textContent = hint;
  const m = $('micBtn'); m.classList.toggle('send', on); m.classList.toggle('accent', !on);
  m.querySelector('use').setAttribute('href', on ? '#i-send' : '#i-mic');
  m.setAttribute('aria-label', on ? 'Отправить' : 'Голос');
  syncComposer();
}
async function stopRecording(sendIt) {
  const rec = comp.recorder; if (!rec) return; comp.recorder = null; clearInterval(comp.timer);
  if (!sendIt) { rec.cancel(); setRecUI(false); return; }
  $('recHint').textContent = 'Расшифровываю…'; $('micBtn').disabled = true;
  comp.busyLabel = 'Слушаю запись…'; comp.busy = true; if ($('chat').hidden) openChat(); else renderChat();
  try {
    const blob = await rec.stop();
    const { text } = await ai.transcribe(blob);
    comp.busy = false; comp.busyLabel = '';
    setRecUI(false);
    if (!text) throw new Error('Не расслышал. Попробуй ещё раз');
    sendFromComposer(text);
  } catch (e) { comp.busy = false; comp.busyLabel = ''; renderChat(); setRecUI(false); toast(e.message, { ms: 4500 }); }
  finally { $('micBtn').disabled = false; }
}

// ---------- COACH CHAT ----------
function openChat() { if ($('chat').hidden) go('chat'); else renderChat(); }
function closeChat() { go('track'); }
function renderChat() {
  const box = $('msgs'); box.replaceChildren();
  $('chatDay').textContent = selected === localDate() ? 'Сегодня' : asDate(selected).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  const s = sum(dayMeals()), g = state.goals;
  $('chatSum').textContent = `${Math.round(s.k)} / ${g.k} ккал`;
  $('chatMacro').textContent = `Б ${Math.round(s.p)}/${g.p} · Ж ${Math.round(s.f)}/${g.f} · У ${Math.round(s.c)}/${g.c}`;
  $('chatRing').setAttribute('stroke-dasharray', `${Math.min(s.k / g.k, 1) * 94.2} 94.2`);
  $('chatDay').textContent = dayText(selected).split(',')[0];
  const list = state.chats[selected] || [];
  if (!list.length) {
    box.append(el('div', 'hint', 'Скинь фото еды или скажи голосом: «на завтрак омлет из трёх яиц и капучино, на обед нази горенг». Я разложу по приёмам, посчитаю и запишу в день.' +
      (ai.aiReady() ? '' : '\n\nAI ещё не подключён — пока понимаю только «Мои блюда». Подключение в ⚙ → Тренер.')));
  }
  for (const m of list) box.append(bubble(m));
  if (comp.busy) { const b = el('div', 'bub ai glass'); const t = el('div', 'typing'); t.append(el('i'), el('i'), el('i')); b.append(t); b.append(el('span', 'small', ' ' + (comp.busyLabel || 'Считаю…'))); box.append(b); }
  requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
}
function bubble(m) {
  const b = el('div', 'bub ' + (m.role === 'user' ? 'me' : 'ai glass'));
  if (m.pics?.length) { const g = el('div', 'pics'); for (const p of m.pics) { const i = el('img'); i.src = p; i.alt = ''; i.onclick = () => photoActions(p); g.append(i); } b.append(g); if (!m.text) b.classList.add('onlypic'); }
  if (m.text) b.append(document.createTextNode(m.text));
  if (m.role === 'ai') {
    for (const o of m.ops || []) {
      const live = dayMeals().find(x => x.id === o.id);
      const c = btn('mcard' + (o.op === 'delete' || !live ? ' del' : ''));
      const t = el('div'); t.append(el('b', '', (o.op === 'update' ? '✎ ' : o.op === 'delete' ? '✕ ' : '') + (live?.name || o.name)), el('small', '', MT[live?.meal || o.meal] || ''));
      c.append(t, el('span', 'k', Math.round(live?.k ?? o.k ?? 0) + ' ккал'));
      if (live) c.onclick = () => openMealEdit(live.id); c.disabled = !live; b.append(c);
    }
    if (m.ops?.length) { const s = sum(dayMeals()); b.append(el('div', 'daytot', `За день: ${Math.round(s.k)} из ${state.goals.k} ккал · белок ${Math.round(s.p)} из ${state.goals.p} г`)); }
    const acts = el('div', 'bubacts');
    const u = undoMap.get(m.id);
    if (u && !m.undone) acts.append(btn('link', 'Отменить', () => undoTurn(m)));
    if (u && m.undone) acts.append(btn('link', 'Вернуть', () => redoTurn(m)));
    if (m.error) acts.append(btn('link', 'Повторить', () => retryLast()));
    if (acts.children.length) b.append(acts);
  }
  return b;
}
function chatPush(m) { (state.chats[selected] ||= []).push({ id: uid(), t: Date.now(), ...m }); persist(); return state.chats[selected].at(-1); }
async function send({ text, images }) {
  const date = selected;
  chatPush({ role: 'user', text, pics: images.map(i => i.mid || i.full) });
  comp.busy = true; openChat();
  try {
    let res;
    if (ai.aiReady()) {
      const hist = (state.chats[date] || []).slice(-7, -1).filter(x => x.text).map(x => ({ role: x.role, text: x.text }));
      res = await ai.chat({
        text, images: images.map(i => i.full), date, now: new Date().toLocaleString('ru-RU', { weekday: 'long', hour: '2-digit', minute: '2-digit' }),
        diary: dayMeals(date).map(({ id, name, meal, k, p, f, c }) => ({ id, name, meal, k, p, f, c })),
        dishes: state.memory.filter(d => Number.isFinite(d.k)).sort((a, b) => (b.uses || 0) - (a.uses || 0)).slice(0, 40).map(({ name, unit, per, k, p, f, c, note }) => ({ name, unit, per, k, p, f, c, note })),
        rules: state.rules, history: hist, goals: state.goals,
      });
    } else res = localTurn(text, images);
    const prev = structuredClone(state.days[date] || []);
    const applied = applyOps(date, res.ops || [], images);
    const msgObj = chatPush({ role: 'ai', text: res.reply || (applied.length ? 'Записал.' : 'Не понял, что записать.'), ops: applied });
    if (applied.length) undoMap.set(msgObj.id, { date, prev });
  } catch (e) {
    chatPush({ role: 'ai', text: e.message || 'Ошибка', error: true });
  } finally {
    comp.busy = false; persist(); renderChat(); renderTrack();
  }
}
function retryLast() {
  const list = state.chats[selected] || []; const lastUser = [...list].reverse().find(x => x.role === 'user');
  if (!lastUser) return;
  state.chats[selected] = list.filter(x => !(x.role === 'ai' && x.error && x.t > lastUser.t));
  state.chats[selected] = state.chats[selected].filter(x => x !== lastUser);
  send({ text: lastUser.text, images: (lastUser.pics || []).map(p => ({ thumb: p, mid: p, full: p })) });
}
function applyOps(date, ops, images) {
  const out = []; let photoUsed = false;
  const day = (state.days[date] ||= []);
  const clean = m => { const o = {}; for (const x of 'kpfc') o[x] = fmt(Math.max(0, Number(m?.[x]) || 0)); return o; };
  for (const op of ops) {
    if (op.op === 'add' && op.meal && (op.meal.items || []).length > 1 && /,|\s(и|плюс|\+)\s/i.test(op.meal.name || '')) {
      // several dishes in one message → separate diary entries, each editable by weight
      const m = op.meal, mt = MT[m.meal] ? m.meal : store.mealTypeByTime(), group = uid(), t = Date.now();
      m.items.slice(0, 20).forEach((it, i) => {
        const v = clean(it), g = Number(it.grams) > 0 ? fmt(Number(it.grams)) : null;
        const nm = String(it.name || 'Еда').slice(0, 120); const name = nm.charAt(0).toUpperCase() + nm.slice(1);
        const entry = { id: uid(), t: t + i, name, meal: mt, ...v, group,
          note: i === 0 ? (m.note || '') : '', conf: m.confidence || 'medium', approx: m.confidence !== 'high', source: 'ai',
          base: g ? { name, unit: 'г', per: g, ...v } : { name, unit: 'порция', per: 1, ...v }, qty: g || 1 };
        if (images.length) { entry.photo = images[0].thumb; entry.photoMid = images[0].mid || images[0].full; }
        day.push(entry); out.push({ op: 'add', id: entry.id, name: entry.name, meal: entry.meal, k: entry.k });
      });
      photoUsed = true;
    } else if (op.op === 'add' && op.meal) {
      const m = op.meal, v = clean(m);
      const entry = { id: uid(), t: Date.now(), name: String(m.name || 'Еда').slice(0, 120), meal: MT[m.meal] ? m.meal : store.mealTypeByTime(), ...v,
        items: (m.items || []).slice(0, 20).map(it => ({ name: String(it.name).slice(0, 80), grams: it.grams ?? null, ...clean(it) })),
        note: m.note || '', conf: m.confidence || 'medium', approx: m.confidence !== 'high', source: 'ai',
        base: { name: String(m.name || 'Еда'), unit: 'порция', per: 1, ...v }, qty: 1 };
      if (images.length && !photoUsed) { entry.photo = images[0].thumb; entry.photoMid = images[0].mid || images[0].full; photoUsed = true; }
      day.push(entry); out.push({ op: 'add', id: entry.id, name: entry.name, meal: entry.meal, k: entry.k });
    } else if (op.op === 'update' && op.id && op.meal) {
      const e = day.find(x => x.id === op.id); if (!e) continue;
      const m = op.meal, v = clean(m);
      Object.assign(e, v, { name: String(m.name || e.name).slice(0, 120), meal: MT[m.meal] ? m.meal : e.meal, note: m.note || e.note, conf: m.confidence || e.conf, approx: m.confidence !== 'high', base: { ...(e.base || {}), name: String(m.name || e.name), unit: 'порция', per: 1, ...v }, qty: 1 });
      if (m.items?.length) e.items = m.items.slice(0, 20).map(it => ({ name: String(it.name).slice(0, 80), grams: it.grams ?? null, ...clean(it) }));
      out.push({ op: 'update', id: e.id, name: e.name, meal: e.meal, k: e.k });
    } else if (op.op === 'delete' && op.id) {
      const i = day.findIndex(x => x.id === op.id); if (i < 0) continue;
      const [e] = day.splice(i, 1);
      out.push({ op: 'delete', id: e.id, name: e.name, meal: e.meal, k: e.k });
    }
  }
  if (!state.days[date].length) delete state.days[date];
  return out;
}
function splitEntry(id) {
  const day = state.days[selected] || []; const i = day.findIndex(x => x.id === id); if (i < 0) return;
  const m = day[i], group = uid();
  const parts = m.items.map((it, j) => {
    const v = {}; for (const x of 'kpfc') v[x] = fmt(Number(it[x]) || 0);
    const g = Number(it.grams) > 0 ? fmt(Number(it.grams)) : null; const name = it.name.charAt(0).toUpperCase() + it.name.slice(1);
    return { id: uid(), t: (m.t || Date.now()) + j, name, meal: m.meal, ...v, group, note: j === 0 ? (m.note || '') : '', conf: m.conf, approx: m.approx, source: m.source,
      photo: m.photo, photoMid: m.photoMid, base: g ? { name, unit: 'г', per: g, ...v } : { name, unit: 'порция', per: 1, ...v }, qty: g || 1 };
  });
  day.splice(i, 1, ...parts); persist();
}
function undoTurn(m) {
  const u = undoMap.get(m.id); if (!u) return;
  u.next = structuredClone(state.days[u.date] || []);
  state.days[u.date] = structuredClone(u.prev); if (!u.prev.length) delete state.days[u.date];
  m.undone = true; persist(); renderChat(); renderTrack(); toast('Отменено. Можно вернуть');
}
function redoTurn(m) {
  const u = undoMap.get(m.id); if (!u?.next) return;
  state.days[u.date] = structuredClone(u.next); if (!u.next.length) delete state.days[u.date];
  m.undone = false; persist(); renderChat(); renderTrack(); toast('Вернул');
}
function dataUrlToFile(url, name) {
  const [h, b] = url.split(','); const mime = (h.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
  const bin = atob(b); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new File([u8], name, { type: mime });
}
async function savePhoto(url) {
  const f = dataUrlToFile(url, 'fuel-' + Date.now() + '.jpg');
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = el('a'); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove();
}
function photoActions(url) {
  sheet('Фото', c => {
    const im = el('img', 'preview'); im.src = url; im.alt = ''; im.style.maxHeight = '50vh'; im.style.objectFit = 'contain'; c.append(im);
    const row = el('div', 'btnrow'); row.style.marginTop = '12px';
    row.append(btn('btn primary', 'Отправить снова', () => { comp.images.push({ full: url, mid: url, thumb: url }); syncComposer(); closeSheet(); if ($('chat').hidden) openChat(); toast('Фото в сообщении. Допиши или отправь'); }));
    row.append(btn('btn ghost', 'Сохранить на телефон', () => savePhoto(url)));
    c.append(row);
  });
}
// Offline / no-AI turn: match the user's own dishes.
function stem(s) { return s.toLowerCase().replace(/[^a-zа-яё0-9 ]/gi, ' ').split(/\s+/).filter(w => w.length > 2).map(w => w.slice(0, Math.max(4, w.length - 2))); }
function localTurn(text, images) {
  const hint = Object.entries(MT).find(([, v]) => text.startsWith(`(${v}) `));
  if (hint) text = text.slice(hint[1].length + 3);
  if (!text) return { reply: 'Чтобы считать по фото, нужен AI (⚙ → Тренер). Пока добавь через ＋ или напиши, что это, словами из «Моих блюд».', ops: [] };
  const parts = text.split(/[,;\n+]|\sи\s/i).map(s => s.trim()).filter(Boolean);
  const pool = state.memory.filter(m => Number.isFinite(m.k)); const ops = [], missing = [];
  for (const part of parts) {
    const low = part.toLowerCase(); const d = pool.find(x => stem(x.name).some(w => low.includes(w)));
    if (!d) { missing.push(part); continue; }
    const unit = d.unit || 'порция', per = d.per || 1;
    const g = low.match(/(\d+(?:[.,]\d+)?)\s*(?:грамм[а-яё]*|гр?|мл)(?![а-яё])/i), n = low.match(/(?:^|\s|×|x|х)(\d+(?:[.,]\d+)?)(?!\s*(?:\d|[.,]\d|г(?:р|рамм[а-яё]*)?(?![а-яё])|мл))/i);
    const q = unit === 'г' || unit === 'мл' ? (g ? num(g[1]) : d.lastQty ?? per) : n ? num(n[1]) : /(^|\s)дв[аеу](?![а-яё])/.test(low) ? 2 : /(^|\s)три(?![а-яё])/.test(low) ? 3 : 1;
    const f = q / per; d.uses = (d.uses || 0) + 1; d.lastQty = q; d.lastUsed = Date.now();
    ops.push({ op: 'add', id: null, meal: { name: d.name + (unit === 'г' || unit === 'мл' ? ` · ${fmt(q)} ${unit}` : q !== 1 ? ` × ${fmt(q)}` : ''), meal: hint ? hint[0] : store.mealTypeByTime(), items: [], k: d.k * f, p: d.p * f, f: d.f * f, c: d.c * f, confidence: 'high', note: '' } });
  }
  const reply = ops.length ? `Записал по твоим блюдам: ${ops.length}.` + (missing.length ? ` Не знаю: ${missing.join(', ')} — добавь через ＋ или подключи AI.` : '')
    : `Не нашёл в «Моих блюдах»: ${missing.join(', ')}. Добавь через ＋ — или подключи AI в ⚙, и я буду понимать любую еду.`;
  return { reply, ops };
}

// ---------- MANUAL ADD (for those who know what they want) ----------
let searchCtl = null, searchTimer = null, manualMeal = null;
function openManual(prefill, meal) {
  sheet(meal ? MT[meal] : 'Добавить', c => {
    let fast = null;
    if (meal) {
      fast = el('div', 'btnrow sheetfoot');
      const ph = el('label', 'btn tinted'); ph.innerHTML = '<svg width="20" height="20"><use href="#i-camera"/></svg>'; ph.append(' Фото');
      const pin = inp('file', null, { accept: 'image/*', multiple: true, className: 'vh' }); ph.append(pin);
      pin.addEventListener('change', e => { comp.mealHint = meal; addPhotos([...e.target.files]); });
      const vo = btn('btn tinted', '', () => { comp.mealHint = meal; closeSheet(); toggleMic(); }); vo.innerHTML = '<svg width="20" height="20"><use href="#i-mic"/></svg>'; vo.append(' Голосом');
      fast.append(ph, vo);
    }
    const row = el('div', 'srch'); const q = inp('search', prefill || '', { placeholder: 'Блюдо, продукт или штрихкод', enterKeyHint: 'search', autocomplete: 'off' });
    row.append(q); c.append(row);
    const res = el('div'); c.append(res);
    const manual = btn('btn ghost block', 'Ввести КБЖУ вручную', () => manualForm(q.value, meal)); manual.style.marginTop = '14px'; c.append(manual);
    if (fast) c.append(fast);
    manualMeal = meal || null;
    const draw = () => renderSearch(res, q.value.trim());
    q.addEventListener('input', () => { clearTimeout(searchTimer); renderSearch(res, q.value.trim(), false); searchTimer = setTimeout(draw, 450); });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); draw(); } });
    renderSearch(res, q.value.trim(), !!prefill);
    if (!meal) setTimeout(() => q.focus({ preventScroll: true }), 250);
  });
}
async function renderSearch(box, q, remote = true) {
  box.replaceChildren();
  const ql = q.toLowerCase();
  const group = (title, list, toItem) => { if (!list.length) return; box.append(el('div', 'grp', title)); const card = el('div', 'card tight glass'); card.style.margin = '0'; for (const x of list) card.append(resultRow(toItem(x))); box.append(card); };
  const dishes = state.memory.filter(d => Number.isFinite(d.k) && (!ql || d.name.toLowerCase().includes(ql))).sort((a, b) => (b.uses || 0) - (a.uses || 0)).slice(0, q ? 20 : 8);
  group('Мои блюда', dishes, d => ({ ...d, kind: 'dish' }));
  if (!q) {
    const seen = new Set(), rec = [];
    for (const d of Object.keys(state.days).sort().reverse().slice(0, 14)) for (const m of [...state.days[d]].reverse()) {
      const key = (m.base?.name || m.name).toLowerCase(); if (seen.has(key) || m.dishId) continue; seen.add(key);
      rec.push(m); if (rec.length >= 8) break;
    }
    group('Недавно', rec, m => ({ kind: 'recent', name: m.base?.name || m.name, unit: m.base?.unit || 'порция', per: m.base?.per || 1, ...(m.base || { k: m.k, p: m.p, f: m.f, c: m.c }), lastQty: m.qty }));
    return;
  }
  if (!remote || q.length < 2) return;
  const wait = el('p', 'emptymsg', 'Ищу в базе Open Food Facts…'); box.append(wait);
  searchCtl?.abort(); searchCtl = new AbortController();
  try {
    const list = await searchFoods(q, { signal: searchCtl.signal }); wait.remove();
    group('Open Food Facts', list.slice(0, 20), it => ({ ...it, kind: 'off' }));
    if (!list.length && !dishes.length) box.append(el('p', 'emptymsg', 'Ничего не нашлось. Введи КБЖУ вручную или спроси тренера.'));
  } catch (e) { if (e.name !== 'AbortError') wait.textContent = navigator.onLine ? 'База продуктов не ответила' : 'Нет интернета'; }
}
function resultRow(it) {
  const r = el('button', 'row'); r.type = 'button';
  const n = el('div', 'rowmain'); n.append(el('b', '', it.name), el('small', '', [it.brand, `${Math.round(it.k)} ккал · Б${fmt(it.p)} Ж${fmt(it.f)} У${fmt(it.c)} на ${it.per} ${it.unit}`, it.kind === 'dish' && it.uses ? `${it.uses} ${plural(it.uses, 'раз', 'раза', 'раз')}` : ''].filter(Boolean).join(' · ')));
  r.append(n, el('span', 'chev', '›')); r.onclick = () => portionForm(it); return r;
}
function portionForm(it, meal) {
  if (meal !== undefined) manualMeal = meal;
  sheet(it.name, c => {
    const per = it.per || 1, unit = it.unit || 'порция', isW = unit === 'г' || unit === 'мл';
    c.append(btn('link', '‹ Поиск', () => openManual('', manualMeal)));
    c.append(el('p', 'note', `${Math.round(it.k)} ккал · Б ${fmt(it.p)} · Ж ${fmt(it.f)} · У ${fmt(it.c)} на ${per} ${unit}` + (it.brand ? ` · ${it.brand}` : '')));
    const q = inp('number', it.lastQty ?? (isW ? (it.serving || per) : 1), { min: 0, id: 'pqty' });
    const qrow = el('div', 'qty'); qrow.append(q, el('span', 'unit', isW ? unit : unit === 'порция' ? 'порц.' : unit));
    c.append(field(isW ? 'Сколько, ' + unit : 'Сколько', qrow));
    const presets = isW ? [...new Set([50, 100, 150, 200, 250, it.serving].filter(Boolean))] : [0.5, 1, 1.5, 2, 3];
    const qc = el('div', 'qchips'); for (const v of presets) qc.append(btn('', String(v), () => { q.value = v; upd(); })); c.append(qc);
    const pv = el('div', 'preview4'); c.append(pv);
    const mt = seg(MT_ORDER.map(x => [x, MT[x]]), manualMeal || store.mealTypeByTime()); mt.style.marginTop = '4px'; c.append(mt);
    let save = null;
    if (it.kind !== 'dish') { const l = el('label', 'check'); save = inp('checkbox'); l.append(save, ' Сохранить в «Мои блюда»'); c.append(l); }
    const upd = () => { const f = num(q.value) / per; pv.replaceChildren(); for (const [x, n] of [['k', 'ккал'], ['p', 'белки'], ['f', 'жиры'], ['c', 'углев.']]) { const d = el('div'); d.append(el('b', '', String(x === 'k' ? Math.round(it[x] * f) : fmt(it[x] * f))), el('small', '', n)); pv.append(d); } };
    q.addEventListener('input', upd); upd();
    const add = btn('btn primary block', 'Добавить', () => {
      const qty = num(q.value); if (!qty) return toast('Укажи количество');
      let dish = it.kind === 'dish' ? state.memory.find(d => d.id === it.id) : null;
      if (!dish && save?.checked) { dish = { id: uid(), name: it.name + (it.brand ? ` (${it.brand})` : ''), unit, per, k: it.k, p: it.p, f: it.f, c: it.c, note: '', uses: 0 }; state.memory.push(dish); }
      if (dish) addFromDish(dish, qty, mt.value);
      else { const f = qty / per; addMeal({ name: it.name + (it.brand ? ` (${it.brand})` : '') + (isW ? ` · ${fmt(qty)} ${unit}` : qty !== 1 ? ` × ${fmt(qty)}` : ''), meal: mt.value, k: it.k * f, p: it.p * f, f: it.f * f, c: it.c * f, approx: false, source: it.kind === 'off' ? 'off' : 'manual', base: { name: it.name, unit, per, k: it.k, p: it.p, f: it.f, c: it.c }, qty }); }
      closeSheet(); toast('Добавлено');
    });
    add.style.marginTop = '14px'; c.append(add);
  });
}
function manualForm(name = '', meal) {
  sheet('Вручную', c => {
    c.append(btn('link', '‹ Поиск', () => openManual('', meal)));
    const n = inp('text', name, { placeholder: 'Название', id: 'mn' }); c.append(field('Название', n));
    const g = el('div', 'grid4'); const ins = {};
    for (const [x, l] of [['k', 'Ккал'], ['p', 'Белки'], ['f', 'Жиры'], ['c', 'Углев.']]) { ins[x] = inp('number', '', { min: 0, id: 'm' + x }); g.append(field(l, ins[x])); }
    c.append(g);
    const mt = seg(MT_ORDER.map(x => [x, MT[x]]), meal || store.mealTypeByTime()); mt.style.marginTop = '12px'; c.append(mt);
    const l = el('label', 'check'); const save = inp('checkbox'); l.append(save, ' Сохранить в «Мои блюда»'); c.append(l);
    c.append(btn('btn primary block', 'Добавить', () => {
      if (!n.value.trim() || ins.k.value === '') return toast('Нужны название и калории');
      const v = {}; for (const x of 'kpfc') v[x] = num(ins[x].value);
      if (save.checked) { const d = { id: uid(), name: n.value.trim(), unit: 'порция', per: 1, ...v, note: '', uses: 0 }; state.memory.push(d); addFromDish(d, 1, mt.value); }
      else addMeal({ name: n.value.trim(), meal: mt.value, ...v, approx: false, source: 'manual', base: { name: n.value.trim(), unit: 'порция', per: 1, ...v }, qty: 1 });
      closeSheet(); toast('Добавлено');
    }));
    setTimeout(() => n.focus({ preventScroll: true }), 250);
  });
}

// ---------- EDIT A MEAL ----------
function openMealEdit(id) {
  const m = dayMeals().find(x => x.id === id); if (!m) return;
  sheet('Запись', c => {
    if (m.photo) { const im = el('img', 'preview'); im.src = m.photoMid || m.photo; im.alt = ''; im.onclick = () => photoActions(m.photoMid || m.photo); c.append(im); c.append(el('p', 'note center', 'Нажми на фото, чтобы сохранить его или отправить тренеру снова')); }
    const n = inp('text', m.name, { id: 'en' }); c.append(field('Название', n));
    const ins = {}; let q = null;
    if (m.base && (m.base.per || 1)) {
      const b = m.base, isW = b.unit === 'г' || b.unit === 'мл';
      q = inp('number', m.qty ?? b.per, { min: 0, id: 'eq' }); const r = el('div', 'qty'); r.append(q, el('span', 'unit', isW ? b.unit : 'порц.'));
      c.append(field(isW ? `Вес (КБЖУ на ${b.per} ${b.unit})` : 'Порции', r));
      q.addEventListener('input', () => { const f = num(q.value) / (b.per || 1); for (const x of 'kpfc') ins[x].value = fmt(b[x] * f); });
    }
    const g = el('div', 'grid4');
    for (const [x, l] of [['k', 'Ккал'], ['p', 'Белки'], ['f', 'Жиры'], ['c', 'Углев.']]) { ins[x] = inp('number', fmt(m[x]), { min: 0, id: 'e' + x }); g.append(field(l, ins[x])); }
    c.append(g);
    const mt = seg(MT_ORDER.map(x => [x, MT[x]]), m.meal || 'snack'); mt.style.marginTop = '12px'; c.append(mt);
    if (m.items?.length) {
      const p = el('div', 'panel glass'); p.append(el('b', '', 'Из чего состоит' + (m.conf ? ` · уверенность ${({ high: 'высокая', medium: 'средняя', low: 'низкая' })[m.conf] || m.conf}` : '')));
      const ul = el('ul', 'result');
      for (const it of m.items) {
        const li = el('li'); const l = el('span', 'itl'); l.append(el('span', '', it.name + (it.grams ? ` · ${fmt(it.grams)} г` : '')), el('small', 'itm', `Б ${fmt(it.p)} · Ж ${fmt(it.f)} · У ${fmt(it.c)}`));
        li.append(l, el('span', 'small', Math.round(it.k) + ' ккал')); ul.append(li);
      }
      p.append(ul); if (m.note) p.append(el('p', 'note', m.note));
      if (m.items.length > 1) { const sb = btn('btn tinted block', 'Разбить на отдельные записи', () => { splitEntry(m.id); closeSheet(); renderPage(); toast(`Разбил на ${m.items.length} записи`); }); sb.style.marginTop = '10px'; p.append(sb); }
      c.append(p);
    }
    const row = el('div', 'btnrow'); row.style.marginTop = '14px';
    row.append(btn('btn primary', 'Готово', () => {
      m.name = n.value.trim() || m.name; m.meal = mt.value; for (const x of 'kpfc') m[x] = num(ins[x].value);
      if (q && m.base) m.qty = num(q.value);
      persist(); closeSheet(); renderPage(); if (!$('chat').hidden) renderChat(); toast('Изменения сохранены');
    }));
    row.append(btn('btn danger', 'Удалить запись', () => {
      if (!confirm(m.photo ? 'Удалить запись из дневника? Фото останется в чате с тренером.' : 'Удалить запись из дневника?')) return;
      closeSheet(); const snap = { ...m }; removeMeal(m.id); if (!$('chat').hidden) renderChat();
      toast('Удалено', { action: 'Вернуть', fn: () => { state.days[selected] = [...dayMeals(), snap]; persist(); renderPage(); if (!$('chat').hidden) renderChat(); } });
    }));
    c.append(row);
    if (m.dishId) c.append(el('p', 'note center', '★ Это блюдо из «Моих блюд»'));
    else c.append(el('p', 'note center', 'Ешь это часто? Запомни — появится кнопкой на экране «Сегодня» и будет добавляться в один тап.'));
    if (!m.dishId) c.append(btn('btn ghost block', '★ Запомнить как моё блюдо', () => {
      const b = m.base || { unit: 'порция', per: 1, k: m.k, p: m.p, f: m.f, c: m.c };
      const d = { id: uid(), name: (b.name || m.name).replace(/ · .*$/, ''), unit: b.unit, per: b.per, k: fmt(b.k), p: fmt(b.p), f: fmt(b.f), c: fmt(b.c), note: '', uses: 1, lastQty: m.qty ?? b.per };
      state.memory.push(d); m.dishId = d.id; persist(); closeSheet(); renderPage(); toast('Запомнил — кнопка появилась на «Сегодня»');
    }));
  });
}

// ---------- MY DISHES ----------
function renderDishes() {
  $('rules').value = state.rules || '';
  const sb = $('dishSuggest'); sb.replaceChildren();
  const names = new Map(), since = shift(localDate(), -30), have = new Set(state.memory.map(d => d.name.toLowerCase()));
  for (const [d, arr] of Object.entries(state.days)) if (d >= since) for (const m of arr) {
    if (m.dishId) continue; const key = (m.base?.name || m.name).replace(/ · .*$| × .*$/, '').trim(); if (have.has(key.toLowerCase())) continue;
    const e = names.get(key.toLowerCase()) || { name: key, n: 0, m }; e.n++; e.m = m; names.set(key.toLowerCase(), e);
  }
  const sug = [...names.values()].filter(x => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 5);
  if (sug.length) {
    const card = el('div', 'card glass'); card.append(el('div', 'eyebrow', 'Ешь часто — сохранить?'));
    for (const s of sug) {
      const r = el('div', 'row'); const t = el('div', 'rowmain'); t.append(el('b', '', s.name), el('small', '', `${s.n} ${plural(s.n, 'раз', 'раза', 'раз')} за месяц`));
      r.append(t, btn('btn tinted sm', 'Сохранить', () => {
        const b = s.m.base || { unit: 'порция', per: 1, k: s.m.k, p: s.m.p, f: s.m.f, c: s.m.c };
        state.memory.push({ id: uid(), name: s.name, unit: b.unit, per: b.per, k: fmt(b.k), p: fmt(b.p), f: fmt(b.f), c: fmt(b.c), note: '', uses: s.n }); persist(); renderDishes();
      })); card.append(r);
    }
    sb.append(card);
  }
  const box = $('dishList'); box.replaceChildren();
  const list = [...state.memory].sort((a, b) => (b.uses || 0) - (a.uses || 0) || a.name.localeCompare(b.name));
  if (!list.length) box.append(el('p', 'emptymsg', 'Пока пусто. Сохраняй блюда кнопкой ★ в любой записи или нажми ＋.'));
  for (const d of list) {
    const r = el('div', 'row'); const t = el('div', 'rowmain');
    if (d.photo) { const im = el('img', 'thumb'); im.src = d.photo; im.alt = ''; r.append(im); }
    t.append(el('b', '', d.name), el('small', '', Number.isFinite(d.k) ? `${Math.round(d.k)} ккал · Б${fmt(d.p)} Ж${fmt(d.f)} У${fmt(d.c)} · на ${d.per} ${d.unit}${d.uses ? ` · ${d.uses} ${plural(d.uses, 'раз', 'раза', 'раз')}` : ''}` : 'без КБЖУ'));
    t.style.cursor = 'pointer'; t.onclick = () => openDish(d.id); r.append(t);
    if (Number.isFinite(d.k)) r.append(btn('btn tinted sm', '＋', () => portionForm({ ...d, kind: 'dish' }, null)));
    box.append(r);
  }
}
$('rules').addEventListener('input', e => { state.rules = e.target.value; persist(); });
function openDish(id) {
  const d = state.memory.find(x => x.id === id) || {};
  sheet(id ? 'Блюдо' : 'Новое блюдо', c => {
    const n = inp('text', d.name || '', { id: 'dn', placeholder: 'Например: Боул с курицей из Kynd' }); c.append(field('Название', n));
    const unit = seg([['порция', 'Порция'], ['шт', 'Штука'], ['г', 'Граммы'], ['мл', 'Мл']], d.unit || 'порция', v => { per.value = v === 'г' || v === 'мл' ? 100 : 1; perL.textContent = `КБЖУ на (${v})`; });
    unit.style.marginTop = '12px'; c.append(unit);
    const per = inp('number', d.per ?? 1, { min: 0.01, id: 'dp' }); const perL = el('label', 'f', `КБЖУ на (${d.unit || 'порция'})`); perL.htmlFor = 'dp'; c.append(perL, per);
    const g = el('div', 'grid4'); const ins = {};
    for (const [x, l] of [['k', 'Ккал'], ['p', 'Белки'], ['f', 'Жиры'], ['c', 'Углев.']]) { ins[x] = inp('number', d[x] ?? '', { min: 0, id: 'd' + x }); g.append(field(l, ins[x])); }
    c.append(g);
    const note = el('textarea'); note.id = 'dnote'; note.value = d.note || ''; note.placeholder = 'Состав: например, банан, манго, гранола, кокосовая стружка, без сахара'; c.append(field('Состав / заметка', note));
    // AI: photo + voice/text → KBJU of one portion
    let photo = d.photo || '';
    const ap = el('div', 'panel glass aipanel'); ap.append(el('b', '', 'Не знаешь КБЖУ? Посчитаю'), el('p', 'note', 'Добавь фото и/или опиши состав — заполню КБЖУ одной порции.'));
    const prev = el('img', 'preview'); prev.alt = ''; prev.hidden = !photo; if (photo) prev.src = photo; ap.append(prev);
    const arow = el('div', 'btnrow');
    const ph = el('label', 'btn ghost sm'); ph.innerHTML = '<svg width="18" height="18"><use href="#i-camera"/></svg>'; ph.append(' Фото');
    const pin = inp('file', null, { accept: 'image/*', className: 'vh' }); ph.append(pin);
    pin.addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { const r = await compress(f, 1024, .74); photo = r.full; dthumb = r.thumb; prev.src = r.thumb; prev.hidden = false; } catch { toast('Не удалось открыть фото'); } });
    let dthumb = d.photo || '', drec = null;
    const mic = btn('btn ghost sm', '', async () => {
      if (drec) { const r = drec; drec = null; mic.lastChild.textContent = ' …'; try { const { text } = await ai.transcribe(await r.stop()); if (text) note.value = (note.value ? note.value + ', ' : '') + text; } catch (e) { toast(e.message); } mic.lastChild.textContent = ' Голосом'; mic.classList.remove('tinted'); return; }
      if (ai.aiReady() && ai.canRecord()) { try { drec = await ai.startRecording(); mic.lastChild.textContent = ' Готово ↑'; mic.classList.add('tinted'); } catch { toast('Разреши доступ к микрофону'); } return; }
      const dic = ai.browserDictation(t => { note.value = t; }, () => {}); if (!dic) { note.focus(); toast('Надиктуй через 🎙 на клавиатуре'); }
    });
    mic.innerHTML = '<svg width="18" height="18"><use href="#i-mic"/></svg>'; mic.append(' Голосом');
    const calc = btn('btn primary sm', 'Посчитать', async () => {
      if (!ai.aiReady()) return toast('Подключи тренера в ⚙ → Тренер (AI)');
      if (!n.value.trim() && !note.value.trim() && !photo) return toast('Добавь название, состав или фото');
      calc.disabled = true; calc.textContent = 'Считаю…';
      try {
        const desc = [n.value.trim(), note.value.trim()].filter(Boolean).join('. ') + '. Посчитай одну обычную порцию этого блюда.';
        const r = await ai.chat({ text: desc, images: photo ? [photo] : [], diary: [], dishes: [], rules: state.rules, history: [], date: localDate(), now: '', goals: state.goals });
        const m = (r.ops || []).find(o => o.op === 'add' && o.meal)?.meal;
        if (!m) throw new Error(r.reply || 'Не получилось посчитать');
        for (const x of 'kpfc') ins[x].value = fmt(m[x]);
        unit.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.textContent === 'Порция')); unit.value = 'порция'; per.value = 1; perL.textContent = 'КБЖУ на (порция)';
        if (!n.value.trim()) n.value = m.name;
        if (m.items?.length && !note.value.trim()) note.value = m.items.map(i => i.name + (i.grams ? ` ${Math.round(i.grams)} г` : '')).join(', ');
        res.textContent = `≈ ${Math.round(m.k)} ккал на порцию` + (m.note ? ` · ${m.note}` : '') + '. Проверь и сохрани.';
      } catch (e) { toast(e.message, { ms: 4500 }); }
      finally { calc.disabled = false; calc.textContent = 'Посчитать'; }
    });
    arow.append(ph, mic, calc); ap.append(arow);
    const res = el('p', 'note'); ap.append(res);
    c.insertBefore(ap, unit); c.insertBefore(note.parentElement, ap);
    const row = el('div', 'btnrow'); row.style.marginTop = '14px';
    row.append(btn('btn primary', 'Сохранить', () => {
      if (!n.value.trim()) return toast('Нужно название');
      const o = { ...d, id: d.id || uid(), name: n.value.trim(), unit: unit.value, per: num(per.value) || 1, note: note.value.trim(), uses: d.uses || 0, ...(dthumb ? { photo: dthumb } : {}) };
      for (const x of 'kpfc') { if (ins[x].value === '') delete o[x]; else o[x] = num(ins[x].value); }
      const i = state.memory.findIndex(x => x.id === o.id); if (i >= 0) state.memory[i] = o; else state.memory.push(o);
      persist(); closeSheet(); renderDishes();
    }));
    if (id) row.append(btn('btn danger', 'Удалить', () => { if (!confirm('Удалить блюдо?')) return; state.memory = state.memory.filter(x => x.id !== id); persist(); closeSheet(); renderDishes(); }));
    c.append(row);
  });
}

// ---------- LAB ----------
function labStats(l) {
  const end = shift(l.start, l.duration - 1), today = localDate();
  const logs = Object.entries(l.logs || {}).filter(([d]) => d >= l.start && d <= end).sort(([a], [b]) => a.localeCompare(b));
  const day = today < l.start ? 0 : Math.min(l.duration, Math.floor((asDate(today) - asDate(l.start)) / 864e5) + 1);
  const metrics = l.metrics.map(m => {
    const vals = logs.map(([d, v]) => v.scores?.[m.name]).filter(Number.isFinite);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return { ...m, vals, avg, delta: avg !== null && m.baseline != null ? avg - m.baseline : null };
  });
  return { end, logs, day, metrics, done: today > end, planned: today < l.start, adherence: logs.length ? logs.filter(([, v]) => v.adherence === 'да').length / logs.length : null };
}
function sparkSVG(vals) {
  const w = 300, h = 24; const s = el('div', 'spark'); if (vals.length < 2) return s;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * w},${h - 2 - (v / 10) * (h - 4)}`).join(' ');
  s.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="100%" height="24"><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  return s;
}
function renderLab() {
  const box = $('labList'); box.replaceChildren();
  if (!state.lab.length) {
    const c = el('div', 'card glass');
    c.append(el('b', '', 'Например: вылезают прыщи — от молочки или нет?'), el('p', 'note', '10 дней без молочки. Каждый вечер двигаешь ползунки «кожа», «сон», «энергия». В конце видно, стало ли лучше, чем до эксперимента.'));
    c.append(btn('btn primary block', 'Начать эксперимент', () => openLabForm()));
    box.append(c); return;
  }
  for (const l of [...state.lab].reverse()) {
    const s = labStats(l), c = el('div', 'card glass');
    c.append(el('span', 'tag', s.planned ? 'Начнётся ' + asDate(l.start).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : s.done ? 'Завершён' : `День ${s.day} из ${l.duration}`));
    const h = el('h2', '', l.name); h.style.cssText = 'margin:10px 0 2px;font-size:21px;letter-spacing:-.5px'; c.append(h);
    c.append(el('p', 'note', `${s.logs.length} ${plural(s.logs.length, 'отметка', 'отметки', 'отметок')}${s.adherence !== null ? ` · соблюдал ${Math.round(s.adherence * 100)}%` : ''}`));
    const pr = el('div', 'progress'), fi = el('i'); fi.style.width = Math.min(100, s.day / l.duration * 100) + '%'; pr.append(fi); c.append(pr);
    for (const m of s.metrics) {
      const r = el('div', 'mrow'); r.append(el('b', '', m.name));
      const v = el('div', 'val');
      if (m.avg === null) v.append(el('small', '', m.baseline != null ? `до: ${m.baseline}` : '—'));
      else {
        v.append(el('small', '', m.baseline != null ? `${m.baseline} → ` : 'в среднем '), document.createTextNode(fmt(m.avg)));
        if (m.delta !== null) { const d = el('small', m.delta >= 0.5 ? 'up' : m.delta <= -0.5 ? 'down' : '', `  ${m.delta > 0 ? '+' : ''}${fmt(m.delta)}`); d.style.fontWeight = '700'; v.append(d); }
      }
      r.append(v, sparkSVG(m.vals)); c.append(r);
    }
    const ver = labVerdict(l, s); if (ver) c.append(el('div', 'verdict', ver));
    const acts = el('div', 'btnrow'); acts.style.marginTop = '12px';
    if (!s.planned && !s.done) acts.append(btn('btn primary', l.logs[localDate()] ? 'Изменить отметку' : 'Отметить сегодня', () => openCheckin(l.id)));
    else if (s.done) acts.append(btn('btn ghost', 'Добавить отметку', () => openCheckin(l.id, s.end)));
    acts.append(btn('btn ghost', 'Настроить', () => openLabForm(l.id)));
    c.append(acts); box.append(c);
  }
  const b = btn('btn tinted block', '＋ Новый эксперимент', () => openLabForm()); box.append(b);
}
function labVerdict(l, s) {
  if (s.logs.length < 3) return s.planned ? '' : 'Нужно минимум 3 отметки, чтобы увидеть разницу.';
  const parts = s.metrics.filter(m => m.delta !== null).map(m => {
    const a = Math.abs(m.delta), dir = m.delta > 0 ? 'лучше' : 'хуже';
    return a >= 1.5 ? `${m.name}: заметно ${dir} (${m.delta > 0 ? '+' : ''}${fmt(m.delta)})` : a >= 0.5 ? `${m.name}: немного ${dir}` : `${m.name}: без изменений`;
  });
  if (!parts.length) return 'Нет исходной оценки «до» — сравнивать не с чем. Её можно добавить в «Настроить».';
  let t = parts.join('. ') + '.';
  if (s.done) t += ' Проверка: верни продукт на 5–7 дней и посмотри, откатится ли. Это наблюдение, а не доказательство причины.';
  return t;
}
function sliderEl(name, value, { hint = true } = {}) {
  const w = el('div', 'slider' + (value == null ? ' unset' : ''));
  const top = el('div', 'top'); const val = el('span', value == null ? 'unset' : '', value == null ? 'сдвинь' : String(value));
  top.append(el('b', '', name), val);
  const r = inp('range', value ?? 5, { min: 0, max: 10, step: 1 }); r.setAttribute('aria-label', name);
  r.addEventListener('input', () => { w.classList.remove('unset'); val.className = ''; val.textContent = r.value; w.value = Number(r.value); });
  w.value = value; w.append(top, r);
  if (hint) { const e = el('div', 'ends'); e.append(el('span', '', '0 · плохо'), el('span', '', 'отлично · 10')); w.append(e); }
  return w;
}
function openLabForm(id) {
  const l = state.lab.find(x => x.id === id);
  sheet(l ? 'Эксперимент' : 'Новый эксперимент', c => {
    const name = inp('text', l?.name || '', { id: 'ln', placeholder: 'Без молочки' });
    c.append(field('Что меняешь?', name));
    const pick = new Set(); c.append(chips(LAB_CHANGES, pick, { multi: false, onChange: () => { name.value = [...pick][0]; } }));
    const mset = new Set(l ? l.metrics.map(m => m.name) : ['Кожа', 'Энергия']);
    const ml = el('label', 'f', 'Что отслеживаешь? (можно несколько)'); ml.style.marginTop = '16px'; c.append(ml);
    const allM = [...new Set([...LAB_METRICS, ...mset])];
    const mchips = el('div'); c.append(mchips);
    const custom = el('div', 'srch'); const ci = inp('text', '', { placeholder: 'Своё: например «Головная боль»' }); custom.append(ci, btn('btn tinted sm', 'Добавить', () => { const v = ci.value.trim(); if (!v) return; allM.push(v); mset.add(v); ci.value = ''; drawM(); drawB(); })); custom.style.marginTop = '8px'; c.append(custom);
    const drawM = () => { mchips.replaceChildren(chips(allM, mset, { onChange: drawB })); };
    const dl = el('label', 'f', 'Сколько дней?'); dl.style.marginTop = '16px'; c.append(dl);
    const dur = new Set([String(l?.duration || 10)]); const dc = chips(['7', '10', '14', '21', '30'], dur, { multi: false }); c.append(dc);
    const start = inp('date', l?.start || localDate(), { id: 'ls' }); c.append(field('Начало', start));
    const bl = el('div', 'panel glass'); c.append(bl);
    const baseVals = Object.fromEntries((l?.metrics || []).map(m => [m.name, m.baseline]));
    const drawB = () => {
      bl.replaceChildren(el('b', '', 'Как обычно сейчас, до эксперимента?'), el('p', 'note', 'С этим будем сравнивать. Оцени по ощущениям последних дней: 0 — плохо, 10 — отлично.'));
      for (const m of allM.filter(x => mset.has(x))) { const s = sliderEl(m, baseVals[m] ?? null, { hint: false }); s.querySelector('input').addEventListener('input', e => { baseVals[m] = Number(e.target.value); }); bl.append(s); }
    };
    drawM(); drawB();
    const note = el('textarea'); note.id = 'lnote'; note.value = l?.note || ''; note.placeholder = 'Например: молочка = молоко, сыр, йогурт, сливки в кофе'; c.append(field('Заметка (необязательно)', note));
    const row = el('div', 'btnrow'); row.style.marginTop = '14px';
    row.append(btn('btn primary', l ? 'Сохранить' : 'Начать', () => {
      if (!name.value.trim()) return toast('Напиши, что меняешь');
      if (!mset.size) return toast('Выбери хотя бы один показатель');
      const o = { ...(l || {}), id: l?.id || uid(), name: name.value.trim(), start: start.value || localDate(), duration: Number([...dur][0]) || 10, note: note.value.trim(), logs: l?.logs || {},
        metrics: allM.filter(x => mset.has(x)).map(n => ({ name: n, baseline: Number.isFinite(baseVals[n]) ? baseVals[n] : null })) };
      const i = state.lab.findIndex(x => x.id === o.id); if (i >= 0) state.lab[i] = o; else state.lab.push(o);
      persist(); closeSheet(); renderLab(); toast(l ? 'Сохранено' : 'Эксперимент начат. Отмечай день вечером');
    }));
    if (l) row.append(btn('btn danger', 'Удалить', () => { if (!confirm('Удалить эксперимент со всеми отметками?')) return; state.lab = state.lab.filter(x => x.id !== l.id); persist(); closeSheet(); renderLab(); }));
    c.append(row);
  });
}
function openCheckin(id, dateArg) {
  const l = state.lab.find(x => x.id === id); if (!l) return;
  let date = dateArg || localDate();
  sheet(l.name, c => {
    const dsel = seg([[localDate(), 'Сегодня'], [shift(localDate(), -1), 'Вчера']], date, v => { date = v; draw(); });
    c.append(dsel);
    const body = el('div'); c.append(body);
    const draw = () => {
      body.replaceChildren();
      const old = l.logs[date] || {}, prevDay = Object.entries(l.logs).filter(([d]) => d < date).sort().at(-1)?.[1];
      const sl = l.metrics.map(m => { const s = sliderEl(m.name, old.scores?.[m.name] ?? prevDay?.scores?.[m.name] ?? m.baseline ?? 5); body.append(s); return [m.name, s]; });
      const al = el('label', 'f', 'Соблюдал план?'); al.style.marginTop = '14px'; body.append(al);
      const adh = seg([['да', 'Да'], ['частично', 'Частично'], ['нет', 'Нет']], old.adherence || 'да'); body.append(adh);
      const note = inp('text', old.note || '', { placeholder: 'Заметка, если хочется' }); note.style.marginTop = '10px'; body.append(note);
      const row = el('div', 'btnrow'); row.style.marginTop = '14px';
      row.append(btn('btn primary', 'Готово', () => {
        l.logs[date] = { scores: Object.fromEntries(sl.map(([n, s]) => [n, Number(s.querySelector('input').value)])), adherence: adh.value, note: note.value.trim() };
        persist(); closeSheet(); renderPage(); toast('Отмечено');
      }));
      if (l.logs[date]) row.append(btn('btn ghost', 'Удалить отметку', () => { delete l.logs[date]; persist(); closeSheet(); renderPage(); }));
      body.append(row);
    };
    draw();
  });
}

// ---------- ECONOMICS ----------
function renderEco() {
  const today = localDate(), month = today.slice(0, 7);
  const monthCosts = state.costs.filter(a => a.date.startsWith(month));
  const total = monthCosts.reduce((s, a) => s + a.amount, 0), daily = state.costs.filter(a => a.date === today).reduce((s, a) => s + a.amount, 0);
  const box = $('costSummary'); box.replaceChildren();
  box.append(el('div', 'eyebrow', asDate(today).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })), el('div', 'bigmetric', money(total)));
  const sub = el('div', 'chips'); sub.append(el('span', 'pill', 'Сегодня ' + money(daily)), el('span', 'pill', 'В среднем ' + money(total / Number(today.slice(8))) + '/день'));
  const kcalMonth = Object.entries(state.days).filter(([d]) => d.startsWith(month)).reduce((s, [, arr]) => s + sum(arr).k, 0);
  if (kcalMonth && total) sub.append(el('span', 'pill accent', money(total / kcalMonth * 1000) + ' / 1000 ккал'));
  box.append(sub);
  const cats = {}; for (const a of monthCosts) cats[a.category] = (cats[a.category] || 0) + a.amount;
  for (const [k, v] of Object.entries(cats).sort((a, b) => b[1] - a[1])) { const r = el('div', 'kv'); r.append(el('span', '', k), el('b', '', money(v) + ` · ${Math.round(v / total * 100)}%`)); box.append(r); }
  const cl = $('costList'); cl.replaceChildren();
  if (!state.costs.length) cl.append(el('p', 'emptymsg', 'Расходов пока нет. Нажми ＋ сверху.'));
  for (const a of [...state.costs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60)) {
    const r = el('button', 'row'); r.type = 'button'; const n = el('div', 'rowmain'); n.append(el('b', '', a.name), el('small', '', a.date.split('-').reverse().join('.') + ' · ' + a.category));
    r.append(n, el('span', 'rowend', money(a.amount)), el('span', 'chev', '›')); r.onclick = () => openCost(a.id); cl.append(r);
  }
  const cp = $('compareList'); cp.replaceChildren();
  const per25 = a => a.price * 2500 / (a.weight * a.protein);
  const sorted = [...state.comparisons].sort((a, b) => per25(a) - per25(b));
  sorted.forEach((a, i) => {
    const r = el('div', 'row'); const n = el('div', 'rowmain'); n.append(el('b', '', (i === 0 && sorted.length > 1 ? '🏆 ' : '') + a.name), el('small', '', `${money(a.price)} · ${a.weight} г · ${a.protein} г белка/100 г`));
    const del = btn('x', '✕', () => { if (confirm('Удалить сравнение?')) { state.comparisons = state.comparisons.filter(x => x.id !== a.id); persist(); renderEco(); } }); del.setAttribute('aria-label', 'Удалить');
    r.append(n, el('span', 'rowend', money(per25(a)) + ' / 25 г'), del); cp.append(r);
  });
}
function openCost(id) {
  const a = state.costs.find(x => x.id === id) || {};
  sheet(id ? 'Расход' : 'Расход на еду', c => {
    const n = inp('text', a.name || '', { id: 'cn', placeholder: 'Обед в кафе' }); c.append(field('Что', n));
    const am = inp('number', a.amount ?? '', { id: 'ca', min: 0 }); c.append(field('Сумма, IDR', am));
    const qa = el('div', 'qchips'); for (const v of [25000, 50000, 100000, 200000]) qa.append(btn('', (v / 1000) + 'k', () => { am.value = v; })); c.append(qa);
    const d = inp('date', a.date || localDate(), { id: 'cd' }); c.append(field('Дата', d));
    const cat = new Set([a.category || 'кафе']); const cl = el('label', 'f', 'Категория'); cl.style.marginTop = '12px'; c.append(cl, chips([...new Set([...CATEGORIES, ...(a.category ? [a.category] : [])])], cat, { multi: false }));
    const row = el('div', 'btnrow'); row.style.marginTop = '14px';
    row.append(btn('btn primary', 'Сохранить', () => {
      if (!n.value.trim() || am.value === '') return toast('Нужны название и сумма');
      const b = { id: id || uid(), name: n.value.trim(), date: d.value || localDate(), amount: num(am.value), category: [...cat][0] };
      const i = state.costs.findIndex(x => x.id === b.id); if (i >= 0) state.costs[i] = b; else state.costs.push(b);
      persist(); closeSheet(); renderEco();
    }));
    if (id) row.append(btn('btn danger', 'Удалить', () => { state.costs = state.costs.filter(x => x.id !== id); persist(); closeSheet(); renderEco(); }));
    c.append(row);
  });
}
$('compareForm').addEventListener('submit', e => {
  e.preventDefault();
  state.comparisons.push({ id: uid(), name: $('cmpName').value.trim(), price: num($('cmpPrice').value), weight: num($('cmpWeight').value), protein: num($('cmpProtein').value) });
  e.target.reset(); persist(); renderEco(); toast('Добавлено в сравнение');
});

// ---------- ANALYTICS ----------
function renderStats() {
  document.querySelectorAll('#periodSeg button').forEach(b => b.classList.toggle('on', +b.dataset.period === period));
  const end = localDate(), dates = Array.from({ length: period }, (_, i) => shift(end, i - period + 1));
  const data = dates.map(d => ({ d, items: state.days[d] || [], s: sum(state.days[d] || []) }));
  const valid = data.filter(x => x.items.length), g = state.goals;
  const max = Math.max(g.k * 1.15, ...data.map(x => x.s.k), 1), H = 128;
  const bars = $('bars'); bars.replaceChildren();
  const line = el('div', 'goalline'); line.style.bottom = (g.k / max * H + 22) + 'px'; bars.append(line);
  for (const x of data) {
    const b = el('div', 'bar'), v = el('i', x.items.length ? (x.s.k > g.k * 1.05 ? 'over' : '') : 'empty');
    v.style.height = (x.items.length ? Math.max(4, x.s.k / max * H) : 4) + 'px';
    if (period > 7) b.style.minWidth = period > 30 ? '9px' : '18px';
    b.title = x.d + ' · ' + (x.items.length ? Math.round(x.s.k) + ' ккал' : 'нет данных');
    b.append(el('span', '', period <= 7 && x.items.length ? Math.round(x.s.k) : ''), v, el('span', '', period <= 30 ? (period <= 7 ? asDate(x.d).toLocaleDateString('ru-RU', { weekday: 'short' }) : x.d.slice(8)) : (x.d.slice(8) === '01' ? x.d.slice(5, 7) : '')));
    if (x.items.length) { b.style.cursor = 'pointer'; b.onclick = () => { selected = x.d; go('track'); }; }
    bars.append(b);
  }
  if (period > 7) requestAnimationFrame(() => { bars.scrollLeft = bars.scrollWidth; });
  const avg = k => valid.length ? valid.reduce((a, b) => a + b.s[k], 0) / valid.length : null;
  const spend = state.costs.filter(c => c.date >= dates[0] && c.date <= end).reduce((s, c) => s + c.amount, 0);
  const pdays = valid.filter(x => x.s.p >= g.p).length;
  const m = $('metrics'); m.replaceChildren();
  for (const [n, v] of [
    ['Средние ккал', avg('k') === null ? '—' : Math.round(avg('k'))],
    ['Средний белок', avg('p') === null ? '—' : Math.round(avg('p')) + ' г'],
    ['Дней с записями', `${valid.length} из ${period}`],
    ['Белок в норме', `${pdays} ${plural(pdays, 'день', 'дня', 'дней')}`],
    ['В цели ккал ±10%', valid.filter(x => Math.abs(x.s.k - g.k) <= g.k * .1).length],
    ['Расходы на еду', money(spend)],
  ]) { const q = el('div', 'metric glass'); q.append(el('small', '', n), el('b', '', String(v))); m.append(q); }
  const ma = $('macroAvg'); ma.replaceChildren(el('div', 'eyebrow', 'Средние БЖУ и цель'));
  for (const [key, name, color] of MACROS) {
    const a = avg(key), r = el('div'); r.style.margin = '12px 0 4px';
    const top = el('div', 'kv'); top.style.cssText = 'border:0;padding:0 0 6px'; top.append(el('span', '', name), el('b', '', a === null ? '—' : `${Math.round(a)} / ${g[key]} г`));
    const t = el('div', 'track'), f = el('i'); f.style.width = (a ? Math.min(100, a / g[key] * 100) : 0) + '%'; f.style.background = color; t.append(f); r.append(top, t); ma.append(r);
  }
  renderWeight(); renderActivity(dates);
  const h = $('history'); h.replaceChildren();
  if (!valid.length) h.append(el('p', 'emptymsg', 'За период записей нет.'));
  for (const x of [...valid].reverse()) {
    const b = el('button', 'row'); b.type = 'button'; const n = el('div', 'rowmain'); n.append(el('b', '', dayText(x.d)), el('small', '', `Б ${Math.round(x.s.p)} · Ж ${Math.round(x.s.f)} · У ${Math.round(x.s.c)} · ${x.items.length} зап.`));
    b.append(n, el('span', 'rowend', Math.round(x.s.k) + ' ккал'), el('span', 'chev', '›')); b.onclick = () => { selected = x.d; go('track'); }; h.append(b);
  }
}
function weightSeries() {
  const pts = Object.entries(state.body).filter(([, v]) => Number.isFinite(v.weight)).sort(([a], [b]) => a.localeCompare(b));
  let ema = null; return pts.map(([d, v]) => { ema = ema === null ? v.weight : ema + 0.15 * (v.weight - ema); return { d, w: v.weight, t: ema }; });
}
function renderWeight() {
  const c = $('weightCard'); c.replaceChildren();
  const head = el('div', 'kv'); head.style.cssText = 'border:0;padding:0'; head.append(el('div', 'eyebrow', 'Вес · тренд'), btn('btn tinted sm', '＋ Вес', openWeight)); c.append(head);
  const all = weightSeries(), since = shift(localDate(), -Math.max(period, 14)), s = all.filter(x => x.d >= since);
  if (s.length < 2) { c.append(el('p', 'note', 'Взвешивайся утром 2–3 раза в неделю. Здесь будет сглаженный тренд: дневные скачки ±1–2 кг из-за воды не путают картину.')); return; }
  const last = s.at(-1), first = s[0], ch = last.t - first.t;
  const k = el('div', 'kpis'); const a = el('div'); a.append(el('b', '', fmt(last.t) + ' кг'), el('small', '', 'тренд')); const b = el('div'); b.append(el('b', ch <= 0 ? 'up' : 'down', (ch > 0 ? '+' : '') + fmt(ch) + ' кг'), el('small', '', `за ${Math.round((asDate(last.d) - asDate(first.d)) / 864e5)} дн.`)); k.append(a, b); c.append(k);
  const W = Math.max(280, c.clientWidth - 36 || 320), Hh = 150, pad = 22;
  const lo = Math.min(...s.map(x => Math.min(x.w, x.t))) - .3, hi = Math.max(...s.map(x => Math.max(x.w, x.t))) + .3;
  const t0 = asDate(s[0].d).getTime(), t1 = asDate(last.d).getTime() || t0 + 1;
  const X = d => pad + (asDate(d).getTime() - t0) / Math.max(1, t1 - t0) * (W - pad * 2), Y = v => 8 + (hi - v) / (hi - lo) * (Hh - 28);
  const svgNS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`); svg.setAttribute('class', 'wchart');
  for (const x of s) { const ci = document.createElementNS(svgNS, 'circle'); ci.setAttribute('cx', X(x.d)); ci.setAttribute('cy', Y(x.w)); ci.setAttribute('r', 3.5); ci.setAttribute('class', 'dot'); svg.append(ci); }
  const pl = document.createElementNS(svgNS, 'polyline'); pl.setAttribute('points', s.map(x => `${X(x.d)},${Y(x.t)}`).join(' ')); pl.setAttribute('class', 'trend'); svg.append(pl);
  for (const [v, y] of [[hi, Y(hi) + 10], [lo, Y(lo) - 2]]) { const t = document.createElementNS(svgNS, 'text'); t.setAttribute('x', 0); t.setAttribute('y', y); t.textContent = fmt(v); svg.append(t); }
  c.append(svg, el('p', 'note', 'Точки — взвешивания, линия — тренд. Смотри на линию.'));
}
function renderActivity(dates) {
  const c = $('activityCard'); c.replaceChildren();
  const head = el('div', 'kv'); head.style.cssText = 'border:0;padding:0'; head.append(el('div', 'eyebrow', 'Активность'), btn('btn tinted sm', '＋ Шаги', openSteps)); c.append(head);
  const rows = dates.map(d => ({ d, ...(state.body[d] || {}) })).filter(x => Number.isFinite(x.steps) || Number.isFinite(x.active));
  if (!rows.length) { c.append(el('p', 'note', 'Шаги и активные калории можно вносить вручную или одной командой из «Здоровья» (⚙ → Шаги и вес).')); return; }
  const st = rows.filter(x => Number.isFinite(x.steps)), ac = rows.filter(x => Number.isFinite(x.active));
  const k = el('div', 'kpis');
  if (st.length) { const a = el('div'); a.append(el('b', '', Math.round(st.reduce((s, x) => s + x.steps, 0) / st.length).toLocaleString('ru-RU')), el('small', '', 'шагов в день')); k.append(a); }
  if (ac.length) { const a = el('div'); a.append(el('b', '', Math.round(ac.reduce((s, x) => s + x.active, 0) / ac.length)), el('small', '', 'активных ккал/день')); k.append(a); }
  c.append(k);
  if (st.length) {
    const max = Math.max(...st.map(x => x.steps), 10000), bars = el('div', 'bars'); bars.style.height = '110px';
    for (const d of dates.slice(-Math.min(dates.length, 30))) { const v = state.body[d]?.steps; const b = el('div', 'bar'), i = el('i', Number.isFinite(v) ? '' : 'empty'); i.style.height = (Number.isFinite(v) ? Math.max(4, v / max * 80) : 4) + 'px'; b.title = d + (Number.isFinite(v) ? ` · ${v} шагов` : ''); b.append(i); bars.append(b); }
    c.append(bars);
  }
}
function openWeight() {
  sheet('Вес', c => {
    const w = inp('number', weightSeries().at(-1)?.w ?? '', { id: 'ww', min: 20, max: 400, placeholder: 'кг' }); c.append(field('Вес утром, кг', w));
    const d = inp('date', localDate(), { id: 'wd' }); c.append(field('Дата', d));
    const b = btn('btn primary block', 'Сохранить', () => { const v = num(w.value); if (!v) return toast('Укажи вес'); (state.body[d.value] ||= {}).weight = v; persist(); closeSheet(); renderStats(); }); b.style.marginTop = '14px'; c.append(b);
    setTimeout(() => w.focus({ preventScroll: true }), 250);
  });
}
function openSteps() {
  sheet('Активность', c => {
    const d = inp('date', localDate(), { id: 'sd' }); const cur = state.body[localDate()] || {};
    const s = inp('number', cur.steps ?? '', { id: 'ss', min: 0, placeholder: '8000' }); const a = inp('number', cur.active ?? '', { id: 'sa', min: 0, placeholder: '350' });
    c.append(field('Шаги', s), field('Активные калории (из «Здоровья»)', a), field('Дата', d));
    const b = btn('btn primary block', 'Сохранить', () => { const o = (state.body[d.value] ||= {}); if (s.value !== '') o.steps = Math.round(num(s.value)); if (a.value !== '') o.active = Math.round(num(a.value)); persist(); closeSheet(); renderStats(); }); b.style.marginTop = '14px'; c.append(b);
  });
}

// ---------- SETTINGS ----------
const HEALTH_TPL = 'fuel:steps={Шаги}&active={Активная энергия}&weight={Вес}';
async function renderSettings() {
  for (const x of 'kpfc') $('g' + x).value = state.goals[x];
  goalCheck();
  const s = store.getSettings(); $('aiUrl').value = s.aiUrl || ''; $('aiToken').value = s.aiToken || '';
  $('aiState').textContent = ai.aiReady() ? 'Сервер указан. Нажми «Проверить».' : 'Не подключено — пока тренер понимает только «Мои блюда».';
  $('healthTpl').textContent = HEALTH_TPL;
  const info = await store.storageInfo();
  const days = Object.keys(state.days).length, meals = Object.values(state.days).reduce((a, b) => a + b.length, 0);
  $('storageInfo').textContent = `Всё хранится на этом телефоне${info.persisted ? ' и защищено от автоочистки' : ''}: ${meals} ${plural(meals, 'запись', 'записи', 'записей')} за ${days} ${plural(days, 'день', 'дня', 'дней')}` + (info.usage != null ? `, ${(info.usage / 1048576).toFixed(1)} МБ.` : '.') + ' Экспорт раз в неделю — твоя резервная копия.';
  $('version').textContent = 'FUEL ' + VERSION;
}
function goalCheck() {
  const k = +$('gk').value, kk = 4 * +$('gp').value + 9 * +$('gf').value + 4 * +$('gc').value;
  $('goalCheck').textContent = kk ? `БЖУ дают ${Math.round(kk)} ккал${Math.abs(kk - k) > k * .05 ? ` — на ${Math.abs(Math.round(kk - k))} ${kk > k ? 'больше' : 'меньше'} цели` : ' ✓ совпадает с целью'}` : '';
}
for (const x of 'kpfc') $('g' + x).addEventListener('input', goalCheck);
$('goalsForm').addEventListener('submit', e => { e.preventDefault(); for (const x of 'kpfc') state.goals[x] = num($('g' + x).value) || state.goals[x]; persist(); toast('Цели сохранены'); });
$('aiForm').addEventListener('submit', e => {
  e.preventDefault();
  let url = $('aiUrl').value.trim(); if (url && !/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) url = 'https://' + url.replace(/^\w+:\/\//, '');
  store.setSettings({ ...store.getSettings(), aiUrl: url, aiToken: $('aiToken').value.trim() });
  $('aiUrl').value = url; toast(url ? 'Сохранено' : 'AI отключён'); testAI();
});
async function testAI() {
  if (!ai.aiReady()) { $('aiState').textContent = 'Не подключено.'; return; }
  $('aiState').textContent = 'Проверяю…';
  try { const h = await ai.health(); $('aiState').textContent = `✓ Подключено · ${h.vision || '?'} · голос: ${h.transcribe || '?'}`; }
  catch (e) { $('aiState').textContent = '✕ ' + e.message; }
}
function importHealth(raw) {
  const s = decodeURIComponent(String(raw || ''));
  const get = k => { const m = s.match(new RegExp(k + '=([\\d.,]+)')); return m ? num(m[1]) : null; };
  const date = (s.match(/date=(\d{4}-\d{2}-\d{2})/) || [])[1] || localDate();
  const steps = get('steps'), active = get('active'), weight = get('weight');
  if (steps === null && active === null && weight === null) { toast('Не нашёл данных. Сначала запусти команду «FUEL Здоровье»'); return false; }
  const o = (state.body[date] ||= {});
  if (steps !== null) o.steps = Math.round(steps); if (active !== null) o.active = Math.round(active); if (weight !== null && weight > 20) o.weight = fmt(weight);
  persist(); toast(`Здоровье: ${[steps !== null && `${Math.round(steps)} шагов`, active !== null && `${Math.round(active)} ккал`, weight !== null && `${fmt(weight)} кг`].filter(Boolean).join(' · ')}`);
  if (location.hash.startsWith('#health')) history.replaceState(null, '', '#stats');
  go('stats', { push: false }); return true;
}
async function pasteHealth() {
  let t = ''; try { t = await navigator.clipboard.readText(); } catch { t = window.prompt('Вставь текст из команды') || ''; }
  importHealth(t);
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
  if (!confirm('Стереть дневник, блюда, эксперименты и расходы на этом устройстве? Это нельзя отменить.')) return;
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
  'chat-open': openChat, 'to-top': () => scrollTo({ top: 0, behavior: 'smooth' }), 'chat-close': () => closeChat(), manual: () => openManual(),
  'rec-cancel': () => { if (comp.starting) { comp.cancelStart = true; } if (comp.recorder) stopRecording(false); if (comp.dictation) { comp.dictation.abort?.(); comp.dictation = null; setRecUI(false); } },
  'dish-new': () => openDish(), 'lab-new': () => openLabForm(), 'cost-new': () => openCost(),
  'ai-test': testAI, export: exportData, wipe: wipeAll, 'share-app': shareApp, 'health-paste': pasteHealth,
  'copy-tpl': async () => { try { await navigator.clipboard.writeText(HEALTH_TPL); toast('Шаблон скопирован'); } catch { window.prompt('Шаблон', HEALTH_TPL); } },
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],[data-go],[data-close]'); if (!t) return;
  if (t.dataset.go) go(t.dataset.go);
  else if (t.hasAttribute('data-close')) closeSheet();
  else ACTIONS[t.dataset.act]?.();
});
$('day').addEventListener('change', e => { if (e.target.value) { selected = e.target.value; renderTrack(); } });
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(); });
document.querySelectorAll('#periodSeg button').forEach(b => b.addEventListener('click', () => { period = +b.dataset.period; renderStats(); }));

let lastToday = localDate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && localDate() !== lastToday) { if (selected === lastToday) selected = localDate(); lastToday = localDate(); renderPage(); } });

// ---------- compact header + keyboard (Telegram-like) ----------
new IntersectionObserver(([e]) => { $('mini').hidden = e.isIntersecting || current() !== 'track' || !$('chat').hidden; }, { rootMargin: '-60px 0px 0px 0px' }).observe(document.querySelector('.summary'));
const vv = window.visualViewport;
function onViewport() {
  if (!vv) return;
  const kb = window.innerHeight - vv.height - vv.offsetTop;
  const open = kb > 80 && document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName);
  document.body.classList.toggle('kb', open);
  const dock = $('dock'), chat = $('chat');
  const sh = $('sheet'), body = sh.querySelector('.sheetbody');
  if (open && sh.open) {
    sh.style.bottom = Math.max(0, kb) + 'px';
    body.style.maxHeight = (vv.height - 12) + 'px';
    const a = document.activeElement; if (body.contains(a)) setTimeout(() => a.scrollIntoView({ block: 'nearest' }), 30);
  } else { sh.style.bottom = ''; body.style.maxHeight = ''; }
  if (open && !sh.open) {
    dock.style.top = (vv.offsetTop + vv.height - dock.offsetHeight - 6) + 'px'; dock.style.bottom = 'auto';
    chat.style.top = vv.offsetTop + 'px'; chat.style.height = vv.height + 'px'; chat.style.bottom = 'auto';
    const box = $('msgs'); box.scrollTop = box.scrollHeight;
  } else {
    dock.style.top = ''; dock.style.bottom = ''; chat.style.top = ''; chat.style.height = ''; chat.style.bottom = '';
  }
}
if (vv) { vv.addEventListener('resize', onViewport); vv.addEventListener('scroll', onViewport); }
document.addEventListener('focusout', () => setTimeout(onViewport, 50));
new ResizeObserver(() => { if (document.body.classList.contains('kb')) onViewport(); }).observe($('dock'));

// ---------- boot ----------
(async () => {
  state = await store.load();
  await store.save(state, { now: true });
  const h = location.hash.slice(1);
  if (h.startsWith('health')) importHealth(h); else go(h || 'chat', { push: false });
  syncComposer();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'activated' && hadController) toast('FUEL обновлён'); }); });
    }).catch(() => {});
  }
  window.__fuel = { get state() { return state; }, store, VERSION };
})();
