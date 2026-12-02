'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.sequelize.query('CREATE SEQUENCE documents_reg_number_seq');

		await queryInterface.createTable('documents', {
			id: {
				type: Sequelize.UUID,
				primaryKey: true,
				defaultValue: Sequelize.literal('gen_random_uuid()')
			},
			reg_number: { type: Sequelize.TEXT, allowNull: false, unique: true },
			title: { type: Sequelize.TEXT, allowNull: false },
			status: {
				type: Sequelize.ENUM('draft', 'on_approval', 'approved', 'rejected', 'signed'),
				allowNull: false,
				defaultValue: 'draft'
			},
			current_version: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
			updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
			deleted_at: { type: Sequelize.DATE, allowNull: true }
		});
	},

	async down(queryInterface) {
		await queryInterface.dropTable('documents');
		await queryInterface.sequelize.query('DROP SEQUENCE documents_reg_number_seq');
		// dropTable в sequelize-cli не удаляет ENUM-тип: моделей в этом экземпляре нет.
		await queryInterface.sequelize.query('DROP TYPE IF EXISTS enum_documents_status');
	}
};
