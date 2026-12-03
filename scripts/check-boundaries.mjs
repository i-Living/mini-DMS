/**
 * Проверяет, что модули не импортируют внутренности друг друга.
 * Разрешено: modules/<чужой>/public.ts. Запрещено: всё остальное в чужом модуле.
 *
 * Учитывает относительные пути (`../approvals/service`), побочные `import '…'`,
 * динамические `import('…')` и не считает импортом текст в комментариях.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../api/src/modules', import.meta.url));

function walk(dir) {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) return walk(path);
		return path.endsWith('.ts') ? [path] : [];
	});
}

/** Комментарий с примером импорта — не импорт: вырезаем до поиска. */
function stripComments(source) {
	return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const IMPORT_PATTERNS = [
	/from\s+['"]([^'"]+)['"]/g, // import { x } from '…'
	/^\s*import\s+['"]([^'"]+)['"]/gm, // import '…'
	/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g // import('…')
];

const problems = new Set();
for (const file of walk(ROOT)) {
	// Владелец — каталог модуля, а не имя файла: routes.ts тоже принадлежит documents.
	const owner = relative(ROOT, file).split(sep)[0];
	const source = stripComments(readFileSync(file, 'utf8'));
	for (const pattern of IMPORT_PATTERNS) {
		for (const match of source.matchAll(pattern)) {
			const specifier = match[1];
			const resolved = specifier.startsWith('.') ? resolve(dirname(file), specifier) : specifier;
			const parts = resolved.split(/[\\/]/);
			const at = parts.lastIndexOf('modules');
			if (at === -1 || at + 2 >= parts.length) continue;
			const targetModule = parts[at + 1];
			const targetFile = basename(parts[at + 2]);
			if (targetModule === owner) continue;
			if (targetFile === 'public' || targetFile === 'public.ts') continue;
			problems.add(`${relative(process.cwd(), file)}: импорт ${specifier}`);
		}
	}
}

if (problems.size > 0) {
	console.error('Нарушены границы модулей:');
	for (const problem of problems) console.error(`  ${problem}`);
	process.exit(1);
}
console.log('Границы модулей соблюдены');
