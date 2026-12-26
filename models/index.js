const { sequelize, Sequelize } = require('../config/db');

const User = require('./user')(sequelize);
const UserSession = require('./userSession')(sequelize);
const IdempotencyKey = require('./idempotencyKey')(sequelize);
const Category = require('./category')(sequelize);
const ProductVariant = require('./productVariant')(sequelize);
const Transaction = require('./transaction')(sequelize);
const TransactionItem = require('./transactionItem')(sequelize);
const AiInsightLog = require('./aiInsightLog')(sequelize);

// Associations
User.hasMany(UserSession, {
  foreignKey: 'user_id',
  as: 'sessions',
  onDelete: 'CASCADE',
});
UserSession.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'CASCADE',
});

User.hasMany(Transaction, {
  foreignKey: 'user_id',
  as: 'transactions',
  onDelete: 'RESTRICT',
});
Transaction.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'RESTRICT',
});

User.hasMany(AiInsightLog, {
  foreignKey: 'user_id',
  as: 'aiInsights',
  onDelete: 'RESTRICT',
});
AiInsightLog.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'RESTRICT',
});

Category.hasMany(ProductVariant, {
  foreignKey: 'category_id',
  as: 'products',
  onDelete: 'RESTRICT',
});
ProductVariant.belongsTo(Category, {
  foreignKey: 'category_id',
  as: 'category',
  onDelete: 'RESTRICT',
});

Transaction.hasMany(TransactionItem, {
  foreignKey: 'transaction_id',
  as: 'items',
  onDelete: 'CASCADE',
});
TransactionItem.belongsTo(Transaction, {
  foreignKey: 'transaction_id',
  as: 'transaction',
  onDelete: 'CASCADE',
});

ProductVariant.hasMany(TransactionItem, {
  foreignKey: 'variant_id',
  as: 'transactionItems',
  onDelete: 'RESTRICT',
});
TransactionItem.belongsTo(ProductVariant, {
  foreignKey: 'variant_id',
  as: 'variant',
  onDelete: 'RESTRICT',
});

module.exports = {
  sequelize,
  Sequelize,
  User,
  UserSession,
  IdempotencyKey,
  Category,
  ProductVariant,
  Transaction,
  TransactionItem,
  AiInsightLog,
};
