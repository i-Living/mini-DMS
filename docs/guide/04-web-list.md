# Глава 04. Веб: каркас SvelteKit, Tailwind и список документов

**Этап 3 плана, ~45 минут.**
После этой главы: `npm run dev` открывает список документов, документ создаётся, фильтр по статусу
работает, статусы — по-русски.

---

## 1. Что осваиваем

| Понятие | Зачем |
|---|---|
| SvelteKit и файловый роутинг | папка = маршрут |
| `+page.svelte` и `+page.server.ts` | разметка и серверная логика страницы |
| `load` | получить данные до отрисовки |
| form action | обработать `POST` формы |
| `fail` и `redirect` | вернуть ошибку/перенаправить |
| Svelte 5 руны | `$props`, `$state`, `$derived` |
| Tailwind 4 через Vite-плагин | стили без отдельных CSS-файлов |
| `openapi-typescript` | типы клиента из OpenAPI, а не руками |
| `$env/dynamic/public` | чтение `PUBLIC_API_URL` |

---

## 2. Как SvelteKit устроен

```
src/routes/
├── +layout.svelte           общий каркас для всех страниц
├── +page.svelte             страница "/"
├── +page.server.ts          её серверная часть
└── documents/[id]/
    ├── +page.svelte         страница "/documents/<id>"
    └── +page.server.ts
```

- **`+page.server.ts`** исполняется **только на сервере** (Node). Здесь можно ходить в API, читать
  секреты, работать с БД.
- **`+page.svelte`** рендерится на сервере (SSR) и гидратируется в браузере.
- **`load`** возвращает объект, который в компоненте приходит как `data`.
- **`actions`** — объект обработчиков `POST`. Имя действия попадает в `action="?/имя"`.

Два режима работы формы:

1. **Без JS** — браузер отправляет обычный `POST`, SvelteKit рендерит страницу заново.
2. **С JS** — `use:enhance` перехватывает отправку и делает её через `fetch`, обновляя данные без
   перезагрузки.

У нас работают оба: форма без `use:enhance` тоже полностью рабочая.

---

## 3. Конфиги пакета `web`

### 3.1 `web/package.json`

```json
{
  "name": "web",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite dev --port 5173",
    "build": "vite build",
    "preview": "vite preview",
    "check": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json",
    "types": "openapi-typescript http://localhost:3000/docs/json -o src/lib/schema.d.ts"
  },
  "devDependencies": {
    "@sveltejs/adapter-node": "5.5.8",
    "@sveltejs/kit": "2.70.4",
    "@sveltejs/vite-plugin-svelte": "6.2.4",
    "@tailwindcss/vite": "4.3.5",
    "bpmn-js": "18.33.1",
    "openapi-typescript": "7.13.0",
    "svelte": "5.60.0",
    "svelte-check": "4.7.9",
    "tailwindcss": "4.3.5",
    "typescript": "5.9.3",
    "vite": "7.3.8"
  },
  "dependencies": {
    "cookie": "0.6.0"
  }
}
```

Команда `types` живёт в вебе, потому что генерирует файл внутри `web/src/lib/`. Запускать её нужно при
поднятом API.

`cookie` в зависимостях — не для кода, а для сборки: `@sveltejs/kit` приносит свою версию 0.6.0 внутрь
своего `node_modules`, а API тянет в корень `cookie@2` через `light-my-request`. Node, загружая
собранный сервер, идёт вверх по каталогам и находит корневую двойку, где нет `parse` — `vite build`
падает на шаге prerender. Явная зависимость кладёт 0.6.0 в `web/node_modules`, и сборка проходит.

### 3.2 `web/svelte.config.js`

```js
import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: { adapter: adapter() }
};

export default config;
```

`adapter-node` — сборка в обычное Node-приложение (`node build/index.js`), без платформы хостинга.
`vitePreprocess` — чтобы работал TypeScript внутри `.svelte`.

### 3.3 `web/vite.config.ts`

```ts
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()]
});
```

Порядок плагинов не важен, но `tailwindcss()` должен быть в списке — иначе Tailwind-классы не
превратятся в CSS.

### 3.4 `web/tsconfig.json`

```json
{
  "extends": "./.svelte-kit/tsconfig.json",
  "compilerOptions": {
    "allowJs": true,
    "checkJs": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "sourceMap": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "moduleResolution": "bundler"
  }
}
```

`.svelte-kit/tsconfig.json` генерируется командой `svelte-kit sync` — до первого запуска файла нет,
это нормально.

### 3.5 `web/src/app.html` и `web/src/app.css`

```html
<!doctype html>
<html lang="ru">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		%sveltekit.head%
	</head>
	<body data-sveltekit-preload-data="hover">
		<div style="display: contents">%sveltekit.body%</div>
	</body>
</html>
```

```css
@import 'tailwindcss';
```

Tailwind 4 подключается одной строкой. Никакого `tailwind.config.js` и директив `@tailwind base`
больше не нужно — конфигурация через CSS, если понадобится.

### 3.6 `web/src/routes/+layout.svelte`

```svelte
<script lang="ts">
	import '../app.css';
	let { children } = $props();
</script>

<header class="border-b bg-gray-50">
	<nav class="mx-auto flex max-w-5xl gap-4 p-3 text-sm">
		<a class="font-semibold" href="/">Документы</a>
	</nav>
</header>

{@render children()}
```

Это Svelte 5: `let { children } = $props()` и `{@render children()}` вместо `<slot />` из Svelte 4.
Если написать `export let` или `<slot />`, код не скомпилируется в runes-режиме.

В меню пока только «Документы»: ссылка на схему процесса появится в главе 06 вместе с самой страницей,
а до тех пор она вела бы на 404.

### 3.7 `web/.env`

```dotenv
PUBLIC_API_URL=http://localhost:3000
```

---

## 4. Типы из OpenAPI

### 4.1 Зачем

Руками описывать `DocumentCard` — значит держать два описания одного контракта. Рано или поздно они
разойдутся: API добавит поле, веб его не увидит.

`openapi-typescript` читает `/docs/json` и генерирует `web/src/lib/schema.d.ts` — типы всех путей,
тел и ответов.

### 4.2 Генерация

API должен быть запущен:

```bash
npm run dev --workspace api          # в отдельном терминале
npm run types --workspace web
```

Реальный вывод:

```
✨ openapi-typescript 7.13.0
🚀 http://localhost:3000/docs/json → src/lib/schema.d.ts [92.6ms]
```

### 4.3 `web/src/lib/types.ts`

```ts
import type { paths } from './schema';

export type DocumentStatus = 'draft' | 'on_approval' | 'approved' | 'rejected' | 'signed';

export type DocumentSummary =
	paths['/api/documents']['get']['responses'][200]['content']['application/json'][number];

export type DocumentCard =
	paths['/api/documents/{id}']['get']['responses'][200]['content']['application/json'];

export type CreatedDocument =
	paths['/api/documents']['post']['responses'][201]['content']['application/json'];
```

Как это читается: «возьми путь `/api/documents`, метод `get`, ответ `200`, тело `application/json`,
это массив — возьми элемент». Если API поменяет форму ответа, типы поменяются сами, и `svelte-check`
укажет места, где код сломался.

`DocumentStatus` объявлен руками, потому что это доменный тип, а не часть конкретного ответа; он
должен совпадать со значениями enum в БД.

`CreatedDocument` берётся из ответа `201` — руками такой тип не пишем, иначе `id` и `regNumber` разъедутся
с API при первом же изменении схемы.

### 4.4 `web/src/lib/api.ts`

Тонкая обёртка над `fetch`: база из env, заголовок актора, разбор ошибок в исключение.

Ошибка API — не класс, а обычный `Error` с полями `status` и `code`: в проекте функциональный
TypeScript, классы допустимы только у моделей Sequelize. Проверка в вызывающем коде идёт по `name`,
для этого есть гард `isApiError`.

Транспортный отказ `fetch` (сервер не ответил) тоже превращается в `ApiError` — со статусом `503` и
кодом `NETWORK`. Вызывающий код не разбирает, сеть это или HTTP-ошибка: обе приходят одинаково.
А вот отсутствие `PUBLIC_API_URL` — ошибка конфигурации, она пробрасывается как есть и даёт `500`.

```ts
import { env } from '$env/dynamic/public';
import type { CreatedDocument, DocumentCard, DocumentStatus, DocumentSummary } from './types';

export type ApiError = Error & { readonly status: number; readonly code: string };

/** Ошибка API — обычный Error с полями ответа: классы в своём коде не используем. */
function apiError(status: number, code: string, message: string): ApiError {
	const error = Object.assign(new Error(message), { status, code });
	error.name = 'ApiError';
	return error;
}

export function isApiError(error: unknown): error is ApiError {
	return error instanceof Error && error.name === 'ApiError';
}

function baseUrl(): string {
	const url = env.PUBLIC_API_URL;
	if (!url) throw new Error('Не задана переменная окружения PUBLIC_API_URL');
	return url;
}

async function request<T>(path: string, init?: RequestInit & { actor?: string }): Promise<T> {
	const headers = new Headers(init?.headers);
	headers.set('accept', 'application/json');
	if (init?.body) headers.set('content-type', 'application/json');
	if (init?.actor) headers.set('x-actor', init.actor);

	const url = new URL(path, baseUrl());

	let response: Response;
	try {
		response = await fetch(url, { ...init, headers });
	} catch {
		// fetch отклоняется, только когда ответа не было: сеть или недоступный сервер.
		throw apiError(503, 'NETWORK', 'Не удалось связаться с API');
	}

	if (!response.ok) {
		const payload = (await response.json().catch(() => null)) as
			| { code?: string; message?: string }
			| null;
		throw apiError(response.status, payload?.code ?? 'UNKNOWN', payload?.message ?? 'Ошибка API');
	}
	return (await response.json()) as T;
}

```

Почему `$env/dynamic/public`, а не `$env/dynamic/private`: SvelteKit не отдаёт переменные с префиксом
`PUBLIC_` через private-модули. Значение всё равно не секрет — это адрес API.

Дальше функции по одной на эндпоинт:

```ts
export function listDocuments(status?: DocumentStatus): Promise<DocumentSummary[]> {
	const query = status ? `?status=${status}` : '';
	return request<DocumentSummary[]>(`/api/documents${query}`);
}

export function getDocument(id: string): Promise<DocumentCard> {
	return request<DocumentCard>(`/api/documents/${id}`);
}

export function createDocument(title: string): Promise<CreatedDocument> {
	return request<CreatedDocument>('/api/documents', {
		method: 'POST',
		body: JSON.stringify({ title }),
		actor: 'user:demo'
	});
}
```

Функции версий, решений и подписи добавятся в главе 05; форма у них такая же.

### 4.5 `web/src/lib/statuses.ts`

```ts
import type { DocumentStatus } from './types';

export const DOCUMENT_STATUSES: DocumentStatus[] = [
	'draft',
	'on_approval',
	'approved',
	'rejected',
	'signed'
];

export const STATUS_TITLES: Record<DocumentStatus, string> = {
	draft: 'черновик',
	on_approval: 'на согласовании',
	approved: 'согласован',
	rejected: 'отклонён',
	signed: 'подписан'
};

export const ROLE_TITLES: Record<'lawyer' | 'economist', string> = {
	lawyer: 'юрист',
	economist: 'экономист'
};
```

`Record<DocumentStatus, string>` — не украшение: если в тип добавят статус, а подпись забудут,
TypeScript укажет на ошибку. Магические строки в разметке не нужны.

`DOCUMENT_STATUSES` — тот же список для вывода фильтров и для проверки query-параметра: сервер и
страница берут его из одного места, а не держат по копии.

---

## 5. Страница списка

### 5.1 `web/src/routes/+page.server.ts`

```ts
import { fail, redirect } from '@sveltejs/kit';
import { createDocument, isApiError, listDocuments } from '$lib/api';
import { DOCUMENT_STATUSES } from '$lib/statuses';
import type { DocumentStatus, CreatedDocument } from '$lib/types';
import type { Actions, PageServerLoad } from './$types';

function parseStatus(value: string | null): DocumentStatus | undefined {
	return DOCUMENT_STATUSES.find((status) => status === value);
}

export const load: PageServerLoad = async ({ url }) => {
	const status = parseStatus(url.searchParams.get('status'));
	try {
		return { documents: await listDocuments(status), status: status ?? null, loadError: null };
	} catch (error) {
		// Недоступный API приходит как ApiError со статусом 503; остальное — настоящая ошибка.
		if (isApiError(error)) return { documents: [], status: status ?? null, loadError: error.message };
		throw error;
	}
};

export const actions: Actions = {
	create: async ({ request }) => {
		const data = await request.formData();
		const title = String(data.get('title') ?? '').trim();
		if (title.length < 3) return fail(400, { error: 'Название короче 3 символов', title });

		let created: CreatedDocument;
		try {
			created = await createDocument(title);
		} catch (error) {
			if (isApiError(error)) return fail(error.status, { error: error.message, title });
			throw error;
		}

		redirect(303, `/documents/${created.id}`);
	}
};
```

Разбор:

- `load` получает `url` и читает query-параметр `status`;
- `parseStatus` не даёт передать в API произвольную строку (иначе получим 400 и пустую страницу);
- `actions.create` читает форму, валидирует длину **до** похода в API (быстрый ответ без сети);
- `redirect(303, …)` — «после POST перейди на GET»;
- `fail(status, data)` возвращает данные, которые в компоненте окажутся в `form`;
- `load` тоже ловит сбой: если API недоступен, страница покажет пустую таблицу и сообщение, а не
  трассировку; без этого `POST` вернул бы `fail`, но повторный рендер страницы всё равно упал бы;
- ошибка API превращается в `fail` с тем же статусом и текстом — так пользователь видит «Документ
  подписан и не может быть изменён», а не «500»; `isApiError` отличает её от остальных ошибок, чтобы
  настоящий сбой не превратился в «400»;
- транспортный отказ приходит тем же `ApiError` (`503`, `NETWORK`), поэтому отдельной ветки не нужно;
  POST не повторяется — API мог сохранить документ до обрыва;
- `redirect` стоит **после** `try`, а не внутри: так его исключение не проходит через `catch` вовсе.

Обратите внимание: `redirect` и `fail` — это **не** исключения для try/catch. `redirect` внутри
`try` поймать нельзя случайно? Можно — поэтому в SvelteKit `redirect` бросает специальный объект, а
`catch` должен проверять `instanceof ApiError`, что мы и делаем.

### 5.2 `web/src/routes/+page.svelte`

```svelte
<script lang="ts">
	import { untrack } from 'svelte';
	import { DOCUMENT_STATUSES, ROLE_TITLES, STATUS_TITLES } from '$lib/statuses';

	let { data, form } = $props();
	let title = $state(untrack(() => form?.title ?? ''));
</script>

<svelte:head><title>Документы</title></svelte:head>

<main class="mx-auto max-w-5xl p-6">
	<h1 class="text-2xl font-bold">Документы</h1>

	{#if form?.error}
		<p class="mt-4 text-red-600" data-testid="form-error">{form.error}</p>
	{/if}

	<form method="POST" action="?/create" class="mt-4 flex items-end gap-2">
		<label class="flex flex-col text-sm">
			Название
			<input name="title" bind:value={title} class="mt-1 rounded border px-2 py-1" />
		</label>
		<button class="rounded bg-blue-600 px-3 py-2 text-white" data-testid="create-submit">Создать</button>
	</form>

	{#if data.loadError}
		<p class="mt-4 text-red-600" data-testid="load-error">{data.loadError}</p>
	{/if}

	<nav class="mt-4 flex gap-3 text-sm">
		<a href="/" class:font-bold={!data.status}>все</a>
		{#each DOCUMENT_STATUSES as status}
			<a href="/?status={status}" class:font-bold={data.status === status}>{STATUS_TITLES[status]}</a>
		{/each}
	</nav>

	<table class="mt-4 w-full border-collapse text-sm">
		<thead>
			<tr class="border-b text-left">
				<th scope="col" class="py-2">Номер</th>
				<th scope="col">Название</th>
				<th scope="col">Версия</th>
				<th scope="col">Статус</th>
				<th scope="col">Ждёт</th>
			</tr>
		</thead>
		<tbody>
			{#each data.documents as doc (doc.id)}
				<tr class="border-b" data-testid="document-row">
					<td class="py-2"><a class="text-blue-700" href="/documents/{doc.id}">{doc.regNumber}</a></td>
					<td>{doc.title}</td>
					<td>{doc.currentVersion}</td>
					<td data-testid="row-status">{STATUS_TITLES[doc.status]}</td>
					<td>{doc.waitingFor.map((role) => ROLE_TITLES[role]).join(', ') || '—'}</td>
				</tr>
			{:else}
				<tr><td class="py-2 text-gray-500" colspan="5">Документов нет</td></tr>
			{/each}
		</tbody>
	</table>
</main>
```

Что здесь важно:

- **`{#each … as doc (doc.id)}`** — ключ по id, чтобы Svelte переиспользовал строки правильно;
- **`bind:value={title}`** — см. грабли ниже, это не стилистика;
- **`class:font-bold={…}`** — условный класс, не нужен `class={cond ? '…' : ''}`;
- **`data-testid`** — стабильные селекторы для Playwright: вёрстка может меняться, тесты нет;
- **`untrack(() => form?.title ?? '')`** — берём начальное значение один раз и не подписываемся на
  изменения `form`;
- **`{:else}` у `{#each}`** — пустое состояние: при нуле документов в таблице появляется строка
  «Документов нет», а не голая шапка;
- **`data.loadError`** — сообщение о недоступном API стоит над фильтрами, рядом с формой, которая
  продолжает работать.

---

## 6. Проверка

```bash
npm run dev          # из корня: api :3000, web :5173
```

1. Откройте `http://localhost:5173` — таблица документов (возможно, пустая).
2. Введите название длиннее трёх символов, нажмите «Создать» — должно перебросить на карточку
   `/documents/<id>` (она появится в главе 05, пока достаточно, что редирект произошёл).
3. Вернитесь на список — документ в таблице, статус «черновик», версия 1.
4. Введите одну букву и нажмите «Создать» — текст ошибки над формой, введённое не потерялось.
5. Кликните «на согласовании» — URL получит `?status=on_approval`, таблица отфильтруется.

Проверка в curl (если хочется без браузера):

```bash
curl -s -H 'Accept: text/html' -X POST -d 'title=Приказ' \
  -H 'content-type: application/x-www-form-urlencoded' \
  'http://localhost:5173/?/create' -D - -o /dev/null | grep -i '^location'
# location: /documents/<uuid>
```

`content-type` обязателен: без него SvelteKit отвечает `415 Unsupported Media Type` (защита от
подделки запросов).

---

## 7. Грабли этапа

| Симптом | Причина | Лечение |
|---|---|---|
| Введённый текст пропадает после отправки формы | `value={…}` перетирается при гидратации | `bind:value` + `$state` (проверено) |
| `Warn: This reference only captures the initial value of 'form'` | `$state(form?.…)` читает проп один раз | обернуть в `untrack(() => …)` |
| `415 Unsupported Media Type` на POST из curl | нет `content-type` | `-H 'content-type: application/x-www-form-urlencoded'` |
| `Cannot find module '$lib/types'` / типы `undefined` | не сгенерирован `schema.d.ts` или у эндпоинта нет схемы ответа | `npm run types --workspace web`; проверить `/docs/json` |
| `Import … from '$lib/x.ts'` падает в `.svelte` | в вебе импорты без расширения | `$lib/x` |
| Tailwind-классы не применяются | плагин не подключён или нет `@import 'tailwindcss'` | проверить `vite.config.ts` и `app.css` |
| `Не задана переменная окружения PUBLIC_API_URL` | нет `web/.env` | создать, перезапустить dev |
| `npm run dev` падает с `EADDRINUSE :5173` | висит предыдущий процесс | `ss -ltnp \| grep 5173`, убить |
| `vite build` падает с `does not provide an export named 'parse'` | в корне `node_modules` лежит `cookie@2` от API, kit ждёт 0.6 | `"cookie": "0.6.0"` в `web/package.json` |

---

## 8. Что дальше

[05-web-card.md](05-web-card.md): карточка документа, кнопки по статусу, формы решений и показ
ошибок API.
