require('dotenv').config();

const url = process.env.DATABASE_URL;
if (!url) {
	throw new Error('Не задана переменная окружения DATABASE_URL');
}

module.exports = {
	development: { use_env_variable: 'DATABASE_URL', dialect: 'postgres' },
	test: { use_env_variable: 'DATABASE_URL', dialect: 'postgres' },
	production: { use_env_variable: 'DATABASE_URL', dialect: 'postgres' }
};
