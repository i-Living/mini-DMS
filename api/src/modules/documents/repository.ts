import { Op, QueryTypes } from 'sequelize';
import type { Transaction } from 'sequelize';
import { Document, DocumentVersion, IdempotencyKey } from '../../models/index.ts';
import type { IdempotencyResponse } from '../../models/idempotencyKey.ts';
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

export async function findIdempotencyKey(key: string): Promise<IdempotencyKey | null> {
	return IdempotencyKey.findByPk(key);
}

export async function saveIdempotencyKey(
	input: { key: string; bodyHash: string; response: IdempotencyResponse },
	tx: Transaction
): Promise<void> {
	await IdempotencyKey.create({ ...input }, { transaction: tx });
}

/** Ретеншен: у таблицы нет TTL, ключи старше суток убираются при каждой записи нового. */
export async function deleteExpiredIdempotencyKeys(tx: Transaction): Promise<void> {
	const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
	await IdempotencyKey.destroy({ where: { createdAt: { [Op.lt]: cutoff } }, transaction: tx });
}
