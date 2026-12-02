import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// На этапе 0 воркспейса web ещё нет — запускаем только те, что есть.
const workspaces = ['api', 'web'].filter((workspace) => existsSync(join(root, workspace, 'package.json')));
if (workspaces.length === 0) throw new Error('Не найдено ни одного воркспейса (api, web)');

// В Windows .cmd-файлы запускаются только через оболочку (Node 22+).
const isWindows = process.platform === 'win32';

const children = workspaces.map((workspace) =>
	spawn('npm', ['run', 'dev', '--workspace', workspace], { stdio: 'inherit', shell: isWindows })
);

let stopping = false;
function stop(code) {
	if (stopping) return;
	stopping = true;
	for (const child of children) child.kill();
	process.exit(code);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
for (const child of children) {
	child.on('exit', (code) => stop(code ?? 0));
}
