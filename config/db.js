const { Sequelize } = require('sequelize');
require('dotenv').config();

const allConfigs = require('./config');

const env = process.env.NODE_ENV || 'development';
const dbConfig = allConfigs[env] || allConfigs.development;

const sequelizeOptions = {
  dialect: dbConfig.dialect,
  dialectModule: dbConfig.dialectModule,
  dialectOptions: dbConfig.dialectOptions,
  logging: dbConfig.logging,
  pool: dbConfig.pool,
};

const sequelize = dbConfig.url
  ? new Sequelize(dbConfig.url, sequelizeOptions)
  : new Sequelize(dbConfig.database, dbConfig.username, dbConfig.password, {
      ...sequelizeOptions,
      host: dbConfig.host,
      port: dbConfig.port,
    });

const connectDB = async () => {
  await sequelize.authenticate();
  return sequelize;
};

module.exports = {
  sequelize,
  Sequelize,
  connectDB,
};
