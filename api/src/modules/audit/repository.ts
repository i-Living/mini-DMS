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
