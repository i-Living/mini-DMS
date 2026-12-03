import { fileURLToPath } from 'node:url';
import importPlugin from 'eslint-plugin-import';
import tseslint from 'typescript-eslint';

/**
 * Границы модулей: наружу модуль отдаёт только `public.ts`.
 *
 * `import/no-restricted-paths` знает, из какого файла идёт импорт и во что он разрешился, —
 * поэтому зона описывается парой каталогов, а не списком путей в каждом файле, как пришлось бы
 * делать с `no-restricted-imports`. Из `target` нельзя импортировать ничего из `from`, кроме
 * перечисленного в `except` (пути в `except` считаются от `from`).
 *
 * Пути абсолютные: плагин резолвит относительные зоны от `process.cwd()`, поэтому запуск линтера
 * из `api/` молча пропускал бы нарушения. `import.meta.url` привязывает зоны к файлу конфига.
 *
 * Новый модуль — новая пара зон в обе стороны; это осознанная цена явного списка.
 */
const absolutePath = (path) => fileURLToPath(new URL(path, import.meta.url));

/** Направление «из модуля target нельзя импортировать модуль from, кроме `public.ts`». */
const zone = (target, from) => ({
	target: absolutePath(`api/src/modules/${target}`),
	from: absolutePath(`api/src/modules/${from}`),
	except: ['./public.ts']
});

const zones = [
	zone('documents', 'approvals'),
	zone('documents', 'audit'),
	zone('approvals', 'documents'),
	zone('approvals', 'audit'),
	zone('audit', 'documents'),
	zone('audit', 'approvals')
];

export default [
	{
		// Сгенерированное, сборка и зависимости: их линтер не проверяет.
		ignores: [
			'**/dist/**',
			'**/.svelte-kit/**',
			'**/build/**',
			'**/node_modules/**',
			'web/src/lib/schema.d.ts'
		]
	},
	...tseslint.configs.recommended,
	{
		// Границы модулей существуют только в api; в web резолвер не нужен.
		files: ['api/src/**/*.ts'],
		plugins: { import: importPlugin },
		settings: {
			// В проекте `nodenext` и относительные импорты с явным `.ts`. Явный путь node-резолвер
			// находит сам, но без тип-резолвера импорт без расширения не разрешается, и правило
			// молча пропускает нарушение. Путь к tsconfig — абсолютный по той же причине, что и зоны.
			'import/resolver': {
				typescript: {
					project: absolutePath('api/tsconfig.json')
				}
			}
		},
		rules: {
			'import/no-restricted-paths': ['error', { zones }]
		}
	}
];
