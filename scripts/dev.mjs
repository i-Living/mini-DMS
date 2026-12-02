import { spawn } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const workspaces = ['api', 'web'];

const children = workspaces.map((workspace) =>
	spawn(npm, ['run', 'dev', '--workspace', workspace], { stdio: 'inherit' })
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
