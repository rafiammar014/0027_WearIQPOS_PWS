const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const IdempotencyKey = sequelize.define(
    'IdempotencyKey',
    {
      user_id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id',
        },
      },
      idempotency_key: {
        type: DataTypes.STRING(128),
        primaryKey: true,
        allowNull: false,
      },
      request_hash: {
        type: DataTypes.STRING(64),
        allowNull: false,
      },
      response_status: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      response_body: {
        type: DataTypes.JSONB,
        allowNull: false,
      },
    },
    {
      tableName: 'idempotency_keys',
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: false,
      underscored: true,
    }
  );

  return IdempotencyKey;
};
