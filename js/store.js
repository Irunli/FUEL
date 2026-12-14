// Persistent storage: IndexedDB (photos fit, no 5 MB limit) with localStorage fallback.
// Migrates FUEL 1.x/2.0 prototype data from localStorage key 'fuel-diary-v1'.
const DB = 'fuel', STORE = 'kv', KEY = 'state', LEGACY = 'fuel-diary-v1', SETTINGS = 'fuel-settings';

export const DEFAULT_MEMORY = [
  { id: 'm1', name: 'Куриная грудка (сырая)', note: 'Всегда взвешиваю сырой. КБЖУ на 100 г.', unit: 'г', per: 100, k: 120, p: 23, f: 2.6, c: 0 },
  { id: 'm2', name: 'Протеин LPN', note: 'Одна порция на воде.', unit: 'порция', per: 1, k: 130, p: 25, f: 1, c: 5 },
  { id: 'm3', name: 'Капучино', note: 'Одна чашка без сахара.', unit: 'шт', per: 1, k: 120, p: 6, f: 6, c: 10.5 },
];

export function blankState() {
  return { v: 3, goals: { k: 1850, p: 110, f: 70, c: 180 }, days: {}, memory: structuredClone(DEFAULT_MEMORY), lab: [], costs: [], comparisons: [] };
}

export function normalize(s) {
  const b = blankState();
  s = s && typeof s === 'object' ? s : {};
  const out = { ...b, ...s, goals: { ...b.goals, ...(s.goals || {}) } };
  for (const k of ['memory', 'lab', 'costs', 'comparisons']) if (!Array.isArray(out[k])) out[k] = k === 'memory' ? b.memory : [];
  if (!out.days || typeof out.days !== 'object') out.days = {};
  for (const l of out.lab) if (!l.logs || typeof l.logs !== 'object') l.logs = {};
  out.v = 3;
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
  const run = () => flush();
  if (now) return run();
  timer = setTimeout(run, 250);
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

// Small device-local settings (AI endpoint etc.) — kept outside the diary so backups don't leak tokens.
export function getSettings() { try { return JSON.parse(localStorage.getItem(SETTINGS)) || {}; } catch { return {}; } }
export function setSettings(v) { try { localStorage.setItem(SETTINGS, JSON.stringify(v)); } catch {} }
