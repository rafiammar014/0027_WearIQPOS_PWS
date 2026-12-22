const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const ProductVariant = sequelize.define(
    'ProductVariant',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      category_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'categories',
          key: 'id',
        },
      },
      kode_sku: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      nama_produk: {
        type: DataTypes.STRING(150),
        allowNull: false,
      },
      ukuran: {
        type: DataTypes.STRING(10),
        allowNull: false,
        validate: {
          isIn: [['XS', 'S', 'M', 'L', 'XL', 'XXL']],
        },
      },
      warna: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      harga_modal: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
        validate: {
          min: 0,
        },
      },
      harga_jual: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
        validate: {
          min: 0,
        },
      },
      stok: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        validate: {
          min: 0,
        },
      },
      batas_stok_min: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 5,
        validate: {
          min: 0,
        },
      },
      local_image_uri: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    },
    {
      tableName: 'product_variants',
      timestamps: true,
      createdAt: false,
      updatedAt: 'updated_at',
      underscored: true,
      indexes: [
        { name: 'idx_product_variants_category_id', fields: ['category_id'] },
        { name: 'idx_product_variants_is_active', fields: ['is_active'] },
      ],
    }
  );

  return ProductVariant;
};
