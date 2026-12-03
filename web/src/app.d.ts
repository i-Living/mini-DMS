// Импорт файлов как строки (?raw) — модель BPMN читается из docs/process.bpmn.
declare module '*?raw' {
	const content: string;
	export default content;
}
