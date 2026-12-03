# План-спека: мини-СЭД (sibedge-lab)

**Статус:** спека. Кода в репозитории ещё нет.
**Источник истины по требованиям:** этот файл. `AGENTS.md` — краткие правила работы, стек, карта
репозитория и ссылки сюда; если они разойдутся, правится `AGENTS.md` (что уже сведено — §13).
**Для кого:** разработчик, который знает JS/TS, но не работал со SvelteKit, Sequelize, Fastify и BPMN.
Поэтому план разбит на этапы, и на каждый этап есть отдельная объясняющая глава в `docs/guide/`.

---

## 1. Что строим

Справочник документов с согласованием: видно, у кого документ, что с ним происходило и почему он в
текущем статусе.

Пользователь проходит цикл:

1. создаёт документ → получает номер `СЭД-2026-000001` и статус «черновик»;
2. правит текст → каждая правка это новая версия, старые остаются;
3. отправляет на согласование → появляются два согласования: юрист и экономист;
4. согласующие выносят решения в любом порядке, у каждого свой комментарий;
5. оба согласования «согласовано» → документ «согласован»; любое «отклонено» → «отклонён», можно исправить и
   отправить заново;
6. согласованный документ подписывают → «подписан», дальше он неизменяем;
7. в любой момент видна лента: кто, когда и что сделал.

**Критерий успеха:** семь сценариев приёмки из `AGENTS.md` §«Приёмка» проходят в браузере и через API,
протокол испытаний генерируется скриптом, `/docs` отдаёт OpenAPI.

**Что это доказывает (для интервью):** SvelteKit с серверными `load` и form actions, Svelte 5 на рунах,
Node.js API на Fastify со схемами и Swagger, Sequelize с миграциями и транзакциями, PostgreSQL с
ограничениями, BPMN-модель с подсветкой шага, модульная архитектура, приёмочные испытания.

---

## 2. Границы

### В рамках

- два процесса: API (`api/`, порт 3000) и веб (`web/`, порт 5173);
- одна PostgreSQL 16 в Docker;
- три модуля в API с закрытыми внутренностями (`documents`, `approvals`, `audit`);
- конечный автомат согласования в коде + BPMN-модель для отображения;
- три экрана: список, карточка, схема процесса;
- Playwright на семь сценариев и скрипт протокола испытаний;
- README с тремя командами запуска.

### Вне рамок (сознательно, см. `IDEA.md`)

Авторизация и роли, загрузка файлов, ЭП, уведомления, поиск, архив, экспорт, i18n, CI, деплой,
Camunda в рантайме, Redis, очереди, кэш, эндпоинт удаления документов.

Правило: появилась идея вне списка — записать в README в раздел «идеи на потом» и не делать.

---

## 3. Решения и их причины

| № | Решение | Почему так |
|---|---|---|
| 1 | Два процесса, браузер ходит только в SvelteKit | Form actions живут на сервере SvelteKit; API остаётся чистым JSON-сервисом, CORS нужен только для отладки |
| 2 | Модуль наружу отдаёт только `public.ts` | Границы проверяемы: чужие `service/repository/schemas` импортировать нельзя. Дешевле, чем микросервисы, и показывает понимание модульности |
| 3 | Статус документа меняет только модуль `documents` | `approvals` не читает чужую таблицу: он отдаёт решения, решение о статусе принимает владелец документа |
| 4 | Переходы — конечный автомат в коде, BPMN — карта процесса | Движок ради двух согласований избыточен; модель нужна, чтобы договориться с бизнесом и показать шаг. Источник истины — данные в БД |
| 5 | Вместо `sequelize.sync()` — только миграции | `sync()` не умеет менять схему безопасно и не оставляет истории; миграции проверяемы вверх/вниз |
| 6 | Регистрационный номер — последовательность PostgreSQL | `nextval` атомарен и не даёт дублей при параллельном создании; `count(*) + 1` их даёт |
| 7 | Версия 1 создаётся вместе с документом (пустое тело) | `current_version` по умолчанию 1, а «есть версия» — условие отправки на согласование; иначе первая правка даёт версию 2 без версии 1 |
| 8 | Согласование уникально по `(document_id, version, role)` | Повторная отправка после отклонения не должна плодить строки: существующие согласования сбрасываются в `pending` |
| 9 | Аудит пишется в той же транзакции, что и изменение | Иначе после отката остаётся запись о событии, которого не было |
| 10 | Ошибки API — `{code, message}` со статусом 400/404/409 | Один формат для UI и тестов; коды (`INVALID_TRANSITION`, `COMMENT_REQUIRED`) проверяемы в сценариях |
| 11 | У каждого эндпоинта есть схема ответа | Схемы уходят в OpenAPI, из OpenAPI генерируются типы веба. Без схемы ответа тип получается `undefined` (проверено) |
| 12 | Веб типизируется генерацией из `/docs/json` | Контракт API и типы клиента не расходятся руками |
| 13 | SvelteKit 2.x, а не 3.x | `AGENTS.md` фиксирует 2.x; вакансия и большинство материалов — 2.x. Версия прибита в `package.json` (см. §4) |
| 14 | Ввод в формах — через `bind:value` | `value={...}` при гидратации затирает то, что пользователь успел напечатать (проверено) |
| 15 | На ошибку валидации API отдаёт один русский текст | Сообщения Ajv английские (`body/title must NOT have fewer than 3 characters`); детали идут в лог, пользователь видит «Некорректные данные запроса» |

---

## 4. Стек и версии

Версии ниже — те, на которых эта спека **прогнана** (см. §15). Мажорные версии прибиты, потому что
`npm install` без версий притянет SvelteKit 3 и TypeScript 6 — они есть в registry с октября 2026, но
`AGENTS.md` требует 2.x.

### Корень и API

| Пакет | Версия | Роль |
|---|---|---|
| Node.js | 22+ (прогнано на 26.7) | runtime, ESM |
| TypeScript | 5.9.3 | strict, `noUncheckedIndexedAccess` |
| fastify | 5.12.8 | HTTP-сервер |
| @fastify/cors | 11.4.3 | CORS для отладки из браузера |
| @fastify/swagger | 9.9.5 | OpenAPI из схем |
| @fastify/swagger-ui | 5.2.6 | UI на `/docs` |
| sequelize | 6.37.8 | ORM |
| sequelize-cli | 6.6.5 | миграции |
| pg + pg-hstore | 8.23.1 / 2.3.4 | драйвер PostgreSQL |
| dotenv | 17.4.2 | чтение `.env` |
| tsx | 4.23.15 | запуск TS без сборки в dev |
| PostgreSQL | 16 (образ `postgres:16-alpine`) | БД |

### Веб

| Пакет | Версия | Роль |
|---|---|---|
| @sveltejs/kit | 2.70.4 | фреймворк |
| svelte | 5.60.0 | руны, компоненты |
| vite | 7.3.8 | сборка |
| @sveltejs/vite-plugin-svelte | 6.2.4 | Svelte в Vite 7 |
| @sveltejs/adapter-node | 5.5.8 | прод-сборка под Node |
| tailwindcss + @tailwindcss/vite | 4.3.5 | стили |
| svelte-check | 4.7.9 | проверка типов Svelte |
| bpmn-js | 18.33.1 | рендер схемы |
| openapi-typescript | 7.13.0 | типы из OpenAPI |
| @playwright/test | 1.65.0 | E2E (браузер chromium 1254) |

**Почему не `npx sv create`.** На декабрь 2026 CLI создаёт SvelteKit 3: конфигурация в `vite.config`,
алиас `#lib`, `svelte.config.js` больше не читается. Нам нужен 2.x, поэтому каркас пишется руками:
десять небольших файлов, каждый из которых и есть учебный материал. Это заодно снимает зависимость от
интерактивных флагов CLI.

---

## 5. Структура репозитория

```
sibedge-lab/
  AGENTS.md                    правила работы, стек, карта репозитория
  package.json                 workspaces ["api","web"] + скрипты-обёртки
  eslint.config.js             границы модулей (import/no-restricted-paths) + базовые правила TS
  scripts/dev.mjs              запуск api и web одной командой (без зависимостей)
  scripts/check-boundaries.mjs проверка импортов между модулями
  docker-compose.yml           postgres:16 + volume
  .env.example                 DATABASE_URL, API_PORT, PUBLIC_API_URL
  playwright.config.ts         testDir ./api/test/e2e, baseURL веба
  api/
    package.json
    tsconfig.json
    config/config.cjs          конфиг sequelize-cli (CommonJS — так требует CLI)
    migrations/
      001-create-documents.cjs
      002-create-document-versions.cjs
      003-create-approvals.cjs
      004-create-audit-log.cjs
    src/
      server.ts                чтение env, listen
      app.ts                   сборка Fastify, swagger, обработчик ошибок
      platform/
        sequelize.ts           один экземпляр Sequelize
        errors.ts              AppError
      models/
        index.ts               ассоциации + единая точка импорта моделей
        document.ts
        documentVersion.ts
        approval.ts
        auditEntry.ts
      modules/
        documents/{public.ts,service.ts,repository.ts,routes.ts,schemas.ts}
        approvals/{public.ts,service.ts,repository.ts}
        audit/{public.ts,repository.ts}
    test/e2e/approval.spec.ts  Playwright (путь зафиксирован в AGENTS.md)
    scripts/acceptance.ts      прогон сценариев + протокол
  web/
    package.json, svelte.config.js, vite.config.ts, tsconfig.json
    src/app.html, src/app.css
    src/routes/
      +layout.svelte
      +page.svelte, +page.server.ts
      documents/[id]/+page.svelte, documents/[id]/+page.server.ts
      process/+page.svelte, process/+page.server.ts
    src/lib/{api.ts,types.ts,statuses.ts,schema.d.ts}
  docs/
    PLAN.md                    этот файл
    guide/00-overview.md … 07-acceptance.md, troubleshooting.md
    process.bpmn               единственная копия; web импортирует её как строку (?raw)
    acceptance-protocol.md     генерируется скриптом
  README.md
```

Файла `approvals/routes.ts` нет — почему, см. §13. Файла `audit/service.ts` тоже нет: слою `service`
нечего делать, `public.ts` сразу вызывает `repository.ts`.

---

## 6. Модель данных

Четыре таблицы. Между модулями нет join по чужим таблицам: модуль читает только свои.

### documents

| Поле | Тип | Правила |
|---|---|---|
| id | uuid | pk, `gen_random_uuid()` |
| reg_number | text | unique, not null |
| title | text | not null, 3..200 (валидация схемой) |
| status | enum | `draft`, `on_approval`, `approved`, `rejected`, `signed` |
| current_version | integer | not null, default 1 |
| created_at / updated_at | timestamptz | not null |
| deleted_at | timestamptz | null, `paranoid: true` |

### document_versions

`id uuid pk`, `document_id uuid fk → documents on delete cascade`, `version integer`, `body text`,
`created_at timestamptz`, `unique(document_id, version)`.

### approvals

`id uuid pk`, `document_id uuid fk`, `version integer`, `role enum(lawyer, economist)`,
`decision enum(pending, approved, rejected)`, `comment text null`, `decided_at timestamptz null`,
`created_at timestamptz`, `unique(document_id, version, role)`, индекс `(document_id, version)`.

### audit_log

`id bigserial pk`, `document_id uuid` (индекс), `actor text`, `action text`, `payload jsonb default '{}'`,
`created_at timestamptz`.

Действия: `document.created`, `version.added`, `document.submitted`, `approval.approved`,
`approval.rejected`, `document.approved`, `document.rejected`, `document.signed`.

### idempotency_keys

`key text pk` (сырое значение заголовка `Idempotency-Key`), `body_hash text` (sha256 канонического
JSON тела), `response jsonb` (сохранённый ответ 201), `created_at timestamptz`, индекс по `created_at`.
Строка живёт сутки: ключи старше 24 часов удаляются при вставке нового ключа (запросы без заголовка
чистку не запускают), отдельного крона нет.

### Инварианты

1. `documents.current_version` всегда указывает на существующую строку в `document_versions`.
2. На каждую отправленную на согласование версию приходится по строке в `approvals` на каждую роль
   (сейчас их две). Пока документ на согласовании, часть согласований может быть `pending`; после выхода из
   `on_approval` pending-согласований текущей версии не остаётся: при `approved` все `approved`, при
   `rejected` хотя бы одна `rejected`.
3. `comment` непустой, если `decision = rejected`.
4. `audit_log` пополняется только в транзакции изменения; правок и удалений в нём нет.
5. Регистрационный номер уникален и монотонен в рамках года: `СЭД-<год>-<6 цифр>`.
6. Повтор `POST /api/documents` с тем же `Idempotency-Key` и тем же телом не создаёт документ и
   запись аудита: возвращается сохранённый ответ.

---

## 7. API

Префикс `/api`. Ошибка: `{ "code": "INVALID_TRANSITION", "message": "..." }`, статусы 400/404/409/500.
Актор — заголовок `x-actor`, по умолчанию `user:demo`.

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/api/documents?status=` | — | `[{id, regNumber, title, status, currentVersion, waitingFor}]` |
| POST | `/api/documents` | `{title}` | 201 `{id, regNumber, status}` |
| GET | `/api/documents/:id` | — | документ + `versions[]` + `approvals[]` + `audit[]` |
| POST | `/api/documents/:id/versions` | `{body}` | `{version}` |
| POST | `/api/documents/:id/submit` | — | `{status}` |
| POST | `/api/documents/:id/approvals/:role/decision` | `{decision, comment?}` | `{status, approvals[]}` |
| POST | `/api/documents/:id/sign` | — | `{status}` |
| GET | `/health` | — | `{ok:true}` |
| GET | `/docs`, `/docs/json` | — | Swagger UI и OpenAPI |

`POST /api/documents` принимает необязательный заголовок `Idempotency-Key` (1..128 символов). Повтор
с тем же ключом и тем же телом возвращает сохранённый ответ 201 с заголовком
`Idempotent-Replayed: true`, не создавая новый документ; с другим телом — `409 IDEMPOTENCY_KEY_REUSED`.

Пример ошибки:

```json
{ "code": "INVALID_TRANSITION", "message": "Документ подписан и не может быть изменён" }
```

Коды: `VALIDATION_ERROR` (400), `COMMENT_REQUIRED` (400), `NOT_FOUND` (404),
`INVALID_TRANSITION` (409), `IDEMPOTENCY_KEY_REUSED` (409), `INTERNAL_ERROR` (500).

---

## 8. Правила переходов

| Текущий статус | Действие | Условие | Новый статус |
|---|---|---|---|
| draft | submit | есть версия | on_approval, два согласования `pending` |
| rejected | submit | есть версия | on_approval, согласования версии пересозданы (сброшены в `pending`) |
| on_approval | decision(approved) | все согласования версии approved | approved |
| on_approval | decision(approved) | остались pending | on_approval |
| on_approval | decision(rejected) | `comment` непустой | rejected |
| approved | sign | — | signed |
| signed | любое | — | 409, документ неизменяем |
| draft / rejected | sign | — | 409, сначала согласование |

Правка текста (`POST versions`) — только в `draft` и `rejected`; иначе 409.

Исполнитель: `documents/service.ts`. Он открывает транзакцию, блокирует строку документа
(`SELECT … FOR UPDATE`), вызывает `approvals/public.ts`, агрегирует решения, меняет статус и пишет аудит.

---

## 9. Этапы

Каждый этап заканчивается проверкой, которую можно выполнить руками. Глава гайда объясняет понятия
этапа с нуля и содержит полный код.

| Этап | Время | Что появляется | Проверка | Глава |
|---|---|---|---|---|
| 0. Каркас и БД | 40 мин | workspaces, docker, env, Fastify + Swagger, 4 миграции, `/health` | `docker compose up -d db && npm run db:migrate`; `curl /health`; `/docs/json` | [01-skeleton.md](guide/01-skeleton.md) |
| 1. Документы и версии | 60 мин | модели, рег-номер, транзакция «версия + аудит», 4 эндпоинта | `POST /api/documents` → 201; версия → `currentVersion=2`; в ленте `version.added` | [02-documents.md](guide/02-documents.md) |
| 2. Согласование и подпись | 60 мин | согласования ролей, решения, переходы, аудит, коды ошибок | сценарии 3–7 через curl | [03-approvals.md](guide/03-approvals.md) |
| 3. Веб: список и создание | 45 мин | SvelteKit-каркас, Tailwind, типизированный клиент, список + фильтр + создание | `npm run dev` → документ создаётся и виден в списке | [04-web-list.md](guide/04-web-list.md) |
| 4. Веб: карточка | 60 мин | карточка, согласования, решения, ошибки над формой, лента, версии | цикл проходится мышью, 409 показывается текстом | [05-web-card.md](guide/05-web-card.md) |
| 5. BPMN | 30 мин | `docs/process.bpmn`, страница `/process`, подсветка шага | шаг подсвечен для `on_approval` — две задачи согласований | [06-bpmn.md](guide/06-bpmn.md) |
| 6. Приёмка | 45 мин | 7 Playwright-тестов, 8 сценариев в `acceptance.ts`, протокол, README | `npm run test:e2e` → 7 passed; `npm run acceptance` → протокол | [07-acceptance.md](guide/07-acceptance.md) |

Итого ≈5,5–6 часов чистого времени. Если отстаём — режем в порядке: подсветка BPMN (оставить статичную
схему) → форма новой версии в UI (через curl) → фильтр по статусу → Playwright (оставить только
`acceptance.ts`). Не режем: цикл согласования, миграции, `/docs`, протокол.

---

## 10. Приёмка

Восемь сценариев (`AGENTS.md` §«Приёмка»). Семь проверяются дважды — браузером (Playwright) и через
API (`acceptance.ts`); восьмой, идемпотентность создания, — через API: он требует заголовка, которого
в интерфейсе нет.

1. Создание → «черновик», номер формата `СЭД-2026-000001`.
2. Новая версия → `currentVersion = 2`, в ленте `version.added`.
3. Отправка → «на согласовании», два согласования `pending`.
4. Юрист согласовал → статус не меняется, в списке «ждёт: экономист».
5. Оба согласования → «согласован».
6. Подпись → «подписан»; повторная подпись и правка → 409 с внятным текстом.
7. Отклонение с комментарием → «отклонён»; повторная отправка → «на согласовании» с чистыми согласованиями.
8. Два `POST` с одним `Idempotency-Key` → один документ, одинаковый `regNumber`, одна запись
   `document.created`; другое тело с тем же ключом → `409 IDEMPOTENCY_KEY_REUSED`.

Протокол `docs/acceptance-protocol.md`: таблица «сценарий → шаги → ожидание → результат → дата прогона».

---

## 11. Риски и грабли

| Риск | Как снимаем |
|---|---|
| `npm install` притянет SvelteKit 3 / TS 6 | Версии прибиты в `package.json`; `npm run check` падает при несовместимости |
| `sequelize-cli` не читает `.sequelizerc` в ESM-пакете | Флаги `--config config/config.cjs --migrations-path migrations` в npm-скриптах (проверено: `.sequelizerc` падает) |
| Sequelize 6 + TS: `create()` требует `id`/`createdAt` | `CreationOptional<...>` в объявлениях полей (проверено) |
| `sequelize.query` без `type` даёт ошибку типов | `{ type: QueryTypes.SELECT, transaction }` (проверено) |
| Ассоциации не зарегистрированы → `EagerLoadingError` | Все модели импортируются только через `models/index.ts` (проверено) |
| Схема ответа отсутствует → `openapi-typescript` даёт `undefined` | Схема ответа у каждого эндпоинта (проверено) |
| Гидратация затирает введённый текст | `bind:value` + `$state` (проверено) |
| bpmn-js падает на SSR | `import('bpmn-js/lib/Viewer')` внутри `onMount` (проверено) |
| Занят порт 5432 | В `docker-compose.yml` порт настраиваемый: `"127.0.0.1:5432:5432"`; при конфликте — остановить чужой контейнер или поменять левую часть и `DATABASE_URL` |
| Браузер Playwright не скачан | `npx playwright install chromium` в этапе 6; версия `@playwright/test` фиксируется, чтобы совпасть с кэшем |
| `curl -X POST` без `content-type` → 415 от SvelteKit | В проверках указывать `-H 'content-type: application/x-www-form-urlencoded'` и `-d ''` |

---

## 12. Решённые вопросы

1. **SvelteKit 2 или 3** — 2.x, версия прибита `2.70.4`. Причина: `sv create` теперь ставит 3.x, а стек
   вакансии — 2.x; каркас `web/` пишется руками. Переход на 3.x — отдельная задача (меняются конфиг,
   алиас `#lib` и окружение).
2. **Где живут эндпоинты решений** — в модуле `documents`, потому что они меняют статус документа.
   `approvals` наружу отдаёт только согласования.
3. **Версия 1 при создании** — да, с пустым телом: иначе нарушается инвариант `current_version`.
4. **Тесты** — `api/test/e2e/`, конфиг Playwright в корне: проверяют систему целиком.
5. **Сидеры** — не делаем: демо-документы создаются через UI за полминуты.
6. **Границы модулей** — правило ESLint `import/no-restricted-paths` (`eslint.config.js`,
   `npm run lint`) и `scripts/check-boundaries.mjs` (`npm run check:boundaries`). Линтер даёт ошибку
   в редакторе, скрипт проверяет то же без установки зависимостей.
7. **Идемпотентность `POST /api/documents`** — необязательный заголовок `Idempotency-Key` (1..128):
   тело хешируется sha256 по рекурсивно каноническому JSON, ключ и ответ 201 лежат в
   `idempotency_keys` и пишутся в той же транзакции, что документ, версия и аудит. Ключ
   резервируется первым, до выдачи рег-номера: проигравший в гонке падает на primary key, не
   потратив номер, после отката читает сохранённый ответ. Повтор помечается заголовком
   `Idempotent-Replayed: true`, другое тело с тем же ключом даёт `409 IDEMPOTENCY_KEY_REUSED`, а не
   тихую перезапись. Ключи старше суток удаляются при вставке нового ключа (запросы без заголовка
   чистку не запускают): отдельного крона в проекте нет.

---

## 13. Что сведено в `AGENTS.md`

`AGENTS.md` сокращён до правил, стека, карты репозитория и команд; полная спека — этот файл. Таблица
ниже — чем итоговое дерево и конфиги отличаются от первой редакции `AGENTS.md`; всё это уже внесено.

| Что | Было в `AGENTS.md` | Стало | Почему |
|---|---|---|---|
| `approvals/routes.ts`, `approvals/schemas.ts` | есть в дереве | нет | Эндпоинт решения меняет статус документа — это домен `documents`; иначе модули зависят друг от друга в обе стороны |
| `audit/service.ts`, `audit/models.ts` | есть в дереве | нет; модель в `src/models/auditEntry.ts` | В `audit` нет правил, ради которых нужен `service`; модели всех модулей живут в `src/models/` |
| `api/.sequelizerc` | есть в дереве | нет, флаги в npm-скриптах | В ESM-пакете `.sequelizerc` грузится как ESM, CLI падает на `module is not defined` |
| `api/config/config.js` | `.js` | `config.cjs` | Пакет `"type": "module"`, CLI грузит конфиг через `require` |
| `web/src/lib/api.ts` | «типизированный клиент» | `api.ts` + `types.ts` + генерируемый `schema.d.ts` | Генерация типов не перетирает ручной код |
| Версия SvelteKit | «2.x» | прибита `2.70.4` | `sv create` ставит 3.x, `npm install` без пина притянет её |
| `PUBLIC_API_URL` | «в `web`» | `$env/dynamic/public` | `$env/*/private` не отдаёт переменные с префиксом `PUBLIC_` |
| Правило границ модулей | ESLint `no-restricted-imports` | `eslint.config.js` (`import/no-restricted-paths`) + `scripts/check-boundaries.mjs` | `no-restricted-imports` не различает свой и чужой модуль; зоны описываются парами каталогов, скрипт работает без зависимостей |

---

## 14. Definition of Done

- [ ] `docker compose up -d db && npm run db:migrate` с нуля поднимают схему без ручных правок.
- [ ] `npm run db:migrate:undo:all && npm run db:migrate` проходят (миграции вниз/вверх).
- [ ] `npm run dev` открывает список; создание и весь цикл согласования проходится мышью.
- [ ] `/docs` отдаёт OpenAPI со всеми эндпоинтами из §7.
- [ ] `npm run test:e2e` — 7 сценариев зелёные.
- [ ] `npm run acceptance` обновляет `docs/acceptance-protocol.md` (7 из 7).
- [ ] `/process?documentId=…` рисует схему и подсвечивает шаг статуса.
- [ ] `npm run check` (api `tsc --noEmit`, web `svelte-check`) — 0 ошибок.
- [ ] `node scripts/check-boundaries.mjs` — нет импортов внутренностей чужих модулей.
- [ ] README: что это, три команды запуска, скриншот карточки, «идеи на потом», «долги».

---

## 15. Чем эта спека проверена

Спека не «написана по памяти»: код из глав собран и запущен в отдельной песочнице
(`~/.hermes/profiles/dev/cache/scratch`, вне репозитория), на тех же версиях из §4.

| Что прогнано | Результат |
|---|---|
| Каркас API + 4 миграции на `postgres:16-alpine` | `db:migrate` и `db:migrate:undo:all` проходят, enum и unique на месте |
| `sequelize-cli` с `.sequelizerc` (ESM) | падает — зафиксировано в §11, план использует флаги |
| Модели + транзакции | создание, версия, откат транзакции (следов нет), `FOR UPDATE`, `include` версий; согласования — только через `approvals/public.ts` |
| Рег-номер | `СЭД-2026-000001…000003`, без дублей |
| HTTP-слой Fastify | `/health`, `/docs`, `/docs/json`, схемы ответов, 400/404/409 в формате `{code,message}`, `format: uuid` |
| Машина переходов | все 7 сценариев на уровне сервиса и через HTTP |
| `openapi-typescript` | типы сгенерированы, типизированный клиент компилируется |
| SvelteKit 2 + Svelte 5 + Tailwind 4 | `svelte-check` 0 ошибок, `vite build` проходит |
| Формы SvelteKit | создание с редиректом 303, submit, решения, показ 400/409 текстом над формой |
| bpmn-js | страница рисует 20 элементов, для `on_approval` подсвечены `task_lawyer` и `task_economist`, ошибок в консоли нет |
| Playwright | полный цикл создания → согласования → подписи проходит в chromium |
| `acceptance.ts` | сгенерирован протокол, 7 из 7 пройдено |

Ограничение: спека проверялась на этой машине (Node 26.7, npm 11.19, порт 5432 занят чужим
контейнером). Различия окружения (другая ОС, другой порт) учтены в §11.
