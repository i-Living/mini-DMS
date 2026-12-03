<script lang="ts">
	import { enhance } from '$app/forms';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { events, formatStamp } from '$lib/format';
	import {
		APPROVAL_ROLES,
		auditTitle,
		DECISION_TITLES,
		DECISION_TONES,
		ROLE_INITIALS,
		ROLE_TITLES,
		STATUS_TITLES
	} from '$lib/statuses';
	import type { ApprovalRole } from '$lib/types';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const doc = $derived(data.document);
	const current = $derived(doc.versions.find((version) => version.version === doc.currentVersion));
	const canEdit = $derived(doc.status === 'draft' || doc.status === 'rejected');
	const createdAt = $derived(doc.versions[0]?.createdAt);
	const changedAt = $derived(doc.audit.at(-1)?.createdAt);
	const approvedCount = $derived(
		doc.approvals.filter((approval) => approval.decision === 'approved').length
	);
	const waiting = $derived(
		doc.status === 'on_approval'
			? doc.approvals
					.filter((approval) => approval.decision === 'pending')
					.map((approval) => ROLE_TITLES[approval.role])
			: []
	);
	const journal = $derived([...doc.audit].reverse());

	// Ввод держим в состоянии: после неудачного решения текст не пропадает.
	let comments = $state(
		Object.fromEntries(APPROVAL_ROLES.map((role) => [role, ''])) as Record<ApprovalRole, string>
	);
	let newBody = $state('');
</script>

<svelte:head><title>{doc.regNumber} — мини-сэд</title></svelte:head>

{#snippet kv(label: string, value: string, tone = 'text-text')}
	<div class="flex h-[26px] items-center">
		<span class="w-[88px] shrink-0 text-[10.5px] text-dim">{label}</span>
		<span class="min-w-0 flex-1 truncate font-mono text-[10.5px] {tone}">{value}</span>
	</div>
{/snippet}

<div class="flex h-full flex-col overflow-y-auto">
	<header class="flex flex-wrap items-start justify-between gap-4 px-5 pb-4 pt-5">
		<div class="min-w-0 max-w-[860px]">
			<h1 class="text-[26px] font-semibold leading-[32px] tracking-[-0.5px]">
				<span class="mb-2 block font-mono text-[11px] font-normal tracking-[0.08em] text-muted"
					>{doc.regNumber}</span
				>
				{doc.title}
			</h1>
			<div class="flex flex-wrap items-center gap-2.5 pt-1" data-testid="meta">
				<StatusPill status={doc.status} testid="status" />
				<span class="chip">версия {doc.currentVersion}</span>
				<span class="font-mono text-[10.5px] text-dim">
					создан {formatStamp(createdAt)} · изменён {formatStamp(changedAt)}
				</span>
			</div>
		</div>

		<div class="flex flex-col items-end gap-2 max-sm:w-full max-sm:items-start">
			{#if waiting.length}
				<div class="flex items-center gap-2 rounded-md px-2.5 py-1.5 tint-warn">
					<span class="mono-label">ждёт</span>
					<span class="text-[12px] font-semibold text-warn">{waiting.join(', ')}</span>
				</div>
			{/if}

			<div class="flex flex-wrap items-center justify-end gap-2 max-sm:justify-start">
				{#if canEdit}
					<form method="POST" action="?/submit">
						<button class="btn btn-primary" data-testid="submit">Отправить на согласование</button>
					</form>
				{/if}
				{#if doc.status === 'approved'}
					<form method="POST" action="?/sign">
						<button class="btn btn-primary" data-testid="sign">Подписать</button>
					</form>
				{/if}
				<a class="btn btn-ghost" href="/process?documentId={doc.id}">схема процесса ↗</a>
			</div>
		</div>
	</header>

	{#if form?.error}
		<p
			class="mx-5 mb-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-[12px] text-danger"
			data-testid="form-error">{form.error}</p
		>
	{/if}

	<div class="grid gap-5 px-5 pb-5 lg:grid-cols-[minmax(0,1fr)_372px]">
		<section class="panel flex min-h-[560px] min-w-0 flex-col gap-3.5 p-5 max-lg:min-h-0">
			<div class="flex items-center justify-between gap-4">
				<span class="mono-label">текст документа</span>
				<span class="truncate font-mono text-[9px] text-dim">
					версия {doc.currentVersion} · {formatStamp(current?.createdAt)}
				</span>
			</div>

			{#if !current?.body}
				<p class="text-[13px] text-muted">
					Текст пока пуст — добавьте версию, чтобы отправить документ на согласование.
				</p>
			{/if}
			<div
				class="flex-1 whitespace-pre-wrap text-[15px] leading-[26px] text-text"
				data-testid="current-body">{current?.body ?? ''}</div
			>

			{#if canEdit}
				<div class="border-t border-line pt-3.5">
					<p class="mono-label pb-2">новая версия</p>
					<form
						method="POST"
						action="?/addVersion"
						use:enhance={() =>
							async ({ result, update }) => {
								await update();
								if (result.type !== 'failure' && result.type !== 'error') newBody = '';
							}}
						class="flex flex-col gap-2"
					>
						<textarea
							name="body"
							bind:value={newBody}
							rows="4"
							aria-label="Текст новой версии"
							placeholder="Текст новой версии"
							class="input min-h-[96px] resize-y px-3 py-2.5 text-[13px] leading-5"
						></textarea>
						<button class="btn btn-primary w-fit">Сохранить версию</button>
					</form>
				</div>
			{/if}

			<div
				class="flex items-center justify-between gap-4 border-t border-line pt-2.5 font-mono text-[9.5px] text-dim"
			>
				<span>
					лист 1 из 1 · версия {doc.currentVersion} ·
					{doc.status === 'signed' ? 'подписан' : 'подписи нет'}
				</span>
				<span>{current?.body.length ?? 0} знаков</span>
			</div>
		</section>

		<aside class="flex w-full min-w-0 flex-col">
			<div class="flex items-center justify-between pb-2">
				<span class="mono-label">паспорт</span>
			</div>
			<div class="panel p-3">
				{@render kv('статус', STATUS_TITLES[doc.status])}
				{@render kv('версия', `${doc.currentVersion} из ${doc.versions.length}`)}
				{@render kv('создан', formatStamp(createdAt))}
				{@render kv('изменён', formatStamp(changedAt))}
				{@render kv('ждёт', waiting.join(', ') || '—', waiting.length ? 'text-warn' : 'text-dim')}
			</div>

			<section class="pt-4">
				<div class="flex items-center justify-between pb-1">
					<span class="mono-label">версии</span>
					<span class="mono-label">{doc.versions.length}</span>
				</div>
				{#each [...doc.versions].reverse() as version (version.version)}
					<div class="flex h-[26px] items-center gap-2">
						<span
							class="w-[22px] shrink-0 font-mono text-[10.5px] {version.version ===
							doc.currentVersion
								? 'text-text'
								: 'text-dim'}">v{version.version}</span
						>
						<span
							class="min-w-0 flex-1 truncate font-mono text-[10.5px] {version.version ===
							doc.currentVersion
								? 'text-muted'
								: 'text-dim'}">{formatStamp(version.createdAt)}</span
						>
						{#if version.version === doc.currentVersion}
							<span
								class="rounded-[3px] px-1.5 py-0.5 font-mono text-[9px] text-ok tint-ok"
								>текущая</span
							>
						{/if}
					</div>
				{/each}
			</section>

			<section class="pt-4">
				<div class="flex items-center justify-between pb-2">
					<span class="mono-label">решения</span>
					<span class="mono-label">{approvedCount} из {doc.approvals.length}</span>
				</div>
				<div class="flex flex-col gap-2.5">
					{#each doc.approvals as approval (approval.role)}
						<article
							class="flex flex-col gap-2 rounded-lg border border-line bg-surface2 p-3"
							data-testid="approval"
						>
							<div class="flex items-center gap-2">
								<span class="avatar avatar-lg tone-{approval.role}"
									>{ROLE_INITIALS[approval.role]}</span
								>
								<div class="min-w-0 flex-1">
									<p class="text-[12px] font-semibold">{ROLE_TITLES[approval.role]}</p>
									<p class="font-mono text-[9.5px] text-dim">
										{approval.decidedAt ? formatStamp(approval.decidedAt) : 'ждёт решения'}
									</p>
								</div>
								<span class="status tone-{DECISION_TONES[approval.decision]}"
									>{DECISION_TITLES[approval.decision]}</span
								>
							</div>

							{#if approval.comment}
								<p class="text-[11.5px] leading-[17px] text-muted">«{approval.comment}»</p>
							{/if}

							{#if doc.status === 'on_approval' && approval.decision === 'pending'}
								<form
									method="POST"
									action="?/decision"
									use:enhance={() =>
										async ({ result, update }) => {
											await update();
											// Комментарий отработал: при повторной отправке поле не должно показывать
											// текст прошлого решения.
											if (result.type !== 'failure' && result.type !== 'error')
												comments[approval.role] = '';
										}}
									class="flex flex-col gap-2"
								>
									<input type="hidden" name="role" value={approval.role} />
									<textarea
										name="comment"
										bind:value={comments[approval.role]}
										rows="2"
										aria-label="Комментарий к решению"
										placeholder="Комментарий (обязателен при отклонении)"
										class="input min-h-[32px] resize-y px-2.5 py-2 text-[11px] leading-4"
									></textarea>
									<div class="flex flex-wrap items-center gap-2">
										<button name="decision" value="approved" class="btn btn-mini">
											Согласовать
										</button>
										<button name="decision" value="rejected" class="btn btn-danger">
											Отклонить
										</button>
										<span class="ml-auto font-mono text-[9px] text-dim max-sm:hidden"
											>при отказе обязателен</span
										>
									</div>
								</form>
							{/if}
						</article>
					{:else}
						<p class="text-[11.5px] leading-[17px] text-muted">
							Согласований пока нет: отправьте документ, и здесь появятся решения ролей.
						</p>
					{/each}
				</div>
			</section>

			<section class="pt-4">
				<div class="flex items-center justify-between pb-1">
					<span class="mono-label">журнал</span>
					<span class="mono-label">{events(doc.audit.length)}</span>
				</div>
				<ul class="flex flex-col" data-testid="audit">
					{#each journal as entry, index (entry.id)}
						<li class="flex h-[26px] items-center gap-2 text-[11px]">
							<span class="w-[78px] shrink-0 whitespace-nowrap font-mono text-[9.5px] text-dim"
								>{formatStamp(entry.createdAt)}</span
							>
							<span
								class="min-w-0 flex-1 truncate {index === 0 ? 'text-text' : 'text-muted'}"
								title={auditTitle(entry)}>{auditTitle(entry)}</span
							>
							<span class="shrink-0 font-mono text-[9px] text-dim"
								>{entry.actor.replace('user:', '')}</span
							>
							<span class="sr-only" aria-hidden="true">{entry.action}</span>
						</li>
					{/each}
				</ul>
			</section>
		</aside>
	</div>
</div>
