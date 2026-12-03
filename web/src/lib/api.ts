import { env } from '$env/dynamic/public';
import type {
	ApprovalDecision,
	ApprovalRole,
	CreatedDocument,
	DocumentCard,
	DocumentStatus,
	DocumentSummary,
	StatusResult,
	VersionResult
} from './types';

export type ApiError = Error & { readonly status: number; readonly code: string };

/** Заглушка авторизации: API берёт актора из x-actor, интерфейс показывает его же. */
export const ACTOR = 'user:demo';

/** Ошибка API — обычный Error с полями ответа: классы в своём коде не используем. */
function apiError(status: number, code: string, message: string): ApiError {
	const error = Object.assign(new Error(message), { status, code });
	error.name = 'ApiError';
	return error;
}

export function isApiError(error: unknown): error is ApiError {
	return error instanceof Error && error.name === 'ApiError';
}

function baseUrl(): string {
	const url = env.PUBLIC_API_URL;
	if (!url) throw new Error('Не задана переменная окружения PUBLIC_API_URL');
	return url;
}

async function request<T>(path: string, init?: RequestInit & { actor?: string }): Promise<T> {
	const headers = new Headers(init?.headers);
	headers.set('accept', 'application/json');
	if (init?.body) headers.set('content-type', 'application/json');
	if (init?.actor) headers.set('x-actor', init.actor);

	const url = new URL(path, baseUrl());

	let response: Response;
	try {
		response = await fetch(url, { ...init, headers });
	} catch {
		// fetch отклоняется, только когда ответа не было: сеть или недоступный сервер.
		throw apiError(503, 'NETWORK', 'Не удалось связаться с API');
	}

	if (!response.ok) {
		const payload = (await response.json().catch(() => null)) as
			| { code?: string; message?: string }
			| null;
		throw apiError(response.status, payload?.code ?? 'UNKNOWN', payload?.message ?? 'Ошибка API');
	}
	return (await response.json()) as T;
}

export function listDocuments(status?: DocumentStatus): Promise<DocumentSummary[]> {
	const query = status ? `?status=${status}` : '';
	return request<DocumentSummary[]>(`/api/documents${query}`);
}

export function getDocument(id: string): Promise<DocumentCard> {
	return request<DocumentCard>(`/api/documents/${id}`);
}

export function createDocument(title: string): Promise<CreatedDocument> {
	return request<CreatedDocument>('/api/documents', {
		method: 'POST',
		body: JSON.stringify({ title }),
		actor: ACTOR
	});
}

export function addVersion(id: string, body: string): Promise<VersionResult> {
	return request(`/api/documents/${id}/versions`, {
		method: 'POST',
		body: JSON.stringify({ body }),
		actor: ACTOR
	});
}

export function submitDocument(id: string): Promise<StatusResult> {
	return request(`/api/documents/${id}/submit`, { method: 'POST', actor: ACTOR });
}

export function decide(
	id: string,
	role: ApprovalRole,
	decision: 'approved' | 'rejected',
	comment: string | null
): Promise<StatusResult> {
	return request(`/api/documents/${id}/approvals/${role}/decision`, {
		method: 'POST',
		body: JSON.stringify({ decision, comment }),
		actor: `user:${role}`
	});
}

export function signDocument(id: string): Promise<StatusResult> {
	return request(`/api/documents/${id}/sign`, { method: 'POST', actor: ACTOR });
}
