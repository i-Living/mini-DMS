import { env } from '$env/dynamic/public';
import type { DocumentCard, DocumentStatus, DocumentSummary } from './types';

export class ApiError extends Error {
	constructor(
		public readonly status: number,
		public readonly code: string,
		message: string
	) {
		super(message);
	}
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

	const response = await fetch(new URL(path, baseUrl()), { ...init, headers });
	if (!response.ok) {
		const payload = (await response.json().catch(() => null)) as
			| { code?: string; message?: string }
			| null;
		throw new ApiError(response.status, payload?.code ?? 'UNKNOWN', payload?.message ?? 'Ошибка API');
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

export function createDocument(title: string): Promise<{ id: string; regNumber: string; status: string }> {
	return request('/api/documents', {
		method: 'POST',
		body: JSON.stringify({ title }),
		actor: 'user:demo'
	});
}
