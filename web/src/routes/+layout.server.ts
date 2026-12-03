import { env } from '$env/dynamic/public';
import { isApiError, listDocuments } from '$lib/api';
import { DOCUMENT_STATUSES } from '$lib/statuses';
import type { DocumentStatus, DocumentSummary } from '$lib/types';
import type { LayoutServerLoad } from './$types';

/**
 * Реестр нужен всему каркасу: счётчики в рейле и строка состояния есть на каждом экране.
 * Ошибку API здесь не бросаем — страница покажет её сама, а каркас останется на месте.
 */
export const load: LayoutServerLoad = async () => {
	let documents: DocumentSummary[] = [];
	let railError: string | null = null;

	try {
		documents = await listDocuments();
	} catch (error) {
		if (!isApiError(error)) throw error;
		railError = error.message;
	}

	const byStatus = Object.fromEntries(DOCUMENT_STATUSES.map((status) => [status, 0])) as Record<
		DocumentStatus,
		number
	>;
	for (const doc of documents) byStatus[doc.status] += 1;

	return {
		documents,
		counts: {
			all: documents.length,
			waiting: documents.filter((doc) => doc.waitingFor.length > 0).length,
			byStatus
		},
		railError,
		apiUrl: env.PUBLIC_API_URL ?? ''
	};
};
