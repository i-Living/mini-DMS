# Глава 06. BPMN: схема процесса и подсветка шага

**Этап 5 плана, ~30 минут.**
После этой главы страница `/process?documentId=…` рисует схему согласования и подсвечивает шаг,
соответствующий статусу документа.

---

## 1. Что осваиваем

| Понятие | Зачем |
|---|---|
| BPMN 2.0 | нотация, на которой говорят с бизнесом |
| `userTask`, `exclusiveGateway`, `startEvent`, `endEvent`, `sequenceFlow` | элементы нашей схемы |
| BPMN DI | координаты фигур: без них схема не нарисуется |
| bpmn-js Viewer | рендер схемы в браузере |
| `canvas.addMarker` | подсветка элемента |
| динамический `import()` | библиотека работает только в браузере, SSR её сломает |
| `:global()` в Svelte | стили для DOM, который создал не Svelte |

---

## 2. Зачем схема, если переходы уже в коде

Модель и исполнение — разные вещи:

- **BPMN-модель** — карта процесса: как договорились с бизнесом, где согласования, где шлюз, чем кончается.
- **Код** — исполнитель: конечный автомат из главы 03.

Движок (Camunda) здесь избыточен: два согласования и один шлюз. Но модель полезна — по ней проверяют
корректность и по ней же подсвечивают «где мы сейчас». Источник истины — данные в БД, схема лишь
отражает их.

На интервью это формулируется так: «Модель BPMN — контракт с бизнесом и способ показать шаг;
исполняет переходы свой автомат, потому что движок ради двух согласований — лишняя инфраструктура».

---

## 3. Идентификаторы элементов

Они фиксированы в `AGENTS.md` и на них завязан маппинг статусов:

| id | Что это |
|---|---|
| `start` | старт процесса |
| `task_draft` | черновик и версии |
| `task_lawyer` | согласование юриста |
| `task_economist` | согласование экономиста |
| `gateway_all_approved` | шлюз «все согласования?» |
| `task_sign` | подпись |
| `end_signed` | конец «подписан» |
| `end_rejected` | конец «отклонён» |

Параллельность двух согласований выражена двумя исходящими потоками из `task_draft`; сходятся они в
эксклюзивном шлюзе.

---

## 4. `docs/process.bpmn`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
	xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
	xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
	xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
	id="Definitions_1" targetNamespace="http://sibedge.local/sed">
	<bpmn:process id="approval_process" name="Согласование документа" isExecutable="false">
		<bpmn:startEvent id="start" name="Документ создан">
			<bpmn:outgoing>flow_start_draft</bpmn:outgoing>
		</bpmn:startEvent>
		<bpmn:userTask id="task_draft" name="Черновик и версии">
			<bpmn:incoming>flow_start_draft</bpmn:incoming>
			<bpmn:outgoing>flow_draft_lawyer</bpmn:outgoing>
			<bpmn:outgoing>flow_draft_economist</bpmn:outgoing>
		</bpmn:userTask>
		<bpmn:userTask id="task_lawyer" name="Согласование юриста">
			<bpmn:incoming>flow_draft_lawyer</bpmn:incoming>
			<bpmn:outgoing>flow_lawyer_gateway</bpmn:outgoing>
		</bpmn:userTask>
		<bpmn:userTask id="task_economist" name="Согласование экономиста">
			<bpmn:incoming>flow_draft_economist</bpmn:incoming>
			<bpmn:outgoing>flow_economist_gateway</bpmn:outgoing>
		</bpmn:userTask>
		<bpmn:exclusiveGateway id="gateway_all_approved" name="Все согласования?">
			<bpmn:incoming>flow_lawyer_gateway</bpmn:incoming>
			<bpmn:incoming>flow_economist_gateway</bpmn:incoming>
			<bpmn:outgoing>flow_gateway_sign</bpmn:outgoing>
			<bpmn:outgoing>flow_gateway_rejected</bpmn:outgoing>
		</bpmn:exclusiveGateway>
		<bpmn:userTask id="task_sign" name="Подпись">
			<bpmn:incoming>flow_gateway_sign</bpmn:incoming>
			<bpmn:outgoing>flow_sign_end</bpmn:outgoing>
		</bpmn:userTask>
		<bpmn:endEvent id="end_signed" name="Подписан">
			<bpmn:incoming>flow_sign_end</bpmn:incoming>
		</bpmn:endEvent>
		<bpmn:endEvent id="end_rejected" name="Отклонён">
			<bpmn:incoming>flow_gateway_rejected</bpmn:incoming>
		</bpmn:endEvent>
		<bpmn:sequenceFlow id="flow_start_draft" sourceRef="start" targetRef="task_draft" />
		<bpmn:sequenceFlow id="flow_draft_lawyer" sourceRef="task_draft" targetRef="task_lawyer" />
		<bpmn:sequenceFlow id="flow_draft_economist" sourceRef="task_draft" targetRef="task_economist" />
		<bpmn:sequenceFlow id="flow_lawyer_gateway" sourceRef="task_lawyer" targetRef="gateway_all_approved" />
		<bpmn:sequenceFlow id="flow_economist_gateway" sourceRef="task_economist" targetRef="gateway_all_approved" />
		<bpmn:sequenceFlow id="flow_gateway_sign" sourceRef="gateway_all_approved" targetRef="task_sign" />
		<bpmn:sequenceFlow id="flow_gateway_rejected" sourceRef="gateway_all_approved" targetRef="end_rejected" />
		<bpmn:sequenceFlow id="flow_sign_end" sourceRef="task_sign" targetRef="end_signed" />
	</bpmn:process>
	<bpmndi:BPMNDiagram id="BPMNDiagram_1">
		<bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="approval_process">
			<bpmndi:BPMNShape id="start_di" bpmnElement="start">
				<dc:Bounds x="152" y="182" width="36" height="36" />
				<bpmndi:BPMNLabel><dc:Bounds x="110" y="225" width="120" height="14" /></bpmndi:BPMNLabel>
			</bpmndi:BPMNShape>
			<bpmndi:BPMNShape id="task_draft_di" bpmnElement="task_draft">
				<dc:Bounds x="240" y="160" width="100" height="80" />
			</bpmndi:BPMNShape>
			<bpmndi:BPMNShape id="task_lawyer_di" bpmnElement="task_lawyer">
				<dc:Bounds x="430" y="80" width="100" height="80" />
			</bpmndi:BPMNShape>
			<bpmndi:BPMNShape id="task_economist_di" bpmnElement="task_economist">
				<dc:Bounds x="430" y="240" width="100" height="80" />
			</bpmndi:BPMNShape>
			<bpmndi:BPMNShape id="gateway_di" bpmnElement="gateway_all_approved" isMarkerVisible="true">
				<dc:Bounds x="610" y="175" width="50" height="50" />
				<bpmndi:BPMNLabel><dc:Bounds x="575" y="143" width="120" height="27" /></bpmndi:BPMNLabel>
			</bpmndi:BPMNShape>
			<bpmndi:BPMNShape id="task_sign_di" bpmnElement="task_sign">
				<dc:Bounds x="720" y="160" width="100" height="80" />
			</bpmndi:BPMNShape>
			<bpmndi:BPMNShape id="end_signed_di" bpmnElement="end_signed">
				<dc:Bounds x="880" y="182" width="36" height="36" />
				<bpmndi:BPMNLabel><dc:Bounds x="863" y="225" width="70" height="14" /></bpmndi:BPMNLabel>
			</bpmndi:BPMNShape>
			<bpmndi:BPMNShape id="end_rejected_di" bpmnElement="end_rejected">
				<dc:Bounds x="722" y="320" width="36" height="36" />
				<bpmndi:BPMNLabel><dc:Bounds x="704" y="363" width="72" height="14" /></bpmndi:BPMNLabel>
			</bpmndi:BPMNShape>
			<bpmndi:BPMNEdge id="flow_start_draft_di" bpmnElement="flow_start_draft">
				<di:waypoint x="188" y="200" />
				<di:waypoint x="240" y="200" />
			</bpmndi:BPMNEdge>
			<bpmndi:BPMNEdge id="flow_draft_lawyer_di" bpmnElement="flow_draft_lawyer">
				<di:waypoint x="340" y="200" />
				<di:waypoint x="390" y="200" />
				<di:waypoint x="390" y="120" />
				<di:waypoint x="430" y="120" />
			</bpmndi:BPMNEdge>
			<bpmndi:BPMNEdge id="flow_draft_economist_di" bpmnElement="flow_draft_economist">
				<di:waypoint x="340" y="200" />
				<di:waypoint x="390" y="200" />
				<di:waypoint x="390" y="280" />
				<di:waypoint x="430" y="280" />
			</bpmndi:BPMNEdge>
			<bpmndi:BPMNEdge id="flow_lawyer_gateway_di" bpmnElement="flow_lawyer_gateway">
				<di:waypoint x="530" y="120" />
				<di:waypoint x="635" y="120" />
				<di:waypoint x="635" y="175" />
			</bpmndi:BPMNEdge>
			<bpmndi:BPMNEdge id="flow_economist_gateway_di" bpmnElement="flow_economist_gateway">
				<di:waypoint x="530" y="280" />
				<di:waypoint x="635" y="280" />
				<di:waypoint x="635" y="225" />
			</bpmndi:BPMNEdge>
			<bpmndi:BPMNEdge id="flow_gateway_sign_di" bpmnElement="flow_gateway_sign">
				<di:waypoint x="660" y="200" />
				<di:waypoint x="720" y="200" />
			</bpmndi:BPMNEdge>
			<bpmndi:BPMNEdge id="flow_gateway_rejected_di" bpmnElement="flow_gateway_rejected">
				<di:waypoint x="635" y="225" />
				<di:waypoint x="635" y="338" />
				<di:waypoint x="722" y="338" />
			</bpmndi:BPMNEdge>
			<bpmndi:BPMNEdge id="flow_sign_end_di" bpmnElement="flow_sign_end">
				<di:waypoint x="820" y="200" />
				<di:waypoint x="880" y="200" />
			</bpmndi:BPMNEdge>
		</bpmndi:BPMNPlane>
	</bpmndi:BPMNDiagram>
</bpmn:definitions>
```

Что важно в этом файле:

- **`isExecutable="false"`** — честно: движок это не исполняет.
- **`<bpmn:incoming>`/`<bpmn:outgoing>`** у задач — связи «кто с кем», без них схема невалидна.
- **`BPMNShape`/`BPMNEdge`** — координаты и точки линий (BPMN DI). Их можно получить из bpmn.io
  Modeler: нарисовать мышью и сохранить. Руками тоже можно, но проще нарисовать.
- **Ветки по умолчанию у шлюза нет.** `default` не ставим: обе ветки равноправны, отклонение —
  явное решение по правилу «не все согласования согласованы», а не «всё остальное». Без атрибута
  bpmn-js не рисует засечку у начала стрелки «Отклонён» — она читается как шум.

Файл в репозитории один: `docs/process.bpmn`. Страница импортирует его как строку
(`import xml from '../../../../docs/process.bpmn?raw'`), поэтому копия в `web/static/` не нужна:
правка модели сразу попадает в сборку, а неверный путь — ошибка сборки, а не 404 в браузере.

---

## 5. Серверная часть страницы

### 5.1 Маппинг статус → элементы

В `web/src/lib/statuses.ts` добавьте:

```ts
/** Статус → id элементов BPMN, которые подсвечиваются. */
export const STATUS_TO_BPMN: Record<DocumentStatus, string[]> = {
	draft: ['task_draft'],
	on_approval: ['task_lawyer', 'task_economist'],
	approved: ['task_sign'],
	rejected: ['end_rejected'],
	signed: ['end_signed']
};
```

Массив, а не одна строка: на согласовании подсвечиваются обе задачи согласований.

### 5.2 `web/src/routes/process/+page.server.ts`

```ts
import { getDocument, isApiError } from '$lib/api';
import { STATUS_TO_BPMN } from '$lib/statuses';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const documentId = url.searchParams.get('documentId');
	if (!documentId) return { document: null, activeIds: [] as string[], loadError: null };

	try {
		const document = await getDocument(documentId);
		return {
			document: { id: document.id, regNumber: document.regNumber, status: document.status },
			activeIds: STATUS_TO_BPMN[document.status],
			loadError: null
		};
	} catch (err) {
		// Схема полезна и без документа: показываем её, а ошибку API — текстом над ней.
		if (isApiError(err)) {
			return { document: null, activeIds: [] as string[], loadError: err.message };
		}
		throw err;
	}
};
```

Страница работает и без `documentId` — просто показывает схему без подсветки.

Ошибку API `load` не выбрасывает, а отдаёт текстом (`loadError`): схема полезна и сама по себе, поэтому
при удалённом документе или лежащем API страница рисует модель и пишет причину над ней, как список в
главе 04. Исключение — не-`ApiError`: такие ошибки (`PUBLIC_API_URL` не задан, битый JSON) пробрасываем,
иначе они замаскируются под «документ не найден».

Теперь верните две ссылки, убранные до появления маршрута (в меню и в шапке карточки):

```svelte
<!-- web/src/routes/documents/[id]/+page.svelte -->
<p class="mt-1 text-sm text-gray-600" data-testid="meta">
	Статус: <strong data-testid="status">{STATUS_TITLES[doc.status]}</strong>, версия {doc.currentVersion}
	· <a class="text-blue-700" href="/process?documentId={doc.id}">показать процесс</a>
</p>
```

И пункт меню, убранный в главе 04:

```svelte
<nav class="mx-auto flex max-w-5xl gap-4 p-3 text-sm">
	<a class="font-semibold" href="/">Документы</a>
	<a href="/process">Схема процесса</a>
</nav>
```

---

## 6. Страница

### 6.1 `web/src/routes/process/+page.svelte`

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	// Модель живёт в docs/ и подключается как строка: второй копии нет, ошибка пути — ошибка сборки.
	import xml from '../../../../docs/process.bpmn?raw';
	import { STATUS_TITLES } from '$lib/statuses';
	import type { PageProps } from './$types';

	type BpmnCanvas = {
		zoom: (value: string) => void;
		addMarker: (id: string, className: string) => void;
		removeMarker: (id: string, className: string) => void;
	};
	type BpmnViewerInstance = {
		importXML: (xml: string) => Promise<unknown>;
		get: (name: string) => unknown;
		destroy: () => void;
	};

	let { data }: PageProps = $props();
	let container: HTMLDivElement;
	let error = $state<string | null>(null);
	let viewer = $state<BpmnViewerInstance | null>(null);
	// Подсветку держим отдельно: при переходе между документами поиск по ?documentId меняется,
	// компонент не пересоздаётся, а шаг должен переехать.
	let marked: string[] = [];

	$effect(() => {
		const activeIds = data.activeIds;
		if (!viewer) return;
		const canvas = viewer.get('canvas') as BpmnCanvas;
		for (const id of marked) canvas.removeMarker(id, 'active');
		for (const id of activeIds) canvas.addMarker(id, 'active');
		marked = activeIds;
	});

	onMount(() => {
		let cancelled = false;

		(async () => {
			try {
				const { default: BpmnViewer } = await import('bpmn-js/lib/Viewer');
				if (cancelled) return;
				const instance = new BpmnViewer({ container }) as BpmnViewerInstance;
				await instance.importXML(xml);
				const canvas = instance.get('canvas') as BpmnCanvas;
				canvas.zoom('fit-viewport');
				viewer = instance;
			} catch (cause) {
				error = cause instanceof Error ? cause.message : String(cause);
			}
		})();

		return () => {
			cancelled = true;
			viewer?.destroy();
			viewer = null;
		};
	});
</script>

<svelte:head><title>Схема процесса</title></svelte:head>

<main class="mx-auto max-w-5xl p-6">
	<h1 class="text-2xl font-bold">Схема согласования</h1>
	{#if data.document}
		<p class="mt-1 text-sm text-gray-600" data-testid="meta">
			{data.document.regNumber} · статус: <strong data-testid="status"
				>{STATUS_TITLES[data.document.status]}</strong
			>
		</p>
	{:else}
		<p class="mt-1 text-sm text-gray-600">Схема без подсветки: откройте её из карточки документа.</p>
	{/if}
	{#if data.loadError}
		<p class="mt-2 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-700" data-testid="load-error">
			{data.loadError}
		</p>
	{/if}
	{#if error}<p class="mt-2 text-red-600">{error}</p>{/if}
	<div
		bind:this={container}
		class="mt-4 h-[420px] w-full rounded border bg-white"
		role="img"
		aria-label="Схема процесса согласования"
		data-testid="bpmn"
	></div>
</main>

<style>
	:global(.djs-element.active .djs-visual > :nth-child(1)) {
		stroke: #2563eb !important;
		stroke-width: 2.5px !important;
	}
</style>
```

### 6.2 Почему динамический импорт

`bpmn-js` при загрузке обращается к `window`/`document`. При SSR (SvelteKit рендерит страницу на
сервере) этих объектов нет, и импорт на верхнем уровне уронил бы страницу.

`import('bpmn-js/lib/Viewer')` внутри `onMount` выполняется только в браузере. Vite при этом выносит
библиотеку в отдельный чанк — она не попадает в основной бандл.

XML модели — обычная строка, `window` ей не нужен, поэтому `?raw`-импорт стоит на верхнем уровне и
работает при SSR. Раньше здесь был `fetch('/process.bpmn')`, а модель лежала дважды
(`docs/process.bpmn` и копия `web/static/process.bpmn`): браузеру отдавалась статика, синхронность
файлов держалась на дисциплине, а забытая копия давала 404 уже в браузере. Теперь источник один, и
неверный путь ловит сборка.

### 6.3 Почему приведение типов

У `bpmn-js` есть свои `.d.ts`, но `viewer.get('canvas')` возвращает `unknown` (вьюер не знает, что
за сервис запросили). Поэтому объявлены два маленьких локальных типа — ровно те методы, которые мы
используем. Это лучше, чем `any`: опечатка в имени метода будет ошибкой компиляции.

### 6.4 Почему `:global()`

Классы `.djs-element` создаёт bpmn-js, а не Svelte. Без `:global()` Svelte добавит к селектору
свой хеш и правило не сработает. `!important` нужен, потому что bpmn-js рисует stroke инлайновым
стилем.

### 6.5 Почему подсветка в `$effect`, а не в `onMount`

При переходе `/process?documentId=A` → `/process?documentId=B` SvelteKit меняет только `data`:
компонент не пересоздаётся, и `onMount` второй раз не сработает — подсветка осталась бы от прошлого
документа. `$effect` срабатывает на изменение `data.activeIds`, снимает прежние маркеры через
`removeMarker` и ставит новые.

### 6.6 Что делает `addMarker`

`canvas.addMarker(id, 'active')` добавляет элементу CSS-класс `active`. Дальше работает наше правило.
Если id нет в схеме, bpmn-js молча ничего не сделает — поэтому опечатка в `STATUS_TO_BPMN` не даёт
ошибки, а просто не подсвечивает. Проверять надо глазами.

---

## 7. Проверка

1. Копировать модель никуда не нужно: страница импортирует `docs/process.bpmn` как строку.
2. Откройте `http://localhost:5173/process` — схема без подсветки.
3. Откройте карточку документа на согласовании → ссылка «показать процесс» → подсвечены обе задачи
   согласований (`task_lawyer`, `task_economist`).
4. Проверьте остальные статусы:

   | Статус | Должно подсветиться |
   |---|---|
   | `draft` | `task_draft` |
   | `on_approval` | `task_lawyer`, `task_economist` |
   | `approved` | `task_sign` |
   | `rejected` | `end_rejected` |
   | `signed` | `end_signed` |

5. Проверка через Playwright (одноразовый скрипт, не тест):

   ```js
   import { chromium } from '@playwright/test';

   const browser = await chromium.launch();
   const page = await browser.newPage();
   const errors = [];
   page.on('pageerror', (error) => errors.push(error.message));

   await page.goto(`http://localhost:5173/process?documentId=${process.argv[2]}`);
   await page.waitForSelector('.djs-element', { timeout: 15000 });
   console.log({
     active: await page
       .locator('.djs-element.active')
       .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-element-id'))),
     errors
   });
   await browser.close();
   ```

   Реальный вывод для документа на согласовании:

   ```
   { active: [ 'task_lawyer', 'task_economist' ], errors: [] }
   ```

---

## 8. Грабли этапа

| Симптом | Причина | Лечение |
|---|---|---|
| `ReferenceError: window is not defined` при загрузке `/process` | `bpmn-js` импортирован на верхнем уровне | импорт внутри `onMount` |
| Ошибка сборки «Could not resolve … docs/process.bpmn» | неверный путь `?raw`-импорта | проверить путь от `+page.svelte` до `docs/` |
| В dev 403 на `/@fs/…/docs/process.bpmn` | Vite не разрешено читать выше корня `web/` | `allow: [fileURLToPath(new URL('../docs', import.meta.url))]` в `web/vite.config.ts` |
| Подсветки нет | в `addMarker` переданы чужие id | сверить с `docs/process.bpmn` |
| Класс есть, цвет не меняется | правило без `:global()` или без `!important` | как в примере выше |
| Схема вылезает за контейнер | нет высоты у контейнера | `h-[420px]` и `zoom('fit-viewport')` |
| `Uncaught (in promise) Error: no process or collaboration to display` | в XML нет `<bpmn:process>` | проверить файл модели |

---

## 9. Что дальше

[07-acceptance.md](07-acceptance.md): Playwright на семь сценариев, скрипт протокола испытаний,
README и финальная проверка Definition of Done.
