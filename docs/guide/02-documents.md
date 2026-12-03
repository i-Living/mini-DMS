# Глава 02. Документы, версии и регистрационный номер

**Этап 1 плана, ~60 минут.**
После этой главы: четыре эндпоинта документов, регистрационный номер из последовательности, версии в
транзакции, журнал аудита.

> В этой главе `waitingFor` в списке и `approvals` в карточке ещё пустые: согласования появятся в главе 03.
> Так этапы остаются проверяемыми по отдельности.

---

## 1. Что осваиваем

| Понятие | Зачем |
|---|---|
| модель Sequelize | описание таблицы в TypeScript |
| `InferAttributes` / `CreationOptional` | типы полей и «что можно не передавать при создании» |
| `underscored` | `documentId` в коде ↔ `document_id` в БД |
| `paranoid` | мягкое удаление (у нас включено, но эндпоинта удаления нет) |
| ассоциация `hasMany` | документ → версии, `include` вместо второго запроса |
| managed transaction | «версия + счётчик + аудит» одной транзакцией |
| `SELECT … FOR UPDATE` | блокировка строки документа, чтобы два запроса не перетёрли друг друга |
| sequence | атомарный счётчик для номеров `СЭД-…` |
| repository / service / public | три слоя модуля и их ответственность |
| схема ответа Fastify | делает ответ типизируемым и попадает в OpenAPI |

---

## 2. Модели

### 2.1 Что такое модель

Модель — это класс, который описывает таблицу: какие поля, какие типы, какие ограничения. Через него
делаются запросы: `Document.findByPk(id)`, `Document.findAll({ where })`, `doc.save()`.

Схему таблицы модель **не создаёт** (этим занимаются миграции). Модель должна ей соответствовать.

### 2.2 `api/src/models/document.ts`

```ts
import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';
import type { DocumentVersion } from './documentVersion.ts';

export type DocumentStatus = 'draft' | 'on_approval' | 'approved' | 'rejected' | 'signed';

export class Document extends Model<InferAttributes<Document>, InferCreationAttributes<Document>> {
	declare id: CreationOptional<string>;
	declare regNumber: string;
	declare title: string;
	declare status: CreationOptional<DocumentStatus>;
	declare currentVersion: CreationOptional<number>;
	declare createdAt: CreationOptional<Date>;
	declare updatedAt: CreationOptional<Date>;
	declare versions?: DocumentVersion[];
}

Document.init(
	{
		id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
		regNumber: { type: DataTypes.TEXT, allowNull: false, unique: true },
		title: { type: DataTypes.TEXT, allowNull: false },
		status: {
			type: DataTypes.ENUM('draft', 'on_approval', 'approved', 'rejected', 'signed'),
			allowNull: false,
			defaultValue: 'draft'
		},
		currentVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
		createdAt: { type: DataTypes.DATE, allowNull: false },
		updatedAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'documents', underscored: true, paranoid: true }
);
```

Разбор решений:

- **`Model<InferAttributes<…>, InferCreationAttributes<…>>`** — Sequelize сам выводит типы из `init`.
  Свои поля объявляются через `declare` (без `declare` их перетрёт инициализация модели).
- **`CreationOptional<T>`** — «поле есть в строке, но при `create()` его можно не передавать»
  (`id` генерируется базой, `status` имеет default). Без этого TypeScript требует `id` и `createdAt`
  в каждом `create()` — тип проверен на практике, это не теория.
- **`underscored: true`** — `currentVersion` в коде читается/пишется как `current_version` в БД.
  Исключение: `paranoid` добавляет `deleted_at` сам.
- **`paranoid: true`** — `destroy()` ставит `deleted_at`, а обычные запросы такие строки не видят.
  Включаем потому, что поле есть в модели данных (`docs/PLAN.md` §6); эндпоинта удаления нет.
- **`declare versions?: DocumentVersion[]`** — типизация ассоциации: без неё `doc.versions` не
  компилируется. Это только для `include`, в БД такого поля нет.

### 2.3 `api/src/models/documentVersion.ts`

```ts
import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

export class DocumentVersion extends Model<
	InferAttributes<DocumentVersion>,
	InferCreationAttributes<DocumentVersion>
> {
	declare id: CreationOptional<string>;
	declare documentId: string;
	declare version: number;
	declare body: string;
	declare createdAt: CreationOptional<Date>;
}

DocumentVersion.init(
	{
		id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
		documentId: { type: DataTypes.UUID, allowNull: false },
		version: { type: DataTypes.INTEGER, allowNull: false },
		body: { type: DataTypes.TEXT, allowNull: false },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'document_versions', underscored: true, timestamps: true, updatedAt: false }
);
```

`timestamps: true, updatedAt: false` — в таблице есть только `created_at`. Если оставить `updatedAt`
по умолчанию, Sequelize будет искать несуществующую колонку.

### 2.4 `api/src/models/approval.ts` и `api/src/models/auditEntry.ts`

Понадобятся в главе 03, но создать их лучше сейчас — модели живут вместе. Импорты такие же, как в
`documentVersion.ts`; в блоке ниже они показаны полностью, чтобы файлы собирались без правок.

```ts
import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

export type ApprovalRole = 'lawyer' | 'economist';
export type ApprovalDecision = 'pending' | 'approved' | 'rejected';

export class Approval extends Model<InferAttributes<Approval>, InferCreationAttributes<Approval>> {
	declare id: CreationOptional<string>;
	declare documentId: string;
	declare version: number;
	declare role: ApprovalRole;
	declare decision: CreationOptional<ApprovalDecision>;
	declare comment: CreationOptional<string | null>;
	declare decidedAt: CreationOptional<Date | null>;
	declare createdAt: CreationOptional<Date>;
}

Approval.init(
	{
		id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
		documentId: { type: DataTypes.UUID, allowNull: false },
		version: { type: DataTypes.INTEGER, allowNull: false },
		role: { type: DataTypes.ENUM('lawyer', 'economist'), allowNull: false },
		decision: {
			type: DataTypes.ENUM('pending', 'approved', 'rejected'),
			allowNull: false,
			defaultValue: 'pending'
		},
		comment: { type: DataTypes.TEXT, allowNull: true },
		decidedAt: { type: DataTypes.DATE, allowNull: true },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'approvals', underscored: true, timestamps: true, updatedAt: false }
);
```

```ts
import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

export class AuditEntry extends Model<InferAttributes<AuditEntry>, InferCreationAttributes<AuditEntry>> {
	declare id: CreationOptional<number>;
	declare documentId: string;
	declare actor: string;
	declare action: string;
	declare payload: CreationOptional<Record<string, unknown>>;
	declare createdAt: CreationOptional<Date>;
}

AuditEntry.init(
	{
		id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
		documentId: { type: DataTypes.UUID, allowNull: false },
		actor: { type: DataTypes.TEXT, allowNull: false },
		action: { type: DataTypes.TEXT, allowNull: false },
		payload: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'audit_log', underscored: true, timestamps: true, updatedAt: false }
);
```

### 2.5 `api/src/models/index.ts` — единственная точка импорта

```ts
import { Document } from './document.ts';
import { DocumentVersion } from './documentVersion.ts';
import { Approval } from './approval.ts';
import { AuditEntry } from './auditEntry.ts';

Document.hasMany(DocumentVersion, { foreignKey: 'document_id', as: 'versions' });
DocumentVersion.belongsTo(Document, { foreignKey: 'document_id', as: 'document' });

export { Document, DocumentVersion, Approval, AuditEntry };
```

**Почему ассоциации здесь, а импортировать модели нужно только отсюда.** Ассоциация — это
`Document.hasMany(...)`, то есть код, который должен выполниться один раз при старте. Если файл
`document.ts` импортируют напрямую, а `index.ts` — нет, ассоциация не зарегистрируется, и
`include: [{ model: DocumentVersion, as: 'versions' }]` упадёт с `EagerLoadingError: DocumentVersion is
not associated to Document!`. Ошибка проверена на практике и крайне неочевидна.

Отсюда правило: **в остальном коде модели импортируются только из `models/index.ts`.**

---

## 3. Модуль `audit`

Единственный вход в журнал — `audit/public.ts`.

`api/src/modules/audit/repository.ts`:

```ts
import type { Transaction } from 'sequelize';
import { AuditEntry } from '../../models/index.ts';

export type AuditRecord = {
	documentId: string;
	actor: string;
	action: string;
	payload?: Record<string, unknown>;
};

export async function insert(record: AuditRecord, tx: Transaction): Promise<void> {
	await AuditEntry.create(
		{
			documentId: record.documentId,
			actor: record.actor,
			action: record.action,
			payload: record.payload ?? {}
		},
		{ transaction: tx }
	);
}

export async function listByDocument(documentId: string): Promise<AuditEntry[]> {
	return AuditEntry.findAll({ where: { documentId }, order: [['id', 'ASC']] });
}
```

`api/src/modules/audit/public.ts`:

```ts
import type { Transaction } from 'sequelize';
import { insert, listByDocument } from './repository.ts';
import type { AuditRecord } from './repository.ts';

export async function record(entry: AuditRecord, tx: Transaction): Promise<void> {
	await insert(entry, tx);
}

export async function list(documentId: string) {
	return listByDocument(documentId);
}
```

Почему `record` требует `tx` обязательным аргументом: запись в журнал без транзакции изменения — это
фантомное событие. Обязательный параметр не даёт случайно забыть.

---

## 4. Модуль `documents`

Три слоя и публичный интерфейс:

- **`repository.ts`** — только запросы к своим таблицам, без бизнес-правил;
- **`service.ts`** — правила и транзакции; именно здесь живёт конечный автомат;
- **`public.ts`** — то, что видят другие (и HTTP-слой);
- **`routes.ts` + `schemas.ts`** — HTTP: разбор запроса, схемы, ответы.

### 4.1 `api/src/modules/documents/repository.ts`

```ts
import { QueryTypes } from 'sequelize';
import type { Transaction } from 'sequelize';
import { Document, DocumentVersion } from '../../models/index.ts';
import type { DocumentStatus } from '../../models/document.ts';

export async function nextRegNumber(tx: Transaction): Promise<string> {
	const rows = await Document.sequelize!.query<{ nextval: string }>(
		"SELECT nextval('documents_reg_number_seq')::text AS nextval",
		{ type: QueryTypes.SELECT, transaction: tx }
	);
	const n = rows[0]?.nextval;
	if (!n) throw new Error('Последовательность регистрационных номеров вернула пустое значение');
	return `СЭД-${new Date().getFullYear()}-${String(Number(n)).padStart(6, '0')}`;
}
```

Почему `{ type: QueryTypes.SELECT }` обязателен: без него TypeScript выбирает перегрузку «вернуть
`[rows, metadata]`», и типы не сходятся. С `QueryTypes.SELECT` возвращается массив строк.

Почему `::text`: `nextval` возвращает `bigint`, драйвер `pg` отдаёт его строкой. Явное приведение
делает контракт очевидным.

```ts
export async function createDocument(input: { title: string }, tx: Transaction): Promise<Document> {
	const regNumber = await nextRegNumber(tx);
	return Document.create(
		{ title: input.title, regNumber, status: 'draft', currentVersion: 1 },
		{ transaction: tx }
	);
}

export async function findById(id: string, tx?: Transaction): Promise<Document | null> {
	return Document.findByPk(id, { transaction: tx });
}

export async function lockById(id: string, tx: Transaction): Promise<Document | null> {
	return Document.findByPk(id, { transaction: tx, lock: tx.LOCK.UPDATE });
}

export async function listDocuments(status?: DocumentStatus) {
	return Document.findAll({
		where: status ? { status } : {},
		order: [['createdAt', 'DESC']]
	});
}

/** Документ с версиями. Согласованиями занимается модуль approvals — сюда их не тянем. */
export async function loadCard(id: string) {
	return Document.findByPk(id, {
		include: [{ model: DocumentVersion, as: 'versions' }],
		order: [[{ model: DocumentVersion, as: 'versions' }, 'version', 'ASC']]
	});
}

export async function saveDocument(doc: Document, tx: Transaction): Promise<void> {
	await doc.save({ transaction: tx });
}

export async function insertVersion(
	input: { documentId: string; version: number; body: string },
	tx: Transaction
) {
	return DocumentVersion.create({ ...input }, { transaction: tx });
}
```

`lock: tx.LOCK.UPDATE` — это `SELECT … FOR UPDATE`: строка блокируется до конца транзакции. Нужно,
чтобы два одновременных запроса «добавить версию» не получили один и тот же номер версии.

### 4.2 `api/src/modules/documents/service.ts`

```ts
import { sequelize } from '../../platform/sequelize.ts';
import { AppError } from '../../platform/errors.ts';
import * as repo from './repository.ts';
import * as audit from '../audit/public.ts';
import type { Document } from '../../models/document.ts';
import type { ApprovalRole } from '../../models/approval.ts';

export type DocumentView = {
	id: string;
	regNumber: string;
	title: string;
	status: Document['status'];
	currentVersion: number;
	waitingFor: ApprovalRole[];
};

function cannot(code: string, message: string, statusCode = 409): never {
	throw new AppError(code, message, statusCode);
}

export async function create(
	input: { title: string },
	actor: string
): Promise<{ id: string; regNumber: string; status: string }> {
	const doc = await sequelize.transaction(async (t) => {
		const created = await repo.createDocument(input, t);
		await repo.insertVersion({ documentId: created.id, version: 1, body: '' }, t);
		await audit.record(
			{ documentId: created.id, actor, action: 'document.created', payload: { title: input.title } },
			t
		);
		return created;
	});
	return { id: doc.id, regNumber: doc.regNumber, status: doc.status };
}
```

Обратите внимание: **первая версия создаётся сразу**, с пустым телом. Причина: `current_version`
по умолчанию 1, а отправка на согласование требует «есть версия». Если создавать версию только при
первой правке, получилась бы версия 2 без версии 1.

На этом этапе у `create` два аргумента. Третий — ключ идемпотентности — появится в дополнении 5.4.

```ts
export async function list(status?: Document['status']): Promise<DocumentView[]> {
	const docs = await repo.listDocuments(status);
	return docs.map((doc) => ({
		id: doc.id,
		regNumber: doc.regNumber,
		title: doc.title,
		status: doc.status,
		currentVersion: doc.currentVersion,
		waitingFor: [] // заполним в главе 03, когда появятся согласования
	}));
}
```

```ts
export async function getById(id: string) {
	const doc = await repo.loadCard(id);
	if (!doc) cannot('NOT_FOUND', 'Документ не найден', 404);
	const auditTrail = await audit.list(id);
	return {
		id: doc.id,
		regNumber: doc.regNumber,
		title: doc.title,
		status: doc.status,
		currentVersion: doc.currentVersion,
		versions: (doc.versions ?? []).map((v) => ({
			version: v.version,
			body: v.body,
			createdAt: v.createdAt
		})),
		audit: auditTrail.map((entry) => ({
			id: entry.id,
			actor: entry.actor,
			action: entry.action,
			payload: entry.payload,
			createdAt: entry.createdAt
		}))
	};
}
```

```ts
export async function addVersion(id: string, body: string, actor: string): Promise<{ version: number }> {
	return sequelize.transaction(async (t) => {
		const doc = await repo.lockById(id, t);
		if (!doc) cannot('NOT_FOUND', 'Документ не найден', 404);
		if (doc.status !== 'draft' && doc.status !== 'rejected') {
			cannot('INVALID_TRANSITION', 'Править текст можно только в черновике или после отклонения');
		}
		const version = doc.currentVersion + 1;
		await repo.insertVersion({ documentId: doc.id, version, body }, t);
		doc.currentVersion = version;
		await doc.save({ transaction: t });
		await audit.record(
			{ documentId: doc.id, actor, action: 'version.added', payload: { version } },
			t
		);
		return { version };
	});
}
```

Три вещи, которые здесь важны:

1. **Всё в одной транзакции.** Версия, счётчик и аудит либо применяются вместе, либо никак.
2. **Каждый запрос получает `{ transaction: t }`.** Забыть в одном месте — значит получить запись,
   которая переживёт откат.
3. **`cannot(...)` бросает `AppError`.** Обработчик в `app.ts` превратит его в `409 {code, message}`.

### 4.3 `api/src/modules/documents/public.ts`

```ts
/**
 * Публичный интерфейс модуля documents.
 * Другие модули и HTTP-слой импортируют только этот файл.
 */
export type { DocumentView } from './service.ts';
export { create, list, getById, addVersion } from './service.ts';
```

`submit`, `decide`, `sign` появятся в главе 03 — там этот файл дополняется одной строкой экспорта.

---

## 5. HTTP-слой

### 5.1 `api/src/modules/documents/schemas.ts`

Схемы — обычный JSON Schema. Fastify валидирует по ним вход **и** сериализует по ним выход.

```ts
export const documentSchemas = {
	documentIdParams: {
		type: 'object',
		required: ['id'],
		properties: { id: { type: 'string', format: 'uuid' } }
	},
	documentSummary: {
		type: 'object',
		required: ['id', 'regNumber', 'title', 'status', 'currentVersion', 'waitingFor'],
		properties: {
			id: { type: 'string' },
			regNumber: { type: 'string' },
			title: { type: 'string' },
			status: { type: 'string', enum: ['draft', 'on_approval', 'approved', 'rejected', 'signed'] },
			currentVersion: { type: 'integer' },
			waitingFor: { type: 'array', items: { type: 'string', enum: ['lawyer', 'economist'] } }
		}
	},
	createDocumentBody: {
		type: 'object',
		required: ['title'],
		additionalProperties: false,
		properties: { title: { type: 'string', minLength: 3, maxLength: 200 } }
	},
	addVersionBody: {
		type: 'object',
		required: ['body'],
		additionalProperties: false,
		properties: { body: { type: 'string', minLength: 1 } }
	},
	documentCard: {
		type: 'object',
		required: ['id', 'regNumber', 'title', 'status', 'currentVersion', 'versions', 'audit'],
		properties: {
			id: { type: 'string' },
			regNumber: { type: 'string' },
			title: { type: 'string' },
			status: { type: 'string', enum: ['draft', 'on_approval', 'approved', 'rejected', 'signed'] },
			currentVersion: { type: 'integer' },
			versions: {
				type: 'array',
				items: {
					type: 'object',
					required: ['version', 'body', 'createdAt'],
					properties: {
						version: { type: 'integer' },
						body: { type: 'string' },
						createdAt: { type: 'string' }
					}
				}
			},
			audit: {
				type: 'array',
				items: {
					type: 'object',
					required: ['id', 'actor', 'action', 'payload', 'createdAt'],
					properties: {
						id: { type: 'integer' },
						actor: { type: 'string' },
						action: { type: 'string' },
						payload: { type: 'object', additionalProperties: true },
						createdAt: { type: 'string' }
					}
				}
			}
		}
	},
	statusResponse: {
		type: 'object',
		required: ['status'],
		properties: { status: { type: 'string' } }
	},
	versionResponse: {
		type: 'object',
		required: ['version'],
		properties: { version: { type: 'integer' } }
	},
	errorResponse: {
		type: 'object',
		required: ['code', 'message'],
		properties: { code: { type: 'string' }, message: { type: 'string' } }
	}
} as const;
```

**Правило: у каждого ответа есть схема.** Это не украшение. `openapi-typescript` строит типы из
OpenAPI: если схемы ответа нет, в типах появится `undefined`, и типизированный клиент в вебе просто не
скомпилируется (проверено).

### 5.2 `api/src/modules/documents/routes.ts`

```ts
import type { FastifyInstance, FastifyRequest } from 'fastify';
import * as documents from './public.ts';
import { documentSchemas } from './schemas.ts';

function actorOf(request: FastifyRequest): string {
	const header = request.headers['x-actor'];
	return typeof header === 'string' && header.length > 0 ? header : 'user:demo';
}

export async function registerDocumentRoutes(app: FastifyInstance): Promise<void> {
	app.get(
		'/api/documents',
		{
			schema: {
				tags: ['documents'],
				querystring: {
					type: 'object',
					properties: {
						status: {
							type: 'string',
							enum: ['draft', 'on_approval', 'approved', 'rejected', 'signed']
						}
					}
				},
				response: { 200: { type: 'array', items: documentSchemas.documentSummary } }
			}
		},
		async (request) => {
			const query = request.query as {
				status?: 'draft' | 'on_approval' | 'approved' | 'rejected' | 'signed';
			};
			return documents.list(query.status);
		}
	);

	app.post(
		'/api/documents',
		{
			schema: {
				tags: ['documents'],
				body: documentSchemas.createDocumentBody,
				response: {
					201: {
						type: 'object',
						required: ['id', 'regNumber', 'status'],
						properties: {
							id: { type: 'string' },
							regNumber: { type: 'string' },
							status: { type: 'string' }
						}
					},
					400: documentSchemas.errorResponse
				}
			}
		},
		async (request, reply) => {
			const created = await documents.create(request.body as { title: string }, actorOf(request));
			return reply.status(201).send(created);
		}
	);

	app.get(
		'/api/documents/:id',
		{
			schema: {
				tags: ['documents'],
				params: documentSchemas.documentIdParams,
				response: { 200: documentSchemas.documentCard }
			}
		},
		async (request) => {
			const { id } = request.params as { id: string };
			return documents.getById(id);
		}
	);

	app.post(
		'/api/documents/:id/versions',
		{
			schema: {
				tags: ['documents'],
				params: documentSchemas.documentIdParams,
				body: documentSchemas.addVersionBody,
				response: { 200: documentSchemas.versionResponse }
			}
		},
		async (request) => {
			const { id } = request.params as { id: string };
			const { body } = request.body as { body: string };
			return documents.addVersion(id, body, actorOf(request));
		}
	);
}
```

Почему `request.body as { title: string }`: Fastify валидирует по схеме, но TypeScript про схему не
знает (без `@fastify/type-provider-typebox`). Приведение здесь — граница, где валидация уже произошла.

### 5.3 Подключение в `app.ts`

```ts
import { registerDocumentRoutes } from './modules/documents/routes.ts';

// внутри buildApp(), после app.ready() не нужно — до него:
await registerDocumentRoutes(app);
```

Место — после `setErrorHandler` и `/health`, до `await app.ready()`.

### 5.4 Идемпотентность создания

Повторный `POST /api/documents` — двойной клик, ретрай после обрыва сети — создаёт второй документ:
регистрационный номер выдаёт последовательность и «сгорает», а в журнале появляется лишний
`document.created`. Заголовок `Idempotency-Key` это лечит: клиент один раз придумывает ключ и
повторяет с ним запрос, а сервер узнаёт повтор и отдаёт сохранённый ответ.

Ключ, хеш тела и готовый ответ 201 лежат в отдельной таблице. Миграция — пятая по счёту:

`api/migrations/005-create-idempotency-keys.cjs`

```js
'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('idempotency_keys', {
			key: { type: Sequelize.TEXT, primaryKey: true },
			body_hash: { type: Sequelize.TEXT, allowNull: false },
			response: { type: Sequelize.JSONB, allowNull: false },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		// Индекс нужен чистке старых ключей при вставке нового.
		await queryInterface.addIndex('idempotency_keys', ['created_at']);
	},

	async down(queryInterface) {
		await queryInterface.dropTable('idempotency_keys');
	}
};
```

Модель — обычная модель Sequelize; необычно только то, что первичный ключ здесь текст, а не uuid.

`api/src/models/idempotencyKey.ts`

```ts
import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

/** Сохранённый ответ `POST /api/documents`: повтор с тем же `Idempotency-Key` его не пересоздаёт. */
export type IdempotencyResponse = { id: string; regNumber: string; status: string };

export class IdempotencyKey extends Model<
	InferAttributes<IdempotencyKey>,
	InferCreationAttributes<IdempotencyKey>
> {
	declare key: string;
	declare bodyHash: string;
	declare response: IdempotencyResponse;
	declare createdAt: CreationOptional<Date>;
}

IdempotencyKey.init(
	{
		key: { type: DataTypes.TEXT, primaryKey: true },
		bodyHash: { type: DataTypes.TEXT, allowNull: false },
		response: { type: DataTypes.JSONB, allowNull: false },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'idempotency_keys', underscored: true, timestamps: true, updatedAt: false }
);
```

В `api/src/models/index.ts` модель добавляется одной строкой импорта и попадает в общий экспорт —
как остальные, чтобы ассоциации и инициализация шли в одном месте.

Запросы к таблице — в репозитории документов:

`api/src/modules/documents/repository.ts`

```ts
import { Op } from 'sequelize';
import { IdempotencyKey } from '../../models/index.ts';

export async function findIdempotencyKey(key: string): Promise<IdempotencyKey | null> {
	return IdempotencyKey.findByPk(key);
}

/**
 * Резервирует ключ до выдачи рег-номера: response здесь — заглушка, она живёт только внутри
 * транзакции и перезаписывается после создания документа.
 */
export async function reserveIdempotencyKey(
	input: { key: string; bodyHash: string },
	tx: Transaction
): Promise<void> {
	await IdempotencyKey.create(
		{ ...input, response: { id: '', regNumber: '', status: '' } },
		{ transaction: tx }
	);
}

export async function saveIdempotencyResponse(
	key: string,
	response: IdempotencyResponse,
	tx: Transaction
): Promise<void> {
	await IdempotencyKey.update({ response }, { where: { key }, transaction: tx });
}

/** Ретеншен: у таблицы нет TTL; чистка идёт при вставке нового ключа, запросы без заголовка её не запускают. */
export async function deleteExpiredIdempotencyKeys(tx: Transaction): Promise<void> {
	const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
	await IdempotencyKey.destroy({ where: { createdAt: { [Op.lt]: cutoff } }, transaction: tx });
}
```

`api/src/modules/documents/service.ts` — `create` получает третий аргумент; вставка ключа идёт в той
же транзакции, что документ, версия и аудит. Ниже только новые части: `repo`, `audit`, `sequelize`,
`cannot` и импорт типа `IdempotencyKey` — из 4.2.

```ts
import { createHash } from 'node:crypto';
import { UniqueConstraintError } from 'sequelize';

export type CreatedDocument = { id: string; regNumber: string; status: string };
export type CreateResult = { document: CreatedDocument; replayed: boolean };

/** Рекурсивно сортирует ключи объектов: порядок ключей в теле не влияет на хеш. */
function canonicalize(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonicalize);
	if (value !== null && typeof value === 'object') {
		const record = value as Record<string, unknown>;
		return Object.fromEntries(
			Object.keys(record)
				.sort()
				.map((key) => [key, canonicalize(record[key])])
		);
	}
	return value;
}

function hashBody(input: Record<string, unknown>): string {
	return createHash('sha256').update(JSON.stringify(canonicalize(input))).digest('hex');
}

/** Нарушение unique-индекса именно по ключу идемпотентности, а не по другому полю. */
function isIdempotencyKeyConflict(error: unknown): boolean {
	if (!(error instanceof UniqueConstraintError)) return false;
	const constraint = (error.parent as { constraint?: string } | undefined)?.constraint;
	return error.fields?.key !== undefined || constraint === 'idempotency_keys_pkey';
}

function replay(saved: IdempotencyKey, bodyHash: string): CreatedDocument {
	if (saved.bodyHash !== bodyHash) {
		cannot('IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key уже использован с другим телом запроса');
	}
	return saved.response;
}

export async function create(
	input: { title: string },
	actor: string,
	idempotencyKey?: string
): Promise<CreateResult> {
	const bodyHash = hashBody(input);
	if (!idempotencyKey) {
		return { document: await insertDocument(input, actor, null), replayed: false };
	}

	const saved = await repo.findIdempotencyKey(idempotencyKey);
	if (saved) return { document: replay(saved, bodyHash), replayed: true };

	try {
		return {
			document: await insertDocument(input, actor, { key: idempotencyKey, bodyHash }),
			replayed: false
		};
	} catch (error) {
		// Гонка: параллельный запрос вставил тот же ключ первым. Его транзакция уже закоммичена
		// (иначе unique-индекс не сработал бы), поэтому остаётся прочитать сохранённый ответ.
		if (isIdempotencyKeyConflict(error)) {
			const raced = await repo.findIdempotencyKey(idempotencyKey);
			if (raced) return { document: replay(raced, bodyHash), replayed: true };
		}
		throw error;
	}
}

async function insertDocument(
	input: { title: string },
	actor: string,
	key: { key: string; bodyHash: string } | null
): Promise<CreatedDocument> {
	const doc = await sequelize.transaction(async (t) => {
		// Ключ резервируется до выдачи рег-номера: проигравший в гонке падает здесь, не потратив номер.
		if (key) {
			await repo.deleteExpiredIdempotencyKeys(t);
			await repo.reserveIdempotencyKey(key, t);
		}
		const created = await repo.createDocument(input, t);
		await repo.insertVersion({ documentId: created.id, version: 1, body: '' }, t);
		await audit.record(
			{ documentId: created.id, actor, action: 'document.created', payload: { title: input.title } },
			t
		);
		if (key) {
			await repo.saveIdempotencyResponse(
				key.key,
				{ id: created.id, regNumber: created.regNumber, status: created.status },
				t
			);
		}
		return created;
	});
	return { id: doc.id, regNumber: doc.regNumber, status: doc.status };
}
```

Заголовок объявляется в схеме роута — Fastify валидирует длину и выводит заголовок в OpenAPI:

```ts
schema: {
	tags: ['documents'],
	headers: {
		type: 'object',
		properties: {
			'idempotency-key': { type: 'string', minLength: 1, maxLength: 128 }
		}
	},
	body: documentSchemas.createDocumentBody,
	// …
},
async (request, reply) => {
	const key = request.headers['idempotency-key'];
	const { document: created, replayed } = await documents.create(
		request.body as { title: string },
		actorOf(request),
		typeof key === 'string' ? key : undefined
	);
	if (replayed) reply.header('idempotent-replayed', 'true');
	return reply.status(201).send(created);
}
```

Заголовок ответа объявлен и в схеме ответа — он виден в OpenAPI рядом с телом:

```ts
201: {
	type: 'object',
	required: ['id', 'regNumber', 'status'],
	headers: { 'idempotent-replayed': { type: 'string' } },
	properties: { /* id, regNumber, status */ }
}
```

Как это читается:

- **Заголовка нет** — прежний путь, документ создаётся как раньше.
- **Ключ есть, тело то же** — `create` находит строку по ключу, сверяет sha256 канонического JSON
  (ключи сортируются рекурсивно, порядок в теле не важен) и возвращает сохранённый ответ 201 с
  заголовком `Idempotent-Replayed: true`. Документ, версия и аудит не создаются, поэтому
  `document.created` остаётся одна.
- **Ключ есть, тело другое** — `409 IDEMPOTENCY_KEY_REUSED`: ключ уже связан с другим запросом, и
  тихо отдать чужой ответ было бы хуже ошибки.
- **Гонка** — оба запроса не нашли ключ и оба начали транзакцию. Ключ резервируется **первым**, до
  `nextval`: второй запрос падает на primary key, уже не потратив регистрационный номер. Ошибка
  ловится **вне** `sequelize.transaction`: внутри неё Postgres уже пометил транзакцию aborted, и
  следующий `SELECT` вернул бы `25P02`. После отката сохранённый ответ читается заново.
- **Чистка** — строки старше суток удаляются перед вставкой нового ключа, в той же транзакции.
  Запросы без заголовка чистку не запускают; отдельного крона в проекте нет.

Одной проверки «прочитать перед вставкой» мало: между `SELECT` и `INSERT` есть окно, и два
параллельных запроса пройдут её одновременно. Гонку закрывает именно unique-индекс первичного ключа.

---

## 6. Проверка

```bash
npm run check --workspace api
npm run dev --workspace api
```

### 6.1 Создание

```bash
curl -s -X POST localhost:3000/api/documents \
  -H 'content-type: application/json' \
  -d '{"title":"Приказ о регламенте"}'
```

Реальный ответ:

```json
{"id":"55abe3f7-ac8d-4e74-82a5-22496dc5b27f","regNumber":"СЭД-2026-000001","status":"draft"}
```

### 6.2 Версия

```bash
curl -s -X POST localhost:3000/api/documents/<id>/versions \
  -H 'content-type: application/json' \
  -d '{"body":"текст версии 2"}'
# {"version":2}
```

### 6.3 Карточка

```bash
curl -s localhost:3000/api/documents/<id>
```

Реальный ответ (сокращён):

```json
{
  "id": "55abe3f7-…",
  "regNumber": "СЭД-2026-000002",
  "status": "draft",
  "currentVersion": 2,
  "versions": [
    {"version": 1, "body": "", "createdAt": "2026-12-02T18:30:26.408Z"},
    {"version": 2, "body": "текст версии 2", "createdAt": "2026-12-02T18:31:02.117Z"}
  ],
  "audit": [
    {"id": 19, "actor": "user:demo", "action": "document.created", "payload": {"title": "Приказ о регламенте"}, "createdAt": "…"},
    {"id": 20, "actor": "user:demo", "action": "version.added", "payload": {"version": 2}, "createdAt": "…"}
  ]
}
```

### 6.4 Ошибки

```bash
# короткое название → 400 и код VALIDATION_ERROR
curl -s -X POST localhost:3000/api/documents -H 'content-type: application/json' -d '{"title":"ab"}'
# {"code":"VALIDATION_ERROR","message":"Некорректные данные запроса"}

# несуществующий документ → 404
curl -s localhost:3000/api/documents/00000000-0000-0000-0000-000000000000
# {"code":"NOT_FOUND","message":"Документ не найден"}

# невалидный uuid → 400 (работает format: uuid)
curl -s localhost:3000/api/documents/not-a-uuid
# {"code":"VALIDATION_ERROR","message":"Некорректные данные запроса"}
```

### 6.5 Список и фильтр

```bash
curl -s 'localhost:3000/api/documents?status=draft'
# [{"id":"…","regNumber":"СЭД-2026-000002","title":"Приказ о регламенте","status":"draft","currentVersion":2,"waitingFor":[]}]
```

### 6.6 Идемпотентность

```bash
key="demo-$(date +%s)"
curl -s -X POST localhost:3000/api/documents \
  -H 'content-type: application/json' -H "Idempotency-Key: $key" \
  -d '{"title":"Документ с ключом"}'
# {"id":"…","regNumber":"СЭД-2026-000001","status":"draft"}

# повтор с тем же телом — тот же id и regNumber, в ответе Idempotent-Replayed: true
curl -s -i -X POST localhost:3000/api/documents \
  -H 'content-type: application/json' -H "Idempotency-Key: $key" \
  -d '{"title":"Документ с ключом"}'
# HTTP/1.1 201 Created
# idempotent-replayed: true
# {"id":"…","regNumber":"СЭД-2026-000001","status":"draft"}

# другое тело с тем же ключом — 409
curl -s -X POST localhost:3000/api/documents \
  -H 'content-type: application/json' -H "Idempotency-Key: $key" \
  -d '{"title":"Другое тело"}'
# {"code":"IDEMPOTENCY_KEY_REUSED","message":"Idempotency-Key уже использован с другим телом запроса"}
```

Тот же сценарий прогоняет `api/scripts/acceptance.ts` (номер 8): он дополнительно проверяет, что в
аудите ровно одна запись `document.created`, у повтора есть `Idempotent-Replayed`, а гонка из восьми
параллельных POST даёт один документ и не сжигает следующие номера последовательности.

---

## 7. Грабли этапа

| Симптом | Причина | Лечение |
|---|---|---|
| `Argument of type '{…}' is not assignable…: missing id, createdAt` в `create()` | поля объявлены без `CreationOptional` | `declare id: CreationOptional<string>` и так далее для всех полей с default |
| `No overload matches this call` на `sequelize.query` | нет `type: QueryTypes.SELECT` | добавить `type` в опции |
| `EagerLoadingError: DocumentVersion is not associated to Document!` | модели импортированы напрямую, `models/index.ts` не выполнялся | импортировать всё из `models/index.ts` |
| `column Document.updated_at does not exist` | в таблице нет `updated_at`, а модель его ждёт | `timestamps: true, updatedAt: false` |
| `undefined` в типах клиента, сгенерированных из OpenAPI | у ответа нет схемы | добавить `response: { 200: … }` |
| Правка проходит на согласованном документе | проверка статуса забыта в одном из путей | правило живёт в `service.ts`, и только там |
| После отката транзакции остался аудит | в `record`/`insert` не передан `t` | `{ transaction: t }` в каждом запросе |
| `25P02 current transaction is aborted` после unique violation | ошибка поймана внутри `sequelize.transaction`, транзакция уже aborted | ловить `UniqueConstraintError` после `await sequelize.transaction(...)` и читать сохранённый ответ заново |

---

## 8. Что дальше

[03-approvals.md](03-approvals.md): согласования, решения, переходы статусов, подпись и запрет изменений.
Там же появятся настоящие `waitingFor` и `approvals` в ответах.
