/**
 * Проверяет, что модули не импортируют внутренности друг друга.
 * Разрешено: modules/<чужой>/public.ts. Запрещено: service|repository|schemas|models.
 * Понимает и относительные пути (`../approvals/service`), и алиасы с `modules/...`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../api/src/modules', import.meta.url));
const OWNER = /modules\/([a-z-]+)\/(public|service|repository|schemas|models)(?:\.ts)?$/;

function walk(dir) {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		return statSync(path).isDirectory() ? walk(path) : [path];
	});
}

const problems = [];
for (const file of walk(ROOT)) {
	const ownerMatch = file.match(OWNER);
	if (!ownerMatch) continue;
	const owner = ownerMatch[1];
	const source = readFileSync(file, 'utf8');
	// Два вида импорта: `import { x } from '…'` и побочный `import '…'` — второй без `from`,
	// и на нём проверка «в лоб» пропускала бы нарушение.
	const specifiers = [
		...source.matchAll(/from\s+['"]([^'"]+)['"]/g),
		...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)
	].map((match) => match[1]);

	for (const specifier of specifiers) {
		// Относительный импорт разрешаем от самого файла: иначе `../approvals/service` проходит
		// проверку только потому, что в строке нет слова `modules/`.
		const resolved = specifier.startsWith('.')
			? resolve(dirname(file), specifier)
			: specifier.replace(/\.ts$/, '');
		const target = resolved.match(OWNER);
		if (!target) continue;
		const [, targetModule, targetFile] = target;
		if (targetModule !== owner && targetFile !== 'public') {
			problems.push(`${relative(process.cwd(), file)}: импорт ${specifier}`);
		}
	}
}

if (problems.length > 0) {
	console.error('Нарушены границы модулей:');
	for (const problem of problems) console.error(`  ${problem}`);
	process.exit(1);
}
console.log('Границы модулей соблюдены');
