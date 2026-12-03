import type { FastifyInstance, FastifyRequest } from 'fastify';
import * as documents from './public.ts';
import { documentSchemas } from './schemas.ts';

function actorOf(request: FastifyRequest): string {
	const header = request.headers['x-actor'];
	return typeof header === 'string' && header.length > 0 ? header : 'user:demo';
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
				body: documentSchemas.createDocumentBody,
				response: {
					201: {
						type: 'object',
						required: ['id', 'regNumber', 'status'],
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
			const created = await documents.create(request.body as { title: string }, actorOf(request));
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
}
