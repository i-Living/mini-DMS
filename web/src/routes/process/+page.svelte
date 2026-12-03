<script lang="ts">
	import { onMount } from 'svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import type { PageProps } from './$types';

	type BpmnCanvas = {
		zoom: { (): number; (value: number | 'fit-viewport'): void };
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
				const [{ default: BpmnViewer }, xml] = await Promise.all([
					import('bpmn-js/lib/Viewer'),
					fetch('/process.bpmn').then((response) => {
						if (!response.ok) throw new Error(`Не удалось загрузить схему: ${response.status}`);
						return response.text();
					})
				]);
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

	function canvas(): BpmnCanvas | null {
		return viewer ? (viewer.get('canvas') as BpmnCanvas) : null;
	}

	function zoom(factor: number): void {
		const instance = canvas();
		if (!instance) return;
		// Те же пределы, что у bpmn-js: схема не должна уехать в точку или раздуться.
		const next = Math.min(4, Math.max(0.2, instance.zoom() * factor));
		instance.zoom(next);
	}

	function fit(): void {
		canvas()?.zoom('fit-viewport');
	}
</script>

<svelte:head><title>Схема процесса — мини-сэд</title></svelte:head>

<div class="flex h-full flex-col px-5 pb-5">
	<header class="flex flex-wrap items-end justify-between gap-4 pb-4 pt-5">
		<div class="min-w-0">
			<h1 class="text-[22px] font-semibold tracking-[-0.4px]">Схема процесса</h1>
			{#if data.document}
				<p class="mt-1.5 truncate font-mono text-[11px] text-muted">
					{data.document.regNumber} · {data.document.title}
				</p>
			{:else}
				<p class="mt-1.5 font-mono text-[11px] text-muted">
					без подсветки — откройте схему со страницы документа
				</p>
			{/if}
		</div>

		{#if data.document}
			<div class="flex flex-wrap items-center gap-2.5">
				<StatusPill status={data.document.status} testid="status" />
				<a class="btn btn-ghost" href="/documents/{data.document.id}">к документу →</a>
			</div>
		{/if}
	</header>

	{#if data.loadError}
		<p
			class="mb-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-[12px] text-danger"
			data-testid="load-error">{data.loadError}</p
		>
	{/if}
	{#if error}
		<p class="mb-3 text-[12px] text-danger">{error}</p>
	{/if}

	<section
		class="bpmn-canvas flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line"
	>
		<div
			bind:this={container}
			class="min-h-[380px] flex-1"
			role="img"
			aria-label="Схема процесса согласования"
			data-testid="bpmn"
		></div>

		<div
			class="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface2 px-3.5 py-2.5"
		>
			<div class="flex flex-wrap items-center gap-[18px] text-[10px] text-muted">
				<span class="flex items-center gap-1.5">
					<span
						class="h-2.5 w-2.5 rounded-[2px] border"
						style="background: #fff4dc; border-color: #d99000"
					></span>
					активный шаг
				</span>
				<span class="flex items-center gap-1.5">
					<span
						class="h-2.5 w-2.5 rounded-[2px] border"
						style="background: #ffffff; border-color: #222222"
					></span>
					этап процесса
				</span>
				<span class="font-mono text-[9.5px] text-dim">docs/process.bpmn · bpmn-js 18</span>
			</div>

			<div class="flex shrink-0 items-center gap-1 rounded-md border border-line px-1 py-0.5">
				<button
					type="button"
					class="icon-btn"
					aria-label="Уменьшить масштаб"
					title="Уменьшить масштаб"
					onclick={() => zoom(1 / 1.15)}>−</button
				>
				<button
					type="button"
					class="icon-btn"
					aria-label="Увеличить масштаб"
					title="Увеличить масштаб"
					onclick={() => zoom(1.15)}>+</button
				>
				<button
					type="button"
					class="icon-btn"
					aria-label="Вписать схему"
					title="Вписать схему"
					onclick={fit}>⤢</button
				>
			</div>
		</div>
	</section>
</div>

<style>
	/* Единственная кастомизация штатного рендера bpmn-js: маркер active уже ставится из кода. */
	:global(.djs-element.active .djs-visual > :nth-child(1)) {
		fill: #fff4dc !important;
		stroke: #d99000 !important;
	}
</style>
