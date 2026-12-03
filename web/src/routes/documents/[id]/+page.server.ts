import { error, fail, redirect } from '@sveltejs/kit';
import {
	addVersion,
	decide,
	getDocument,
	isApiError,
	signDocument,
	submitDocument
} from '$lib/api';
import { APPROVAL_ROLES } from '$lib/statuses';
import type { ApprovalRole } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	try {
		return { document: await getDocument(params.id) };
	} catch (err) {
		// Ошибка API — это ответ сервиса, а не сбой веба: показываем её статус и текст.
		if (isApiError(err)) error(err.status, err.message);
		throw err;
	}
};

function toFail(err: unknown) {
	if (isApiError(err)) return fail(err.status, { error: err.message });
	throw err;
}

export const actions: Actions = {
	submit: async ({ params }) => {
		try {
			await submitDocument(params.id);
		} catch (err) {
			return toFail(err);
		}
		// 303 после успеха: иначе F5 повторит тот же POST.
		redirect(303, `/documents/${params.id}`);
	},
	decision: async ({ params, request }) => {
		const data = await request.formData();
		const role = String(data.get('role') ?? '') as ApprovalRole;
		const decision = String(data.get('decision') ?? '');
		const comment = String(data.get('comment') ?? '').trim();

		if (!APPROVAL_ROLES.includes(role) || (decision !== 'approved' && decision !== 'rejected')) {
			return fail(400, { error: 'Некорректные данные решения' });
		}

		try {
			await decide(params.id, role, decision, comment === '' ? null : comment);
		} catch (err) {
			return toFail(err);
		}
		redirect(303, `/documents/${params.id}`);
	},
	sign: async ({ params }) => {
		try {
			await signDocument(params.id);
		} catch (err) {
			return toFail(err);
		}
		redirect(303, `/documents/${params.id}`);
	},
	addVersion: async ({ params, request }) => {
		const data = await request.formData();
		const body = String(data.get('body') ?? '');

		if (body.trim() === '') return fail(400, { error: 'Текст версии не может быть пустым' });

		try {
			await addVersion(params.id, body);
		} catch (err) {
			return toFail(err);
		}
		redirect(303, `/documents/${params.id}`);
	}
};
