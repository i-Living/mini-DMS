'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('audit_log', {
			id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true },
			document_id: { type: Sequelize.UUID, allowNull: false },
			actor: { type: Sequelize.TEXT, allowNull: false },
			action: { type: Sequelize.TEXT, allowNull: false },
			payload: { type: Sequelize.JSONB, allowNull: false, defaultValue: {} },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		await queryInterface.addIndex('audit_log', ['document_id']);
	},

	async down(queryInterface) {
		await queryInterface.dropTable('audit_log');
	}
};
