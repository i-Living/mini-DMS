import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';
import type { DocumentVersion } from './documentVersion.ts';

export type DocumentStatus = 'draft' | 'on_approval' | 'approved' | 'rejected' | 'signed';

export class Document extends Model<InferAttributes<Document>, InferCreationAttributes<Document>> {
	declare id: CreationOptional<string>;
	declare regNumber: string;
	declare title: string;
	declare status: CreationOptional<DocumentStatus>;
	declare currentVersion: CreationOptional<number>;
	declare createdAt: CreationOptional<Date>;
	declare updatedAt: CreationOptional<Date>;
	declare versions?: DocumentVersion[];
}

Document.init(
	{
		id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
		regNumber: { type: DataTypes.TEXT, allowNull: false, unique: true },
		title: { type: DataTypes.TEXT, allowNull: false },
		status: {
			type: DataTypes.ENUM('draft', 'on_approval', 'approved', 'rejected', 'signed'),
			allowNull: false,
			defaultValue: 'draft'
		},
		currentVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
		createdAt: { type: DataTypes.DATE, allowNull: false },
		updatedAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'documents', underscored: true, paranoid: true }
);
