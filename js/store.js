// Persistent storage: IndexedDB (photos fit, no 5 MB limit) with localStorage fallback.
// Migrates prototype data (localStorage 'fuel-diary-v1') and older FUEL versions.
const DB = 'fuel', STORE = 'kv', KEY = 'state', LEGACY = 'fuel-diary-v1', SETTINGS = 'fuel-settings';

export const DEFAULT_DISHES = [
  { id: 'm1', name: 'Куриная грудка (сырая)', note: 'Взвешиваю сырой', unit: 'г', per: 100, k: 120, p: 23, f: 2.6, c: 0, uses: 0 },
  { id: 'm3', name: 'Капучино', note: 'Без сахара', unit: 'шт', per: 1, k: 120, p: 6, f: 6, c: 10.5, uses: 0 },
  { id: 'm4', name: 'Яйцо куриное', note: '', unit: 'шт', per: 1, k: 78, p: 6.3, f: 5.3, c: 0.6, uses: 0 },
];

export function blankState() {
  return { v: 4, goals: { k: 1850, p: 110, f: 70, c: 180 }, days: {}, memory: structuredClone(DEFAULT_DISHES), rules: '', lab: [], costs: [], comparisons: [], chats: {}, body: {} };
}

export function mealTypeByTime(t = new Date()) {
  const h = new Date(t).getHours();
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

export function normalize(s) {
  const b = blankState();
  s = s && typeof s === 'object' ? s : {};
  const out = { ...b, ...s, goals: { ...b.goals, ...(s.goals || {}) } };
  for (const k of ['memory', 'lab', 'costs', 'comparisons']) if (!Array.isArray(out[k])) out[k] = k === 'memory' ? b.memory : [];
  for (const k of ['days', 'chats', 'body']) if (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = {};
  if (typeof out.rules !== 'string') out.rules = '';
  // meals: ensure meal type
  for (const arr of Object.values(out.days)) if (Array.isArray(arr)) for (const m of arr) { if (!m.meal) m.meal = m.t ? mealTypeByTime(m.t) : 'snack'; }
  // dishes: units + usage counter
  for (const d of out.memory) { d.unit ||= 'порция'; d.per ||= (d.unit === 'г' || d.unit === 'мл') ? 100 : 1; d.uses ||= 0; }
  // Lab v1 (one metric, score) → v2 (several metrics, scores map)
  for (const l of out.lab) {
    if (!Array.isArray(l.metrics)) {
      const name = (l.metric || 'Самочувствие').trim();
      l.metrics = [{ name, baseline: Number.isFinite(l.baseline) ? l.baseline : null }];
      for (const v of Object.values(l.logs || {})) if (v && v.scores === undefined) v.scores = { [name]: v.score };
      delete l.metric; delete l.baseline;
    }
    if (!l.logs || typeof l.logs !== 'object') l.logs = {};
  }
  out.v = 4;
  return out;
}

export function validateBackup(x) {
  const num = v => Number.isFinite(v) && v >= 0;
  if (!x || !x.goals || !['k', 'p', 'f', 'c'].every(k => Number.isFinite(x.goals[k]) && x.goals[k] > 0)) return false;
  if (!x.days || typeof x.days !== 'object') return false;
  return Object.entries(x.days).every(([d, arr]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Array.isArray(arr) &&
    arr.every(m => typeof m.name === 'string' && typeof m.id === 'string' && ['k', 'p', 'f', 'c'].every(k => num(m[k])) &&
      (!m.photo || /^data:image\/(jpeg|png|webp);base64,/.test(m.photo))));
}

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in self)) return rej(new Error('no idb'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked'));
  });
  return dbp;
}
async function idb(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, mode), st = tx.objectStore(STORE);
    const req = fn(st);
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}

export let backend = 'indexeddb';

export async function load() {
  let s = null;
  try { s = await idb('readonly', st => st.get(KEY)); }
  catch { backend = 'localstorage'; }
  if (!s) {
    try { const raw = localStorage.getItem(backend === 'localstorage' ? 'fuel-state-v3' : LEGACY) || localStorage.getItem(LEGACY); if (raw) s = JSON.parse(raw); } catch {}
    if (s && backend === 'indexeddb') { try { await idb('readwrite', st => st.put(normalize(s), KEY)); } catch {} }
  }
  return normalize(s || blankState());
}

let timer = null, pending = null;
export function save(state, { now = false } = {}) {
  pending = state;
  clearTimeout(timer);
  if (now) return flush();
  timer = setTimeout(flush, 250);
  return Promise.resolve(true);
}
export async function flush() {
  if (!pending) return true;
  const s = pending; pending = null;
  try {
    if (backend === 'indexeddb') await idb('readwrite', st => st.put(s, KEY));
    else localStorage.setItem('fuel-state-v3', JSON.stringify(s));
    return true;
  } catch (e) {
    window.dispatchEvent(new CustomEvent('fuel:save-error', { detail: e }));
    return false;
  }
}
addEventListener('pagehide', () => { flush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

export async function wipe() {
  try { await idb('readwrite', st => st.delete(KEY)); } catch {}
  try { localStorage.removeItem(LEGACY); localStorage.removeItem('fuel-state-v3'); } catch {}
}

export async function requestPersist() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) return await navigator.storage.persist(); return await navigator.storage?.persisted?.(); }
  catch { return false; }
}
export async function storageInfo() {
  const out = { backend, persisted: false, usage: null, quota: null };
  try { out.persisted = await navigator.storage?.persisted?.() || false; } catch {}
  try { const e = await navigator.storage?.estimate?.(); if (e) { out.usage = e.usage; out.quota = e.quota; } } catch {}
  return out;
}

// Device-local settings (AI server, access code) — kept out of backups.
export function getSettings() { try { return JSON.parse(localStorage.getItem(SETTINGS)) || {}; } catch { return {}; } }
export function setSettings(v) { try { localStorage.setItem(SETTINGS, JSON.stringify(v)); } catch {} }
