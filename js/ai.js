// Client side of the AI integration. Talks only to the user's own proxy (worker/),
// which holds the OpenAI key. Endpoints: GET /health, POST /analyze, POST /transcribe.
import { getSettings } from './store.js';

export function aiConfig() { const s = getSettings(); return { url: (s.aiUrl || '').replace(/\/+$/, ''), token: s.aiToken || '' }; }
export function aiReady() { return !!aiConfig().url; }

async function call(path, init = {}, timeout = 60000) {
  const { url, token } = aiConfig();
  if (!url) throw new Error('AI-сервер не настроен');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url + path, { ...init, signal: ctl.signal, headers: { ...(init.headers || {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || ('Ошибка сервера ' + r.status));
    return body;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Сервер не ответил вовремя');
    if (e instanceof TypeError) throw new Error('Нет связи с AI-сервером');
    throw e;
  } finally { clearTimeout(t); }
}

export const health = () => call('/health', {}, 10000);

/** @returns {Promise<{name:string,items:{name:string,grams:number|null,k:number,p:number,f:number,c:number}[],total:{k,p,f,c},confidence:string,notes:string}>} */
export function analyze({ text = '', image = '', rules = [] }) {
  return call('/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, image, rules, locale: 'ru' }) }, 90000);
}

export async function transcribe(blob) {
  const fd = new FormData();
  const ext = (blob.type.includes('mp4') || blob.type.includes('m4a')) ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
  fd.append('file', blob, 'voice.' + ext);
  return call('/transcribe', { method: 'POST', body: fd }, 60000);
}

// --- Voice recorder (MediaRecorder; Safari records audio/mp4) ---
export function canRecord() { return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder); }
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.start();
  return {
    stop: () => new Promise(res => {
      rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); res(new Blob(chunks, { type: rec.mimeType || type || 'audio/mp4' })); };
      rec.stop();
    }),
    cancel: () => { try { rec.stop(); } catch {} stream.getTracks().forEach(t => t.stop()); },
  };
}

// Browser speech recognition fallback (no server). Works in Safari tabs; often not in Home-Screen mode.
export function browserDictation(onText, onEnd) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  try {
    const r = new SR(); r.lang = 'ru-RU'; r.interimResults = false;
    r.onresult = e => onText(Array.from(e.results).map(x => x[0].transcript).join(' '));
    r.onerror = () => onEnd(false); r.onend = () => onEnd(true);
    r.start(); return r;
  } catch { return null; }
}

export function chatgptPrompt(desc, rules) {
  return `Оцени КБЖУ всей съеденной порции по описанию и фото (если приложено).${rules.length ? ' Мои правила: ' + rules.join('; ') + '.' : ''} Не выдумывай точный вес, если его нет — оцени типичную порцию. Верни только JSON: {"name":"название","k":350,"p":28,"f":22,"c":10}. k — ккал, p/f/c — граммы. Описание: ${desc || 'по фото'}.`;
}
