import type { paths } from './schema';

export type DocumentStatus = 'draft' | 'on_approval' | 'approved' | 'rejected' | 'signed';

export type DocumentSummary =
	paths['/api/documents']['get']['responses'][200]['content']['application/json'][number];

export type DocumentCard =
	paths['/api/documents/{id}']['get']['responses'][200]['content']['application/json'];

export type CreatedDocument =
	paths['/api/documents']['post']['responses'][201]['content']['application/json'];
