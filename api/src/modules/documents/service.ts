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

export async function list(status?: Document['status']): Promise<DocumentView[]> {
	const docs = await repo.listDocuments(status);
	return docs.map((doc) => ({
		id: doc.id,
		regNumber: doc.regNumber,
		title: doc.title,
		status: doc.status,
		currentVersion: doc.currentVersion,
		waitingFor: [] // заполним в главе 03, когда появятся визы
	}));
}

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
