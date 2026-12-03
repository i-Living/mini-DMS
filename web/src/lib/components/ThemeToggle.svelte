<script lang="ts">
	import { onMount } from 'svelte';

	type Theme = 'dark' | 'light';

	let theme = $state<Theme>('dark');

	// Тема ставится до первой отрисовки скриптом в app.html; здесь только подхватываем её
	// для подписи кнопки, чтобы SSR и гидратация не расходились.
	onMount(() => {
		theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
	});

	function toggle(): void {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = theme;
		try {
			localStorage.setItem('theme', theme);
		} catch {
			// Хранилище может быть недоступно (приватный режим): тема просто не запомнится.
		}
	}
</script>

<button
	type="button"
	class="icon-btn"
	aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
	title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
	onclick={toggle}
>
	<span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
</button>
