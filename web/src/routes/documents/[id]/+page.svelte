<script lang="ts">
	import { enhance } from '$app/forms';
	import { APPROVAL_ROLES, DECISION_TITLES, ROLE_TITLES, STATUS_TITLES } from '$lib/statuses';
	import type { ApprovalRole } from '$lib/types';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const doc = $derived(data.document);
	const current = $derived(doc.versions.find((version) => version.version === doc.currentVersion));
	const canEdit = $derived(doc.status === 'draft' || doc.status === 'rejected');

	// Ввод держим в состоянии: после неудачного решения текст не пропадает.
	let comments = $state(
		Object.fromEntries(APPROVAL_ROLES.map((role) => [role, ''])) as Record<ApprovalRole, string>
	);
	let newBody = $state('');
</script>

<svelte:head><title>{doc.regNumber}</title></svelte:head>

<main class="mx-auto max-w-4xl p-6">
	<h1 class="text-2xl font-bold">{doc.regNumber} — {doc.title}</h1>
	<p class="mt-1 text-sm text-gray-600" data-testid="meta">
		Статус: <strong data-testid="status">{STATUS_TITLES[doc.status]}</strong>, версия {doc.currentVersion}
		· <a class="text-blue-700" href="/process?documentId={doc.id}">показать процесс</a>
	</p>

	{#if form?.error}
		<p class="mt-4 text-red-600" data-testid="form-error">{form.error}</p>
	{/if}

	<section class="mt-4 flex gap-2">
		{#if canEdit}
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
		<pre
			class="mt-2 whitespace-pre-wrap rounded bg-gray-100 p-3 text-sm"
			data-testid="current-body">{current?.body ?? ''}</pre>
	</section>

	<section class="mt-6">
		<h2 class="text-lg font-semibold">Согласования</h2>
		<div class="mt-2 grid gap-3 md:grid-cols-2">
			{#each doc.approvals as approval (approval.role)}
				<article class="rounded border p-3" data-testid="approval">
					<p class="font-medium">
						{ROLE_TITLES[approval.role]}: {DECISION_TITLES[approval.decision]}
					</p>
					{#if approval.comment}
						<p class="text-sm text-gray-600">{approval.comment}</p>
					{/if}
					{#if doc.status === 'on_approval' && approval.decision === 'pending'}
						<form
							method="POST"
							action="?/decision"
							use:enhance={() => async ({ result, update }) => {
								await update();
								// Комментарий этой роли отработал: при повторной отправке документа поле не должно
								// показывать текст прошлого решения.
								if (result.type !== 'failure' && result.type !== 'error') comments[approval.role] = '';
							}}
							class="mt-2 flex flex-col gap-2"
						>
							<input type="hidden" name="role" value={approval.role} />
							<textarea
								name="comment"
								bind:value={comments[approval.role]}
								aria-label="Комментарий к решению"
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
			{:else}
				<p class="text-sm text-gray-600">Согласований пока нет: отправьте документ, и здесь появятся решения ролей.</p>
			{/each}
		</div>
	</section>

	{#if canEdit}
		<section class="mt-6">
			<h2 class="text-lg font-semibold">Новая версия</h2>
			<form
				method="POST"
				action="?/addVersion"
				use:enhance={() => async ({ result, update }) => {
					await update();
					if (result.type !== 'failure' && result.type !== 'error') newBody = '';
				}}
				class="mt-2 flex flex-col gap-2"
			>
				<textarea
					name="body"
					bind:value={newBody}
					aria-label="Текст новой версии"
					class="rounded border p-2"
					rows="4"
					placeholder="Текст новой версии"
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
