import type { Transaction } from 'sequelize';
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';
import * as service from './service.ts';

export const ROLES: readonly ApprovalRole[] = ['lawyer', 'economist'];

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
