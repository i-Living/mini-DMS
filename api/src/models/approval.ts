import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

export type ApprovalRole = 'lawyer' | 'economist';
export type ApprovalDecision = 'pending' | 'approved' | 'rejected';

export class Approval extends Model<InferAttributes<Approval>, InferCreationAttributes<Approval>> {
	declare id: CreationOptional<string>;
	declare documentId: string;
	declare version: number;
	declare role: ApprovalRole;
	declare decision: CreationOptional<ApprovalDecision>;
	declare comment: CreationOptional<string | null>;
	declare decidedAt: CreationOptional<Date | null>;
	declare createdAt: CreationOptional<Date>;
}

Approval.init(
	{
		id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
		documentId: { type: DataTypes.UUID, allowNull: false },
		version: { type: DataTypes.INTEGER, allowNull: false },
		role: { type: DataTypes.ENUM('lawyer', 'economist'), allowNull: false },
		decision: {
			type: DataTypes.ENUM('pending', 'approved', 'rejected'),
			allowNull: false,
			defaultValue: 'pending'
		},
		comment: { type: DataTypes.TEXT, allowNull: true },
		decidedAt: { type: DataTypes.DATE, allowNull: true },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'approvals', underscored: true, timestamps: true, updatedAt: false }
);
