import { fail, redirect } from '@sveltejs/kit';
import { createDocument, isApiError, listDocuments } from '$lib/api';
import { DOCUMENT_STATUSES } from '$lib/statuses';
import type { DocumentStatus } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

function parseStatus(value: string | null): DocumentStatus | undefined {
	return DOCUMENT_STATUSES.find((status) => status === value);
}

export const load: PageServerLoad = async ({ url }) => {
	const status = parseStatus(url.searchParams.get('status'));
	return { documents: await listDocuments(status), status: status ?? null };
};

export const actions: Actions = {
	create: async ({ request }) => {
		const data = await request.formData();
		const title = String(data.get('title') ?? '').trim();
		if (title.length < 3) return fail(400, { error: 'Название короче 3 символов', title });
		try {
			const created = await createDocument(title);
			redirect(303, `/documents/${created.id}`);
		} catch (error) {
			if (isApiError(error)) return fail(error.status, { error: error.message, title });
			throw error;
		}
	}
};
