'use strict';

module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.createTable('document_versions', {
			id: {
				type: Sequelize.UUID,
				primaryKey: true,
				defaultValue: Sequelize.literal('gen_random_uuid()')
			},
			document_id: {
				type: Sequelize.UUID,
				allowNull: false,
				references: { model: 'documents', key: 'id' },
				onDelete: 'CASCADE'
			},
			version: { type: Sequelize.INTEGER, allowNull: false },
			body: { type: Sequelize.TEXT, allowNull: false },
			created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') }
		});

		await queryInterface.addConstraint('document_versions', {
			fields: ['document_id', 'version'],
			type: 'unique',
			name: 'document_versions_document_id_version_unique'
		});
	},

	async down(queryInterface) {
		await queryInterface.dropTable('document_versions');
	}
};
