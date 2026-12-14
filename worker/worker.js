// FUEL AI proxy — Cloudflare Worker.
// Keeps the OpenAI key server-side. The PWA calls:
//   GET  /health      → { ok, vision, transcribe }
//   POST /analyze     { text, image (data URL), rules[] } → { name, items[], total, confidence, notes }
//   POST /chat        { text, images[], diary[], dishes[], rules, history[], date, now, goals } → { reply, ops[] }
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

const NUM = { type: 'number' };
const MEAL = {
  type: 'object', additionalProperties: false,
  required: ['name', 'meal', 'items', 'k', 'p', 'f', 'c', 'confidence', 'note'],
  properties: {
    name: { type: 'string', description: 'Короткое название приёма пищи по-русски' },
    meal: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'grams', 'k', 'p', 'f', 'c'],
      properties: { name: { type: 'string' }, grams: { type: ['number', 'null'] }, k: NUM, p: NUM, f: NUM, c: NUM } } },
    k: NUM, p: NUM, f: NUM, c: NUM,
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    note: { type: 'string', description: 'Допущение о весе/масле/способе готовки, коротко; пусто если нечего сказать' },
  },
};
const CHAT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'ops'],
  properties: {
    reply: { type: 'string', description: 'Ответ пользователю по-русски, 1–3 коротких предложения' },
    ops: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['op', 'id', 'meal'],
      properties: { op: { type: 'string', enum: ['add', 'update', 'delete'] }, id: { type: ['string', 'null'] }, meal: { anyOf: [MEAL, { type: 'null' }] } } } },
  },
};
const CHAT_SYSTEM = `Ты — личный тренер по питанию в приложении-дневнике. Пользователь пишет или наговаривает, что съел, иногда присылает фото. Твоя задача — вести его дневник за день.
Как работать:
- Раздели съеденное на приёмы пищи (meal: breakfast, lunch, dinner, snack) по словам пользователя («на завтрак», «вечером») или по времени сообщения. Один приём = одна операция add с компонентами в items.
- Оцени вес каждого компонента (если не указан — типичная порция или видимая на фото) и КБЖУ. k/p/f/c приёма = сумма items. Округляй до 1 знака.
- Учитывай скрытые калории: масло при жарке, соусы, сахар в напитках. Фото-оценки обычно занижают жирное — не занижай.
- Если блюдо совпадает с «Моими блюдами» пользователя — используй их КБЖУ точно.
- Если пользователь исправляет («рис был 200 г», «убери кофе», «это был обед») — верни update или delete с id записи из дневника. Не дублируй уже записанное.
- Если сообщение не про еду или непонятно — ops пустой, задай один короткий вопрос.
- reply: по-русски, на «ты», 1–3 коротких предложения: что записал и один полезный факт (например, сколько белка осталось). Без морали, без стыда, без слов «срыв», «превысил».
- confidence честно отражает уверенность; в note — ключевое допущение.`;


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


      if (url.pathname === '/chat' && req.method === 'POST') {
        const b = await req.json();
        const text = String(b.text || '').slice(0, 3000);
        const images = (Array.isArray(b.images) ? b.images : []).slice(0, 4);
        if (!text && !images.length) return json({ error: 'Нужно фото или текст' }, 400);
        for (const im of images) if (!/^data:image\/(jpeg|png|webp);base64,/.test(im) || im.length > MAX_IMAGE) return json({ error: 'Фото слишком большое или неверного формата' }, 400);
        const diary = (Array.isArray(b.diary) ? b.diary : []).slice(0, 40).map(m => `- id=${String(m.id).slice(0, 40)} · ${({ breakfast: 'завтрак', lunch: 'обед', dinner: 'ужин', snack: 'перекус' })[m.meal] || m.meal} · ${String(m.name).slice(0, 80)} · ${Math.round(m.k)} ккал Б${m.p} Ж${m.f} У${m.c}`).join('\n');
        const dishes = (Array.isArray(b.dishes) ? b.dishes : []).slice(0, 40).map(d => `- ${String(d.name).slice(0, 80)}: ${d.k} ккал Б${d.p} Ж${d.f} У${d.c} на ${d.per} ${d.unit}${d.note ? ' (' + String(d.note).slice(0, 100) + ')' : ''}`).join('\n');
        const history = (Array.isArray(b.history) ? b.history : []).slice(-6).map(h => `${h.role === 'user' ? 'Пользователь' : 'Тренер'}: ${String(h.text || '').slice(0, 400)}`).join('\n');
        const ctx = [
          `Дата дневника: ${String(b.date || '').slice(0, 10)}. Время сообщения: ${String(b.now || '').slice(0, 40)}.`,
          b.goals ? `Цели на день: ${b.goals.k} ккал, белки ${b.goals.p} г, жиры ${b.goals.f} г, углеводы ${b.goals.c} г.` : '',
          b.rules ? `Правила пользователя:\n${String(b.rules).slice(0, 1500)}` : '',
          dishes ? `Мои блюда:\n${dishes}` : '',
          `Дневник за этот день сейчас:\n${diary || '(пусто)'}`,
          history ? `Предыдущие сообщения:\n${history}` : '',
          `Новое сообщение пользователя: ${text || '(только фото)'}`,
        ].filter(Boolean).join('\n\n');
        const content = [{ type: 'input_text', text: ctx }, ...images.map(im => ({ type: 'input_image', image_url: im, detail: 'auto' }))];
        const r = await openai(env, '/responses', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: model(env),
            reasoning: { effort: env.REASONING_EFFORT || 'low' },
            input: [{ role: 'system', content: [{ type: 'input_text', text: CHAT_SYSTEM }] }, { role: 'user', content }],
            text: { format: { type: 'json_schema', name: 'coach_turn', strict: true, schema: CHAT_SCHEMA } },
            max_output_tokens: 4000,
          }),
        });
        const out = r.output_text ?? r.output?.flatMap(o => o.content || []).find(c => c.type === 'output_text')?.text;
        if (!out) return json({ error: 'Модель не вернула ответ' }, 502);
        return json(JSON.parse(out));
      }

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
