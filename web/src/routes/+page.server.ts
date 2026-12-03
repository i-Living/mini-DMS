import { fail, redirect } from '@sveltejs/kit';
import { createDocument, isApiError, listDocuments } from '$lib/api';
import { DOCUMENT_STATUSES } from '$lib/statuses';
import type { DocumentStatus, CreatedDocument } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

function parseStatus(value: string | null): DocumentStatus | undefined {
	return DOCUMENT_STATUSES.find((status) => status === value);
}

export const load: PageServerLoad = async ({ url }) => {
	const status = parseStatus(url.searchParams.get('status'));
	try {
		return { documents: await listDocuments(status), status: status ?? null, loadError: null };
	} catch (error) {
		// API недоступен: показываем форму и сообщение, а не страницу с трассировкой.
		const message = isApiError(error) ? error.message : 'Не удалось связаться с API';
		return { documents: [], status: status ?? null, loadError: message };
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
			// Сеть отвалилась до ответа API: документ мог сохраниться, поэтому не повторяем.
			return fail(503, { error: 'Не удалось связаться с API', title });
		}

		redirect(303, `/documents/${created.id}`);
	}
};
