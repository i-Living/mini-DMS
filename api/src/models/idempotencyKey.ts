import {
	DataTypes,
	Model,
	type CreationOptional,
	type InferAttributes,
	type InferCreationAttributes
} from 'sequelize';
import { sequelize } from '../platform/sequelize.ts';

/** Сохранённый ответ `POST /api/documents`: повтор с тем же `Idempotency-Key` его не пересоздаёт. */
export type IdempotencyResponse = { id: string; regNumber: string; status: string };

export class IdempotencyKey extends Model<
	InferAttributes<IdempotencyKey>,
	InferCreationAttributes<IdempotencyKey>
> {
	declare key: string;
	declare bodyHash: string;
	declare response: IdempotencyResponse;
	declare createdAt: CreationOptional<Date>;
}

IdempotencyKey.init(
	{
		key: { type: DataTypes.TEXT, primaryKey: true },
		bodyHash: { type: DataTypes.TEXT, allowNull: false },
		response: { type: DataTypes.JSONB, allowNull: false },
		createdAt: { type: DataTypes.DATE, allowNull: false }
	},
	{ sequelize, tableName: 'idempotency_keys', underscored: true, timestamps: true, updatedAt: false }
);
