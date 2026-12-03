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

/** Буква в квадратном аватаре: «Ю» и «Э» из макета. */
export const ROLE_INITIALS: Record<ApprovalRole, string> = {
	lawyer: 'Ю',
	economist: 'Э'
};

export const DECISION_TITLES: Record<ApprovalDecision, string> = {
	pending: 'ожидает',
	approved: 'согласовано',
	rejected: 'отклонено'
};

/** Цвет чипа решения: тон берём из тех же статусных токенов, что и у документа. */
export const DECISION_TONES: Record<ApprovalDecision, DocumentStatus> = {
	pending: 'on_approval',
	approved: 'approved',
	rejected: 'rejected'
};

/** Статус → id элементов BPMN, которые подсвечиваются на схеме. */
export const STATUS_TO_BPMN: Record<DocumentStatus, string[]> = {
	draft: ['task_draft'],
	on_approval: ['task_lawyer', 'task_economist'],
	approved: ['task_sign'],
	rejected: ['end_rejected'],
	signed: ['end_signed']
};

function payloadRole(payload: Record<string, unknown>): ApprovalRole | null {
	const role = payload.role;
	return role === 'lawyer' || role === 'economist' ? role : null;
}

/**
 * Человеческая строка для журнала. Код события (`document.created`) остаётся в данных
 * и в скрытом тексте строки: по нему ищут тесты и поддержка, в интерфейсе он шумит.
 */
export function auditTitle(entry: { action: string; payload: Record<string, unknown> }): string {
	const role = payloadRole(entry.payload);
	const comment = typeof entry.payload.comment === 'string' ? entry.payload.comment.trim() : '';

	switch (entry.action) {
		case 'document.created':
			return 'документ создан';
		case 'version.added': {
			const version = Number(entry.payload.version);
			return Number.isFinite(version) ? `добавлена версия ${version}` : 'добавлена версия';
		}
		case 'document.submitted':
			return 'отправлен на согласование';
		case 'approval.approved':
			return role ? `${ROLE_TITLES[role]} согласовал` : 'согласование получено';
		case 'approval.rejected':
			if (!role) return 'согласование отклонено';
			return comment ? `${ROLE_TITLES[role]} отклонил: ${comment}` : `${ROLE_TITLES[role]} отклонил`;
		case 'document.approved':
			return 'все согласования получены';
		case 'document.rejected':
			return 'документ отклонён';
		case 'document.signed':
			return 'документ подписан';
		default:
			return entry.action;
	}
}
