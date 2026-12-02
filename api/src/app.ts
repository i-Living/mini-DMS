import Fastify from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { AppError } from './platform/errors.ts';

export async function buildApp() {
	const app = Fastify({ logger: true });

	await app.register(cors, { origin: 'http://localhost:5173' });
	await app.register(swagger, {
		openapi: {
			openapi: '3.1.0',
			info: { title: 'Мини-СЭД API', version: '1.0.0' },
			servers: [{ url: 'http://localhost:3000' }],
			tags: [{ name: 'documents', description: 'Документы и согласование' }]
		}
	});
	await app.register(swaggerUi, { routePrefix: '/docs' });

	app.setErrorHandler((error, _request, reply) => {
		if (error instanceof AppError) {
			return reply.status(error.statusCode).send({ code: error.code, message: error.message });
		}
		if (error instanceof Error && 'validation' in error) {
			// Детали валидации — в лог, пользователю один понятный текст.
			app.log.info({ validation: error.message }, 'ошибка валидации запроса');
			return reply.status(400).send({ code: 'VALIDATION_ERROR', message: 'Некорректные данные запроса' });
		}
		const message = error instanceof Error ? error.message : 'Внутренняя ошибка сервера';
		return reply.status(500).send({ code: 'INTERNAL_ERROR', message });
	});

	app.get(
		'/health',
		{
			schema: {
				tags: ['system'],
				response: { 200: { type: 'object', properties: { ok: { type: 'boolean' } } } }
			}
		},
		async () => ({ ok: true })
	);

	await app.ready();
	return app;
}
