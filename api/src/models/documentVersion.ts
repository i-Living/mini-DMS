import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

export class DocumentVersion extends Model<
	InferAttributes<DocumentVersion>,
	InferCreationAttributes<DocumentVersion>
> {
	declare id: CreationOptional<string>;
	declare documentId: string;
	declare version: number;
	declare body: string;
	declare createdAt: CreationOptional<Date>;
}

DocumentVersion.init(
	{
		id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
		documentId: { type: DataTypes.UUID, allowNull: false },
		version: { type: DataTypes.INTEGER, allowNull: false },
		body: { type: DataTypes.TEXT, allowNull: false },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'document_versions', underscored: true, timestamps: true, updatedAt: false }
);
