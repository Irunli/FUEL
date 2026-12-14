# FUEL AI-сервер (Cloudflare Worker)

Прокси между приложением и OpenAI. Ключ OpenAI живёт только здесь, в приложение не попадает.
Бесплатный тариф Cloudflare Workers: 100 000 запросов в день. Платишь только OpenAI за распознавание.

## Запуск (5 минут)
```bash
cd worker
npx wrangler login                       # вход в Cloudflare (бесплатный аккаунт)
npx wrangler secret put OPENAI_API_KEY   # вставь ключ sk-… с platform.openai.com
npx wrangler secret put APP_TOKENS       # коды доступа через запятую, напр. ilnur-7f3k,friend-q91z
npx wrangler deploy                      # получишь https://fuel-ai.<аккаунт>.workers.dev
```
Потом в FUEL → ⚙ → «AI-распознавание»: адрес сервера + код доступа → «Проверить».

## Безопасность и расходы
- Без кода доступа сервер отвечает 401: случайные люди не потратят твой ключ.
- Каждому другу — свой код; отозвать = убрать из APP_TOKENS и снова `secret put`.
- В `ALLOWED_ORIGINS` укажи адрес приложения (например `https://irunli.github.io`), чтобы запросы шли только с него.
- Поставь месячный лимит расходов в OpenAI: Settings → Limits.

## Модели
`VISION_MODEL` (фото + текст → КБЖУ, структурированный JSON) и `TRANSCRIBE_MODEL` (голос → текст) меняются в `wrangler.toml` без правки кода.
