import type { ApprovalDecision, ApprovalRole, DocumentStatus } from './types';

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

export const APPROVAL_ROLES: ApprovalRole[] = ['lawyer', 'economist'];

export const ROLE_TITLES: Record<ApprovalRole, string> = {
	lawyer: 'юрист',
	economist: 'экономист'
};

export const DECISION_TITLES: Record<ApprovalDecision, string> = {
	pending: 'ожидает',
	approved: 'согласовано',
	rejected: 'отклонено'
};
