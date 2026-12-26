const crypto = require('crypto');
const { Op, col, fn, where } = require('sequelize');
const { sequelize, ProductVariant, TransactionItem } = require('../models');
const {
  getSupabaseClient,
  getStorageBucket,
  extractStoragePath,
} = require('../config/supabase');
const { detectImageFormat } = require('../middleware/uploadMiddleware');
const {
  VALID_SIZES,
  MAX_LENGTHS,
  parsePositiveInt,
  parseNonNegativeInt,
  parseNonNegativeNumber,
  parsePagination,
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
    item.is_active = row.is_active !== false;
  }
  return item;
};

exports.getProductVariants = async (req, res) => {
  try {
    const pagination = parsePagination(req.query, 50, 100);
    if (pagination.error) {
      return res.status(400).json({ message: pagination.error });
    }

    const { q, search, category_id, ukuran, size, low_stock, include_inactive } = req.query;
    const isOwner = req.user?.role?.toUpperCase() === 'OWNER';
    const showInactive = isOwner && include_inactive === 'true';

    const conditions = showInactive ? {} : { is_active: true };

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
      conditions[Op.and] = conditions[Op.and] || [];
      conditions[Op.and].push(where(fn('UPPER', col('ukuran')), filterSize.trim().toUpperCase()));
    }

    if (low_stock === 'true') {
      conditions[Op.and] = conditions[Op.and] || [];
      conditions[Op.and].push(where(col('stok'), { [Op.lte]: col('batas_stok_min') }));
    }

    const queryOptions = {
      where: conditions,
      order: [['id', 'ASC']],
    };

    let rows;
    if (pagination.enabled) {
      const result = await ProductVariant.findAndCountAll({
        ...queryOptions,
        limit: pagination.limit,
        offset: pagination.offset,
      });
      res.setHeader('X-Total-Count', String(result.count));
      res.setHeader('X-Page', String(pagination.page));
      res.setHeader('X-Limit', String(pagination.limit));
      rows = result.rows;
    } else {
      rows = await ProductVariant.findAll(queryOptions);
    }

    return res.json(rows.map((row) => mapProductRow(row, isOwner)));
  } catch (error) {
    console.error('[Products] Error in getProductVariants:', error);
    return res.status(500).json({ message: 'Gagal memuat varian produk.' });
  }
};

exports.getProductVariantById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID varian produk tidak valid.' });
    }

    const isOwner = req.user?.role?.toUpperCase() === 'OWNER';
    const variant = await ProductVariant.findByPk(id);
    if (!variant || (!isOwner && variant.is_active === false)) {
      return res.status(404).json({ message: 'Varian produk tidak ditemukan.' });
    }

    return res.json(mapProductRow(variant, isOwner));
  } catch (error) {
    console.error('[Products] Error in getProductVariantById:', error);
    return res.status(500).json({ message: 'Gagal memuat detail produk.' });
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

    if (cleanSku.length > MAX_LENGTHS.kode_sku) {
      return res.status(400).json({ message: `Kode SKU maksimal ${MAX_LENGTHS.kode_sku} karakter.` });
    }
    if (cleanName.length > MAX_LENGTHS.nama_produk) {
      return res.status(400).json({ message: `Nama produk maksimal ${MAX_LENGTHS.nama_produk} karakter.` });
    }
    if (cleanColor.length > MAX_LENGTHS.warna) {
      return res.status(400).json({ message: `Warna maksimal ${MAX_LENGTHS.warna} karakter.` });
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
      attributes: ['id', 'is_active'],
      where: where(fn('LOWER', col('kode_sku')), cleanSku.toLowerCase()),
    });
    if (existingSku) {
      const archivedHint = existingSku.is_active === false
        ? ' (terpakai oleh produk arsip; aktifkan kembali produk tersebut jika ingin menggunakannya)'
        : '';
      return res.status(409).json({
        message: `Kode SKU "${cleanSku}" sudah digunakan${archivedHint}.`,
      });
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
      product_id,
      sku,
      name,
      size,
      color,
      price,
      cost_price,
      stock,
      min_stock,
      image_url,
      is_active,
    } = body;

    const updates = {};

    const rawCatId = category_id !== undefined ? category_id : product_id;
    if (rawCatId !== undefined && rawCatId !== null && rawCatId !== '') {
      const nextCategoryId = parsePositiveInt(rawCatId);
      if (!nextCategoryId) {
        return res.status(400).json({ message: 'ID kategori tidak valid.' });
      }
      updates.category_id = nextCategoryId;
    }

    if (sku !== undefined && sku !== null) {
      if (typeof sku !== 'string' || !sku.trim()) {
        return res.status(400).json({ message: 'Kode SKU tidak boleh kosong.' });
      }
      const nextSku = sku.trim();
      if (nextSku.length > MAX_LENGTHS.kode_sku) {
        return res.status(400).json({ message: `Kode SKU maksimal ${MAX_LENGTHS.kode_sku} karakter.` });
      }
      updates.kode_sku = nextSku;
    }

    if (name !== undefined && name !== null) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: 'Nama produk tidak boleh kosong.' });
      }
      const nextName = name.trim();
      if (nextName.length > MAX_LENGTHS.nama_produk) {
        return res.status(400).json({ message: `Nama produk maksimal ${MAX_LENGTHS.nama_produk} karakter.` });
      }
      updates.nama_produk = nextName;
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
      const nextColor = color.trim();
      if (nextColor.length > MAX_LENGTHS.warna) {
        return res.status(400).json({ message: `Warna maksimal ${MAX_LENGTHS.warna} karakter.` });
      }
      updates.warna = nextColor;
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

    if (is_active !== undefined) {
      if (typeof is_active !== 'boolean') {
        return res.status(400).json({ message: 'Status aktif produk harus berupa boolean.' });
      }
      updates.is_active = is_active;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'image_url') && image_url !== undefined) {
      if (image_url !== null && typeof image_url !== 'string') {
        return res.status(400).json({ message: 'URL gambar produk harus berupa teks atau null.' });
      }
      updates.local_image_uri =
        typeof image_url === 'string' && image_url.trim() ? image_url.trim() : null;
    }

    // Jika ingin mengaktifkan kembali produk arsip (is_active: true), izinkan update baris nonaktif
    const lookupWhere = updates.is_active === true ? { id } : { id, is_active: true };
    const variant = await ProductVariant.findOne({ where: lookupWhere });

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
    const pgCode = error?.original?.code || error?.parent?.code || error?.code;
    if (pgCode === '22003') {
      return res.status(400).json({ message: 'Jumlah stok melebihi batas kapasitas maksimum.' });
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

    const existing = await ProductVariant.findByPk(id, {
      attributes: ['id', 'is_active'],
    });
    if (!existing || existing.is_active === false) {
      return res.status(404).json({ message: 'Produk tidak ditemukan atau sudah diarsipkan.' });
    }

    const txRefCount = await TransactionItem.count({
      where: { variant_id: id },
    });

    if (txRefCount > 0) {
      await ProductVariant.update({ is_active: false }, { where: { id } });
      return res.json({ message: 'Produk berhasil diarsipkan/dihapus dari katalog.' });
    }

    try {
      await ProductVariant.destroy({ where: { id } });
      return res.json({ message: 'Produk berhasil dihapus.' });
    } catch (delError) {
      if (delError.name === 'SequelizeForeignKeyConstraintError') {
        await ProductVariant.update({ is_active: false }, { where: { id } });
        return res.json({ message: 'Produk berhasil diarsipkan/dihapus dari katalog.' });
      }
      throw delError;
    }
  } catch (error) {
    console.error('[Products] Error in deleteProductVariant:', error);
    return res.status(500).json({ message: 'Gagal menghapus produk.' });
  }
};

exports.uploadProductImage = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID varian produk tidak valid.' });
    }

    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({
        message: 'File gambar wajib diunggah menggunakan field "image".',
      });
    }

    const detected = detectImageFormat(req.file.buffer);
    if (!detected) {
      return res.status(400).json({
        message: 'Isi file bukan gambar JPEG, PNG, atau WebP yang valid.',
      });
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return res.status(503).json({
        message: 'Layanan penyimpanan gambar sedang tidak tersedia.',
      });
    }

    const variant = await ProductVariant.findOne({
      where: { id, is_active: true },
    });
    if (!variant) {
      return res.status(404).json({
        message: 'Produk tidak ditemukan atau sudah diarsipkan.',
      });
    }

    const bucket = getStorageBucket();
    const storagePath = `products/${variant.id}-${Date.now()}-${crypto.randomUUID()}.${detected.ext}`;
    const storage = supabase.storage.from(bucket);

    const { error: uploadError } = await storage.upload(storagePath, req.file.buffer, {
      contentType: detected.mime,
      upsert: false,
    });

    if (uploadError) {
      console.error('[Products] Supabase upload failed:', uploadError.message || uploadError.name);
      return res.status(502).json({
        message: 'Gagal mengunggah gambar produk ke penyimpanan.',
      });
    }

    const { data: urlData } = storage.getPublicUrl(storagePath);
    const publicUrl = urlData?.publicUrl || null;
    if (!publicUrl) {
      return res.status(502).json({
        message: 'Gagal mendapatkan URL publik gambar produk.',
      });
    }

    const previousUrl = variant.local_image_uri;
    await variant.update({ local_image_uri: publicUrl });

    // Cleanup gambar lama secara best-effort (jangan menggagalkan respons utama)
    const oldPath = extractStoragePath(previousUrl, bucket);
    if (oldPath && oldPath !== storagePath) {
      try {
        await storage.remove([oldPath]);
      } catch (cleanupErr) {
        console.warn('[Products] Gagal menghapus gambar lama:', cleanupErr.message);
      }
    }

    return res.status(200).json(mapProductRow(variant, true));
  } catch (error) {
    console.error('[Products] Error in uploadProductImage:', error);
    return res.status(500).json({ message: 'Gagal mengunggah gambar produk.' });
  }
};

exports.deleteProductImage = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID varian produk tidak valid.' });
    }

    const variant = await ProductVariant.findOne({
      where: { id, is_active: true },
    });
    if (!variant) {
      return res.status(404).json({
        message: 'Produk tidak ditemukan atau sudah diarsipkan.',
      });
    }

    const previousUrl = variant.local_image_uri;
    const bucket = getStorageBucket();
    const oldPath = extractStoragePath(previousUrl, bucket);

    if (oldPath) {
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          await supabase.storage.from(bucket).remove([oldPath]);
        } catch (cleanupErr) {
          console.warn('[Products] Gagal menghapus file gambar di Storage:', cleanupErr.message);
        }
      }
    }

    await variant.update({ local_image_uri: null });

    return res.status(200).json({
      message: 'Gambar produk berhasil dihapus.',
      image_url: null,
    });
  } catch (error) {
    console.error('[Products] Error in deleteProductImage:', error);
    return res.status(500).json({ message: 'Gagal menghapus gambar produk.' });
  }
};
