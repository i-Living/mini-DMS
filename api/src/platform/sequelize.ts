import { Sequelize } from 'sequelize';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Не задана переменная окружения DATABASE_URL');

export const sequelize = new Sequelize(url, { dialect: 'postgres', logging: false });
