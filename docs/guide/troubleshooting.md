# Troubleshooting: ошибки, которые реально встречаются

Все симптомы ниже наблюдались при сборке этого проекта. Порядок — от «ничего не запускается» к
«тонкости конкретных технологий».

Быстрый алгоритм при любой непонятной ошибке:

1. `npm run check` — сначала типы, они дают точное место.
2. Посмотреть, какие процессы держат порты: `ss -ltnp | grep -E '3000|5173|5432'`.
3. Перезапустить `npm run dev` с чистого листа: «старый» процесс на порту — самая частая причина
   странного поведения после серии правок.
4. Только потом читать таблицу ниже.

---

## 1. Окружение и запуск

| Симптом | Причина | Лечение |
|---|---|---|
| `Error: listen EADDRINUSE: address already in use 0.0.0.0:3000` | порт занят (у автора спеки его держал другой проект на LAN) | `ss -ltnp \| grep 3000`; освободить порт или поменять `API_PORT` и `PUBLIC_API_URL` |
| `EADDRINUSE … :5173` | висит предыдущий `vite dev` | убить процесс по pid из `ss` |
| `EADDRINUSE … :5432` при `docker compose up` | локальный PostgreSQL или чужой контейнер | остановить чужой контейнер либо поменять левую часть порта в `docker-compose.yml` и `DATABASE_URL` |
| `Не задана переменная окружения DATABASE_URL` | нет `api/.env` | `cp .env.example api/.env`, оставить `DATABASE_URL` и `API_PORT` |
| `Не задана переменная окружения API_PORT` | в `api/.env` нет строки | добавить |
| `Не задана переменная окружения PUBLIC_API_URL` | нет `web/.env` | создать с `PUBLIC_API_URL=http://localhost:3000` |
| `docker compose up` не поднимает базу | образ не скачан / нет прав на docker | `docker pull postgres:16-alpine`; проверить `docker ps` |
| npm пишет `install scripts not yet covered by allowScripts` | npm 11 ограничивает postinstall | предупреждение; если `esbuild` не работает — `npm rebuild esbuild` |
| `tsx: not found` | зависимости не установлены в корне | `npm install` из корня (воркспейсы) |

---

## 2. TypeScript и ESM

| Симптом | Причина | Лечение |
|---|---|---|
| `An import path can only end with a '.ts' extension when 'allowImportingTsExtensions' is enabled` | `.ts` в импорте `.svelte`-файла веба | в вебе импорты без расширения: `$lib/api` |
| `ERR_MODULE_NOT_FOUND: Cannot find module '/…/src/app.ts'` | в API импорт без расширения | в API импорты **с** `.ts`: `./app.ts` |
| `TS18046: 'error' is of type 'unknown'` | Fastify 5 типизирует ошибку как `unknown` | `error instanceof Error` перед чтением полей |
| `TS2345 … missing the following properties …: id, createdAt` | поля модели без `CreationOptional` | `declare id: CreationOptional<string>` и так далее |
| `No overload matches this call … Property 'type' is missing` | `sequelize.query` без `type` | `{ type: QueryTypes.SELECT, transaction: tx }` |
| `Object is of type 'unknown'` на `instance.get('canvas')` | bpmn-js не типизирует сервисы | локальный тип и приведение (`as BpmnCanvas`) |
| Сборка `tsc` прошла, а `node dist/server.js` не работает | импорты не переписаны на `.js` | включить `rewriteRelativeImportExtensions` |

---

## 3. Sequelize и миграции

| Симптом | Причина | Лечение |
|---|---|---|
| `module is not defined in ES module scope` при `sequelize-cli` | `.sequelizerc` в ESM-пакете | убрать `.sequelizerc`, передавать `--config config/config.cjs --migrations-path migrations` |
| `Unknown arguments: __esModule, default` | `.sequelizerc` написан как ESM (`export default`) | то же: только флаги |
| `Cannot find module '…/config/config.js'` | конфиг назван `.js` в ESM-пакете | переименовать в `config.cjs` |
| `ERROR: relation "documents" already exists` | миграция применилась частично | `npm run db:migrate:undo:all`; в тяжёлом случае пересоздать БД |
| `Cannot find migration file …001-create-documents.js` при `undo:all` | миграции переименованы после применения | сбросить базу и накатить заново (SequelizeMeta помнит старые имена) |
| `EagerLoadingError: DocumentVersion is not associated to Document!` | модели импортированы в обход `models/index.ts` | импортировать из `models/index.ts` |
| `column Document.updated_at does not exist` | модель ждёт `updated_at`, в таблице его нет | `timestamps: true, updatedAt: false` |
| `duplicate key value violates unique constraint "approvals_document_id_version_role_unique"` | повторная отправка вставляет согласования | `createPending` обновляет существующие строки |
| После отката транзакции осталась запись в `audit_log` | вызов без `{ transaction: t }` | проверить все вызовы в транзакции |
| `nextval` возвращает строку, а не число | `bigint` в драйвере `pg` | `::text` + `Number(...)`, как в `nextRegNumber` |

---

## 4. Fastify и Swagger

| Симптом | Причина | Лечение |
|---|---|---|
| `/docs` открывается, `/docs/json` пустой | swagger зарегистрирован после роутов | регистрировать до `registerDocumentRoutes` |
| В OpenAPI нет ответа (только `description`) | у роута нет `response` схемы | добавить `response: { 200: … }` |
| Типы клиента получаются `undefined` | нет схемы ответа у эндпоинта | то же |
| В логе английское `body/title must NOT have fewer than 3 characters`, а в ответе «Некорректные данные запроса» | так задумано: детали в лог, пользователю один текст | искать подробности в логе API по `ошибка валидации запроса` |
| `500` вместо `409` | брошено `new Error`, а не `AppError` | `new AppError(code, message, status)` |
| `format: "uuid"` не проверяется | устаревшая версия Ajv без форматов | Fastify 5 поддерживает `format` из коробки (проверено на 5.12.8) |
| В логе нет запросов | `Fastify({ logger: false })` | `logger: true` в dev |

---

## 5. SvelteKit

| Симптом | Причина | Лечение |
|---|---|---|
| Введённый текст исчезает после отправки/гидратации | `value={…}` затирается при гидратации | `bind:value` + `$state` |
| `Warn: This reference only captures the initial value of 'form'` | `$state(form?.…)` читает проп один раз | `$state(untrack(() => form?.title ?? ''))` |
| `415 Unsupported Media Type` на POST из curl | нет `content-type` | `-H 'content-type: application/x-www-form-urlencoded'` и `-d ''` |
| `404` на действие формы | имя в `action="?/x"` не совпадает с ключом `actions.x` | сверить имена |
| Ошибка действия не видна | нет `{#if form?.error}` | добавить блок над формой |
| `Cannot find module '$lib/types'` | не сгенерирован `schema.d.ts` | `npm run types --workspace web` при запущенном API |
| `Cannot find module './schema.d.ts'` | импорт с расширением `.d.ts` | `from './schema'` |
| `svelte-check` падает на `$types` | конфиг не синхронизирован | `npm run check` сам вызывает `svelte-kit sync`; вручную — `npx svelte-kit sync` |
| `$env/dynamic/private` не видит `PUBLIC_API_URL` | private-модули скрывают `PUBLIC_*` | читать через `$env/dynamic/public` |
| После действия данные не обновились | форма без `use:enhance` или действие вернуло `fail` | `use:enhance`; успех — `{ ok: true }` |
| `window is not defined` на `/process` | `bpmn-js` импортирован на верхнем уровне | `await import('bpmn-js/lib/Viewer')` в `onMount` |
| `vite build` → `does not provide an export named 'parse'` на шаге prerender | корневой `cookie@2` от `light-my-request` перекрывает `cookie@0.6` из `@sveltejs/kit` | `"cookie": "0.6.0"` в `dependencies` у `web` и `npm install` |

---

## 6. BPMN

| Симптом | Причина | Лечение |
|---|---|---|
| Схема пустая | `/process.bpmn` 404 | скопировать `docs/process.bpmn` в `web/static/` |
| Подсветки нет, ошибок нет | неверные id в `STATUS_TO_BPMN` | сверить с XML; bpmn-js молча игнорирует неизвестный id |
| Класс `active` есть, цвет не меняется | CSS без `:global()` или без `!important` | правило из главы 06 |
| `no process or collaboration to display` | в XML нет `<bpmn:process>` | проверить модель |
| Схема обрезана | у контейнера нет высоты | `h-[420px]` и `zoom('fit-viewport')` |
| Правки в `docs/process.bpmn` не видны | не обновлена копия в `web/static/` | `diff` и копирование |

---

## 7. Playwright

| Симптом | Причина | Лечение |
|---|---|---|
| `Executable doesn't exist at …/chromium_headless_shell-1255` | ресогласованийия браузера не совпадает с версией пакета | `npx playwright install chromium`; версия `@playwright/test` прибита |
| `webServer` таймаут | сервер падает на старте | запустить `npm run dev` руками, посмотреть ошибку |
| Тест вводит текст, а поле пустое | гонка с гидратацией | `bind:value` в форме (глава 04) |
| `strict mode violation: getByTestId('status') resolved to N elements` | селектор не уникален на странице (список + карточка) | уточнить локатор: `row.getByTestId('status')` |
| Тест проходит локально и падает на чистой БД | зависимость от данных | уникальные названия в каждом тесте |
| Тесты мешают друг другу | параллельность и общая БД | `workers: 1`, `fullyParallel: false` |

---

## 8. Приёмочный скрипт

| Симптом | Причина | Лечение |
|---|---|---|
| `fetch failed` | API не запущен | поднять api; при другом порте — `ACCEPTANCE_API_URL=http://localhost:3100` |
| Протокол не обновился | запуск не из корня и путь считался от `cwd` | путь от `import.meta.url` (как в главе 07) |
| `process.exit(1)` и «провалено» | сценарий не сошёлся | в таблице протокола есть фактический ответ — читать его, а не гадать |

---

## 9. «Всё было зелёным, стало странным»

Самый частый сценарий: сделали серию правок, `tsc` ругался, `tsx watch` не смог перезапуститься —
и на порту остался **старый** процесс. Симптомы обманчивы: API отвечает, но старым кодом; тесты
падают на ровном месте.

Лечение:

```bash
ss -ltnp | grep -E ':3000|:5173'
# убить найденные pid
npm run dev
```

После серии правок в API полезно один раз перезапустить dev целиком, а не полагаться на watcher.
