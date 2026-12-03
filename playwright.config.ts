import { existsSync, readFileSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/** Значение из файла окружения: конфиг запускается из корня, а env лежат в воркспейсах. */
function fromEnvFile(path: string, key: string): string | undefined {
	if (!existsSync(path)) return undefined;
	const line = readFileSync(path, 'utf8')
		.split('\n')
		.find((entry) => entry.trim().startsWith(`${key}=`));
	return line?.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
}

/**
 * Приоритет: PUBLIC_API_URL из окружения → web/.env → API_PORT из окружения → api/.env → 3000.
 * `API_PORT` в окружении важнее файла: `dotenv` не перетирает уже заданные переменные, значит
 * API слушает именно порт из окружения, и Playwright должен проверять его же.
 */
const API_URL =
	process.env.PUBLIC_API_URL ??
	fromEnvFile('web/.env', 'PUBLIC_API_URL') ??
	`http://localhost:${process.env.API_PORT ?? fromEnvFile('api/.env', 'API_PORT') ?? '3000'}`;

export default defineConfig({
	testDir: './api/test/e2e',
	fullyParallel: false,
	workers: 1,
	reporter: [['list']],
	use: {
		baseURL: 'http://localhost:5173',
		trace: 'retain-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: [
		{
			command: 'npm run dev --workspace api',
			url: `${API_URL}/health`,
			reuseExistingServer: true,
			timeout: 60_000
		},
		{
			command: 'npm run dev --workspace web',
			url: 'http://localhost:5173',
			reuseExistingServer: true,
			timeout: 60_000
		}
	]
});
