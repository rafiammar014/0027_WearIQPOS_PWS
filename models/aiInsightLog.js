const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const AiInsightLog = sequelize.define(
    'AiInsightLog',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id',
        },
      },
      tipe_insight: {
        type: DataTypes.STRING(50),
        allowNull: false,
        validate: {
          isIn: [['RESTOCK_PREDICTION', 'BESTSELLER_TREND', 'REVENUE_SUMMARY']],
        },
      },
      judul_insight: {
        type: DataTypes.STRING(150),
        allowNull: false,
      },
      konteks_data_json: {
        type: DataTypes.JSONB,
        allowNull: false,
      },
      hasil_analisis_ai: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      catatan_owner: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      tableName: 'ai_insight_logs',
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: false,
      underscored: true,
      indexes: [
        { name: 'idx_ai_insight_logs_user_id', fields: ['user_id'] },
        { name: 'idx_ai_insight_logs_created_at', fields: ['created_at'] },
      ],
    }
  );

  return AiInsightLog;
};
