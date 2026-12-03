# Мини-СЭД

Документы с неизменяемыми версиями, двумя согласованиями (юрист, экономист), подписью и журналом
действий; BPMN-схема процесса с подсветкой текущего шага. Учебный проект под стек вакансии Sibedge:
full stack на TypeScript, модульная архитектура, типы клиента из OpenAPI.

![Карточка документа](docs/screenshot.png)

Интерфейс — плотный операторский пульт: тёмная и светлая темы (переключатель в шапке, выбор
хранится в `localStorage`), общие дизайн-токены в `web/src/app.css`, статусы — цветом и текстом.

## Запуск

```bash
docker compose up -d db
cp .env.example api/.env && cp .env.example web/.env
npm install && npm run db:migrate
npm run dev          # api :3000, web :5173
```

Env: `DATABASE_URL`, `API_PORT` — у api, `PUBLIC_API_URL` — у web. Нет переменной — процесс падает на
старте с понятным сообщением; дефолтов в коде нет.

## Проверка

```bash
npm run check              # типы api и web
npm run lint               # ESLint по api/src и web/src (без .svelte)
npm run check:boundaries   # границы модулей без npm install
npm run test:e2e           # 7 сценариев приёмки в браузере (Playwright)
npm run acceptance         # протокол docs/acceptance-protocol.md, нужен поднятый api
```

`npm run lint` проверяет только `api/src/**/*.ts` и `web/src/**/*.ts`: `.svelte`, `api/scripts`,
`api/test/e2e` и `scripts/*.mjs` в него не входят. Границы держат два гейта: линтер ругается в
редакторе, `check:boundaries` повторяет запрет без установленных зависимостей.

Приёмка — [docs/acceptance-protocol.md](docs/acceptance-protocol.md): таблица «сценарий → шаги →
ожидание → результат → дата прогона», собирается скриптом из фактических ответов API.

## Где что

| Что | Адрес |
|---|---|
| Список документов | http://localhost:5173 |
| Схема процесса | http://localhost:5173/process |
| API и Swagger UI | http://localhost:3000/docs |
| OpenAPI JSON | http://localhost:3000/docs/json |

## Стек

Fastify 5 (схемы JSON → OpenAPI) · PostgreSQL 16 + Sequelize 6 + `sequelize-cli` · SvelteKit 2 +
Svelte 5 (runes) + Tailwind 4 · `bpmn-js` Viewer · Playwright + приёмочный скрипт через API.

## Документация

- [docs/PLAN.md](docs/PLAN.md) — спека: модель данных, API, правила переходов, этапы, приёмка.
- [docs/guide/](docs/guide/) — пошаговый гайд по этапам 0–6 с объяснениями технологии.
- [AGENTS.md](AGENTS.md) — правила работы в репозитории, команды и грабли.

## Чего нет (сознательно)

Авторизация и роли, загрузка файлов, ЭП, уведомления, поиск, архив, экспорт, i18n, CI, деплой,
Camunda в рантайме, сидеры: демо-документы создаются через UI за полминуты. Актор для журнала —
заголовок `x-actor` (по умолчанию `user:demo`).

## Идеи на потом

- Camunda 8 Run + job worker отдельным скриптом;
- RLS-политика на `documents`.
