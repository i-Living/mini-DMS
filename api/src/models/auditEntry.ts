import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

export class AuditEntry extends Model<InferAttributes<AuditEntry>, InferCreationAttributes<AuditEntry>> {
	declare id: CreationOptional<number>;
	declare documentId: string;
	declare actor: string;
	declare action: string;
	declare payload: CreationOptional<Record<string, unknown>>;
	declare createdAt: CreationOptional<Date>;
}

AuditEntry.init(
	{
		id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
		documentId: { type: DataTypes.UUID, allowNull: false },
		actor: { type: DataTypes.TEXT, allowNull: false },
		action: { type: DataTypes.TEXT, allowNull: false },
		payload: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'audit_log', underscored: true, timestamps: true, updatedAt: false }
);
