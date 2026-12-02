# Глава 01. Каркас, база и первый HTTP-эндпоинт

**Этап 0 плана, ~40 минут.**
После этой главы: поднимается PostgreSQL в Docker, применяются миграции, API отвечает на `/health` и
отдаёт Swagger на `/docs`.

---

## 1. Что осваиваем

| Понятие | Зачем в проекте |
|---|---|
| npm workspaces | два пакета (`api`, `web`) в одном репозитории, общий `node_modules` и корневые команды |
| Docker Compose | локальная PostgreSQL 16 одной командой |
| переменные окружения | строка подключения к БД и порт; нет переменной — процесс падает |
| Fastify | HTTP-сервер API |
| плагины Fastify | CORS, Swagger, Swagger UI подключаются как плагины |
| JSON-схемы | описание тела/ответа; из них рождается OpenAPI |
| Sequelize | ORM: строки таблиц → объекты |
| миграции | версионирование схемы БД; `up`/`down` |
| `sequelize-cli` | инструмент, который применяет миграции |

---

## 2. Почему каркас пишем руками

Стандартный путь — `npx sv create` / `npm create vite`. На декабрь 2026 `sv create` ставит SvelteKit 3,
а `AGENTS.md` фиксирует 2.x. Даунгрейд после генератора — это борьба с шаблоном: конфиг в другом файле,
алиас `#lib`, другой TypeScript.

Поэтому:

- **API** собираем руками (тут нет шаблона, который что-то решает за нас);
- **веб** тоже руками, но по официальным конфигам SvelteKit 2 — их всего четыре файла;
- версии прибиты точно, чтобы `npm install` не «уехал».

---

## 3. Корень репозитория

### 3.1 `package.json`

```json
{
  "name": "sibedge-lab",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "workspaces": ["api", "web"],
  "scripts": {
    "dev": "node scripts/dev.mjs",
    "db:migrate": "npm run db:migrate --workspace api",
    "db:migrate:undo": "npm run db:migrate:undo --workspace api",
    "db:migrate:undo:all": "npm run db:migrate:undo:all --workspace api",
    "build": "npm run build --workspace api && npm run build --workspace web",
    "check": "npm run check --workspace api && npm run check --workspace web",
    "test:e2e": "playwright test",
    "acceptance": "npm run acceptance --workspace api",
    "check:boundaries": "node scripts/check-boundaries.mjs"
  },
  "devDependencies": {
    "@playwright/test": "1.65.0",
    "typescript": "5.9.3"
  }
}
```

Что здесь важно:

- `workspaces` — npm ставит зависимости обоих пакетов в один `node_modules` и даёт команды
  `npm run <script> --workspace api`;
- `"type": "module"` — всё, что `.js`/`.ts` в корне и в пакетах, трактуется как ESM;
- `scripts/dev.mjs` — свой скрипт вместо `concurrently`, чтобы не тащить зависимость;
- команды-обёртки — единственное место, где надо помнить флаги (`--workspace`).

### 3.2 `scripts/dev.mjs`

```js
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// На этапе 0 воркспейса web ещё нет — запускаем только те, что есть.
const workspaces = ['api', 'web'].filter((workspace) => existsSync(join(root, workspace, 'package.json')));
if (workspaces.length === 0) throw new Error('Не найдено ни одного воркспейса (api, web)');

// В Windows .cmd-файлы запускаются только через оболочку (Node 22+).
const isWindows = process.platform === 'win32';

const children = workspaces.map((workspace) =>
	spawn('npm', ['run', 'dev', '--workspace', workspace], { stdio: 'inherit', shell: isWindows })
);

let stopping = false;
function stop(code) {
	if (stopping) return;
	stopping = true;
	for (const child of children) child.kill();
	process.exit(code);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
for (const child of children) {
	child.on('exit', (code) => stop(code ?? 0));
}
```

`stdio: 'inherit'` — логи обоих процессов идут в один терминал. `SIGINT` (Ctrl+C) убивает оба, иначе
один останется висеть и займёт порт. Запускаются только существующие воркспейсы: на этапе 0 папки
`web/` ещё нет, и упавший дочерний процесс погасил бы API через обработчик `exit`. В Windows
`spawn('npm')` без оболочки не запускает `npm.cmd` (поведение Node 22+), поэтому там включён `shell`.

### 3.3 `docker-compose.yml`

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: sed
      POSTGRES_PASSWORD: sed
      POSTGRES_DB: sed
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - sed-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U sed -d sed"]
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  sed-data:
```

Почему `postgres:16-alpine`: версия зафиксирована в `AGENTS.md`, alpine — образ на ~80 МБ вместо ~400.
Volume нужен, чтобы данные пережили `docker compose down`. Порт опубликован как `127.0.0.1:5432:5432`:
по умолчанию Docker слушает все интерфейсы, и учебная БД с паролем `sed/sed` была бы видна из локальной
сети. Для подключения с самой машины это ничего не меняет.

### 3.4 `.env.example`

```dotenv
DATABASE_URL=postgres://sed:sed@localhost:5432/sed
API_PORT=3000
PUBLIC_API_URL=http://localhost:3000
```

Копируется один раз в `api/.env` (первые две строки) и `web/.env` (третья) — подробнее в этапах.

---

## 4. Пакет `api`

### 4.1 `api/package.json`

```json
{
  "name": "api",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "check": "tsc --noEmit",
    "db:migrate": "sequelize-cli db:migrate --config config/config.cjs --migrations-path migrations",
    "db:migrate:undo": "sequelize-cli db:migrate:undo --config config/config.cjs --migrations-path migrations",
    "db:migrate:undo:all": "sequelize-cli db:migrate:undo:all --config config/config.cjs --migrations-path migrations",
    "acceptance": "tsx scripts/acceptance.ts"
  },
  "dependencies": {
    "@fastify/cors": "11.4.3",
    "@fastify/swagger": "9.9.5",
    "@fastify/swagger-ui": "5.2.6",
    "dotenv": "17.4.2",
    "fastify": "5.12.8",
    "pg": "8.23.1",
    "pg-hstore": "2.3.4",
    "sequelize": "6.37.8"
  },
  "devDependencies": {
    "@types/node": "24.10.1",
    "sequelize-cli": "6.6.5",
    "tsx": "4.23.15",
    "typescript": "5.9.3"
  }
}
```

Две вещи, которые легко сделать неправильно:

1. **`sequelize-cli` вызывается с флагами.** В ESM-пакете файл `.sequelizerc` грузится как ESM, и CLI
   падает на `module is not defined` (проверено). Флаги `--config` и `--migrations-path` решают это и
   видны прямо в `package.json`.
2. **`config` — `.cjs`,** потому что `sequelize-cli` сам написан на CommonJS и грузит конфиг через
   `require`.

### 4.2 `api/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "es2023",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "allowImportingTsExtensions": true,
    "rewriteRelativeImportExtensions": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "outDir": "dist",
    "rootDir": "src",
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src"]
}
```

Зачем каждая строка:

- `module: nodenext` — Node ESM: импорты пишутся с расширением (`./app.ts`), иначе Node не найдёт файл;
- `allowImportingTsExtensions` + `rewriteRelativeImportExtensions` (TypeScript 5.7+) — в исходниках
  пишем `./app.ts`, а `tsc` при сборке переписывает на `./app.js`;
- `strict` + `noUncheckedIndexedAccess` — `arr[0]` имеет тип `T | undefined`, заставляя проверять;
- `types: ["node"]` — типы `node:fs`, `process` и т.п.

### 4.3 `api/config/config.cjs`

```js
require('dotenv').config();

const url = process.env.DATABASE_URL;
if (!url) {
	throw new Error('Не задана переменная окружения DATABASE_URL');
}

module.exports = {
	development: { use_env_variable: 'DATABASE_URL', dialect: 'postgres' },
	test: { use_env_variable: 'DATABASE_URL', dialect: 'postgres' },
	production: { use_env_variable: 'DATABASE_URL', dialect: 'postgres' }
};
```

`use_env_variable` говорит CLI: «строку подключения бери из `DATABASE_URL`». Дефолтов в коде нет —
это правило проекта: нет переменной, значит ошибка, а не тихое подключение к чужой базе.

### 4.4 Миграции

Четыре файла, по таблице на файл, плюс последовательность для номеров. Имя файла — префикс с номером:
`sequelize-cli` сортирует файлы лексикографически и применяет по порядку.

**`api/migrations/001-create-documents.cjs`**

```js
'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.sequelize.query('CREATE SEQUENCE documents_reg_number_seq');

		await queryInterface.createTable('documents', {
			id: {
				type: Sequelize.UUID,
				primaryKey: true,
				defaultValue: Sequelize.literal('gen_random_uuid()')
			},
			reg_number: { type: Sequelize.TEXT, allowNull: false, unique: true },
			title: { type: Sequelize.TEXT, allowNull: false },
			status: {
				type: Sequelize.ENUM('draft', 'on_approval', 'approved', 'rejected', 'signed'),
				allowNull: false,
				defaultValue: 'draft'
			},
			current_version: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
			updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
			deleted_at: { type: Sequelize.DATE, allowNull: true }
		});
	},

	async down(queryInterface) {
		await queryInterface.dropTable('documents');
		await queryInterface.sequelize.query('DROP SEQUENCE documents_reg_number_seq');
		// dropTable в sequelize-cli не удаляет ENUM-тип: моделей в этом экземпляре нет.
		await queryInterface.sequelize.query('DROP TYPE IF EXISTS enum_documents_status');
	}
};
```

**`api/migrations/002-create-document-versions.cjs`**

```js
'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('document_versions', {
			id: {
				type: Sequelize.UUID,
				primaryKey: true,
				defaultValue: Sequelize.literal('gen_random_uuid()')
			},
			document_id: {
				type: Sequelize.UUID,
				allowNull: false,
				references: { model: 'documents', key: 'id' },
				onDelete: 'CASCADE'
			},
			version: { type: Sequelize.INTEGER, allowNull: false },
			body: { type: Sequelize.TEXT, allowNull: false },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		await queryInterface.addConstraint('document_versions', {
			fields: ['document_id', 'version'],
			type: 'unique',
			name: 'document_versions_document_id_version_unique'
		});
	},

	async down(queryInterface) {
		await queryInterface.dropTable('document_versions');
	}
};
```

**`api/migrations/003-create-approvals.cjs`**

```js
'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('approvals', {
			id: {
				type: Sequelize.UUID,
				primaryKey: true,
				defaultValue: Sequelize.literal('gen_random_uuid()')
			},
			document_id: {
				type: Sequelize.UUID,
				allowNull: false,
				references: { model: 'documents', key: 'id' }
			},
			version: { type: Sequelize.INTEGER, allowNull: false },
			role: { type: Sequelize.ENUM('lawyer', 'economist'), allowNull: false },
			decision: {
				type: Sequelize.ENUM('pending', 'approved', 'rejected'),
				allowNull: false,
				defaultValue: 'pending'
			},
			comment: { type: Sequelize.TEXT, allowNull: true },
			decided_at: { type: Sequelize.DATE, allowNull: true },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		await queryInterface.addConstraint('approvals', {
			fields: ['document_id', 'version', 'role'],
			type: 'unique',
			name: 'approvals_document_id_version_role_unique'
		});
		await queryInterface.addIndex('approvals', ['document_id', 'version']);
	},

	async down(queryInterface) {
		await queryInterface.dropTable('approvals');
		// Типы не удаляются вместе с таблицей — иначе откат оставляет мусор в схеме.
		await queryInterface.sequelize.query('DROP TYPE IF EXISTS enum_approvals_role');
		await queryInterface.sequelize.query('DROP TYPE IF EXISTS enum_approvals_decision');
	}
};
```

**`api/migrations/004-create-audit-log.cjs`**

```js
'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('audit_log', {
			id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true },
			document_id: { type: Sequelize.UUID, allowNull: false },
			actor: { type: Sequelize.TEXT, allowNull: false },
			action: { type: Sequelize.TEXT, allowNull: false },
			payload: { type: Sequelize.JSONB, allowNull: false, defaultValue: {} },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		await queryInterface.addIndex('audit_log', ['document_id']);
	},

	async down(queryInterface) {
		await queryInterface.dropTable('audit_log');
	}
};
```

Что стоит заметить:

- **`gen_random_uuid()`** есть в PostgreSQL 13+ из коробки; расширение `uuid-ossp` не нужно.
- **enum** создаётся как тип `<таблица>_<поле>`: `enum_documents_status`, `enum_approvals_decision`.
  Переименование значений — отдельная миграция, поэтому значения фиксируем сразу.
- **unique-констрейнты названы явно.** Иначе Sequelize сгенерирует имя, и `down`/повторный `up` на
  разных версиях могут разойтись.
- **ENUM-типы удаляются в `down` явно.** `dropTable` не трогает связанные типы, если в экземпляре
  Sequelize нет модели таблицы (а в `sequelize-cli` её нет): после отката остались бы
  `enum_documents_status`, `enum_approvals_role`, `enum_approvals_decision`. Для этого в `down` стоят
  `DROP TYPE IF EXISTS`.
- **`audit_log.id` — `BIGINT autoincrement`**, а не uuid: журнал пишется часто, целочисленный ключ
  дешевле, а порядок записей задаётся именно id.
- **`down` удаляет в обратном порядке** (сначала зависимые таблицы). У нас порядок обратный и так,
  но правило важно, когда появляются внешние ключи.

### 4.5 `api/src/platform/sequelize.ts`

```ts
import { Sequelize } from 'sequelize';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Не задана переменная окружения DATABASE_URL');

export const sequelize = new Sequelize(url, { dialect: 'postgres', logging: false });
```

Один экземпляр на процесс. `logging: false` — иначе Sequelize печатает каждый SQL-запрос в консоль
(для отладки можно включить `logging: console.log`).

### 4.6 `api/src/platform/errors.ts`

```ts
export class AppError extends Error {
	constructor(
		public readonly code: string,
		message: string,
		public readonly statusCode: number
	) {
		super(message);
	}
}
```

`AppError` — единственный способ «бросить» доменную ошибку так, чтобы обработчик Fastify превратил её
в `{code, message}` с нужным статусом. Так в коде не появляется `reply.status(409)` в каждом месте.

### 4.7 `api/src/app.ts` (минимальная версия)

```ts
import Fastify, { type FastifyError } from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { AppError } from './platform/errors.ts';

export async function buildApp() {
	const app = Fastify({ logger: true });

	await app.register(cors, { origin: 'http://localhost:5173' });
	await app.register(swagger, {
		openapi: {
			openapi: '3.1.0',
			info: { title: 'Мини-СЭД API', version: '1.0.0' },
			servers: [{ url: 'http://localhost:3000' }],
			tags: [{ name: 'documents', description: 'Документы и согласование' }]
		}
	});
	await app.register(swaggerUi, { routePrefix: '/docs' });

	app.setErrorHandler((error: FastifyError, _request, reply) => {
		if (error instanceof AppError) {
			return reply.status(error.statusCode).send({ code: error.code, message: error.message });
		}
		// Схемная валидация и ошибки разбора тела (битый JSON) — это 4xx от Fastify.
		const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
		if (status >= 400 && status < 500) {
			// Детали — в лог, пользователю один понятный текст.
			app.log.info({ validation: error.message }, 'ошибка запроса');
			return reply.status(400).send({ code: 'VALIDATION_ERROR', message: 'Некорректные данные запроса' });
		}
		const message = error instanceof Error ? error.message : 'Внутренняя ошибка сервера';
		return reply.status(500).send({ code: 'INTERNAL_ERROR', message });
	});

	// Без этого Fastify отвечает 404 в своём формате, без поля code.
	app.setNotFoundHandler((_request, reply) => {
		return reply.status(404).send({ code: 'NOT_FOUND', message: 'Маршрут не найден' });
	});

	app.get(
		'/health',
		{
			schema: {
				tags: ['system'],
				response: { 200: { type: 'object', properties: { ok: { type: 'boolean' } } } }
			}
		},
		async () => ({ ok: true })
	);

	await app.ready();
	return app;
}
```

Три правила, которые лучше не нарушать:

1. **Swagger регистрируется до роутов.** Иначе роуты не попадут в документ.
2. **`app.ready()` до возврата.** Гарантирует, что все плагины загрузились; иначе `/docs` может
   оказаться пустым.
3. **Обработчик ошибок — один на приложение.** Ошибки домена приходят как `AppError`; всё, что Fastify
   пометил 4xx (схемная валидация, битый JSON в теле), тоже уходит как 400 с русским текстом, а
   подробности — в лог. 500 остаётся для неожиданных исключений.
4. **`setNotFoundHandler` нужен отдельно.** Отсутствующий маршрут не проходит через `setErrorHandler`:
   без него Fastify отвечает в своём формате — без поля `code`, и клиент не может отличить 404 от
   других ошибок.

### 4.8 `api/src/server.ts`

```ts
import 'dotenv/config';
import { buildApp } from './app.ts';

const port = Number(process.env.API_PORT);
if (!process.env.API_PORT || Number.isNaN(port)) {
	throw new Error('Не задана переменная окружения API_PORT');
}

const app = await buildApp();
await app.listen({ port, host: '0.0.0.0' });
```

`import 'dotenv/config'` стоит **первым**: он загружает `api/.env` до того, как модули начнут читать
`process.env`. Дальше `app.ts` импортируется и читает уже заполненное окружение.

---

## 5. Запуск и проверка

### 5.1 Подготовка

```bash
npm install
docker compose up -d db
cp .env.example api/.env     # и удалить из api/.env строку PUBLIC_API_URL
npm run db:migrate
```

Ожидаемый вывод миграций (реальный прогон):

```
Loaded configuration file "config/config.cjs".
Using environment "development".

== 001-create-documents: migrating =======
== 001-create-documents: migrated (0.030s)

== 002-create-document-versions: migrating =======
== 002-create-document-versions: migrated (0.015s)

== 003-create-approvals: migrating =======
== 003-create-approvals: migrated (0.026s)

== 004-create-audit-log: migrating =======
== 004-create-audit-log: migrated (0.020s)
```

Проверка, что схема именно такая:

```bash
docker compose exec db psql -U sed -d sed -c '\dt'
docker compose exec db psql -U sed -d sed -c "select unnest(enum_range(null::enum_documents_status))"
docker compose exec db psql -U sed -d sed -c '\d approvals'
```

Должны быть таблицы `documents`, `document_versions`, `approvals`, `audit_log`, `SequelizeMeta`; пять
значений статуса; у `approvals` — уникальный индекс по `(document_id, version, role)`.

### 5.2 Откат миграций (обязательно проверить)

```bash
npm run db:migrate:undo:all
npm run db:migrate
```

Первый прогон печатает `reverting` для 004→001 и оставляет только `SequelizeMeta`. Второй проходит
заново. Если `down` падает — миграция не готова, это не «потом починим».

### 5.3 API

```bash
npm run dev --workspace api
```

Вывод (реальный, строки обрезаны):

```
> api@ dev
> tsx watch src/server.ts

{"level":30,…,"msg":"Server listening at http://127.0.0.1:3000"}
{"level":30,…,"msg":"Server listening at http://192.168.1.10:3000"}
```

Fastify печатает по строке на каждый сетевой интерфейс — это нормально, порт один.

Проверки:

```bash
curl -s localhost:3000/health
# {"ok":true}

curl -s localhost:3000/docs/json | head -c 120
# {"openapi":"3.1.0", …}

curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/docs
# 200
```

Swagger UI: откройте `http://localhost:3000/docs`.

---

## 6. Грабли этапа

| Симптом | Причина | Лечение |
|---|---|---|
| `module is not defined in ES module scope` при `db:migrate` | `.sequelizerc` в пакете с `"type": "module"` | не использовать `.sequelizerc`; флаги `--config --migrations-path` |
| `Cannot find module '/…/config/config.js'` | конфиг назван `.js`, а пакет ESM | `config/config.cjs` |
| `error: relation "documents" already exists` | миграция применилась частично | `npm run db:migrate:undo:all`, при необходимости пересоздать БД |
| `EADDRINUSE :3000` | порт занят другим процессом | `ss -ltnp \| grep 3000`, освободить порт или поменять `API_PORT` (и `PUBLIC_API_URL` в вебе) |
| `EADDRINUSE :5432` при `docker compose up` | локальная PostgreSQL или другой контейнер | остановить чужой контейнер либо поменять левую часть порта в compose и `DATABASE_URL` |
| `Не задана переменная окружения DATABASE_URL` | нет `api/.env` или запуск не из `api/` | создать `api/.env`; `npm run dev` из корня запускает скрипты в нужной папке |
| npm предупреждает `install scripts not yet covered by allowScripts` | npm 11 ограничивает postinstall-скрипты | предупреждение не мешает сборке; если `esbuild` не работает — `npm rebuild esbuild` |

---

## 7. Что дальше

Каркас есть, но API умеет только `/health`. В [02-documents.md](02-documents.md) появятся модели
Sequelize, регистрационный номер, версии документа и первые четыре эндпоинта.
