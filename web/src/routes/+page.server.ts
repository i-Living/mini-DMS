import { fail, redirect } from '@sveltejs/kit';
import { ApiError, createDocument, listDocuments } from '$lib/api';
import type { DocumentStatus } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

const STATUSES: DocumentStatus[] = ['draft', 'on_approval', 'approved', 'rejected', 'signed'];

function parseStatus(value: string | null): DocumentStatus | undefined {
	return STATUSES.find((status) => status === value);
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
			if (error instanceof ApiError) return fail(error.status, { error: error.message, title });
			throw error;
		}
	}
};
