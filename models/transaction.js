const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Transaction = sequelize.define(
    'Transaction',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      kode_invoice: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id',
        },
      },
      nama_pelanggan: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: 'Pelanggan Umum',
      },
      total_item: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        validate: {
          min: 0,
        },
      },
      total_harga: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
        validate: {
          min: 0,
        },
      },
      metode_pembayaran: {
        type: DataTypes.STRING(30),
        allowNull: false,
        validate: {
          isIn: [['TUNAI', 'QRIS', 'DEBIT']],
        },
      },
      uang_bayar: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
        validate: {
          min: 0,
        },
      },
      kembalian: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
        validate: {
          min: 0,
        },
      },
      catatan: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      tableName: 'transactions',
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: false,
      underscored: true,
      indexes: [
        { name: 'idx_transactions_created_at', fields: ['created_at'] },
        { name: 'idx_transactions_user_id', fields: ['user_id'] },
      ],
    }
  );

  return Transaction;
};
