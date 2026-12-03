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
