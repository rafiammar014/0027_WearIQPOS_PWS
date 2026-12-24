const { Op, col, where } = require('sequelize');
const { sequelize, ProductVariant, TransactionItem } = require('../models');
const {
  VALID_SIZES,
  parsePositiveInt,
  parseNonNegativeInt,
  parseNonNegativeNumber,
} = require('../utils/validators');

const mapProductRow = (row, includeCost = true) => {
  const item = {
    id: row.id.toString(),
    product_id: row.category_id.toString(),
    sku: row.kode_sku,
    name: row.nama_produk,
    size: row.ukuran,
    color: row.warna,
    price: parseFloat(row.harga_jual),
    stock: parseInt(row.stok, 10),
    image_url: row.local_image_uri || null,
    min_stock: parseInt(row.batas_stok_min, 10),
  };
  if (includeCost) {
    item.cost_price = parseFloat(row.harga_modal);
  }
  return item;
};

exports.getProductVariants = async (req, res) => {
  try {
    const { q, search, category_id, ukuran, size, low_stock } = req.query;
    const conditions = { is_active: true };

    const rawSearch = q !== undefined ? q : search;
    if (typeof rawSearch === 'string' && rawSearch.trim()) {
      const pattern = `%${rawSearch.trim()}%`;
      conditions[Op.or] = [
        { nama_produk: { [Op.iLike]: pattern } },
        { kode_sku: { [Op.iLike]: pattern } },
        { ukuran: { [Op.iLike]: pattern } },
        { warna: { [Op.iLike]: pattern } },
      ];
    }

    if (category_id !== undefined && category_id !== '') {
      const catId = parsePositiveInt(category_id);
      if (!catId) {
        return res.status(400).json({ message: 'ID kategori filter tidak valid.' });
      }
      conditions.category_id = catId;
    }

    const filterSize = ukuran !== undefined ? ukuran : size;
    if (typeof filterSize === 'string' && filterSize.trim()) {
      conditions.ukuran = filterSize.trim().toUpperCase();
    }

    if (low_stock === 'true') {
      conditions[Op.and] = [where(col('stok'), { [Op.lte]: col('batas_stok_min') })];
    }

    const isOwner = req.user?.role?.toUpperCase() === 'OWNER';
    const rows = await ProductVariant.findAll({
      where: conditions,
      order: [['id', 'ASC']],
    });

    return res.json(rows.map((row) => mapProductRow(row, isOwner)));
  } catch (error) {
    console.error('[Products] Error in getProductVariants:', error);
    return res.status(500).json({ message: 'Gagal memuat varian produk.' });
  }
};

exports.createProductVariant = async (req, res) => {
  try {
    const {
      product_id,
      category_id,
      sku,
      name,
      size,
      color,
      price,
      cost_price,
      stock,
      min_stock,
      image_url,
    } = req.body || {};

    const rawCatId = category_id !== undefined ? category_id : product_id;
    const catId = parsePositiveInt(rawCatId);
    const cleanSku = typeof sku === 'string' ? sku.trim() : '';
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanSize = typeof size === 'string' ? size.trim().toUpperCase() : '';
    const cleanColor = typeof color === 'string' ? color.trim() : '';

    if (
      !catId ||
      !cleanSku ||
      !cleanName ||
      !cleanSize ||
      !cleanColor ||
      price === undefined ||
      price === null ||
      price === ''
    ) {
      return res.status(400).json({
        message: 'Kolom wajib (kategori, SKU, nama, ukuran, warna, harga jual) tidak boleh kosong.',
      });
    }

    if (!VALID_SIZES.includes(cleanSize)) {
      return res.status(400).json({ message: 'Ukuran hanya boleh XS, S, M, L, XL, atau XXL.' });
    }

    const parsedPrice = parseNonNegativeNumber(price);
    if (parsedPrice === null) {
      return res.status(400).json({ message: 'Harga jual harus berupa angka >= 0.' });
    }

    const parsedCostPrice =
      cost_price === undefined || cost_price === null || cost_price === ''
        ? 0
        : parseNonNegativeNumber(cost_price);
    if (parsedCostPrice === null) {
      return res.status(400).json({ message: 'Harga modal harus berupa angka >= 0.' });
    }

    const parsedStock =
      stock === undefined || stock === null || stock === '' ? 0 : parseNonNegativeInt(stock);
    if (parsedStock === null) {
      return res.status(400).json({ message: 'Stok harus berupa bilangan bulat >= 0.' });
    }

    const parsedMinStock =
      min_stock === undefined || min_stock === null || min_stock === ''
        ? 5
        : parseNonNegativeInt(min_stock);
    if (parsedMinStock === null) {
      return res.status(400).json({ message: 'Batas stok minimum harus berupa bilangan bulat >= 0.' });
    }

    if (image_url !== undefined && image_url !== null && typeof image_url !== 'string') {
      return res.status(400).json({ message: 'URL gambar harus berupa teks.' });
    }

    const existingSku = await ProductVariant.findOne({
      attributes: ['id'],
      where: { kode_sku: cleanSku },
    });
    if (existingSku) {
      return res.status(409).json({ message: `Kode SKU "${cleanSku}" sudah digunakan.` });
    }

    const created = await ProductVariant.create({
      category_id: catId,
      kode_sku: cleanSku,
      nama_produk: cleanName,
      ukuran: cleanSize,
      warna: cleanColor,
      harga_modal: parsedCostPrice,
      harga_jual: parsedPrice,
      stok: parsedStock,
      batas_stok_min: parsedMinStock,
      local_image_uri: typeof image_url === 'string' && image_url.trim() ? image_url.trim() : null,
      is_active: true,
    });

    return res.status(201).json(mapProductRow(created, true));
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ message: 'Kode SKU sudah digunakan.' });
    }
    if (error.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(400).json({ message: 'Kategori yang dipilih tidak ditemukan.' });
    }
    console.error('[Products] Error in createProductVariant:', error);
    return res.status(500).json({ message: 'Gagal menambah produk.' });
  }
};

exports.updateProductVariant = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID varian produk tidak valid.' });
    }

    const body = req.body || {};
    const {
      category_id,
      sku,
      name,
      size,
      color,
      price,
      cost_price,
      stock,
      min_stock,
      image_url,
    } = body;

    const updates = {};

    if (category_id !== undefined && category_id !== null && category_id !== '') {
      const nextCategoryId = parsePositiveInt(category_id);
      if (!nextCategoryId) {
        return res.status(400).json({ message: 'ID kategori tidak valid.' });
      }
      updates.category_id = nextCategoryId;
    }

    if (sku !== undefined && sku !== null) {
      if (typeof sku !== 'string' || !sku.trim()) {
        return res.status(400).json({ message: 'Kode SKU tidak boleh kosong.' });
      }
      updates.kode_sku = sku.trim();
    }

    if (name !== undefined && name !== null) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: 'Nama produk tidak boleh kosong.' });
      }
      updates.nama_produk = name.trim();
    }

    if (size !== undefined && size !== null) {
      if (typeof size !== 'string') {
        return res.status(400).json({ message: 'Ukuran hanya boleh XS, S, M, L, XL, atau XXL.' });
      }
      const normalizedSize = size.trim().toUpperCase();
      if (!VALID_SIZES.includes(normalizedSize)) {
        return res.status(400).json({ message: 'Ukuran hanya boleh XS, S, M, L, XL, atau XXL.' });
      }
      updates.ukuran = normalizedSize;
    }

    if (color !== undefined && color !== null) {
      if (typeof color !== 'string' || !color.trim()) {
        return res.status(400).json({ message: 'Warna tidak boleh kosong.' });
      }
      updates.warna = color.trim();
    }

    if (price !== undefined && price !== null) {
      const nextPrice = parseNonNegativeNumber(price);
      if (nextPrice === null) {
        return res.status(400).json({ message: 'Harga jual harus berupa angka >= 0.' });
      }
      updates.harga_jual = nextPrice;
    }

    if (cost_price !== undefined && cost_price !== null) {
      const nextCostPrice = parseNonNegativeNumber(cost_price);
      if (nextCostPrice === null) {
        return res.status(400).json({ message: 'Harga modal harus berupa angka >= 0.' });
      }
      updates.harga_modal = nextCostPrice;
    }

    if (stock !== undefined && stock !== null) {
      const nextStock = parseNonNegativeInt(stock);
      if (nextStock === null) {
        return res.status(400).json({ message: 'Stok harus berupa bilangan bulat >= 0.' });
      }
      updates.stok = nextStock;
    }

    if (min_stock !== undefined && min_stock !== null) {
      const nextMinStock = parseNonNegativeInt(min_stock);
      if (nextMinStock === null) {
        return res.status(400).json({ message: 'Batas stok minimum harus berupa bilangan bulat >= 0.' });
      }
      updates.batas_stok_min = nextMinStock;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'image_url') && image_url !== undefined) {
      if (image_url !== null && typeof image_url !== 'string') {
        return res.status(400).json({ message: 'URL gambar harus berupa teks.' });
      }
      if (image_url !== null) {
        updates.local_image_uri = image_url.trim() || null;
      }
    }

    const variant = await ProductVariant.findOne({
      where: { id, is_active: true },
    });

    if (!variant) {
      return res.status(404).json({ message: 'Varian produk tidak ditemukan atau sudah diarsipkan.' });
    }

    if (Object.keys(updates).length > 0) {
      await variant.update(updates);
    }

    return res.json(mapProductRow(variant, true));
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ message: 'Kode SKU sudah digunakan produk lain.' });
    }
    if (error.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(400).json({ message: 'Kategori yang dipilih tidak ditemukan.' });
    }
    console.error('[Products] Error in updateProductVariant:', error);
    return res.status(500).json({ message: 'Gagal memperbarui produk.' });
  }
};

exports.restockProductVariant = async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ message: 'ID varian produk tidak valid.' });
  }

  const { added_stock, qty, stock } = req.body || {};
  const rawAmount = added_stock !== undefined ? added_stock : qty !== undefined ? qty : stock;
  const amount = parsePositiveInt(rawAmount);

  if (!amount) {
    return res.status(400).json({
      message: 'Jumlah penambahan stok harus berupa bilangan bulat lebih dari 0.',
    });
  }

  const t = await sequelize.transaction();
  try {
    const variant = await ProductVariant.findOne({
      where: { id, is_active: true },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!variant) {
      await t.rollback();
      return res.status(404).json({ message: 'Produk tidak ditemukan atau sudah diarsipkan.' });
    }

    await variant.increment('stok', { by: amount, transaction: t });
    await variant.reload({ transaction: t });
    await t.commit();

    return res.json(mapProductRow(variant, true));
  } catch (error) {
    if (!t.finished) {
      try {
        await t.rollback();
      } catch (_) {
        // ignore rollback error
      }
    }
    console.error('[Products] Error in restockProductVariant:', error);
    return res.status(500).json({ message: 'Gagal melakukan restock.' });
  }
};

exports.deleteProductVariant = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID varian produk tidak valid.' });
    }

    const txRefCount = await TransactionItem.count({
      where: { variant_id: id },
    });

    if (txRefCount > 0) {
      const [updatedCount] = await ProductVariant.update(
        { is_active: false },
        { where: { id } }
      );
      if (updatedCount === 0) {
        return res.status(404).json({ message: 'Produk tidak ditemukan.' });
      }
      return res.json({ message: 'Produk berhasil diarsipkan/dihapus dari katalog.' });
    }

    const deletedCount = await ProductVariant.destroy({ where: { id } });
    if (deletedCount === 0) {
      return res.status(404).json({ message: 'Produk tidak ditemukan.' });
    }
    return res.json({ message: 'Produk berhasil dihapus.' });
  } catch (error) {
    console.error('[Products] Error in deleteProductVariant:', error);
    return res.status(500).json({ message: 'Gagal menghapus produk.' });
  }
};
