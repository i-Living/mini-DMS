import { Document } from './document.ts';
import { DocumentVersion } from './documentVersion.ts';
import { Approval } from './approval.ts';
import { AuditEntry } from './auditEntry.ts';
import { IdempotencyKey } from './idempotencyKey.ts';

Document.hasMany(DocumentVersion, { foreignKey: 'document_id', as: 'versions' });
DocumentVersion.belongsTo(Document, { foreignKey: 'document_id', as: 'document' });

export { Document, DocumentVersion, Approval, AuditEntry, IdempotencyKey };
