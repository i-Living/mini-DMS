import { fail, redirect } from '@sveltejs/kit';
import { createDocument, isApiError } from '$lib/api';
import { DOCUMENT_STATUSES } from '$lib/statuses';
import type { DocumentStatus, CreatedDocument } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

function parseStatus(value: string | null): DocumentStatus | undefined {
	return DOCUMENT_STATUSES.find((status) => status === value);
}

export const load: PageServerLoad = async ({ url, parent }) => {
	// Реестр уже загружен каркасом: здесь только фильтр и его счётчики.
	const { documents, counts, railError } = await parent();
	const status = parseStatus(url.searchParams.get('status')) ?? null;

	return {
		documents: status ? documents.filter((doc) => doc.status === status) : documents,
		counts,
		waiting: counts.waiting,
		status,
		// Ошибка API приходит из каркаса: рейл без счётчиков и текст над таблицей.
		loadError: railError
	};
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
