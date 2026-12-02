import 'dotenv/config';
import { buildApp } from './app.ts';

const port = Number(process.env.API_PORT);
if (!process.env.API_PORT || Number.isNaN(port)) {
	throw new Error('Не задана переменная окружения API_PORT');
}

const app = await buildApp();
await app.listen({ port, host: '0.0.0.0' });
