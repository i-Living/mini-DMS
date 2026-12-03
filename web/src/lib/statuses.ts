import type { DocumentStatus } from './types';

export const DOCUMENT_STATUSES: DocumentStatus[] = [
	'draft',
	'on_approval',
	'approved',
	'rejected',
	'signed'
];

export const STATUS_TITLES: Record<DocumentStatus, string> = {
	draft: 'черновик',
	on_approval: 'на согласовании',
	approved: 'согласован',
	rejected: 'отклонён',
	signed: 'подписан'
};

export const ROLE_TITLES: Record<'lawyer' | 'economist', string> = {
	lawyer: 'юрист',
	economist: 'экономист'
};
