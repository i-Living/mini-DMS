import { getDocument, isApiError } from '$lib/api';
import { STATUS_TO_BPMN } from '$lib/statuses';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const documentId = url.searchParams.get('documentId');
	if (!documentId) return { document: null, activeIds: [] as string[], loadError: null };

	try {
		const document = await getDocument(documentId);
		return {
			document: {
				id: document.id,
				regNumber: document.regNumber,
				title: document.title,
				status: document.status
			},
			activeIds: STATUS_TO_BPMN[document.status],
			loadError: null
		};
	} catch (err) {
		// Схема полезна и без документа: показываем её, а ошибку API — текстом над ней.
		if (isApiError(err)) {
			return { document: null, activeIds: [] as string[], loadError: err.message };
		}
		throw err;
	}
};
