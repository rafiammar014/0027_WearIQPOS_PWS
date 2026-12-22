require('dotenv').config();
const pg = require('pg');

const isSslEnabled = () => {
  const dbSsl = String(process.env.DB_SSL || '').toLowerCase();
  if (dbSsl === 'false' || dbSsl === '0') return false;
  if (dbSsl === 'true' || dbSsl === '1') return true;
  if (process.env.NODE_ENV === 'production') return true;
  const dbUrl = process.env.DATABASE_URL || '';
  return dbUrl.includes('supabase');
};

const sslOptions = isSslEnabled()
  ? {
      ssl: {
        require: true,
        rejectUnauthorized: false,
      },
    }
  : {};

const basePool = {
  max: 5,
  min: 0,
  acquire: 30000,
  idle: 10000,
};

const buildConfig = (logging) => {
  const shared = {
    dialect: 'postgres',
    dialectModule: pg,
    dialectOptions: sslOptions,
    logging,
    pool: basePool,
  };

  if (process.env.DATABASE_URL) {
    return {
      use_env_variable: 'DATABASE_URL',
      url: process.env.DATABASE_URL,
      ...shared,
    };
  }

  return {
    username: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'weariq_pos_db',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    ...shared,
  };
};

module.exports = {
  development: buildConfig(false),
  test: buildConfig(false),
  production: buildConfig(false),
};
