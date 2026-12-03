import { createHash } from 'node:crypto';
import { UniqueConstraintError } from 'sequelize';
import { sequelize } from '../../platform/sequelize.ts';
import { AppError } from '../../platform/errors.ts';
import * as repo from './repository.ts';
import * as audit from '../audit/public.ts';
import * as approvalsModule from '../approvals/public.ts';
import type { Document } from '../../models/document.ts';
import type { IdempotencyKey } from '../../models/index.ts';
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';

export type DocumentView = {
	id: string;
	regNumber: string;
	title: string;
	status: Document['status'];
	currentVersion: number;
	waitingFor: ApprovalRole[];
};

export type CreatedDocument = { id: string; regNumber: string; status: string };
export type CreateResult = { document: CreatedDocument; replayed: boolean };

function cannot(code: string, message: string, statusCode = 409): never {
	throw new AppError(code, message, statusCode);
}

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
		// Согласование ждёт решения только пока документ в статусе on_approval: у отклонённого
		// второе согласование остаётся pending, но ждать уже нечего.
		const waitingFor =
			doc.status === 'on_approval'
				? (byDoc.get(doc.id) ?? [])
						.filter((entry) => entry.version === doc.currentVersion)
						.flatMap((entry) => entry.roles)
						// Порядок строк из БД не контракт: в интерфейсе ждём «юрист, экономист».
						.sort(
							(a, b) =>
								approvalsModule.ROLES.indexOf(a) - approvalsModule.ROLES.indexOf(b)
						)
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

export async function getById(id: string) {
	const doc = await repo.loadCard(id);
	if (!doc) cannot('NOT_FOUND', 'Документ не найден', 404);
	const auditTrail = await audit.list(id);
	const approvals = await approvalsModule.getDecisions(doc.id, doc.currentVersion);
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
		approvals,
		audit: auditTrail.map((entry) => ({
			id: entry.id,
			actor: entry.actor,
			action: entry.action,
			payload: entry.payload,
			createdAt: entry.createdAt
		}))
	};
}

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
