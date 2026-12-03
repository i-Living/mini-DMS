import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	server: {
		fs: {
			// Модель BPMN лежит в docs/, выше корня web/: dev-серверу нужно явное разрешение.
			allow: ['..']
		}
	}
});
