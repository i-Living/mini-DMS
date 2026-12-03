<script lang="ts">
	import '../app.css';
	let { children } = $props();
</script>

<header class="border-b bg-gray-50">
	<nav class="mx-auto flex max-w-5xl gap-4 p-3 text-sm">
		<a class="font-semibold" href="/">Документы</a>
		<a href="/process">Схема процесса</a>
	</nav>
</header>

{@render children()}
