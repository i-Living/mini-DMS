import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	server: {
		fs: {
			// Модель BPMN лежит в docs/, выше корня web/: открываем dev-серверу только эту папку.
			allow: [fileURLToPath(new URL('../docs', import.meta.url))]
		}
	}
});
