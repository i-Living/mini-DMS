'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('approvals', {
			id: {
				type: Sequelize.UUID,
				primaryKey: true,
				defaultValue: Sequelize.literal('gen_random_uuid()')
			},
			document_id: {
				type: Sequelize.UUID,
				allowNull: false,
				references: { model: 'documents', key: 'id' }
			},
			version: { type: Sequelize.INTEGER, allowNull: false },
			role: { type: Sequelize.ENUM('lawyer', 'economist'), allowNull: false },
			decision: {
				type: Sequelize.ENUM('pending', 'approved', 'rejected'),
				allowNull: false,
				defaultValue: 'pending'
			},
			comment: { type: Sequelize.TEXT, allowNull: true },
			decided_at: { type: Sequelize.DATE, allowNull: true },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		await queryInterface.addConstraint('approvals', {
			fields: ['document_id', 'version', 'role'],
			type: 'unique',
			name: 'approvals_document_id_version_role_unique'
		});
		await queryInterface.addIndex('approvals', ['document_id', 'version']);
	},

	async down(queryInterface) {
		await queryInterface.dropTable('approvals');
		// Типы не удаляются вместе с таблицей — иначе откат оставляет мусор в схеме.
		await queryInterface.sequelize.query('DROP TYPE IF EXISTS enum_approvals_role');
		await queryInterface.sequelize.query('DROP TYPE IF EXISTS enum_approvals_decision');
	}
};
