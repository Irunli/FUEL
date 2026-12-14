// FUEL AI proxy — Cloudflare Worker.
// Keeps the OpenAI key server-side. The PWA calls:
//   GET  /health      → { ok, vision, transcribe }
//   POST /analyze     { text, image (data URL), rules[] } → { name, items[], total, confidence, notes }
//   POST /transcribe  multipart "file" (m4a/webm) → { text }
// Secrets (wrangler secret put …): OPENAI_API_KEY, APP_TOKENS (comma-separated access codes).
// Vars (wrangler.toml): VISION_MODEL, TRANSCRIBE_MODEL, ALLOWED_ORIGINS.

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['name', 'items', 'total', 'confidence', 'notes'],
  properties: {
    name: { type: 'string', description: 'Короткое название приёма пищи по-русски' },
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'grams', 'k', 'p', 'f', 'c'],
      properties: { name: { type: 'string' }, grams: { type: ['number', 'null'] }, k: { type: 'number' }, p: { type: 'number' }, f: { type: 'number' }, c: { type: 'number' } } } },
    total: { type: 'object', additionalProperties: false, required: ['k', 'p', 'f', 'c'], properties: { k: { type: 'number' }, p: { type: 'number' }, f: { type: 'number' }, c: { type: 'number' } } },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    notes: { type: 'string', description: 'Одно короткое замечание: допущения о весе/способе приготовления' },
  },
};

const SYSTEM = `Ты нутрициолог-аналитик в приложении дневника питания. По фото и/или описанию оцени КБЖУ всего, что человек съел.
Правила:
- Разбей на компоненты, для каждого оцени вес в граммах (если не указан — типичная порция, видимая на фото) и ккал, белки, жиры, углеводы.
- total = сумма компонентов. Числа округляй до 1 знака.
- Если вес указан явно — используй его. Учитывай способ приготовления и соусы/масло.
- Если на фото не еда или ничего не понять — пустой items, нули, confidence "low" и объяснение в notes.
- Названия по-русски. Не выдумывай точность: confidence отражает реальную уверенность.`;

const MAX_IMAGE = 6_000_000, MAX_AUDIO = 20_000_000;

export default {
  async fetch(req, env) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
    try {
      if (!cors['Access-Control-Allow-Origin']) return json({ error: 'Origin not allowed' }, 403);
      if (!authorized(req, env)) return json({ error: 'Неверный код доступа' }, 401);
      if (!env.OPENAI_API_KEY) return json({ error: 'На сервере не задан OPENAI_API_KEY' }, 500);

      if (url.pathname === '/health') return json({ ok: true, vision: model(env), transcribe: env.TRANSCRIBE_MODEL || 'gpt-transcribe' });

      if (url.pathname === '/analyze' && req.method === 'POST') {
        const { text = '', image = '', rules = [] } = await req.json();
        if (!text && !image) return json({ error: 'Нужно фото или описание' }, 400);
        if (image && (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > MAX_IMAGE)) return json({ error: 'Фото слишком большое или неверного формата' }, 400);
        const content = [{ type: 'input_text', text:
          (Array.isArray(rules) && rules.length ? 'Личные правила пользователя:\n- ' + rules.slice(0, 30).map(r => String(r).slice(0, 200)).join('\n- ') + '\n\n' : '') +
          'Описание: ' + (String(text).slice(0, 2000) || '(нет, только фото)') }];
        if (image) content.push({ type: 'input_image', image_url: image, detail: 'auto' });
        const r = await openai(env, '/responses', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: model(env),
            input: [{ role: 'system', content: [{ type: 'input_text', text: SYSTEM }] }, { role: 'user', content }],
            text: { format: { type: 'json_schema', name: 'meal_estimate', strict: true, schema: SCHEMA } },
            max_output_tokens: 1200,
          }),
        });
        const out = r.output_text ?? r.output?.flatMap(o => o.content || []).find(c => c.type === 'output_text')?.text;
        if (!out) return json({ error: 'Модель не вернула ответ' }, 502);
        return json(JSON.parse(out));
      }

      if (url.pathname === '/transcribe' && req.method === 'POST') {
        const form = await req.formData();
        const file = form.get('file');
        if (!file || typeof file === 'string') return json({ error: 'Нет аудио' }, 400);
        if (file.size > MAX_AUDIO) return json({ error: 'Запись слишком длинная' }, 400);
        const fd = new FormData();
        fd.append('file', file, file.name || 'voice.m4a');
        fd.append('model', env.TRANSCRIBE_MODEL || 'gpt-transcribe');
        fd.append('language', 'ru');
        fd.append('prompt', 'Пользователь перечисляет еду: продукты, граммы, порции, напитки.');
        const r = await openai(env, '/audio/transcriptions', { method: 'POST', body: fd });
        return json({ text: (r.text || '').trim() });
      }

      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: e.publicMessage || 'Ошибка сервера' }, e.status || 500);
    }
  },
};

const model = env => env.VISION_MODEL || 'gpt-6-luna';

function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes('*') || allowed.includes(origin) || !origin;
  return ok ? {
    'Access-Control-Allow-Origin': allowed.includes('*') ? '*' : origin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    'Access-Control-Max-Age': '86400', Vary: 'Origin',
  } : {};
}

function authorized(req, env) {
  const tokens = (env.APP_TOKENS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!tokens.length) return false; // closed by default: never expose the key without a code
  const got = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  return tokens.some(t => t.length === got.length && timingSafe(t, got));
}
function timingSafe(a, b) { let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

async function openai(env, path, init) {
  const r = await fetch('https://api.openai.com/v1' + path, { ...init, headers: { ...(init.headers || {}), Authorization: 'Bearer ' + env.OPENAI_API_KEY } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(body.error?.message || 'OpenAI ' + r.status);
    e.status = r.status === 429 ? 429 : 502;
    e.publicMessage = r.status === 429 ? 'Лимит OpenAI исчерпан, попробуй позже' : r.status === 401 ? 'Неверный ключ OpenAI на сервере' : 'Ошибка OpenAI: ' + (body.error?.message || r.status);
    throw e;
  }
  return body;
}
