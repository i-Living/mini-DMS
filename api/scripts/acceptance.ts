/**
 * Приёмочные испытания через API. Пишет отчёт в docs/acceptance-protocol.md.
 * Запуск: npm run acceptance (нужны поднятые API и БД)
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.env.ACCEPTANCE_API_URL ?? 'http://localhost:3000';
/** Путь считается от файла скрипта: api/scripts → ../../docs */
const OUT = process.env.ACCEPTANCE_OUT ?? fileURLToPath(new URL('../../docs/acceptance-protocol.md', import.meta.url));

type Step = { action: string; expectation: string; actual: string };
type Scenario = { id: number; title: string; steps: Step[]; passed: boolean; error?: string };

async function call<T>(path: string, init?: { method?: string; body?: unknown; actor?: string; headers?: Record<string, string> }): Promise<{ status: number; body: T; headers: Headers }> {
	const response = await fetch(new URL(path, API), {
		method: init?.method ?? 'GET',
		headers: {
			accept: 'application/json',
			...(init?.body ? { 'content-type': 'application/json' } : {}),
			'x-actor': init?.actor ?? 'user:demo',
			...init?.headers
		},
		body: init?.body ? JSON.stringify(init.body) : undefined
	});
	const text = await response.text();
	return { status: response.status, body: (text ? JSON.parse(text) : null) as T, headers: response.headers };
}

type ApiErrorBody = { code: string; message: string };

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

// Документ для сценариев 2–6 создаётся вне scenario(): если API упадёт здесь, каждая зависимая
// проверка попадёт в протокол как «провалено», а отчёт всё равно запишется.
let workDoc = '';
let workDocError = '';
try {
	const created = await call<{ id?: string; code?: string; message?: string }>('/api/documents', {
		method: 'POST',
		body: { title: 'Документ для сценариев' }
	});
	// Статус и непустой id: на 400 API вернёт `{code, message}` без id, и проверка `!== ''` пропустила
	// бы undefined, отправив остальные сценарии в `/api/documents/undefined`.
	if (created.status !== 201 || !created.body?.id) {
		workDocError = `API не создал документ: ${created.status} ${created.body?.code ?? ''} ${created.body?.message ?? ''}`.trim();
	} else {
		workDoc = created.body.id;
	}
} catch (error) {
	workDocError = error instanceof Error ? error.message : String(error);
}

function requireWorkDoc(): string {
	assert(workDoc !== '', `документ для сценариев не создан: ${workDocError || 'API не ответил'}`);
	return workDoc;
}

results.push(await scenario(2, 'Новая версия', async (steps) => {
	const docId = requireWorkDoc();
	const added = await call<{ version: number }>(`/api/documents/${docId}/versions`, { method: 'POST', body: { body: 'текст версии 2' } });
	const card = await call<Doc>(`/api/documents/${docId}`);
	steps.push({ action: 'POST /api/documents/:id/versions', expectation: 'version = 2, currentVersion = 2, в ленте version.added', actual: `version=${added.body.version}, currentVersion=${card.body.currentVersion}` });
	assert(added.body.version === 2, 'версия не 2');
	assert(card.body.currentVersion === 2, 'currentVersion не 2');
	assert(card.body.audit.some((entry) => entry.action === 'version.added'), 'нет записи version.added');
}));

results.push(await scenario(3, 'Отправка на согласование', async (steps) => {
	const docId = requireWorkDoc();
	const submitted = await call<{ status: string }>(`/api/documents/${docId}/submit`, { method: 'POST' });
	const card = await call<Doc>(`/api/documents/${docId}`);
	steps.push({ action: 'POST /api/documents/:id/submit', expectation: 'on_approval, два согласования pending', actual: `${submitted.body.status}, согласований: ${card.body.approvals.length}, pending: ${card.body.approvals.filter((a) => a.decision === 'pending').length}` });
	assert(submitted.body.status === 'on_approval', 'статус не on_approval');
	assert(card.body.approvals.length === 2 && card.body.approvals.every((a) => a.decision === 'pending'), 'согласования не созданы');
}));

results.push(await scenario(4, 'Одна согласование из двух', async (steps) => {
	const docId = requireWorkDoc();
	await call(`/api/documents/${docId}/approvals/lawyer/decision`, { method: 'POST', body: { decision: 'approved' }, actor: 'user:lawyer' });
	const card = await call<Doc>(`/api/documents/${docId}`);
	const list = await call<{ id: string; waitingFor: string[] }[]>('/api/documents?status=on_approval');
	const row = list.body.find((item) => item.id === docId);
	steps.push({ action: 'POST .../approvals/lawyer/decision approved', expectation: 'статус on_approval, ждёт экономиста', actual: `${card.body.status}, waitingFor=${row?.waitingFor.join(',')}` });
	assert(card.body.status === 'on_approval', 'статус изменился раньше времени');
	assert(row?.waitingFor.join(',') === 'economist', 'в списке не ждёт экономиста');
}));

results.push(await scenario(5, 'Оба согласования', async (steps) => {
	const docId = requireWorkDoc();
	const decided = await call<{ status: string }>(`/api/documents/${docId}/approvals/economist/decision`, { method: 'POST', body: { decision: 'approved' }, actor: 'user:economist' });
	steps.push({ action: 'POST .../approvals/economist/decision approved', expectation: 'статус approved', actual: decided.body.status });
	assert(decided.body.status === 'approved', 'статус не approved');
}));

results.push(await scenario(6, 'Подпись и запрет изменений', async (steps) => {
	const docId = requireWorkDoc();
	const signed = await call<{ status: string }>(`/api/documents/${docId}/sign`, { method: 'POST' });
	const again = await call<ApiErrorBody>(`/api/documents/${docId}/sign`, { method: 'POST' });
	const edit = await call<ApiErrorBody>(`/api/documents/${docId}/versions`, { method: 'POST', body: { body: 'поздно' } });
	steps.push({
		action: 'POST /sign дважды и POST /versions',
		expectation: 'signed, затем 409 с {code, message}',
		actual: `${signed.body.status}, ${again.status} ${again.body.code}, ${edit.status} ${edit.body.code}`
	});
	assert(signed.body.status === 'signed', 'статус не signed');
	assert(again.status === 409, 'повторная подпись не 409');
	assert(edit.status === 409, 'правка подписанного не 409');
	// Одного статуса мало: протокол обещает текст ошибки по контракту `{code, message}`.
	for (const [name, body] of [['повторная подпись', again.body], ['правка подписанного', edit.body]] as const) {
		assert(typeof body?.code === 'string' && body.code !== '', `${name}: в ответе нет code`);
		assert(typeof body?.message === 'string' && body.message !== '', `${name}: в ответе нет message`);
	}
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
	const roles = card.body.approvals.map((a) => a.role).sort().join(',');
	assert(card.body.approvals.length === 2, `ожидали 2 согласования, получили ${card.body.approvals.length}`);
	assert(roles === 'economist,lawyer', `ожидали роли economist и lawyer, получили ${roles}`);
	assert(
		card.body.approvals.every((a) => a.decision === 'pending' && a.comment === null),
		'согласования не пересозданы'
	);
}));

results.push(await scenario(8, 'Идемпотентность создания', async (steps) => {
	const key = randomUUID();
	const body = { title: 'Документ с ключом идемпотентности' };
	const first = await call<{ id: string; regNumber: string }>('/api/documents', { method: 'POST', body, headers: { 'idempotency-key': key } });
	const second = await call<{ id: string; regNumber: string }>('/api/documents', { method: 'POST', body, headers: { 'idempotency-key': key } });
	const reuse = await call<ApiErrorBody>('/api/documents', { method: 'POST', body: { title: 'Другое тело запроса' }, headers: { 'idempotency-key': key } });
	assert(first.status === 201 && typeof first.body?.id === 'string', `первый запрос не создал документ: ${first.status}`);
	const card = await call<Doc>(`/api/documents/${first.body.id}`);
	const createdEvents = card.body.audit.filter((entry) => entry.action === 'document.created').length;

	// Самое хрупкое место — параллельные запросы: они должны дать один документ и не сжечь номера.
	const raceKey = randomUUID();
	const raceBody = { title: 'Документ для гонки ключей' };
	const race = await Promise.all(
		Array.from({ length: 8 }, () =>
			call<{ id: string; regNumber: string }>('/api/documents', {
				method: 'POST',
				body: raceBody,
				headers: { 'idempotency-key': raceKey }
			})
		)
	);
	const raceIds = new Set(race.map((item) => item.body.id));
	const raceNumbers = new Set(race.map((item) => item.body.regNumber));
	const afterRace = await call<{ regNumber: string }>('/api/documents', { method: 'POST', body: { title: 'Документ после гонки' } });

	steps.push({
		action: 'два POST с одним Idempotency-Key, 8 параллельных POST, затем POST с другим телом',
		expectation: 'одинаковые id и regNumber, Idempotent-Replayed у повтора, одна запись document.created, гонка без потери номеров, затем 409 IDEMPOTENCY_KEY_REUSED',
		actual: `${first.body.regNumber} / ${second.body.regNumber}, replay: ${second.headers.get('idempotent-replayed')}, document.created: ${createdEvents}, гонка: ${raceIds.size} id и ${raceNumbers.size} номер, после гонки ${afterRace.body.regNumber}, другое тело: ${reuse.status} ${reuse.body.code}`
	});
	assert(second.status === 201, `повтор вернул ${second.status}`);
	assert(first.body.id === second.body.id, 'id разошлись');
	assert(first.body.regNumber === second.body.regNumber, 'regNumber разошлись');
	assert(first.headers.get('idempotent-replayed') === null, 'первый ответ помечен как повтор');
	assert(second.headers.get('idempotent-replayed') === 'true', 'повтор не помечен Idempotent-Replayed');
	assert(createdEvents === 1, `записей document.created: ${createdEvents}`);
	assert(reuse.status === 409, `повтор с другим телом вернул ${reuse.status}`);
	assert(reuse.body.code === 'IDEMPOTENCY_KEY_REUSED', `код ошибки: ${reuse.body.code}`);

	assert(race.every((item) => item.status === 201), `в гонке не все 201: ${race.map((item) => item.status).join(',')}`);
	assert(raceIds.size === 1, `в гонке ${raceIds.size} разных id`);
	assert(raceNumbers.size === 1, `в гонке ${raceNumbers.size} разных regNumber`);
	assert(afterRace.status === 201, `документ после гонки не создан: ${afterRace.status}`);
	const raceNumber = Number([...raceNumbers][0]?.split('-')[2]);
	const nextNumber = Number(afterRace.body.regNumber.split('-')[2]);
	assert(nextNumber === raceNumber + 1, `номера сгорели: гонка дала ${raceNumber}, следующий ${nextNumber}`);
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
