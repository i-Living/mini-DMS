import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError } from '../../platform/errors.ts';
import * as documents from './public.ts';
import { documentSchemas } from './schemas.ts';
import type { ApprovalDecision, ApprovalRole } from '../../models/approval.ts';

const MAX_ACTOR_LENGTH = 64;
const FORBIDDEN_ACTOR_CHARS = /[\u0000-\u001f\u007f]/;

function actorOf(request: FastifyRequest): string {
	const header = request.headers['x-actor'];
	if (typeof header !== 'string' || header.trim() === '') return 'user:demo';
	const actor = header.trim();
	if (actor.length > MAX_ACTOR_LENGTH || FORBIDDEN_ACTOR_CHARS.test(actor)) {
		throw new AppError(
			'INVALID_ACTOR',
			'Заголовок x-actor: не длиннее 64 символов и без управляющих символов',
			400
		);
	}
	return actor;
}

export async function registerDocumentRoutes(app: FastifyInstance): Promise<void> {
	app.get(
		'/api/documents',
		{
			schema: {
				tags: ['documents'],
				querystring: {
					type: 'object',
					properties: {
						status: {
							type: 'string',
							enum: ['draft', 'on_approval', 'approved', 'rejected', 'signed']
						}
					}
				},
				response: { 200: { type: 'array', items: documentSchemas.documentSummary } }
			}
		},
		async (request) => {
			const query = request.query as {
				status?: 'draft' | 'on_approval' | 'approved' | 'rejected' | 'signed';
			};
			return documents.list(query.status);
		}
	);

	app.post(
		'/api/documents',
		{
			schema: {
				tags: ['documents'],
				headers: {
					type: 'object',
					properties: {
						'idempotency-key': { type: 'string', minLength: 1, maxLength: 128 }
					}
				},
				body: documentSchemas.createDocumentBody,
				response: {
					201: {
						type: 'object',
						required: ['id', 'regNumber', 'status'],
						headers: { 'idempotent-replayed': { type: 'string' } },
						properties: {
							id: { type: 'string' },
							regNumber: { type: 'string' },
							status: { type: 'string' }
						}
					},
					400: documentSchemas.errorResponse
				}
			}
		},
		async (request, reply) => {
			const key = request.headers['idempotency-key'];
			const { document: created, replayed } = await documents.create(
				request.body as { title: string },
				actorOf(request),
				typeof key === 'string' ? key : undefined
			);
			if (replayed) reply.header('idempotent-replayed', 'true');
			return reply.status(201).send(created);
		}
	);

	app.get(
		'/api/documents/:id',
		{
			schema: {
				tags: ['documents'],
				params: documentSchemas.documentIdParams,
				response: { 200: documentSchemas.documentCard }
			}
		},
		async (request) => {
			const { id } = request.params as { id: string };
			return documents.getById(id);
		}
	);

	app.post(
		'/api/documents/:id/versions',
		{
			schema: {
				tags: ['documents'],
				params: documentSchemas.documentIdParams,
				body: documentSchemas.addVersionBody,
				response: { 200: documentSchemas.versionResponse }
			}
		},
		async (request) => {
			const { id } = request.params as { id: string };
			const { body } = request.body as { body: string };
			return documents.addVersion(id, body, actorOf(request));
		}
	);

	app.post(
		'/api/documents/:id/submit',
		{
			schema: {
				tags: ['documents'],
				params: documentSchemas.documentIdParams,
				response: { 200: documentSchemas.statusResponse }
			}
		},
		async (request) => {
			const { id } = request.params as { id: string };
			return documents.submit(id, actorOf(request));
		}
	);

	app.post(
		'/api/documents/:id/approvals/:role/decision',
		{
			schema: {
				tags: ['documents'],
				params: {
					type: 'object',
					required: ['id', 'role'],
					properties: {
						id: { type: 'string', format: 'uuid' },
						role: { type: 'string', enum: ['lawyer', 'economist'] }
					}
				},
				body: documentSchemas.decisionBody,
				response: { 200: documentSchemas.decisionResponse }
			}
		},
		async (request) => {
			const { id, role } = request.params as { id: string; role: ApprovalRole };
			const { decision, comment } = request.body as { decision: ApprovalDecision; comment?: string };
			return documents.decide(id, role, decision, comment ?? null, actorOf(request));
		}
	);

	app.post(
		'/api/documents/:id/sign',
		{
			schema: {
				tags: ['documents'],
				params: documentSchemas.documentIdParams,
				response: { 200: documentSchemas.statusResponse }
			}
		},
		async (request) => {
			const { id } = request.params as { id: string };
			return documents.sign(id, actorOf(request));
		}
	);
}
