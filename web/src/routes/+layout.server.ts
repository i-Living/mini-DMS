import { env } from '$env/dynamic/public';
import { isApiError, listDocuments } from '$lib/api';
import { DOCUMENT_STATUSES } from '$lib/statuses';
import type { DocumentStatus, DocumentSummary } from '$lib/types';
import type { LayoutServerLoad } from './$types';

/**
 * Каркасу нужны только счётчики рейла: сами списки грузят загрузчики страниц.
 * Ошибку API здесь не бросаем — её покажет страница, а каркас останется на месте.
 */
export const load: LayoutServerLoad = async () => {
	let documents: DocumentSummary[] = [];
	let countsError: string | null = null;

	try {
		documents = await listDocuments();
	} catch (error) {
		if (!isApiError(error)) throw error;
		// Счётчики неизвестны; отличаем это от честного нуля в пустом реестре.
		countsError = error.message;
	}

	const byStatus = Object.fromEntries(DOCUMENT_STATUSES.map((status) => [status, 0])) as Record<
		DocumentStatus,
		number
	>;
	for (const doc of documents) byStatus[doc.status] += 1;

	return {
		counts: {
			all: documents.length,
			waiting: documents.filter((doc) => doc.waitingFor.length > 0).length,
			byStatus
		},
		countsError,
		apiUrl: env.PUBLIC_API_URL ?? ''
	};
};
