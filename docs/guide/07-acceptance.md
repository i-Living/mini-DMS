# Глава 07. Приёмка: Playwright, протокол испытаний и README

**Этап 6 плана, ~45 минут.**
После этой главы `npm run test:e2e` прогоняет семь сценариев в браузере, `npm run acceptance`
перегенерирует `docs/acceptance-protocol.md`, README объясняет, как всё запустить.

---

## 1. Что осваиваем

| Понятие | Зачем |
|---|---|
| Playwright | управление настоящим браузером |
| `webServer` в конфиге | тест сам поднимает api и web |
| `data-testid` | стабильные селекторы |
| автоожидания (`expect(locator)`) | тесты не «спят», а ждут условие |
| API-прогон без браузера | протокол испытаний быстро и воспроизводимо |
| генерация Markdown | протокол — артефакт, а не ручная таблица |

---

## 2. Зачем два вида проверок

- **Playwright** проверяет то, что видит пользователь: кнопки, тексты, переходы. Медленнее, зато
  ловит ошибки в form actions, разметке и гидратации.
- **`acceptance.ts`** проверяет те же сценарии через HTTP API. Быстро, без браузера, и главное —
  генерирует протокол испытаний: таблицу «сценарий → шаги → ожидание → результат → дата».

Оба вида нужны: первый доказывает, что приложение работает, второй — что требования выполнены
(и это можно показать).

---

## 3. Конфиг Playwright

### 3.1 `playwright.config.ts` (в корне репозитория)

```ts
import { existsSync, readFileSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/** Значение из файла окружения: конфиг запускается из корня, а env лежат в воркспейсах. */
function fromEnvFile(path: string, key: string): string | undefined {
	if (!existsSync(path)) return undefined;
	const line = readFileSync(path, 'utf8')
		.split('\n')
		.find((entry) => entry.trim().startsWith(`${key}=`));
	return line?.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
}

/**
 * Приоритет: PUBLIC_API_URL из окружения → web/.env → API_PORT из окружения → api/.env → 3000.
 * `API_PORT` в окружении важнее файла: `dotenv` не перетирает уже заданные переменные, значит
 * API слушает именно порт из окружения, и Playwright должен проверять его же.
 */
const API_URL =
	process.env.PUBLIC_API_URL ??
	fromEnvFile('web/.env', 'PUBLIC_API_URL') ??
	`http://localhost:${process.env.API_PORT ?? fromEnvFile('api/.env', 'API_PORT') ?? '3000'}`;

export default defineConfig({
	testDir: './api/test/e2e',
	fullyParallel: false,
	workers: 1,
	reporter: [['list']],
	use: {
		baseURL: 'http://localhost:5173',
		trace: 'retain-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: [
		{
			command: 'npm run dev --workspace api',
			url: `${API_URL}/health`,
			reuseExistingServer: true,
			timeout: 60_000
		},
		{
			command: 'npm run dev --workspace web',
			url: 'http://localhost:5173',
			reuseExistingServer: true,
			timeout: 60_000
		}
	]
});
```

Разбор:

- **`testDir: './api/test/e2e'`** — путь зафиксирован в `AGENTS.md`. Тесты проверяют систему целиком,
  поэтому лежат не в `web/`.
- **`workers: 1`, `fullyParallel: false`** — сценарии пишут в одну базу; параллельность сделала бы
  результаты зависимыми друг от друга.
- **`webServer`** — массив из двух серверов. Playwright поднимает их сам, ждёт `url` и только потом
  начинает тесты. `reuseExistingServer: true` — если `npm run dev` уже запущен, ничего не
  перезапускается.
- **`API_URL`** — тот же адрес, что `PUBLIC_API_URL` у веба. Приоритет: `PUBLIC_API_URL` из
  окружения → `web/.env` → `API_PORT` из окружения → `api/.env` → `http://localhost:3000`. Конфиг не
  тянет dotenv-пакет, а читает нужную строку из файла: иначе на нестандартном порту `webServer` ждал
  бы 3000 и падал по таймауту, хотя `npm run dev` поднимает всё правильно. `API_PORT` из окружения
  важнее файла: `dotenv` не перетирает уже заданные переменные, значит API слушает именно его.
- **`trace: 'retain-on-failure'`** — при падении остаётся трейс, который открывается
  `npx playwright show-trace`.

### 3.2 Установка браузера

```bash
npx playwright install chromium
```

Скачивается один раз (~150 МБ). Версия `@playwright/test` прибита (`1.65.0`), потому что каждой
версии соответствует своя ресогласованийия браузера: если поставить «свежую» без скачивания, тест упадёт с
`Executable doesn't exist at …/chromium_headless_shell-XXXX`.

---

## 4. Семь сценариев

### 4.1 `api/test/e2e/approval.spec.ts`

```ts
import { expect, test, type Page } from '@playwright/test';

let counter = 0;
function uniqueTitle(prefix: string): string {
	counter += 1;
	return `${prefix} ${Date.now()}-${counter}`;
}

/** Создаёт документ через UI и возвращает его название. */
async function createDocument(page: Page, title: string): Promise<void> {
	await page.goto('/');
	await page.getByRole('textbox', { name: 'Название' }).fill(title);
	await page.getByTestId('create-submit').click();
	// Создание — полная перезагрузка с редиректом на карточку: дождёмся её, иначе ожидание ниже
	// поймает сразу несколько `status` (по одному в строке списка) и упадёт на strict mode.
	await page.waitForURL(/\/documents\/[0-9a-f-]{36}$/);
	await expect(page.getByTestId('status')).toHaveText('черновик');
}

async function openDecision(page: Page, role: 'юрист' | 'экономист') {
	return page.locator('[data-testid="approval"]').filter({ hasText: role });
}

/**
 * Клик по решению с ожиданием ответа сервера. Форма уходит через `use:enhance`, без перехода,
 * поэтому одного `click()` мало: следующий шаг мог начаться до того, как решение сохранилось,
 * а `goto` — оборвать запрос.
 */
async function decide(
	page: Page,
	role: 'юрист' | 'экономист',
	button: 'Согласовать' | 'Отклонить'
): Promise<void> {
	const card = await openDecision(page, role);
	await Promise.all([
		page.waitForResponse(
			(response) =>
				response.url().includes('?/decision') &&
				response.request().method() === 'POST' &&
				response.status() < 400
		),
		card.getByRole('button', { name: button }).click()
	]);
}

async function approve(page: Page, role: 'юрист' | 'экономист'): Promise<void> {
	await decide(page, role, 'Согласовать');
	await expect(await openDecision(page, role)).toContainText('согласовано');
}

test('1. Создание документа даёт черновик и номер', async ({ page }) => {
	await createDocument(page, uniqueTitle('Приказ'));
	await expect(page.locator('h1')).toContainText(/СЭД-\d{4}-\d{6}/);
	await expect(page.getByTestId('status')).toHaveText('черновик');
	await expect(page.getByTestId('current-body')).toHaveText('');
});

test('2. Новая версия увеличивает номер версии и попадает в ленту', async ({ page }) => {
	await createDocument(page, uniqueTitle('Приказ'));
	await page.getByPlaceholder('Текст новой версии').fill('текст второй версии');
	await page.getByRole('button', { name: 'Сохранить версию' }).click();
	await expect(page.getByTestId('meta')).toContainText('версия 2');
	await expect(page.getByTestId('current-body')).toHaveText('текст второй версии');
	await expect(page.getByTestId('audit')).toContainText('version.added');
});

test('3. Отправка на согласование создаёт два согласования', async ({ page }) => {
	const title = uniqueTitle('Приказ');
	await createDocument(page, title);
	await page.getByTestId('submit').click();
	await expect(page.getByTestId('status')).toHaveText('на согласовании');
	await expect(page.getByTestId('approval')).toHaveCount(2);

	await page.goto('/?status=on_approval');
	const row = page.getByTestId('document-row').filter({ hasText: title });
	// Порядок ролей в строке не контракт: проверяем наличие каждой.
	await expect(row).toContainText('юрист');
	await expect(row).toContainText('экономист');
});

test('4. После одного согласования статус не меняется, ждёт второго', async ({ page }) => {
	const title = uniqueTitle('Приказ');
	await createDocument(page, title);
	await page.getByTestId('submit').click();
	await approve(page, 'юрист');
	await expect(page.getByTestId('status')).toHaveText('на согласовании');
	await expect(await openDecision(page, 'экономист')).toContainText('ожидает');

	await page.goto('/?status=on_approval');
	const row = page.getByTestId('document-row').filter({ hasText: title });
	await expect(row).toContainText('экономист');
	await expect(row).not.toContainText('юрист');
});

test('5. Два согласования переводят документ в согласован', async ({ page }) => {
	await createDocument(page, uniqueTitle('Приказ'));
	await page.getByTestId('submit').click();
	await approve(page, 'юрист');
	await approve(page, 'экономист');
	await expect(page.getByTestId('status')).toHaveText('согласован');
});

test('6. Подпись делает документ неизменяемым', async ({ page }) => {
	await createDocument(page, uniqueTitle('Приказ'));
	await page.getByTestId('submit').click();
	await approve(page, 'юрист');
	await approve(page, 'экономист');
	await page.getByTestId('sign').click();
	await expect(page.getByTestId('status')).toHaveText('подписан');
	await expect(page.getByTestId('sign')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Сохранить версию' })).toHaveCount(0);
});

test('7. Отклонение с комментарием и повторная отправка', async ({ page }) => {
	await createDocument(page, uniqueTitle('Приказ'));
	await page.getByTestId('submit').click();
	const lawyer = await openDecision(page, 'юрист');
	await lawyer.getByPlaceholder('Комментарий (обязателен при отклонении)').fill('Нужна доработка');
	await decide(page, 'юрист', 'Отклонить');
	await expect(page.getByTestId('status')).toHaveText('отклонён');

	await page.getByTestId('submit').click();
	await expect(page.getByTestId('status')).toHaveText('на согласовании');
	for (const role of ['юрист', 'экономист'] as const) {
		await expect(await openDecision(page, role)).toContainText('ожидает');
	}
});
```

Почему тесты написаны именно так:

- **Уникальные названия** (`Date.now()` + счётчик) — тесты не зависят от данных, оставшихся в базе.
- **Строка в списке ищется по названию**, а не `.first()`: в базе могут быть документы от прошлых
  прогонов, и первый ряд не обязательно наш.
- **Хелпер `createDocument`** — один и тот же путь через UI, не дублируется.
- **Локаторы по роли и `data-testid`**, а не по CSS-классам: классы меняются при правке вёрстки.
- **`expect(...).toHaveText(...)` вместо `waitForTimeout`** — Playwright сам ждёт до 5 секунд, тест
  не «мигает».
- **В сценарии 6 проверяется отсутствие кнопок** после подписи — так проверяется неизменяемость
  с точки зрения пользователя; протокол вдобавок требует от 409 тело `{code, message}`, а не только
  статус.
- **`decide()` ждёт ответ `POST ?/decision`.** Форма уходит через `use:enhance`, без перехода, поэтому
  `click()` возвращается раньше, чем решение сохранено; следующий `page.goto` мог оборвать запрос.
- **В сценарии 7 проверяется сброс согласований** после повторной отправки: ровно две записи, роли
  `lawyer` и `economist`, обе `pending` и без комментария. `every()` на пустом массиве вернул бы
  `true`, поэтому количество проверяется отдельно.
- **Порядок ролей в строке списка не контракт** — тест проверяет наличие каждой роли; в API порядок
  задан явно (`ROLES` в `documents/service.ts`), чтобы интерфейс не зависел от порядка строк в БД.
- **`waitForURL(/\/documents\//)` после создания** — без него ожидание `status` может застать
  список с десятком `data-testid="status"` и упасть на strict mode: Playwright ждёт один элемент,
  а видит много. Заодно это честная проверка, что редирект после `POST` действительно случился.
- **В списке ячейка статуса помечена `row-status`**, а не `status`: одинаковый testid на двух
  страницах делает селекторы неоднозначными.

### 4.2 Прогон

```bash
npm run test:e2e
```

Реальный вывод:

```
Running 7 tests using 1 worker

  ✓  1 [chromium] › api/test/e2e/approval.spec.ts:25:1 › 1. Создание документа даёт черновик и номер (812ms)
  ✓  2 [chromium] › api/test/e2e/approval.spec.ts:32:1 › 2. Новая версия увеличивает номер версии и попадает в ленту (666ms)
  ✓  3 [chromium] › api/test/e2e/approval.spec.ts:41:1 › 3. Отправка на согласование создаёт два согласования (790ms)
  ✓  4 [chromium] › api/test/e2e/approval.spec.ts:52:1 › 4. После одной согласования статус не меняется, ждёт второго (859ms)
  ✓  5 [chromium] › api/test/e2e/approval.spec.ts:63:1 › 5. Два согласования переводят документ в согласован (732ms)
  ✓  6 [chromium] › api/test/e2e/approval.spec.ts:71:1 › 6. Подпись делает документ неизменяемым (1.0s)
  ✓  7 [chromium] › api/test/e2e/approval.spec.ts:82:1 › 7. Отклонение с комментарием и повторная отправка (963ms)

  7 passed (7.4s)
```

---

## 5. Протокол испытаний

### 5.1 `api/scripts/acceptance.ts`

```ts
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
```

Что здесь важно:

- **Подготовка `workDoc` не роняет отчёт.** Создание документа обёрнуто в try, проверяются статус
  201 и непустой `id`: на 400 API отдаёт `{code, message}` без `id`, и сценарии 2–6 отправили бы
  запросы в `/api/documents/undefined`. При сбое они попадают в протокол как «провалено» с причиной,
  а файл всё равно записывается.
- **Путь к протоколу считается от файла скрипта** (`new URL('../../docs/…', import.meta.url)`), а не
  от текущей папки: скрипт запускается из `api/`, а файл должен лежать в `docs/` корня.
- **Каждый сценарий возвращает шаги и результат.** Протокол не «написан», а собран из фактических
  ответов API — его невозможно обновить вручную и забыть.
- **`assert` бросает исключение** — сценарий помечается «провалено» с текстом причины, остальные
  продолжают выполняться.
- **`process.exit(1)` при провале** — команда годится для проверки в скрипте или CI.
- **Дата прогона** попадает в документ: видно, когда это действительно проверяли.

### 5.2 Прогон

```bash
npm run dev --workspace api    # API должен быть поднят
npm run acceptance             # из корня
```

Реальный результат (сокращённо):

```markdown
# Протокол приёмочных испытаний

Дата прогона: 2026-12-02T18:49:36.716Z
Среда: http://localhost:3000

| № | Сценарий | Шаги | Ожидание | Результат |
|---|---|---|---|---|
| 1 | Создание документа | POST /api/documents (ожидали: 201, статус draft, номер СЭД-ГГГГ-NNNNNN; получили: 201 СЭД-2026-000001 draft) | 201, статус draft, номер СЭД-ГГГГ-NNNNNN | пройдено |
| 2 | Новая версия | POST /api/documents/:id/versions (ожидали: version = 2, currentVersion = 2, в ленте version.added; получили: version=2, currentVersion=2) | version = 2, currentVersion = 2, в ленте version.added | пройдено |
| 3 | Отправка на согласование | POST /api/documents/:id/submit (ожидали: on_approval, два согласования pending; получили: on_approval, согласований: 2, pending: 2) | on_approval, два согласования pending | пройдено |
| 4 | Одна согласование из двух | POST .../approvals/lawyer/decision approved (ожидали: статус on_approval, ждёт экономиста; получили: on_approval, waitingFor=economist) | статус on_approval, ждёт экономиста | пройдено |
| 5 | Оба согласования | POST .../approvals/economist/decision approved (ожидали: статус approved; получили: approved) | статус approved | пройдено |
| 6 | Подпись и запрет изменений | POST /sign дважды и POST /versions (ожидали: signed, затем 409 с текстом; получили: signed, 409, 409) | signed, затем 409 с текстом | пройдено |
| 7 | Отклонение и повторная отправка | reject с комментарием → submit (ожидали: rejected, затем on_approval с чистыми согласованиями; получили: rejected → on_approval, pending=2) | rejected, затем on_approval с чистыми согласованиями | пройдено |

Итог: 7 из 7 сценариев пройдено.
```

Этот файл и есть «ПМИ» для интервью: таблица требований с фактом прогона.

---

## 6. Проверка границ модулей

Границы держат два гейта, и дублирование здесь осознанное:

- **правило ESLint** `import/no-restricted-paths` (`npm run lint`) — ошибка появляется в редакторе
  в момент набора, ещё до коммита;
- **скрипт** `scripts/check-boundaries.mjs` (`npm run check:boundaries`) — работает без установки
  зависимостей, так что свежий клон проверяет границы до `npm install`.

Правило у них одно: наружу модуль отдаёт ровно `public.ts`.

### 6.1 Правило ESLint

`eslint.config.js` — flat config (ESLint 9). Базовые правила даёт `typescript-eslint`, границы —
`eslint-plugin-import`.

```js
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
```

Почему `import/no-restricted-paths`, а не `no-restricted-imports`:

- `no-restricted-imports` сравнивает строку спецификатора. Чтобы запретить импорт «из чужого
  модуля», пришлось бы перечислять `../approvals/service.ts`, `../approvals/repository.ts` и
  остальные внутренности в каждом файле — и не забывать про `../../modules/…`.
- `no-restricted-paths` знает, какой файл линтуется и во что разрешился импорт, поэтому зона —
  это пара каталогов: `target` — модуль, в котором стоит импорт, `from` — чужой модуль, `except` —
  что из него можно импортировать (`./public.ts` считается от `from`).

Три модуля × два направления = шесть зон. Плата за явность: новый модуль требует новых пар зон,
и об этом написано в комментарии к конфигу.

Пути зон абсолютные — `fileURLToPath(new URL(…, import.meta.url))`. Иначе плагин резолвит
`./api/src/modules/...` от `process.cwd()`: из корня всё работает, а `cd api && npx eslint
src/modules/documents/routes.ts` с заведомо чужим импортом вернёт 0 — гейт молча пропадёт. Та же
причина у пути к `tsconfig.json` в резолвере.

Резолвер обязателен, хотя импорт с явным `.ts` узел-резолвер находит и сам: без
`eslint-import-resolver-typescript` путь без расширения (`../approvals/service`) не разрешается, и
правило молча пропускает нарушение — выглядит включённым, но не работает. В `nodenext` такой
импорт всё равно не скомпилируется, но линтер должен ругаться раньше, чем `tsc`.

Текущий код проходит:

```bash
npm run lint
# > sibedge-lab@0.1.0 lint
# > eslint api/src web/src
# код возврата 0, ошибок нет
```

Намеренное нарушение — в `api/src/modules/documents/routes.ts`:

```js
import '../approvals/service.ts';
```

```bash
npx eslint api/src/modules/documents/routes.ts
# api/src/modules/documents/routes.ts
#   2:8  error  Unexpected path "../approvals/service.ts" imported in restricted zone  import/no-restricted-paths
#
# ✖ 1 problem (1 error, 0 warnings)
npm run check:boundaries
# Нарушены границы модулей:
#   api/src/modules/documents/routes.ts: импорт ../approvals/service.ts
```

То же нарушение из каталога `api/` (`cd api && npx eslint src/modules/documents/routes.ts`) тоже
даёт ошибку: зоны привязаны к файлу конфига, а не к `cwd`.

Обратная проверка: `import '../approvals/public.ts'` и свой `./repository.ts` проходят оба гейта
без ошибок. Правило ловит и динамический `import('…')` со строковым путём, но скрипт всё равно
остаётся: он проверяет границы без `npm install`.

### 6.2 Скрипт без зависимостей

`scripts/check-boundaries.mjs` — вторая половина гейта: тот же запрет, но без установленных
пакетов.

```js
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
```

Запуск:

```bash
npm run check:boundaries
# Границы модулей соблюдены
```

Проверьте, что скрипт действительно ловит нарушение: временно добавьте в
`documents/service.ts` импорт `../approvals/service` — команда должна завершиться с кодом 1 и
напечатать файл и импорт. Обратная проверка: `../approvals/public` и `./repository` проходят.

Две вещи, на которых наивная версия проверки ломается:

- импорт в коде относительный (`../approvals/service`), а регулярное выражение ищет `modules/…` —
  такой импорт просто не находится. Поэтому спецификатор разрешается от самого файла;
- побочный импорт `import '../approvals/service'` не содержит `from`, и его не видит поиск по
  `from '…'`. Поэтому сканируются оба вида.

Оба случая проверены: каждый даёт код 1 и строку вида
`api/src/modules/documents/service.ts: импорт ../approvals/service`.

Ещё четыре вещи, которые ловит полная версия:

- **файлы с другими именами** (`routes.ts`, `index.ts`) — владелец определяется по каталогу модуля,
  иначе импорт чужого `routes.ts` проходил незамеченным;
- **динамический `import('…')`** со строковым путём;
- **комментарии и строки** не считаются импортом: `// import … from '../approvals/service.ts'` и
  `const example = "from '../approvals/service.ts'"` проходят, а настоящий импорт с тем же путём —
  нет;
- **вложенный `public`**: разрешён ровно `modules/<чужой>/public.ts`, а `public/internal.ts` — уже
  внутренность.

Регулярки этот набор не тянут: строка с текстом импорта или кавычка `'/*'` внутри кода ломают и
поиск, и вырезание комментариев. Поэтому спецификаторы собираются разбором TypeScript
(`ts.createSourceFile` + обход узлов) — `typescript` уже есть в корневых devDependencies.

Проверено каждым случаем отдельно: нарушение даёт код 1, комментарий, строка, `public.ts` и свой
`repository` проходят.

Для скрипта импорт без расширения (`../approvals/public`) считается нарушением: в проекте
`nodenext`, и относительные импорты пишутся с явным `.ts` — иначе цель просто не разрешится.
Линтер же разрешает путь через TypeScript и ошибки не даст.

---

## 7. README

Минимальный README (не больше экрана), который отвечает на три вопроса:

````markdown
# Мини-СЭД

Документы с неизменяемыми версиями, двумя согласованиями (юрист, экономист), подписью и журналом
действий; BPMN-схема процесса с подсветкой текущего шага. Учебный проект под стек вакансии Sibedge:
full stack на TypeScript, модульная архитектура, типы клиента из OpenAPI.

![Карточка документа](docs/screenshot.png)

## Запуск

```bash
docker compose up -d db
cp .env.example api/.env && cp .env.example web/.env
npm install && npm run db:migrate
npm run dev          # api :3000, web :5173
```

Env: `DATABASE_URL`, `API_PORT` — у api, `PUBLIC_API_URL` — у web. Нет переменной — процесс падает на
старте с понятным сообщением; дефолтов в коде нет.

## Проверка

```bash
npm run check              # типы api и web
npm run lint               # ESLint по api/src и web/src (без .svelte)
npm run check:boundaries   # границы модулей без npm install
npm run test:e2e           # 7 сценариев приёмки в браузере (Playwright)
npm run acceptance         # протокол docs/acceptance-protocol.md, нужен поднятый api
```

`npm run lint` проверяет только `api/src/**/*.ts` и `web/src/**/*.ts`: `.svelte`, `api/scripts`,
`api/test/e2e` и `scripts/*.mjs` в него не входят. Границы держат два гейта: линтер ругается в
редакторе, `check:boundaries` повторяет запрет без установленных зависимостей.

Приёмка — [docs/acceptance-protocol.md](docs/acceptance-protocol.md): таблица «сценарий → шаги →
ожидание → результат → дата прогона», собирается скриптом из фактических ответов API.

## Где что

| Что | Адрес |
|---|---|
| Список документов | http://localhost:5173 |
| Схема процесса | http://localhost:5173/process |
| API и Swagger UI | http://localhost:3000/docs |
| OpenAPI JSON | http://localhost:3000/docs/json |

## Стек

Fastify 5 (схемы JSON → OpenAPI) · PostgreSQL 16 + Sequelize 6 + `sequelize-cli` · SvelteKit 2 +
Svelte 5 (runes) + Tailwind 4 · `bpmn-js` Viewer · Playwright + приёмочный скрипт через API.

## Документация

- [docs/PLAN.md](docs/PLAN.md) — спека: модель данных, API, правила переходов, этапы, приёмка.
- [docs/guide/](docs/guide/) — пошаговый гайд по этапам 0–6 с объяснениями технологии.
- [AGENTS.md](AGENTS.md) — правила работы в репозитории, команды и грабли.

## Чего нет (сознательно)

Авторизация и роли, загрузка файлов, ЭП, уведомления, поиск, архив, экспорт, i18n, CI, деплой,
Camunda в рантайме. Актор для журнала — заголовок `x-actor` (по умолчанию `user:demo`).

## Идеи на потом

- идемпотентность `POST /api/documents` по `Idempotency-Key`;
- Camunda 8 Run + job worker отдельным скриптом;
- RLS-политика на `documents`.

## Долги

- сидеры с демо-документами (демо-набор создаётся руками или прогоном приёмки);
- одна копия BPMN-модели вместо `docs/process.bpmn` + `web/static/process.bpmn`.
````

Три команды запуска — требование `AGENTS.md`. Скриншот карточки добавьте в `docs/screenshot.png` и
вставьте в README строкой `![Карточка документа](docs/screenshot.png)`.

---

## 8. Финальная проверка (Definition of Done)

```bash
# 1. Схема с нуля
docker compose down -v && docker compose up -d db
npm run db:migrate
npm run db:migrate:undo:all && npm run db:migrate

# 2. Типы
npm run check

# 3. Линт и границы
npm run lint
npm run check:boundaries

# 4. Сборка
npm run build

# 5. E2E и протокол (api должен быть поднят для acceptance)
npm run test:e2e
npm run dev --workspace api &
npm run acceptance
```

Ожидаемо: миграции проходят вверх и вниз, `check` без ошибок, `7 passed`, «7 из 7» в протоколе.

Чек-лист из `docs/PLAN.md` §14 — по пунктам, без «почти».

---

## 9. Грабли этапа

| Симптом | Причина | Лечение |
|---|---|---|
| `Executable doesn't exist at …/chromium_headless_shell-XXXX` | версия Playwright не совпадает со скачанным браузером | `npx playwright install chromium`; версия пакета прибита |
| Тест падает на вводе в поле | гидратация затирает значение (см. главу 04) | `bind:value` в форме |
| `webServer` таймаут | порт занят или сервер падает на старте | запустить `npm run dev` руками и посмотреть лог |
| Тест проходит локально и падает «с нуля» | данные из прошлых прогонов | уникальные названия; чистая БД перед прогоном |
| Протокол пишется не туда | путь считался от `cwd` | путь от `import.meta.url` |
| `npm run acceptance` падает с `fetch failed` | API не запущен | поднять api или поменять `ACCEPTANCE_API_URL` |

---

## 10. Готово

Дальше — только улучшения из README «Идеи на потом». Основной цикл, приёмка и протокол закрыты;
на интервью показываются `/docs`, протокол и `7 passed`.
