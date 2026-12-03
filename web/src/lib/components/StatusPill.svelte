<script lang="ts">
	import { STATUS_TITLES } from '$lib/statuses';
	import type { DocumentStatus } from '$lib/types';

	let {
		status,
		label,
		testid
	}: { status: DocumentStatus; label?: string; testid?: string } = $props();

	const text = $derived(label ?? STATUS_TITLES[status]);
</script>

<span class="status tone-{status}" data-testid={testid}>{text}</span>
