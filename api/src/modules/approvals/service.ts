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
