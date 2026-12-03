import Fastify, { type FastifyError } from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { AppError } from './platform/errors.ts';
import { registerDocumentRoutes } from './modules/documents/routes.ts';

export async function buildApp() {
	const app = Fastify({ logger: true, trustProxy: true });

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

	app.setErrorHandler((error: FastifyError, _request, reply) => {
		if (error instanceof AppError) {
			return reply.status(error.statusCode).send({ code: error.code, message: error.message });
		}
		// Схемная валидация и ошибки разбора тела (битый JSON) — это 4xx от Fastify.
		const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
		if (status >= 400 && status < 500) {
			// Детали — в лог, пользователю один понятный текст.
			app.log.info({ validation: error.message }, 'ошибка запроса');
			if (status === 413) {
				return reply
					.status(413)
					.send({ code: 'PAYLOAD_TOO_LARGE', message: 'Тело запроса слишком большое' });
			}
			if (status === 415) {
				return reply
					.status(415)
					.send({ code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Неподдерживаемый тип тела запроса' });
			}
			if (status === 429) {
				return reply
					.status(429)
					.send({ code: 'RATE_LIMITED', message: 'Слишком много запросов' });
			}
			return reply.status(400).send({ code: 'VALIDATION_ERROR', message: 'Некорректные данные запроса' });
		}
		// Внутренние детали (хост БД, SQL, пути) — только в лог, наружу стабильный текст.
		app.log.error({ err: error }, 'внутренняя ошибка сервера');
		return reply.status(500).send({ code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' });
	});

	// Без этого Fastify отвечает 404 в своём формате, без поля code.
	app.setNotFoundHandler((_request, reply) => {
		return reply.status(404).send({ code: 'NOT_FOUND', message: 'Маршрут не найден' });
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

	await registerDocumentRoutes(app);

	await app.ready();
	return app;
}
