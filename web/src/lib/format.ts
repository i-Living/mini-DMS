/**
 * Даты в интерфейсе показываем в одном поясе на сервере и в браузере:
 * иначе SSR и гидратация дают разные строки и Svelte ругается на расхождение.
 */
const TIME_ZONE = 'Europe/Moscow';

const stamp = new Intl.DateTimeFormat('ru-RU', {
	day: '2-digit',
	month: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hour12: false,
	timeZone: TIME_ZONE
});

const clock = new Intl.DateTimeFormat('ru-RU', {
	day: '2-digit',
	month: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hour12: false,
	timeZone: TIME_ZONE
});

function parts(date: Date): Record<string, string> {
	return Object.fromEntries(stamp.formatToParts(date).map((part) => [part.type, part.value]));
}

/** `03.12, 11:20` — формат меток в шапке карточки, версиях и журнале. */
export function formatStamp(value: string | null | undefined): string {
	if (!value) return '—';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '—';
	const { day, month, hour, minute } = parts(date);
	return `${day}.${month}, ${hour}:${minute}`;
}

/** `03.12 · 11:53` — часы в верхней панели. */
export function formatClock(date: Date): string {
	const { day, month, hour, minute } = Object.fromEntries(
		clock.formatToParts(date).map((part) => [part.type, part.value])
	);
	return `${day}.${month} · ${hour}:${minute}`;
}

/** Русское склонение по числу: plural(2, 'запись', 'записи', 'записей'). */
export function plural(value: number, one: string, few: string, many: string): string {
	const abs = Math.abs(value) % 100;
	const last = abs % 10;
	if (abs > 10 && abs < 20) return many;
	if (last === 1) return one;
	if (last >= 2 && last <= 4) return few;
	return many;
}

export function records(value: number): string {
	return `${value} ${plural(value, 'запись', 'записи', 'записей')}`;
}

export function documents(value: number): string {
	return `${value} ${plural(value, 'документ', 'документа', 'документов')}`;
}

export function events(value: number): string {
	return `${value} ${plural(value, 'событие', 'события', 'событий')}`;
}

export function awaitingDecision(value: number): string {
	return `${value} ${plural(value, 'ждёт', 'ждут', 'ждут')} решения`;
}
