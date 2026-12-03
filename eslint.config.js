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
 * Новый модуль — новая пара зон в обе стороны; это осознанная цена явного списка.
 */
const zones = [
	{
		target: './api/src/modules/documents',
		from: './api/src/modules/approvals',
		except: ['./public.ts']
	},
	{
		target: './api/src/modules/documents',
		from: './api/src/modules/audit',
		except: ['./public.ts']
	},
	{
		target: './api/src/modules/approvals',
		from: './api/src/modules/documents',
		except: ['./public.ts']
	},
	{
		target: './api/src/modules/approvals',
		from: './api/src/modules/audit',
		except: ['./public.ts']
	},
	{
		target: './api/src/modules/audit',
		from: './api/src/modules/documents',
		except: ['./public.ts']
	},
	{
		target: './api/src/modules/audit',
		from: './api/src/modules/approvals',
		except: ['./public.ts']
	}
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
			// молча пропускает нарушение.
			'import/resolver': {
				typescript: {
					project: './api/tsconfig.json'
				}
			}
		},
		rules: {
			'import/no-restricted-paths': ['error', { zones }]
		}
	}
];
