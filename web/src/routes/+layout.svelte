<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import { ACTOR } from '$lib/api';
	import { awaitingDecision, documents, formatClock } from '$lib/format';
	import { DOCUMENT_STATUSES, STATUS_TITLES } from '$lib/statuses';
	import type { DocumentStatus } from '$lib/types';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let now = $state<Date | null>(null);
	onMount(() => {
		now = new Date();
		const timer = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(timer);
	});
	const clock = $derived(now ? formatClock(now) : '—');

	const path = $derived(page.url.pathname);
	const pageData = $derived(
		page.data as { document?: { id?: string; regNumber?: string }; activeIds?: string[] }
	);
	const crumb = $derived(
		path === '/'
			? 'Документы'
			: path.startsWith('/documents')
				? `Документы › ${pageData.document?.regNumber ?? 'Карточка'}`
				: path.startsWith('/process')
					? 'Документы › Схема процесса'
					: 'Документы'
	);
	const docsActive = $derived(!path.startsWith('/process'));
	const processActive = $derived(path.startsWith('/process'));

	const counts = $derived(data.counts);
	const countsUnknown = $derived(Boolean(data.countsError));
	const onList = $derived(path === '/');
	const activeStatus = $derived.by((): DocumentStatus | null => {
		if (!onList) return null;
		const value = page.url.searchParams.get('status');
		return DOCUMENT_STATUSES.find((status) => status === value) ?? null;
	});

	const apiHost = $derived.by(() => {
		try {
			return new URL(data.apiUrl).host;
		} catch {
			return data.apiUrl || '—';
		}
	});
	const health = $derived(path === '/' ? `api ${apiHost} · postgres 16` : '');
	const statusLeft = $derived(
		path === '/'
			? health
			: path.startsWith('/documents')
				? `api ${apiHost} · документ ${pageData.document?.regNumber ?? '—'}`
				: 'docs/process.bpmn · approval_process · 8 элементов'
	);
	const statusRight = $derived(
		path === '/'
			? countsUnknown
				? 'счётчики недоступны'
				: `${documents(counts.all)} · ${awaitingDecision(counts.waiting)}`
			: path.startsWith('/documents')
				? `x-actor: ${ACTOR}`
				: `активно: ${(pageData.activeIds ?? []).join(', ') || '—'}`
	);
</script>

<div class="flex h-dvh flex-col overflow-hidden bg-bg text-text">
	<header
		class="flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-5 max-sm:px-3"
	>
		<div class="flex min-w-0 items-center gap-3">
			<a href="/" class="flex shrink-0 items-center gap-3" aria-label="мини-сэд — к реестру">
				<span
					class="grid h-[26px] w-[26px] place-items-center rounded-md bg-accent text-[13px] font-bold text-accent-ink"
					>С</span
				>
				<span class="text-[13px] font-semibold">мини-сэд</span>
			</a>
			<span class="h-[18px] w-px shrink-0 bg-line max-sm:hidden"></span>
			<span class="truncate font-mono text-[11px] text-muted max-sm:hidden">{crumb}</span>
		</div>

		<div class="flex shrink-0 items-center gap-3.5">
			<span class="hidden font-mono text-[10.5px] text-dim sm:inline">{clock}</span>
			<ThemeToggle />
			<span class="flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5">
				<span class="h-1.5 w-1.5 rounded-full bg-ok"></span>
				<span class="font-mono text-[10.5px]">{ACTOR}</span>
			</span>
		</div>
	</header>

	<div class="flex min-h-0 flex-1 max-lg:flex-col">
		<aside
			class="flex w-[224px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface p-2.5 pb-3.5 max-lg:w-full max-lg:flex-row max-lg:items-center max-lg:gap-1 max-lg:overflow-x-auto max-lg:border-r-0 max-lg:border-b max-lg:px-2 max-lg:py-2"
			aria-label="Навигация и фильтры"
		>
			<a
				href="/"
				class="flex h-[34px] items-center gap-2.5 rounded-[5px] px-2.5 max-lg:h-8 max-lg:shrink-0 {docsActive
					? 'bg-surface2'
					: ''}"
				aria-current={docsActive ? 'page' : undefined}
			>
				<span
					class="h-full w-0.5 shrink-0 rounded-full max-lg:hidden {docsActive
						? 'bg-accent-strong'
						: 'bg-transparent'}"
				></span>
				<span class="flex-1 text-[12px] {docsActive ? 'font-medium text-text' : 'text-muted'}"
					>Документы</span
				>
				<span class="font-mono text-[10.5px] {docsActive ? 'text-muted' : 'text-dim'}"
					>{countsUnknown ? '—' : counts.all}</span
				>
			</a>

			<a
				href="/process"
				class="flex h-[34px] items-center gap-2.5 rounded-[5px] px-2.5 max-lg:h-8 max-lg:shrink-0 {processActive
					? 'bg-surface2'
					: ''}"
				aria-current={processActive ? 'page' : undefined}
			>
				<span
					class="h-full w-0.5 shrink-0 rounded-full max-lg:hidden {processActive
						? 'bg-accent-strong'
						: 'bg-transparent'}"
				></span>
				<span class="flex-1 text-[12px] {processActive ? 'font-medium text-text' : 'text-muted'}"
					>Процесс</span
				>
				<span class="font-mono text-[10.5px] {processActive ? 'text-muted' : 'text-dim'}">↗</span>
			</a>

			<div class="mx-0 my-2 h-px bg-line max-lg:hidden"></div>
			<p class="mono-label px-2.5 pt-4 max-lg:hidden">фильтр</p>

			<a
				href="/"
				class="flex h-7 items-center gap-[9px] rounded px-2.5 text-[11.5px] max-lg:h-8 max-lg:shrink-0 max-lg:rounded-md max-lg:border max-lg:border-line max-lg:px-2.5 {onList &&
				activeStatus === null
					? 'text-text max-lg:bg-surface2'
					: 'text-muted'}"
				aria-current={onList && activeStatus === null ? 'page' : undefined}
			>
				<span class="dot tone-draft"></span>
				<span class="flex-1 max-lg:flex-none">все</span>
				<span class="font-mono text-[10.5px] text-dim">{countsUnknown ? '—' : counts.all}</span>
			</a>

			{#each DOCUMENT_STATUSES as status (status)}
				<a
					href="/?status={status}"
					class="flex h-7 items-center gap-[9px] rounded px-2.5 text-[11.5px] max-lg:h-8 max-lg:shrink-0 max-lg:rounded-md max-lg:border max-lg:border-line max-lg:px-2.5 {activeStatus ===
					status
						? 'text-text max-lg:bg-surface2'
						: 'text-muted'}"
					aria-current={activeStatus === status ? 'page' : undefined}
				>
					<span class="dot tone-{status}"></span>
					<span class="flex-1 max-lg:flex-none">{STATUS_TITLES[status]}</span>
					<span class="font-mono text-[10.5px] text-dim"
						>{countsUnknown ? '—' : counts.byStatus[status]}</span
					>
				</a>
			{/each}

			<div class="flex-1 max-lg:hidden"></div>

			<div class="hidden rounded-md border border-line p-2.5 lg:block">
				<p class="mono-label">актор</p>
				<p class="mt-1.5 font-mono text-[11.5px]">{ACTOR}</p>
				<p class="mt-1.5 text-[10px] leading-[14px] text-dim">
					заголовок x-actor, заглушка авторизации
				</p>
			</div>
		</aside>

		<main class="min-h-0 min-w-0 flex-1 overflow-hidden">{@render children()}</main>
	</div>

	<footer
		class="flex h-[30px] shrink-0 items-center justify-between gap-4 border-t border-line bg-surface px-5 font-mono text-[10px] text-dim max-sm:px-3"
	>
		<span class="truncate">{statusLeft}</span>
		<span class="truncate text-muted">{statusRight}</span>
	</footer>
</div>
