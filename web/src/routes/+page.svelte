<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { awaitingDecision, records } from '$lib/format';
	import { ROLE_INITIALS, ROLE_TITLES, STATUS_TITLES } from '$lib/statuses';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Ввод держим в состоянии: после ошибки сервера название не должно пропасть.
	let title = $state(untrack(() => form?.title ?? ''));
	let titleInput: HTMLInputElement;

	const shown = $derived(data.documents.length);
	const countsUnknown = $derived(Boolean(data.countsError));
	const waiting = $derived(countsUnknown ? '—' : awaitingDecision(data.waiting));
	const waitingLabel = $derived(
		data.status === null
			? `${countsUnknown ? '—' : records(data.counts.all)} · ${waiting}`
			: `${records(shown)} · ${waiting}`
	);
</script>

<svelte:head><title>Документы — мини-сэд</title></svelte:head>

<div class="flex h-full flex-col">
	<div class="min-h-0 flex-1 overflow-y-auto">
		<header class="flex flex-wrap items-end justify-between gap-4 px-5 pb-[18px] pt-[22px]">
			<div class="min-w-0">
				<h1 class="text-[26px] font-semibold leading-tight tracking-[-0.4px]">Документы</h1>
				<p class="mt-1.5 font-mono text-[11px] text-muted">{waitingLabel}</p>
			</div>
			<div class="flex items-center gap-2">
				<a
					href={data.status ? `/?status=${data.status}` : '/'}
					class="btn btn-ghost"
					data-sveltekit-reload>обновить</a
				>
				<button type="button" class="btn btn-primary" onclick={() => titleInput?.focus()}>
					Создать документ
				</button>
			</div>
		</header>

		<div
			class="flex h-10 items-center justify-between gap-4 border-y border-line bg-surface px-5 font-mono text-[10.5px]"
		>
			<span class="text-muted">{data.status ? STATUS_TITLES[data.status] : 'все документы'}</span>
			<span class="text-dim">сортировка: номер ↓</span>
		</div>

		{#if data.loadError}
			<p
				class="mx-5 mt-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-[12px] text-danger"
				data-testid="load-error">{data.loadError}</p
			>
		{/if}

		<div class="overflow-x-auto px-5">
			<table class="w-full min-w-[880px] table-fixed border-collapse">
				<colgroup>
					<col class="w-[3px]" />
					<col class="w-[30px]" />
					<col class="w-[150px]" />
					<col />
					<col class="w-[44px]" />
					<col class="w-[150px]" />
					<col class="w-[92px]" />
					<col class="w-[16px]" />
				</colgroup>
				<thead>
					<tr class="h-8 border-b border-line text-left">
						<th scope="col" class="p-0"></th>
						<th scope="col" class="pr-3.5 text-[9px] font-normal uppercase tracking-[0.12em] text-dim">№</th>
						<th scope="col" class="pr-3.5 text-[9px] font-normal uppercase tracking-[0.12em] text-dim">номер</th>
						<th scope="col" class="pr-3.5 text-[9px] font-normal uppercase tracking-[0.12em] text-dim">наименование</th>
						<th scope="col" class="pr-3.5 text-[9px] font-normal uppercase tracking-[0.12em] text-dim">верс.</th>
						<th scope="col" class="pr-3.5 text-[9px] font-normal uppercase tracking-[0.12em] text-dim">статус</th>
						<th scope="col" class="pr-3.5 text-[9px] font-normal uppercase tracking-[0.12em] text-dim">ждёт</th>
						<th scope="col"></th>
					</tr>
				</thead>
				<tbody>
					{#each data.documents as doc, index (doc.id)}
						<tr
							class="group h-[72px] border-b border-line/60 tone-{doc.status} transition-colors hover:bg-surface2/60"
							data-testid="document-row"
						>
							<td class="relative p-0">
								<span class="row-bar absolute inset-y-0 left-0 w-[3px]"></span>
							</td>
							<td class="pr-3.5 font-mono text-[10.5px] text-dim">
								{String(index + 1).padStart(2, '0')}
							</td>
							<td class="pr-3.5">
								<a
									href="/documents/{doc.id}"
									class="font-mono text-[11.5px] text-text hover:underline">{doc.regNumber}</a
								>
							</td>
							<td class="pr-3.5">
								<a
									href="/documents/{doc.id}"
									class="block truncate text-[13px] font-medium text-text hover:underline"
									>{doc.title}</a
								>
							</td>
							<td class="pr-3.5">
								<span class="chip">v{doc.currentVersion}</span>
							</td>
							<td class="pr-3.5">
								<span class="status tone-{doc.status}" data-testid="row-status"
									>{STATUS_TITLES[doc.status]}</span
								>
							</td>
							<td class="pr-3.5">
								<div class="flex items-center gap-1">
									{#if doc.waitingFor.length}
										{#each doc.waitingFor as role (role)}
											<span
												class="avatar tone-{role}"
												title={ROLE_TITLES[role]}
												aria-hidden="true">{ROLE_INITIALS[role]}</span
											>
											<span class="sr-only">{ROLE_TITLES[role]}</span>
										{/each}
									{:else}
										<span class="font-mono text-[11px] text-dim">—</span>
									{/if}
								</div>
							</td>
							<td>
								<a
									href="/documents/{doc.id}"
									class="flex h-8 w-4 items-center justify-center text-[16px] text-dim hover:text-text"
									aria-label="Открыть {doc.regNumber}">›</a
								>
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="8" class="py-6 text-[12px] text-muted">
								{data.status ? 'В этом статусе документов нет' : 'Документов нет — создайте первый'}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<div
			class="flex items-center justify-between gap-4 px-5 py-2.5 font-mono text-[10px] text-dim"
		>
			<span>показано {shown} из {countsUnknown ? '—' : data.counts.all}</span>
			<span>{data.status ? `фильтр: ${STATUS_TITLES[data.status]}` : 'фильтр: все'}</span>
		</div>
	</div>

	<form
		method="POST"
		action="?/create"
		use:enhance={() =>
			async ({ result, update }) => {
				await update();
				if (result.type !== 'failure' && result.type !== 'error') title = '';
			}}
		class="shrink-0 border-t border-line bg-surface px-5 py-3"
	>
		{#if form?.error}
			<p class="mb-2 text-[11px] text-danger" data-testid="form-error">{form.error}</p>
		{/if}
		<div class="flex items-center gap-3">
			<span class="mono-label w-[110px] shrink-0 max-sm:hidden">новый документ</span>
			<input
				bind:this={titleInput}
				name="title"
				bind:value={title}
				aria-label="Название"
				placeholder="Наименование документа"
				autocomplete="off"
				class="input h-[34px] min-w-0 flex-1 px-[11px] text-[12px]"
			/>
			<button class="btn btn-primary" data-testid="create-submit">Создать</button>
		</div>
	</form>
</div>
