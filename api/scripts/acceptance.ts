/**
 * Приёмочные испытания через API. Пишет отчёт в docs/acceptance-protocol.md.
 * Запуск: npm run acceptance (нужны поднятые API и БД)
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.env.ACCEPTANCE_API_URL ?? 'http://localhost:3000';
/** Путь считается от файла скрипта: api/scripts → ../../docs */
const OUT = process.env.ACCEPTANCE_OUT ?? fileURLToPath(new URL('../../docs/acceptance-protocol.md', import.meta.url));

type Step = { action: string; expectation: string; actual: string };
type Scenario = { id: number; title: string; steps: Step[]; passed: boolean; error?: string };

async function call<T>(path: string, init?: { method?: string; body?: unknown; actor?: string }): Promise<{ status: number; body: T }> {
	const response = await fetch(new URL(path, API), {
		method: init?.method ?? 'GET',
		headers: {
			accept: 'application/json',
			...(init?.body ? { 'content-type': 'application/json' } : {}),
			'x-actor': init?.actor ?? 'user:demo'
		},
		body: init?.body ? JSON.stringify(init.body) : undefined
	});
	const text = await response.text();
	return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}

type Doc = { id: string; regNumber: string; status: string; currentVersion: number; versions: { version: number; body: string }[]; approvals: { role: string; decision: string; comment: string | null }[]; audit: { action: string }[] };

function assert(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(message);
}

async function scenario(id: number, title: string, run: (steps: Step[]) => Promise<void>): Promise<Scenario> {
	const steps: Step[] = [];
	try {
		await run(steps);
		return { id, title, steps, passed: true };
	} catch (error) {
		return { id, title, steps, passed: false, error: error instanceof Error ? error.message : String(error) };
	}
}

const results: Scenario[] = [];

results.push(await scenario(1, 'Создание документа', async (steps) => {
	const created = await call<{ id: string; regNumber: string; status: string }>('/api/documents', { method: 'POST', body: { title: 'Приказ о регламенте' } });
	steps.push({ action: 'POST /api/documents', expectation: '201, статус draft, номер СЭД-ГГГГ-NNNNNN', actual: `${created.status} ${created.body.regNumber} ${created.body.status}` });
	assert(created.status === 201, `ожидали 201, получили ${created.status}`);
	assert(/^СЭД-\d{4}-\d{6}$/.test(created.body.regNumber), 'номер не соответствует формату');
	assert(created.body.status === 'draft', 'статус не draft');
}));

const workDoc = await (async () => {
	const created = await call<{ id: string }>('/api/documents', { method: 'POST', body: { title: 'Документ для сценариев' } });
	return created.body.id;
})();

results.push(await scenario(2, 'Новая версия', async (steps) => {
	const added = await call<{ version: number }>(`/api/documents/${workDoc}/versions`, { method: 'POST', body: { body: 'текст версии 2' } });
	const card = await call<Doc>(`/api/documents/${workDoc}`);
	steps.push({ action: 'POST /api/documents/:id/versions', expectation: 'version = 2, currentVersion = 2, в ленте version.added', actual: `version=${added.body.version}, currentVersion=${card.body.currentVersion}` });
	assert(added.body.version === 2, 'версия не 2');
	assert(card.body.currentVersion === 2, 'currentVersion не 2');
	assert(card.body.audit.some((entry) => entry.action === 'version.added'), 'нет записи version.added');
}));

results.push(await scenario(3, 'Отправка на согласование', async (steps) => {
	const submitted = await call<{ status: string }>(`/api/documents/${workDoc}/submit`, { method: 'POST' });
	const card = await call<Doc>(`/api/documents/${workDoc}`);
	steps.push({ action: 'POST /api/documents/:id/submit', expectation: 'on_approval, два согласования pending', actual: `${submitted.body.status}, согласований: ${card.body.approvals.length}, pending: ${card.body.approvals.filter((a) => a.decision === 'pending').length}` });
	assert(submitted.body.status === 'on_approval', 'статус не on_approval');
	assert(card.body.approvals.length === 2 && card.body.approvals.every((a) => a.decision === 'pending'), 'согласования не созданы');
}));

results.push(await scenario(4, 'Одна согласование из двух', async (steps) => {
	await call(`/api/documents/${workDoc}/approvals/lawyer/decision`, { method: 'POST', body: { decision: 'approved' }, actor: 'user:lawyer' });
	const card = await call<Doc>(`/api/documents/${workDoc}`);
	const list = await call<{ id: string; waitingFor: string[] }[]>('/api/documents?status=on_approval');
	const row = list.body.find((item) => item.id === workDoc);
	steps.push({ action: 'POST .../approvals/lawyer/decision approved', expectation: 'статус on_approval, ждёт экономиста', actual: `${card.body.status}, waitingFor=${row?.waitingFor.join(',')}` });
	assert(card.body.status === 'on_approval', 'статус изменился раньше времени');
	assert(row?.waitingFor.join(',') === 'economist', 'в списке не ждёт экономиста');
}));

results.push(await scenario(5, 'Оба согласования', async (steps) => {
	const decided = await call<{ status: string }>(`/api/documents/${workDoc}/approvals/economist/decision`, { method: 'POST', body: { decision: 'approved' }, actor: 'user:economist' });
	steps.push({ action: 'POST .../approvals/economist/decision approved', expectation: 'статус approved', actual: decided.body.status });
	assert(decided.body.status === 'approved', 'статус не approved');
}));

results.push(await scenario(6, 'Подпись и запрет изменений', async (steps) => {
	const signed = await call<{ status: string }>(`/api/documents/${workDoc}/sign`, { method: 'POST' });
	const again = await call(`/api/documents/${workDoc}/sign`, { method: 'POST' });
	const edit = await call(`/api/documents/${workDoc}/versions`, { method: 'POST', body: { body: 'поздно' } });
	steps.push({ action: 'POST /sign дважды и POST /versions', expectation: 'signed, затем 409 с текстом', actual: `${signed.body.status}, ${again.status}, ${edit.status}` });
	assert(signed.body.status === 'signed', 'статус не signed');
	assert(again.status === 409, 'повторная подпись не 409');
	assert(edit.status === 409, 'правка подписанного не 409');
}));

results.push(await scenario(7, 'Отклонение и повторная отправка', async (steps) => {
	const created = await call<{ id: string }>('/api/documents', { method: 'POST', body: { title: 'Документ на отклонение' } });
	const id = created.body.id;
	await call(`/api/documents/${id}/submit`, { method: 'POST' });
	const rejected = await call<Doc>(`/api/documents/${id}/approvals/lawyer/decision`, { method: 'POST', body: { decision: 'rejected', comment: 'Нужна доработка' }, actor: 'user:lawyer' });
	const resubmitted = await call<{ status: string }>(`/api/documents/${id}/submit`, { method: 'POST' });
	const card = await call<Doc>(`/api/documents/${id}`);
	steps.push({ action: 'reject с комментарием → submit', expectation: 'rejected, затем on_approval с чистыми согласованиями', actual: `${rejected.body.status} → ${resubmitted.body.status}, pending=${card.body.approvals.filter((a) => a.decision === 'pending').length}` });
	assert(rejected.body.status === 'rejected', 'статус не rejected');
	assert(resubmitted.body.status === 'on_approval', 'повторная отправка не сработала');
	assert(card.body.approvals.every((a) => a.decision === 'pending' && a.comment === null), 'согласования не пересозданы');
}));

const passed = results.filter((item) => item.passed).length;
const lines = [
	'# Протокол приёмочных испытаний',
	'',
	`Дата прогона: ${new Date().toISOString()}`,
	`Среда: ${API}`,
	'',
	'| № | Сценарий | Шаги | Ожидание | Результат |',
	'|---|---|---|---|---|',
	...results.map((item) => {
		const steps = item.steps.map((step) => `${step.action} (ожидали: ${step.expectation}; получили: ${step.actual})`).join('<br>').replaceAll('|', '\\|');
		const expectation = item.steps.map((step) => step.expectation).join('<br>').replaceAll('|', '\\|');
		const result = item.passed ? 'пройдено' : `провалено: ${item.error}`;
		return `| ${item.id} | ${item.title} | ${steps} | ${expectation} | ${result} |`;
	}),
	'',
	`Итог: ${passed} из ${results.length} сценариев пройдено.`,
	''
];

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
if (passed !== results.length) process.exit(1);
