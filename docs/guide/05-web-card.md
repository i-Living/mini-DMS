# Глава 05. Карточка документа: действия, визы и лента

**Этап 4 плана, ~60 минут.**
После этой главы весь цикл согласования проходится мышью, а ошибки API показываются текстом над
формой.

---

## 1. Что осваиваем

| Понятие | Зачем |
|---|---|
| динамический маршрут `[id]` | одна страница на все документы |
| `params.id` | id из URL |
| несколько named actions на странице | submit / decision / sign / addVersion |
| скрытые поля формы | передать роль и решение |
| две кнопки submit с разным `value` | «Согласовать» и «Отклонить» в одной форме |
| `use:enhance` | отправка без перезагрузки + автоматический `invalidateAll` |
| `fail` со статусом API | пользователь видит настоящий текст ошибки |
| `$derived` | вычисляемые значения из `data` |

---

## 2. Маршрут `documents/[id]`

Папка с квадратными скобками — динамический сегмент. Файл `documents/[id]/+page.server.ts` получает
`params.id` и грузит документ.

Страница называется «карточка»: в ней всё про один документ — текущая версия, визы, история, лента,
кнопки по статусу.

---

## 3. Серверная часть

### 3.1 `web/src/routes/documents/[id]/+page.server.ts`

```ts
import { fail } from '@sveltejs/kit';
import { ApiError, addVersion, decide, getDocument, signDocument, submitDocument } from '$lib/api';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	return { document: await getDocument(params.id) };
};

function toFail(error: unknown) {
	if (error instanceof ApiError) return fail(error.status, { error: error.message });
	throw error;
}

export const actions: Actions = {
	submit: async ({ params }) => {
		try {
			await submitDocument(params.id);
			return { ok: true };
		} catch (error) {
			return toFail(error);
		}
	},
	decision: async ({ params, request }) => {
		const data = await request.formData();
		const role = String(data.get('role') ?? '');
		const decision = String(data.get('decision') ?? '');
		const comment = String(data.get('comment') ?? '').trim();
		if ((role !== 'lawyer' && role !== 'economist') || (decision !== 'approved' && decision !== 'rejected')) {
			return fail(400, { error: 'Некорректные данные решения' });
		}
		try {
			await decide(params.id, role, decision, comment === '' ? null : comment);
			return { ok: true };
		} catch (error) {
			return toFail(error);
		}
	},
	sign: async ({ params }) => {
		try {
			await signDocument(params.id);
			return { ok: true };
		} catch (error) {
			return toFail(error);
		}
	},
	addVersion: async ({ params, request }) => {
		const data = await request.formData();
		const body = String(data.get('body') ?? '');
		if (body.trim() === '') return fail(400, { error: 'Текст версии не может быть пустым' });
		try {
			await addVersion(params.id, body);
			return { ok: true };
		} catch (error) {
			return toFail(error);
		}
	}
};
```

Разбор:

- **`toFail`** — одна точка превращения `ApiError` в `fail`. Иначе в каждом действии повторяется
  одинаковый `catch`.
- **`role` и `decision` перепроверяются на сервере.** Скрытое поле легко подделать; доверять форме
  нельзя даже в учебном проекте.
- **`comment` обрезается и превращается в `null`.** Пустая строка для API — не то же самое, что
  отсутствие комментария.
- **`return { ok: true }`** — успешный результат действия. SvelteKit после него перезапустит `load`
  (при `use:enhance` — без перезагрузки страницы).
- **`fail(error.status, …)`** — статус сохраняется: 400 останется 400, 409 — 409. Это важно для
  тестов и для семантики.

Дополните `web/src/lib/api.ts` четырьмя функциями (форма вызова — как в главе 04):

```ts
export function addVersion(id: string, body: string): Promise<{ version: number }> {
	return request(`/api/documents/${id}/versions`, {
		method: 'POST',
		body: JSON.stringify({ body }),
		actor: 'user:demo'
	});
}

export function submitDocument(id: string): Promise<{ status: DocumentStatus }> {
	return request(`/api/documents/${id}/submit`, { method: 'POST', actor: 'user:demo' });
}

export function decide(
	id: string,
	role: 'lawyer' | 'economist',
	decision: 'approved' | 'rejected',
	comment: string | null
): Promise<{ status: DocumentStatus }> {
	return request(`/api/documents/${id}/approvals/${role}/decision`, {
		method: 'POST',
		body: JSON.stringify({ decision, comment }),
		actor: `user:${role}`
	});
}

export function signDocument(id: string): Promise<{ status: DocumentStatus }> {
	return request(`/api/documents/${id}/sign`, { method: 'POST', actor: 'user:demo' });
}
```

---

## 4. Разметка

### 4.1 `web/src/routes/documents/[id]/+page.svelte`

```svelte
<script lang="ts">
	import { enhance } from '$app/forms';
	import { DECISION_TITLES, ROLE_TITLES, STATUS_TITLES } from '$lib/statuses';

	let { data, form } = $props();
	const doc = $derived(data.document);
	const current = $derived(doc.versions.find((v) => v.version === doc.currentVersion));
	const canEdit = $derived(doc.status === 'draft' || doc.status === 'rejected');
</script>

<svelte:head><title>{doc.regNumber}</title></svelte:head>

<main class="mx-auto max-w-4xl p-6">
	<h1 class="text-2xl font-bold">{doc.regNumber} — {doc.title}</h1>
	<p class="mt-1 text-sm text-gray-600" data-testid="meta">
		Статус: <strong data-testid="status">{STATUS_TITLES[doc.status]}</strong>, версия {doc.currentVersion}
		· <a class="text-blue-700" href="/process?documentId={doc.id}">показать процесс</a>
	</p>

	{#if form?.error}
		<p class="mt-2 text-red-600" data-testid="form-error">{form.error}</p>
	{/if}

	<section class="mt-4 flex gap-2">
		{#if doc.status === 'draft' || doc.status === 'rejected'}
			<form method="POST" action="?/submit">
				<button class="rounded bg-blue-600 px-3 py-2 text-white" data-testid="submit">
					Отправить на согласование
				</button>
			</form>
		{/if}
		{#if doc.status === 'approved'}
			<form method="POST" action="?/sign">
				<button class="rounded bg-green-700 px-3 py-2 text-white" data-testid="sign">Подписать</button>
			</form>
		{/if}
	</section>

	<section class="mt-6">
		<h2 class="text-lg font-semibold">Текущая версия {doc.currentVersion}</h2>
		<pre class="mt-2 whitespace-pre-wrap rounded bg-gray-100 p-3 text-sm" data-testid="current-body"
			>{current?.body ?? ''}</pre>
	</section>

	<section class="mt-6">
		<h2 class="text-lg font-semibold">Визы</h2>
		<div class="mt-2 grid gap-3 md:grid-cols-2">
			{#each doc.approvals as approval (approval.role)}
				<article class="rounded border p-3" data-testid="approval">
					<p class="font-medium">
						{ROLE_TITLES[approval.role]}: {DECISION_TITLES[approval.decision]}
					</p>
					{#if approval.comment}<p class="text-sm text-gray-600">{approval.comment}</p>{/if}
					{#if doc.status === 'on_approval' && approval.decision === 'pending'}
						<form method="POST" action="?/decision" use:enhance class="mt-2 flex flex-col gap-2">
							<input type="hidden" name="role" value={approval.role} />
							<textarea
								name="comment"
								placeholder="Комментарий (обязателен при отклонении)"
								class="rounded border p-2 text-sm"
							></textarea>
							<div class="flex gap-2">
								<button
									name="decision"
									value="approved"
									class="rounded bg-green-700 px-2 py-1 text-sm text-white">Согласовать</button
								>
								<button
									name="decision"
									value="rejected"
									class="rounded bg-red-700 px-2 py-1 text-sm text-white">Отклонить</button
								>
							</div>
						</form>
					{/if}
				</article>
			{/each}
		</div>
	</section>

	{#if canEdit}
		<section class="mt-6">
			<h2 class="text-lg font-semibold">Новая версия</h2>
			<form method="POST" action="?/addVersion" use:enhance class="mt-2 flex flex-col gap-2">
				<textarea name="body" class="rounded border p-2" rows="4" placeholder="Текст новой версии"
				></textarea>
				<button class="w-fit rounded bg-blue-600 px-3 py-2 text-white">Сохранить версию</button>
			</form>
		</section>
	{/if}

	<section class="mt-6">
		<h2 class="text-lg font-semibold">История версий</h2>
		<ul class="mt-2 space-y-1 text-sm">
			{#each [...doc.versions].reverse() as version (version.version)}
				<li>v{version.version} — {new Date(version.createdAt).toLocaleString('ru-RU')}</li>
			{/each}
		</ul>
	</section>

	<section class="mt-6">
		<h2 class="text-lg font-semibold">Лента</h2>
		<ul class="mt-2 space-y-1 text-sm" data-testid="audit">
			{#each doc.audit as entry (entry.id)}
				<li>{new Date(entry.createdAt).toLocaleString('ru-RU')} · {entry.actor} · {entry.action}</li>
			{/each}
		</ul>
	</section>
</main>
```

### 4.2 Как работают две кнопки в одной форме

```html
<button name="decision" value="approved">Согласовать</button>
<button name="decision" value="rejected">Отклонить</button>
```

Браузер отправляет пару `decision=approved` **только от нажатой кнопки**. Второй кнопки в теле
запроса нет вообще. Сервер читает `data.get('decision')` и получает нужное значение.

Тот же приём с скрытым полем `role`: в каждой карточке визы своя форма, поэтому роль не надо
угадывать.

### 4.3 Что делает `use:enhance`

- перехватывает submit;
- отправляет форму через `fetch` (страница не перезагружается);
- применяет ответ действия (`form`, редиректы, ошибки);
- **перезапускает `load`** — данные на странице обновляются сами.

Поэтому после «Согласовать» статус и визы меняются без `window.location.reload()`. Если бы
`use:enhance` не было, форма всё равно работала бы — просто с полной перезагрузкой.

Важно: `enhance` **делает** `invalidateAll()` за вас. Ручной вызов нужен только в нестандартных
сценариях (например, после `fetch` в обход form actions).

### 4.4 Почему `$derived`

```ts
const doc = $derived(data.document);
```

`data` — проп от `load`. Когда действие завершилось и `load` перезапустился, `data.document` — новый
объект. `$derived` пересчитывает `doc`, `current` и `canEdit`; обычная `const` осталась бы со старым
значением.

---

## 5. Проверка

```bash
npm run dev
```

Сценарии руками:

1. Создать документ → карточка, статус «черновик», кнопка «Отправить на согласование».
2. Нажать «Отправить» → «на согласовании», появились две визы «юрист: ожидает» и
   «экономист: ожидает».
3. В визе юриста нажать «Согласовать» → «юрист: согласовано», статус не изменился.
4. В визе экономиста нажать «Отклонить» без комментария → **над формой** текст «При отклонении
   комментарий обязателен», статус прежний.
5. Вписать комментарий и нажать «Отклонить» → статус «отклонён», появилась форма новой версии.
6. Сохранить версию → «версия 2», в истории версий две записи, в ленте `version.added`.
7. «Отправить на согласование» → снова «на согласовании», обе визы «ожидает».
8. Согласовать обе → «согласован», появилась кнопка «Подписать».
9. Подписать → «подписан», кнопки и форма новой версии исчезли.

Проверка ошибки через curl (важно: `content-type` обязателен):

```bash
curl -s -H 'Accept: text/html' -H 'content-type: application/x-www-form-urlencoded' -d '' \
  -X POST 'http://localhost:5173/documents/<id>?/sign'
# 409 и в HTML есть текст «Сначала нужно согласование»
```

---

## 6. Грабли этапа

| Симптом | Причина | Лечение |
|---|---|---|
| Форма отвечает `404` | имя действия в `action` не совпадает с ключом в `actions` | `action="?/submit"` ↔ `actions.submit` |
| После успешного действия данные старые | нет `use:enhance` (или действие возвращает `fail`) | добавить `use:enhance`; проверить, что действие возвращает `{ ok: true }` |
| Ошибка API показывается как 500 | `fail` не использован, исключение улетело выше | `return toFail(error)` |
| Ошибка есть, но не видна | нет блока `{#if form?.error}` | добавить над формами |
| Обе кнопки отправляют одно и то же | у кнопок нет `name`/`value` | `name="decision" value="approved"` |
| Скрытое поле роли пустое | `value={approval.role}` внутри `{#each}` по другой переменной | проверить имя переменной |
| Дата «Invalid Date» | API вернул не ISO-строку | в схеме ответа поле `createdAt` описано как `string`, в БД это timestamptz |
| После правок API ведёт себя странно | `tsx watch` не перезапустился после ошибки | убить процесс и `npm run dev` заново (проверено: был случай со «старым» сервером на порту) |

---

## 7. Что дальше

[06-bpmn.md](06-bpmn.md): модель процесса, рендер через bpmn-js и подсветка текущего шага.
