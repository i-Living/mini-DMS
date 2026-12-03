<script lang="ts">
	import { onMount } from 'svelte';
	import { STATUS_TITLES } from '$lib/statuses';
	import type { PageProps } from './$types';

	type BpmnCanvas = {
		zoom: (value: string) => void;
		addMarker: (id: string, className: string) => void;
	};
	type BpmnViewerInstance = {
		importXML: (xml: string) => Promise<unknown>;
		get: (name: string) => unknown;
		destroy: () => void;
	};

	let { data }: PageProps = $props();
	let container: HTMLDivElement;
	let error = $state<string | null>(null);

	onMount(() => {
		let viewer: BpmnViewerInstance | null = null;
		let cancelled = false;

		(async () => {
			try {
				const [{ default: BpmnViewer }, xml] = await Promise.all([
					import('bpmn-js/lib/Viewer'),
					fetch('/process.bpmn').then((response) => response.text())
				]);
				if (cancelled) return;
				const instance = new BpmnViewer({ container }) as BpmnViewerInstance;
				await instance.importXML(xml);
				const canvas = instance.get('canvas') as BpmnCanvas;
				canvas.zoom('fit-viewport');
				for (const id of data.activeIds) canvas.addMarker(id, 'active');
				viewer = instance;
			} catch (cause) {
				error = cause instanceof Error ? cause.message : String(cause);
			}
		})();

		return () => {
			cancelled = true;
			viewer?.destroy();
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
		data-testid="bpmn"
	></div>
</main>

<style>
	:global(.djs-element.active .djs-visual > :nth-child(1)) {
		stroke: #2563eb !important;
		stroke-width: 2.5px !important;
	}
</style>
