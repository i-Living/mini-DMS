/**
 * Публичный интерфейс модуля documents.
 * Другие модули и HTTP-слой импортируют только этот файл.
 */
export type { DocumentView } from './service.ts';
export { create, list, getById, addVersion, submit, decide, sign } from './service.ts';
