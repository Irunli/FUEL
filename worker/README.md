# FUEL AI-сервер (Cloudflare Worker)

Прокси между приложением и OpenAI. OpenAI не принимает запросы прямо из браузера, поэтому нужен этот маленький сервер. Ключ OpenAI живёт только в нём.
Cloudflare Workers бесплатно до 100 000 запросов в день. Платишь только OpenAI: модель gpt-6-luna стоит $0.10 / 1M входных и $0.50 / 1M выходных токенов — это доли цента за фото.

## Через сайт Cloudflare (без терминала, ~5 минут)
1. dash.cloudflare.com → войти (можно через GitHub) → Workers & Pages → Create → Worker → назвать `fuel-ai` → Deploy.
2. Edit code → удалить всё → вставить содержимое `worker.js` → Deploy.
3. Settings → Variables and Secrets → Add:
   - `OPENAI_API_KEY` — тип Secret — ключ с platform.openai.com/api-keys
   - `APP_TOKENS` — тип Secret — коды доступа через запятую (например `ilnur-7f3k`)
   - `VISION_MODEL` = `gpt-6-luna`, `TRANSCRIBE_MODEL` = `gpt-transcribe`, `REASONING_EFFORT` = `low`
   - `ALLOWED_ORIGINS` = `https://irunli.github.io`
4. Скопировать адрес `https://fuel-ai.<аккаунт>.workers.dev`.
5. FUEL → ⚙ → Тренер: адрес + код доступа → «Проверить».

## Через терминал
```bash
cd worker
npx wrangler login
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put APP_TOKENS
npx wrangler deploy
```

## Безопасность и расходы
- Без кода доступа сервер отвечает 401. Каждому другу — свой код; отозвать = убрать из APP_TOKENS.
- Запросы принимаются только с адреса приложения (ALLOWED_ORIGINS).
- Поставь лимит расходов в OpenAI: Settings → Limits (например $10/мес).

## Эндпоинты
- `GET /health` — проверка
- `POST /chat` — фото + текст + дневник дня → ответ тренера и операции add/update/delete
- `POST /transcribe` — голос → текст
- `POST /analyze` — старый режим (одно блюдо)
