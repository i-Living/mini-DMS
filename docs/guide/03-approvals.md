# Глава 03. Согласование, подпись и запрет изменений

**Этап 2 плана, ~60 минут.**
После этой главы: работают все переходы, согласования, аудит каждого решения, правильные коды ошибок.
Сценарии 3–7 из `AGENTS.md` проходятся curl'ом.

---

## 1. Что осваиваем

| Понятие | Зачем |
|---|---|
| конечный автомат | все переходы в одном месте, а не размазаны по роутам |
| идемпотентная выдача согласований | повторная отправка не плодит строки |
| уникальный констрейнт | `(document_id, version, role)` защищает от гонок на уровне БД |
| транзакция + блокировка | чтение решения и смена статуса — атомарно |
| аудит в той же транзакции | нет событий, которых не было |
| коды ошибок | UI и тесты различают «комментарий обязателен» и «неверный переход» |
| границы модулей | `approvals` не читает `documents`, статус меняет владелец документа |

---

## 2. Как устроены правила

Таблица переходов из `docs/PLAN.md` §8 — это **конечный автомат**. У него есть состояния (статусы) и
события (submit, decision, sign). Всё, что не описано таблицей, — ошибка `409 INVALID_TRANSITION`.

Кто за что отвечает:

```
documents/service.ts        ← единственный, кто меняет status документа
    │  createPending / decide / getDecisions
    ▼
approvals/public.ts         ← интерфейс модуля согласований
    │
    ▼
approvals/service.ts → repository.ts → таблица approvals
```

Почему так, а не «approvals сам меняет статус»: статус — это свойство документа, а не согласования. Если бы
`approvals` писал в `documents`, у модулей появилась бы двусторонняя зависимость, и правило «модуль
читает только свои таблицы» перестало бы работать.

---

## 3. Модуль `approvals`

### 3.1 `api/src/modules/approvals/repository.ts`

```ts
import { Op } from 'sequelize';
import type { Transaction } from 'sequelize';
import { Approval } from '../../models/index.ts';
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';

export const ROLES: readonly ApprovalRole[] = ['lawyer', 'economist'];

export async function findByDocumentVersion(documentId: string, version: number, tx?: Transaction) {
	return Approval.findAll({
		where: { documentId, version },
		order: [['role', 'ASC']],
		transaction: tx
	});
}

export async function findOne(documentId: string, version: number, role: ApprovalRole, tx: Transaction) {
	return Approval.findOne({ where: { documentId, version, role }, transaction: tx, lock: tx.LOCK.UPDATE });
}

export async function insert(
	input: { documentId: string; version: number; role: ApprovalRole },
	tx: Transaction
) {
	return Approval.create(
		{ ...input, decision: 'pending', comment: null, decidedAt: null },
		{ transaction: tx }
	);
}

export async function applyDecision(
	row: Approval,
	input: { decision: ApprovalDecision; comment: string | null },
	tx: Transaction
): Promise<void> {
	row.decision = input.decision;
	row.comment = input.comment;
	// Сброс согласования в pending — ещё не решение: отметку времени убираем.
	row.decidedAt = input.decision === 'pending' ? null : new Date();
	await row.save({ transaction: tx });
}

export async function findPendingByDocuments(documentIds: string[]) {
	if (documentIds.length === 0) return [];
	return Approval.findAll({
		where: { documentId: { [Op.in]: documentIds }, decision: 'pending' }
	});
}
```

`findPendingByDocuments` с ранним `return []` — чтобы не отправлять в базу `IN ()` на пустом списке.

### 3.2 `api/src/modules/approvals/service.ts`

```ts
import type { Transaction } from 'sequelize';
import { AppError } from '../../platform/errors.ts';
import * as repo from './repository.ts';
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';

export type ApprovalsResult = {
	role: ApprovalRole;
	decision: ApprovalDecision;
	comment: string | null;
	decidedAt: Date | null;
}[];

export async function getDecisions(
	documentId: string,
	version: number,
	tx?: Transaction
): Promise<ApprovalsResult> {
	const rows = await repo.findByDocumentVersion(documentId, version, tx);
	return rows.map((row) => ({
		role: row.role,
		decision: row.decision,
		comment: row.comment,
		decidedAt: row.decidedAt
	}));
}

/** Пересоздаёт два согласования под версию: строки той же версии сбрасываются в pending. */
export async function createPending(documentId: string, version: number, tx: Transaction): Promise<void> {
	for (const role of repo.ROLES) {
		const existing = await repo.findOne(documentId, version, role, tx);
		if (existing) {
			await repo.applyDecision(existing, { decision: 'pending', comment: null }, tx);
			continue;
		}
		await repo.insert({ documentId, version, role }, tx);
	}
}

export async function decide(
	documentId: string,
	version: number,
	role: ApprovalRole,
	decision: ApprovalDecision,
	comment: string | null,
	tx: Transaction
): Promise<void> {
	const row = await repo.findOne(documentId, version, role, tx);
	if (!row) {
		throw new AppError('APPROVAL_NOT_FOUND', 'Согласования для этой версии не найдены', 409);
	}
	await repo.applyDecision(row, { decision, comment }, tx);
}

export async function getPending(documentIds: string[]) {
	const rows = await repo.findPendingByDocuments(documentIds);
	return rows.map((row) => ({ documentId: row.documentId, version: row.version, role: row.role }));
}
```

Главное решение — **`createPending` не вставляет строки слепо, а сбрасывает существующие**. Причина:
уникальный индекс `(document_id, version, role)` не даст вставить вторую согласование той же роли на ту же
версию. Сценарий «отклонили → отправили заново без новой версии» обязан работать, значит согласования той же
версии нужно вернуть в `pending`, а не вставлять заново.

Побочный эффект: комментарий предыдущего решения затирается. Это правильно — согласование относится к
отправке, а не к истории; история остаётся в `audit_log`.

### 3.3 `api/src/modules/approvals/public.ts`

```ts
import type { Transaction } from 'sequelize';
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';
import * as service from './service.ts';

export { ROLES } from './repository.ts';

export type Decision = {
	role: ApprovalRole;
	decision: ApprovalDecision;
	comment: string | null;
	decidedAt: Date | null;
};

export async function getDecisions(
	documentId: string,
	version: number,
	tx?: Transaction
): Promise<Decision[]> {
	return service.getDecisions(documentId, version, tx);
}

export async function getPending(
	documentIds: string[]
): Promise<{ documentId: string; version: number; role: ApprovalRole }[]> {
	return service.getPending(documentIds);
}

export async function createPending(documentId: string, version: number, tx: Transaction): Promise<void> {
	await service.createPending(documentId, version, tx);
}

export async function decide(
	input: {
		documentId: string;
		version: number;
		role: ApprovalRole;
		decision: ApprovalDecision;
		comment: string | null;
	},
	tx: Transaction
): Promise<void> {
	await service.decide(input.documentId, input.version, input.role, input.decision, input.comment, tx);
}
```

---

## 4. Переходы в модуле `documents`

Модулю нужен доступ к согласованиям и типы решений. В `documents/service.ts` первая строка встаёт рядом с
остальными `import *`, а вторая заменяет прежнюю `import type { ApprovalRole } …` — к типу роли
добавляется тип решения:

```ts
import * as approvalsModule from '../approvals/public.ts';
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';
```

### 4.1 Отправка на согласование

```ts
export async function submit(id: string, actor: string): Promise<{ status: string }> {
	return sequelize.transaction(async (t) => {
		const doc = await repo.lockById(id, t);
		if (!doc) cannot('NOT_FOUND', 'Документ не найден', 404);
		if (doc.status !== 'draft' && doc.status !== 'rejected') {
			cannot('INVALID_TRANSITION', 'На согласование можно отправить только черновик или отклонённый документ');
		}
		await approvalsModule.createPending(doc.id, doc.currentVersion, t);
		doc.status = 'on_approval';
		await doc.save({ transaction: t });
		await audit.record(
			{ documentId: doc.id, actor, action: 'document.submitted', payload: { version: doc.currentVersion } },
			t
		);
		return { status: doc.status };
	});
}
```

Проверка статуса — **до** создания согласований, чтобы не плодить строки при отказе. `lockById` не даёт двум
одновременным submit'ам создать согласования дважды.

### 4.2 Решение по согласованию

```ts
export async function decide(
	id: string,
	role: ApprovalRole,
	decision: ApprovalDecision,
	comment: string | null,
	actor: string
) {
	const normalizedComment = comment?.trim() ? comment.trim() : null;
	if (decision === 'rejected' && normalizedComment === null) {
		cannot('COMMENT_REQUIRED', 'При отклонении комментарий обязателен', 400);
	}
	return sequelize.transaction(async (t) => {
		const doc = await repo.lockById(id, t);
		if (!doc) cannot('NOT_FOUND', 'Документ не найден', 404);
		if (doc.status !== 'on_approval') {
			cannot('INVALID_TRANSITION', 'Документ не находится на согласовании');
		}
		await approvalsModule.decide(
			{ documentId: doc.id, version: doc.currentVersion, role, decision, comment: normalizedComment },
			t
		);

		const decisions = await approvalsModule.getDecisions(doc.id, doc.currentVersion, t);
		if (decisions.some((d) => d.decision === 'rejected')) {
			doc.status = 'rejected';
			await doc.save({ transaction: t });
			await audit.record(
				{ documentId: doc.id, actor, action: 'approval.rejected', payload: { role, comment: normalizedComment } },
				t
			);
			await audit.record({ documentId: doc.id, actor, action: 'document.rejected', payload: { role } }, t);
		} else if (
			decisions.length === approvalsModule.ROLES.length &&
			decisions.every((d) => d.decision === 'approved')
		) {
			doc.status = 'approved';
			await doc.save({ transaction: t });
			await audit.record(
				{ documentId: doc.id, actor, action: 'approval.approved', payload: { role } },
				t
			);
			await audit.record({ documentId: doc.id, actor, action: 'document.approved', payload: {} }, t);
		} else {
			await audit.record(
				{ documentId: doc.id, actor, action: 'approval.approved', payload: { role } },
				t
			);
		}

		return {
			status: doc.status,
			approvals: await approvalsModule.getDecisions(doc.id, doc.currentVersion, t)
		};
	});
}
```

Порядок проверок и записи:

1. **Комментарий проверяется до транзакции.** Это чистая валидация входа, база для неё не нужна.
2. **Блокировка документа** — чтобы два согласующих одновременно не приняли противоречивые решения.
3. **Сначала пишем согласование, потом читаем все согласования версии.** Иначе решение текущей роли не попадёт в
   агрегат.
4. **`decisions.length === ROLES.length`** — «все согласования» значит «столько же, сколько ролей», а не
   «ровно две». Если завтра ролей станет три, изменится только `ROLES`.
5. **Аудит пишется в той же транзакции.** Поэтому события `approval.*` и `document.*` появляются
   вместе или не появляются вовсе.

Заметьте: при первом согласовании статус не меняется — документ остаётся `on_approval`. Это сценарий 4
приёмки.

### 4.3 Подпись

```ts
export async function sign(id: string, actor: string): Promise<{ status: string }> {
	return sequelize.transaction(async (t) => {
		const doc = await repo.lockById(id, t);
		if (!doc) cannot('NOT_FOUND', 'Документ не найден', 404);
		if (doc.status === 'signed') cannot('INVALID_TRANSITION', 'Документ подписан и не может быть изменён');
		if (doc.status !== 'approved') cannot('INVALID_TRANSITION', 'Сначала нужно согласование');
		doc.status = 'signed';
		await doc.save({ transaction: t });
		await audit.record({ documentId: doc.id, actor, action: 'document.signed', payload: {} }, t);
		return { status: doc.status };
	});
}
```

Две отдельные проверки — чтобы тексты ошибок были разными: «уже подписан» и «сначала согласование».
Одинаковый `409` с общим текстом хуже для UI и для приёмки.

Не забудьте обновить экспорт модуля — HTTP-слой импортирует только `public.ts`:

```ts
export { create, list, getById, addVersion, submit, decide, sign } from './service.ts';
```

### 4.4 Список: `waitingFor`

Замените `list` в `documents/service.ts` на версию с согласованиями:

```ts
export async function list(status?: Document['status']): Promise<DocumentView[]> {
	const docs = await repo.listDocuments(status);
	const pending = await approvalsModule.getPending(docs.map((d) => d.id));
	const byDoc = new Map<string, { version: number; roles: ApprovalRole[] }[]>();
	for (const row of pending) {
		const entries = byDoc.get(row.documentId) ?? [];
		entries.push({ version: row.version, roles: [row.role] });
		byDoc.set(row.documentId, entries);
	}
	return docs.map((doc) => {
		// Согласование ждёт решения только пока документ в статусе `on_approval`: у отклонённого
		// второе согласование остаётся pending, но ждать уже нечего.
		const waitingFor =
			doc.status === 'on_approval'
				? (byDoc.get(doc.id) ?? [])
						.filter((entry) => entry.version === doc.currentVersion)
						.flatMap((entry) => entry.roles)
				: [];
		return {
			id: doc.id,
			regNumber: doc.regNumber,
			title: doc.title,
			status: doc.status,
			currentVersion: doc.currentVersion,
			waitingFor
		};
	});
}
```

Почему `waitingFor` считается из `pending`, а не из `status`: у документа может быть несколько версий,
и согласования старой версии не должны попадать в «ждёт». Фильтр по `currentVersion` это отсекает.

### 4.5 Карточка: `approvals`

В `getById` добавьте одну строку и поле в ответ:

```ts
const approvals = await approvalsModule.getDecisions(doc.id, doc.currentVersion);
return {
	// …
	approvals,
	audit: auditTrail.map(/* … */)
};
```

`auditTrail` берётся через `audit.list(id)` — модуль `documents` не читает чужую таблицу сам.

---

## 5. Роуты и схемы

### 5.1 Схемы

Строка согласования повторяется в двух ответах (карточка и результат решения), поэтому вынесем её наверх файла:

```ts
const approvalRow = {
	type: 'object',
	required: ['role', 'decision', 'comment', 'decidedAt'],
	properties: {
		role: { type: 'string', enum: ['lawyer', 'economist'] },
		decision: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
		comment: { type: ['string', 'null'] },
		decidedAt: { type: ['string', 'null'] }
	}
} as const;

export const documentSchemas = {
	// …
};
```

И используем её в обоих местах:

```ts
decisionBody: {
	type: 'object',
	required: ['decision'],
	additionalProperties: false,
	properties: {
		decision: { type: 'string', enum: ['approved', 'rejected'] },
		comment: { type: 'string', maxLength: 2000 }
	}
},
decisionResponse: {
	type: 'object',
	required: ['status', 'approvals'],
	properties: {
		status: { type: 'string' },
		approvals: { type: 'array', items: approvalRow }
	}
},
documentCard: {
	// …
	approvals: { type: 'array', items: approvalRow },
	// …
}
```

Тонкость: `comment` и `decidedAt` бывают `null`. В JSON Schema 2020-12 (и OpenAPI 3.1) это
выражается массивом типов `["string","null"]`. Fastify сериализует такие поля правильно — `null`
остаётся `null` (проверено).

Если описать согласование как `{ type: 'object', additionalProperties: true }`, сгенерированный тип будет
`{[key: string]: unknown}`, и в Svelte `approval.role` не скомпилируется. Проверено — лучше сразу
описать поля.

### 5.2 Роуты

Роуты используют типы согласования для приведения `request.params` и `request.body` — добавьте импорт в
`routes.ts`:

```ts
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';
```

Дальше — три новых обработчика, их место в конце `registerDocumentRoutes`:

```ts
app.post(
	'/api/documents/:id/submit',
	{
		schema: {
			tags: ['documents'],
			params: documentSchemas.documentIdParams,
			response: { 200: documentSchemas.statusResponse }
		}
	},
	async (request) => {
		const { id } = request.params as { id: string };
		return documents.submit(id, actorOf(request));
	}
);

app.post(
	'/api/documents/:id/approvals/:role/decision',
	{
		schema: {
			tags: ['documents'],
			params: {
				type: 'object',
				required: ['id', 'role'],
				properties: {
					id: { type: 'string', format: 'uuid' },
					role: { type: 'string', enum: ['lawyer', 'economist'] }
				}
			},
			body: documentSchemas.decisionBody,
			response: { 200: documentSchemas.decisionResponse }
		}
	},
	async (request) => {
		const { id, role } = request.params as { id: string; role: ApprovalRole };
		const { decision, comment } = request.body as { decision: ApprovalDecision; comment?: string };
		return documents.decide(id, role, decision, comment ?? null, actorOf(request));
	}
);

app.post(
	'/api/documents/:id/sign',
	{
		schema: {
			tags: ['documents'],
			params: documentSchemas.documentIdParams,
			response: { 200: documentSchemas.statusResponse }
		}
	},
	async (request) => {
		const { id } = request.params as { id: string };
		return documents.sign(id, actorOf(request));
	}
);
```

`role` проверяется схемой (`enum`), поэтому в сервис попадает только `lawyer` или `economist` — без
ручных `if`.

---

## 6. Проверка: весь цикл curl'ом

```bash
B=localhost:3000
ID=$(curl -s -X POST $B/api/documents -H 'content-type: application/json' \
     -d '{"title":"Приказ о регламенте"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')

curl -s -X POST $B/api/documents/$ID/versions -H 'content-type: application/json' \
     -d '{"body":"редакция 2"}'
curl -s -X POST $B/api/documents/$ID/submit
# {"status":"on_approval"}

curl -s -X POST $B/api/documents/$ID/approvals/lawyer/decision \
     -H 'content-type: application/json' -H 'x-actor: user:lawyer' \
     -d '{"decision":"approved"}'
# {"status":"on_approval","approvals":[{"role":"lawyer","decision":"approved","comment":null,"decidedAt":"…"},{"role":"economist","decision":"pending","comment":null,"decidedAt":null}]}

curl -s -X POST $B/api/documents/$ID/approvals/economist/decision \
     -H 'content-type: application/json' -H 'x-actor: user:economist' \
     -d '{"decision":"approved"}'
# {"status":"approved", …}

curl -s -X POST $B/api/documents/$ID/sign
# {"status":"signed"}

curl -s -X POST $B/api/documents/$ID/sign
# {"code":"INVALID_TRANSITION","message":"Документ подписан и не может быть изменён"}   (409)

curl -s -X POST $B/api/documents/$ID/versions -H 'content-type: application/json' -d '{"body":"поздно"}'
# {"code":"INVALID_TRANSITION","message":"Править текст можно только в черновике или после отклонения"}   (409)
```

Отклонение и повторная отправка:

```bash
ID2=$(curl -s -X POST $B/api/documents -H 'content-type: application/json' \
      -d '{"title":"Служебная записка"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
curl -s -X POST $B/api/documents/$ID2/submit

# без комментария — 400
curl -s -X POST $B/api/documents/$ID2/approvals/lawyer/decision \
     -H 'content-type: application/json' -d '{"decision":"rejected"}'
# {"code":"COMMENT_REQUIRED","message":"При отклонении комментарий обязателен"}

# с комментарием — rejected
curl -s -X POST $B/api/documents/$ID2/approvals/lawyer/decision \
     -H 'content-type: application/json' -d '{"decision":"rejected","comment":"Нужна доработка"}'
# {"status":"rejected", …}

# повторная отправка той же версии — согласования снова pending
curl -s -X POST $B/api/documents/$ID2/submit
# {"status":"on_approval"}

curl -s $B/api/documents/$ID2 | python3 -c \
  'import sys,json;d=json.load(sys.stdin);print([(a["role"],a["decision"],a["comment"]) for a in d["approvals"]])'
# [('lawyer','pending',None), ('economist','pending',None)]
```

Последняя проверка — самая важная: согласования **сброшены**, а не удалены и не добавлены вторым комплектом.

---

## 7. Грабли этапа

| Симптом | Причина | Лечение |
|---|---|---|
| `duplicate key value violates unique constraint "approvals_document_id_version_role_unique"` | повторная отправка вставляет согласования вместо сброса | `createPending` ищет существующую строку и обновляет её |
| После отклонения все согласования остались `approved`, кроме одной | агрегат считает по всем версиям | `getDecisions(documentId, currentVersion)` |
| Документ становится `approved` после одной согласования | проверка «все согласования» сравнивает с 1 | `decisions.length === ROLES.length && every(approved)` |
| Отклонение без комментария проходит | проверка стоит после вставки | проверять `comment` до транзакции |
| Аудит есть, а статус откатился (или наоборот) | часть запросов без `{ transaction: t }` | проверить все вызовы в ветке |
| `500` вместо `409` на отсутствующее согласование | брошено `new Error` | `new AppError('APPROVAL_NOT_FOUND', …, 409)` |
| Два согласующих одновременно получают противоречивый статус | нет блокировки строки | `lockById` (`SELECT … FOR UPDATE`) первым запросом транзакции |

---

## 8. Что дальше

API готов целиком: [04-web-list.md](04-web-list.md) — SvelteKit, Tailwind, типы из OpenAPI и экран
списка.
