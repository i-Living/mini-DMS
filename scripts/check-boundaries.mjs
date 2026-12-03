/**
 * Проверяет, что модули не импортируют внутренности друг друга.
 * Разрешено: ровно modules/<чужой>/public.ts. Запрещено: всё остальное в чужом модуле.
 *
 * Импорты ищутся разбором TypeScript, а не регулярками: тогда комментарии и строки не могут
 * ни спрятать настоящий импорт, ни выдать себя за него.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = fileURLToPath(new URL('../api/src/modules', import.meta.url));

function walk(dir) {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) return walk(path);
		return path.endsWith('.ts') ? [path] : [];
	});
}

/** `import … from '…'`, побочный `import '…'`, реэкспорт и динамический `import('…')`. */
function collectSpecifiers(file, source) {
	const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
	const specifiers = [];
	const visit = (node) => {
		if (
			(ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
			node.moduleSpecifier &&
			ts.isStringLiteral(node.moduleSpecifier)
		) {
			specifiers.push(node.moduleSpecifier.text);
		} else if (
			ts.isCallExpression(node) &&
			node.expression.kind === ts.SyntaxKind.ImportKeyword &&
			node.arguments[0] &&
			ts.isStringLiteral(node.arguments[0])
		) {
			specifiers.push(node.arguments[0].text);
		}
		ts.forEachChild(node, visit);
	};
	visit(parsed);
	return specifiers;
}

const problems = new Set();
for (const file of walk(ROOT)) {
	// Владелец — каталог модуля, а не имя файла: routes.ts тоже принадлежит documents.
	const owner = relative(ROOT, file).split(sep)[0];
	for (const specifier of collectSpecifiers(file, readFileSync(file, 'utf8'))) {
		const resolved = specifier.startsWith('.') ? resolve(dirname(file), specifier) : specifier;
		const parts = resolved.split(/[\\/]/);
		const at = parts.lastIndexOf('modules');
		if (at === -1) continue;
		const targetModule = parts[at + 1];
		if (!targetModule || targetModule === owner) continue;
		// Наружу отдаётся ровно `public.ts`: `public/internal.ts` — тоже внутренность.
		const rest = parts.slice(at + 2).filter(Boolean);
		const isPublic = rest.length === 1 && basename(rest[0]) === 'public.ts';
		if (!isPublic) problems.add(`${relative(process.cwd(), file)}: импорт ${specifier}`);
	}
}

if (problems.size > 0) {
	console.error('Нарушены границы модулей:');
	for (const problem of problems) console.error(`  ${problem}`);
	process.exit(1);
}
console.log('Границы модулей соблюдены');
