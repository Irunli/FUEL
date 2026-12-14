# FUEL. 2.1 — дневник питания (PWA)

Разделы: **Track · Memory · Lab · Economics · Analytics** + настройки (⚙).
Без сборки: обычные статичные файлы, хостится на любом HTTPS (GitHub Pages, Cloudflare Pages, Netlify).

## Что внутри
- `index.html`, `css/app.css` — интерфейс в стиле Liquid Glass (светлая/тёмная тема).
- `js/store.js` — хранение в IndexedDB + запрос «постоянного» хранилища, миграция данных прототипа, экспорт/импорт.
- `js/ai.js` — клиент AI: фото / голос / текст → КБЖУ через твой сервер.
- `js/foods.js` — база продуктов Open Food Facts (поиск по названию и штрихкоду, бесплатно, без ключа).
- `sw.js` — офлайн-режим; новая версия подтягивается сама.
- `worker/` — AI-сервер (Cloudflare Worker), хранит ключ OpenAI. Инструкция в `worker/README.md`.

## Публикация на GitHub Pages (2 минуты, на Mac)
```bash
cd ~/Downloads/fuel            # распакованная папка
git init -b main && git add . && git commit -m "FUEL 2.1"
gh repo create fuel --public --source . --push
gh api -X POST repos/:owner/fuel/pages -f "source[branch]=main" -f "source[path]=/"
```
Через ~1 минуту: `https://<логин>.github.io/fuel/` → Safari на iPhone → Поделиться → «На экран Домой».

## Обновления
Меняешь файлы → в `sw.js` поднимаешь `VERSION` → `git commit -am "..." && git push`. Установленные приложения обновятся при следующем открытии.

## Данные
Хранятся на устройстве каждого пользователя. У друзей свои дневники. Перенос: ⚙ → Экспорт / Импорт (старые бэкапы прототипа подходят).
