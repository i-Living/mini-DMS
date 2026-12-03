import type { paths } from './schema';

export type DocumentStatus = 'draft' | 'on_approval' | 'approved' | 'rejected' | 'signed';

export type DocumentSummary =
	paths['/api/documents']['get']['responses'][200]['content']['application/json'][number];

export type DocumentCard =
	paths['/api/documents/{id}']['get']['responses'][200]['content']['application/json'];

export type CreatedDocument =
	paths['/api/documents']['post']['responses'][201]['content']['application/json'];

export type Approval = DocumentCard['approvals'][number];
export type ApprovalRole = Approval['role'];
export type ApprovalDecision = Approval['decision'];

export type StatusResult =
	paths['/api/documents/{id}/submit']['post']['responses'][200]['content']['application/json'];

export type VersionResult =
	paths['/api/documents/{id}/versions']['post']['responses'][200]['content']['application/json'];
