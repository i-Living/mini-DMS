import { fail, redirect } from '@sveltejs/kit';
import { createDocument, isApiError, listDocuments } from '$lib/api';
import { DOCUMENT_STATUSES } from '$lib/statuses';
import type { DocumentStatus, CreatedDocument } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

function parseStatus(value: string | null): DocumentStatus | undefined {
	return DOCUMENT_STATUSES.find((status) => status === value);
}

export const load: PageServerLoad = async ({ url, parent }) => {
	const status = parseStatus(url.searchParams.get('status')) ?? null;
	// Счётчики рейла общие для всех экранов и приходят из каркаса.
	const { counts, countsError } = await parent();

	try {
		// Список грузим в загрузчике страницы, а не берём из каркаса: при смене фильтра
		// он перечитывается всегда, даже если предыдущая загрузка упала на недоступном API.
		const documents = await listDocuments(status ?? undefined);
		return { documents, counts, countsError, waiting: counts.waiting, status, loadError: null };
	} catch (error) {
		if (!isApiError(error)) throw error;
		return {
			documents: [],
			counts,
			countsError,
			waiting: counts.waiting,
			status,
			loadError: error.message
		};
	}
};

export const actions: Actions = {
	create: async ({ request }) => {
		const data = await request.formData();
		const title = String(data.get('title') ?? '').trim();
		if (title.length < 3) return fail(400, { error: 'Название короче 3 символов', title });

		let created: CreatedDocument;
		try {
			created = await createDocument(title);
		} catch (error) {
			if (isApiError(error)) return fail(error.status, { error: error.message, title });
			throw error;
		}

		redirect(303, `/documents/${created.id}`);
	}
};
