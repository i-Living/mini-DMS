'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('idempotency_keys', {
			key: { type: Sequelize.TEXT, primaryKey: true },
			body_hash: { type: Sequelize.TEXT, allowNull: false },
			response: { type: Sequelize.JSONB, allowNull: false },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		// Индекс нужен чистке старых ключей при вставке нового.
		await queryInterface.addIndex('idempotency_keys', ['created_at']);
	},

	async down(queryInterface) {
		await queryInterface.dropTable('idempotency_keys');
	}
};
