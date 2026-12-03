import type { Transaction } from 'sequelize';
import { insert, listByDocument } from './repository.ts';
import type { AuditRecord } from './repository.ts';

export async function record(entry: AuditRecord, tx: Transaction): Promise<void> {
	await insert(entry, tx);
}

export async function list(documentId: string) {
	return listByDocument(documentId);
}
