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
