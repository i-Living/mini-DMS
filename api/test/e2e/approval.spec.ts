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
