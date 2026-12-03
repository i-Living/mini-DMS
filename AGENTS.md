# AGENTS.md — мини-СЭД (sibedge-lab)

Учебный полигон под стек вакансии Sibedge: документы с версиями, два согласования (юрист, экономист), подпись,
журнал аудита, схема процесса. Срок — одна ночь, объём жёстко ограничен: чего нет в этом файле и в
`docs/PLAN.md`, не делаем.

**Где что читать:**

- `docs/PLAN.md` — спека: модель данных, API, правила переходов, этапы, приёмка, риски. Источник истины
  по требованиям, обновляется вместе с кодом.
- `docs/guide/` — пошаговый гайд по этапам 0–6 с объяснениями; код из глав собран и прогнан.
- `IDEA.md` — идея простыми словами; `.agents/plans/` — черновики и заметки.

## Правила для агента

- Не менять `package.json` scripts, `tsconfig.json`, конфиги линтера и `.env` без явного разрешения.
- `git commit --no-verify` запрещён. Хук упал — остановиться и спросить.
- Ветки самому не переключать. «Новая ветка» = создать до кода.
- Изменения кода — через ветку и PR: `CodeRabbit` ревьюит PR, а не пуш. Правка спеки и мелкие
  документные коммиты допустимы напрямую в `main`.
- Не хардкодить значения env: нет переменной — падать на старте с сообщением, какой не хватает.
- Функциональный TypeScript, без классов в своём коде. Исключение — модели Sequelize (`Model.init`).
- Комментарии и тексты интерфейса — по-русски, идентификаторы — по-английски.
- Не добавлять фичи «на будущее» (YAGNI). Новая сущность — только если она есть в этой спеке.
- Требование расходится с планом — записать расхождение и спросить, а не решать молча.

## Стек

Версии прибиты в `package.json` воркспейсов; менять их — только с разрешения.

| Слой | Версия | Примечание |
|---|---|---|
| Runtime | Node.js 22+ (проверено на 26.7) | ESM, `"type": "module"` |
| Язык | TypeScript 5.9 | strict, `noUncheckedIndexedAccess` |
| API | Fastify 5.12 | схемы JSON → OpenAPI |
| Swagger | `@fastify/swagger` 9, `@fastify/swagger-ui` 5 | UI на `/docs`, JSON на `/docs/json` |
| ORM | Sequelize 6.37 + `sequelize-cli` 6.6 | миграции в `api/migrations/` |
| БД | PostgreSQL 16 | Docker, порт 5432 |
| Веб | SvelteKit 2.70 + Svelte 5.60 + `adapter-node` 5.5 | Vite 7.3, runes |
| Стили | Tailwind CSS 4.3 | через `@tailwindcss/vite` |
| Схема | `bpmn-js` 18 | только просмотр, импорт в браузере |
| Типы клиента | `openapi-typescript` 7.13 | генерация из `/docs/json` |
| E2E | Playwright 1.65.0 | версия прибита: 1.65.2 требует другой Chromium |

Порт API — 3000, веба — 5173, Postgres — 5432. CORS на API: `http://localhost:5173`.

**SvelteKit 2, не 3.** `sv create` теперь ставит 3.x (конфиг в `vite.config.ts`, алиас `#lib`, Vite 8,
TS 6), поэтому каркас `web/` пишется руками по гайду. Обновление до 3.x — отдельная задача, не здесь.

## Структура репозитория

```
sibedge-lab/
  package.json                  workspaces ["api","web"] + скрипты-обёртки
  eslint.config.js              границы модулей и базовые правила TypeScript
  scripts/dev.mjs               запуск api и web одной командой
  scripts/check-boundaries.mjs  проверка импортов между модулями
  docker-compose.yml            postgres:16 + volume
  .env.example                  DATABASE_URL, API_PORT, PUBLIC_API_URL
  playwright.config.ts          testDir ./api/test/e2e
  api/
    config/config.cjs           конфиг sequelize-cli (CommonJS)
    migrations/                 001…005: documents, versions, approvals, audit, idempotency
    src/
      app.ts, server.ts         сборка Fastify, listen, проверка env
      platform/                 sequelize.ts, errors.ts
      models/                   модели всех модулей + associations (index.ts)
      modules/documents/        public, service, repository, routes, schemas
      modules/approvals/        public, service, repository
      modules/audit/            public, repository
    test/e2e/                   Playwright-сценарии
    scripts/acceptance.ts       протокол → docs/acceptance-protocol.md
  web/src/
    routes/                     +page(+page.server), documents/[id], process
    lib/api.ts, lib/types.ts, lib/statuses.ts, lib/schema.d.ts
  docs/
    PLAN.md, process.bpmn, acceptance-protocol.md, guide/, screenshot.png
  README.md                     три команды запуска, проверки, долги
```

## Модульные границы

- Наружу модуль отдаёт только `public.ts`; `service.ts`, `repository.ts`, `schemas.ts`, `models.ts` из
  других модулей импортировать нельзя. Модели — только через `src/models/index.ts`.
- Границы держат два гейта: `npm run lint` — правило `import/no-restricted-paths` в
  `eslint.config.js`, ошибка видна в редакторе; `npm run check:boundaries` — скрипт без установки
  зависимостей. Зоны заданы парами каталогов модулей: новый модуль — новые пары. `npm run lint`
  проверяет только `api/src/**/*.ts` и `web/src/**/*.ts`; `.svelte`, `api/scripts`, `api/test/e2e`
  и `scripts/*.mjs` не линтуются.
- `audit` вызывается только через `audit/public.ts` → `record({documentId, actor, action, payload}, tx)`
  и только в той же транзакции, что и изменение.
- Статус документа меняет только `documents/service.ts`; `approvals` не читает таблицу `documents`, а
  отдаёт согласования через `approvals/public.ts`.

## Команды

```bash
npm install                    # корень, воркспейсы api и web
docker compose up -d db        # Postgres 16 на 5432
cp .env.example api/.env       # DATABASE_URL, API_PORT
cp .env.example web/.env       # PUBLIC_API_URL
npm run db:migrate             # схема; откат — npm run db:migrate:undo:all
npm run dev                    # api :3000 и web :5173 вместе
npm run check                  # tsc по api + svelte-check по web
npm run lint                   # ESLint: границы модулей + базовые правила TS
npm run check:boundaries       # импорты между модулями (без зависимостей)
npm run types --workspace web  # openapi-typescript → web/src/lib/schema.d.ts
npm run test:e2e               # 7 сценариев приёмки
npm run acceptance             # прогон + docs/acceptance-protocol.md
npm run build                  # сборка обоих воркспейсов
```

## Env

| Переменная | Где | Пример |
|---|---|---|
| `DATABASE_URL` | api | `postgres://sed:sed@localhost:5432/sed` |
| `API_PORT` | api | `3000` |
| `PUBLIC_API_URL` | web | `http://localhost:3000` |

Дефолтов в коде нет. У каждого воркспейса свой `.env` в его папке (`dotenv` и Vite читают файл из
cwd, корневой `.env` они не видят). API читает env в `server.ts` и падает с именем переменной; веб —
через `$env/dynamic/public` в `web/src/lib/api.ts`. `sequelize-cli` не читает `.env` сам: строку берёт
`api/config/config.cjs`, а `--config` и `--migrations-path` переданы в npm-скриптах воркспейса.

## Домен — что помнить

Статусы: `draft`, `on_approval`, `approved`, `rejected`, `signed` (в БД enum, в TS union).
Роли: `lawyer`, `economist`; решения: `pending`, `approved`, `rejected`.

- При создании сразу пишется версия 1: `current_version` всегда указывает на существующую версию.
- Правка текста — только в `draft` и `rejected`, иначе 409.
- `submit` создаёт по согласованию на роль со статусом `pending`; отказ требует непустой комментарий.
- `signed` неизменяем: правка и повторная подпись → 409 `INVALID_TRANSITION`.
- Каждый переход пишет событие аудита в той же транзакции: `document.created`, `version.added`,
  `document.submitted`, `approval.approved`, `approval.rejected`, `document.approved`,
  `document.rejected`, `document.signed`.

Полные таблицы полей и правил переходов — `docs/PLAN.md` §6–§8, порядок работ — §9.

## API

Префикс `/api`, ошибки `{code, message}` со статусом 400/404/409, валидация — схемами Fastify (они же
уходят в OpenAPI). Список эндпоинтов и формы ответов — `docs/PLAN.md` §7. После правки схем —
`npm run types --workspace web` (API должен быть запущен). Актор берётся из заголовка `x-actor`
(по умолчанию `user:demo`) — заглушка вместо авторизации, нужна для журнала. `POST /api/documents`
принимает необязательный `Idempotency-Key`: повтор с тем же телом возвращает сохранённый ответ с
`Idempotent-Replayed: true`, с другим — `409 IDEMPOTENCY_KEY_REUSED`.

## Фронтенд

- Список: таблица (номер, название, версия, статус, ждёт), фильтр по статусу в query, форма создания.
- Карточка: текущая версия, кнопки по статусу, два согласования, лента аудита, история версий, новая версия.
- Мутации — только через form actions в `+page.server.ts`: успех — `redirect(303)` на ту же страницу,
  ошибка — `fail(400, {error, ...})` и текст над формой. Браузер в API не ходит.
- Поля форм — `bind:value` от `$state(untrack(() => form?.title ?? ''))`; `value={...}` затирается
  гидратацией.
- Svelte 5: руны (`$props`, `$state`, `$derived`), обработчики-пропсы (`onclick`), `{@render children()}`.
  Синтаксис Svelte 4 (`export let`, `on:click`, `<slot>`) не использовать.
- `/process` импортирует `docs/process.bpmn` как строку (`?raw`) и рисует её через Viewer из
  `bpmn-js`; второй копии нет. id фиксированы:
  `start`, `task_draft`, `task_lawyer`, `task_economist`, `gateway_all_approved`, `task_sign`,
  `end_signed`, `end_rejected`.
  Активный шаг — `canvas.addMarker(id, 'active')`, маппинг в `web/src/lib/statuses.ts`.

## Приёмка

1. Создание документа → «черновик», номер `СЭД-2026-000001`.
2. Новая версия → `currentVersion = 2`, в ленте `version.added`.
3. Отправка на согласование → «на согласовании», два согласования `pending`.
4. Юрист согласовал, экономист нет → статус не меняется, в списке «ждёт: экономист».
5. Оба согласования в состоянии «согласовано» → «согласован».
6. Подпись → «подписан»; повторная подпись и правка → 409 с внятным текстом.
7. Отклонение с комментарием → «отклонён»; после правки повторная отправка → «на согласовании» с
   чистыми согласованиями.
8. Два `POST /api/documents` с одним `Idempotency-Key` → один документ и одинаковый `regNumber`, в
   аудите одна запись `document.created`; другое тело с тем же ключом → 409 `IDEMPOTENCY_KEY_REUSED`.

Те же сценарии прогоняет `api/scripts/acceptance.ts` и пишет протокол
`docs/acceptance-protocol.md` («шаги → ожидание → результат → дата»). Это имитация ПМИ. Восьмой
сценарий есть только в нём: заголовка нет в интерфейсе, Playwright проверяет семь.

## Definition of Done

Проверено 2026-12-03 на чистом томе Postgres.

- [x] `docker compose up -d db && npm run db:migrate` поднимают схему с нуля без ручных правок;
  `db:migrate:undo:all` + повторный `db:migrate` проходят.
- [x] `npm run dev` — список, создание и весь цикл согласования проходятся руками.
- [x] `/docs` и `/docs/json` отдают все эндпоинты из `docs/PLAN.md` §7.
- [x] `npm run test:e2e` — 7 сценариев зелёные; `npm run acceptance` обновляет протокол (8 из 8).
- [x] `/process` рисует схему и подсвечивает текущий шаг.
- [x] `npm run check` и `npm run check:boundaries` проходят без ошибок.
- [x] README: три команды запуска и скриншот карточки документа.

## Вне рамок

Авторизация и роли, загрузка файлов, ЭП, уведомления, поиск, архив, экспорт, i18n, CI, деплой,
Camunda в рантайме, Redis, очереди, кэш. Появилось желание — в «идеи на потом» в README, не в код.

## Грабли

- **`sv create` ставит SvelteKit 3.** Для 2.x каркас `web/` пишется руками; `svelte.config.js` с
  `kit: { adapter }` обязателен, иначе adapter-node не подключится.
- **Гидратация затирает ввод.** `value={form?.title}` перезаписывается при гидратации: в curl всё
  «работает», а в браузере поле пустое. Лечится `bind:value` + `untrack`.
- **Form actions живут на сервере.** В API ходит `+page.server.ts` по `PUBLIC_API_URL`; CORS нужен
  только для отладки из браузера.
- **Sequelize N+1.** Версии тянуть `include`; согласования — отдельным запросом через `approvals/public.ts`.
  `limit` вместе с `hasMany` требует `subQuery: false` или `separate: true`.
- **Транзакции.** Передавать `{ transaction: t }` в каждый запрос, иначе аудит переживёт откат.
- **Миграции.** `sequelize-cli` не читает `.env`: `config/config.cjs` в CommonJS, флаги `--config` и
  `--migrations-path` уже в npm-скриптах. `.sequelizerc` в ESM-пакете падает.
- **`paranoid: true`** включён, но эндпоинта удаления нет — не добавлять.
- **UUID.** В Postgres 16 `gen_random_uuid()` есть без расширений; `uuid-ossp` не тянуть.
- **Написание статусов.** Только `on_approval`, не `onApproval`; в БД enum, в TS union.
- **`cookie` в вебе.** API тянет в корень `cookie@2` через `light-my-request`, а `@sveltejs/kit` ждёт
  0.6 — без явной зависимости `cookie: 0.6.0` в `web/package.json` падает prerender при `vite build`.
- **Схемы ответов.** Без `response.content` в OpenAPI типы клиента получаются `undefined` и
  `openapi-typescript` падает на `application/json`.
- **ESLint и `web/tsconfig.json`.** Он наследует `.svelte-kit/tsconfig.json`, а тот появляется только
  после `svelte-kit sync`; поэтому тип-резолвер и правило границ включены только для `api/src`.
  В `web` модулей нет, ей хватает базовых правил.
- **Версии ESLint.** `eslint-plugin-import` 2.32 поддерживает ESLint до 9.x: `eslint@10` даёт
  конфликт peer-зависимостей, обновлять только вместе с плагином.
- **cwd и зоны ESLint.** `import/no-restricted-paths` резолвит относительные `target`/`from` от
  `process.cwd()`, `project` резолвера — тоже: запуск из `api/` молча пропускал нарушения. Поэтому
  пути в `eslint.config.js` абсолютные — `fileURLToPath(new URL(…, import.meta.url))`.
