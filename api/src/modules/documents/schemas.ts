const approvalRow = {
	type: 'object',
	required: ['role', 'decision', 'comment', 'decidedAt'],
	properties: {
		role: { type: 'string', enum: ['lawyer', 'economist'] },
		decision: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
		comment: { type: ['string', 'null'] },
		decidedAt: { type: ['string', 'null'] }
	}
} as const;

export const documentSchemas = {
	documentIdParams: {
		type: 'object',
		required: ['id'],
		properties: { id: { type: 'string', format: 'uuid' } }
	},
	documentSummary: {
		type: 'object',
		required: ['id', 'regNumber', 'title', 'status', 'currentVersion', 'waitingFor'],
		properties: {
			id: { type: 'string' },
			regNumber: { type: 'string' },
			title: { type: 'string' },
			status: { type: 'string', enum: ['draft', 'on_approval', 'approved', 'rejected', 'signed'] },
			currentVersion: { type: 'integer' },
			waitingFor: { type: 'array', items: { type: 'string', enum: ['lawyer', 'economist'] } }
		}
	},
	createDocumentBody: {
		type: 'object',
		required: ['title'],
		additionalProperties: false,
		properties: { title: { type: 'string', minLength: 3, maxLength: 200 } }
	},
	addVersionBody: {
		type: 'object',
		required: ['body'],
		additionalProperties: false,
		properties: { body: { type: 'string', minLength: 1, maxLength: 100_000 } }
	},
	decisionBody: {
		type: 'object',
		required: ['decision'],
		additionalProperties: false,
		properties: {
			decision: { type: 'string', enum: ['approved', 'rejected'] },
			comment: { type: 'string', maxLength: 2000 }
		}
	},
	decisionResponse: {
		type: 'object',
		required: ['status', 'approvals'],
		properties: {
			status: { type: 'string' },
			approvals: { type: 'array', items: approvalRow }
		}
	},
	documentCard: {
		type: 'object',
		required: ['id', 'regNumber', 'title', 'status', 'currentVersion', 'versions', 'approvals', 'audit'],
		properties: {
			id: { type: 'string' },
			regNumber: { type: 'string' },
			title: { type: 'string' },
			status: { type: 'string', enum: ['draft', 'on_approval', 'approved', 'rejected', 'signed'] },
			currentVersion: { type: 'integer' },
			versions: {
				type: 'array',
				items: {
					type: 'object',
					required: ['version', 'body', 'createdAt'],
					properties: {
						version: { type: 'integer' },
						body: { type: 'string' },
						createdAt: { type: 'string' }
					}
				}
			},
			approvals: { type: 'array', items: approvalRow },
			audit: {
				type: 'array',
				items: {
					type: 'object',
					required: ['id', 'actor', 'action', 'payload', 'createdAt'],
					properties: {
						id: { type: 'integer' },
						actor: { type: 'string' },
						action: { type: 'string' },
						payload: { type: 'object', additionalProperties: true },
						createdAt: { type: 'string' }
					}
				}
			}
		}
	},
	statusResponse: {
		type: 'object',
		required: ['status'],
		properties: { status: { type: 'string' } }
	},
	versionResponse: {
		type: 'object',
		required: ['version'],
		properties: { version: { type: 'integer' } }
	},
	errorResponse: {
		type: 'object',
		required: ['code', 'message'],
		properties: { code: { type: 'string' }, message: { type: 'string' } }
	}
} as const;
