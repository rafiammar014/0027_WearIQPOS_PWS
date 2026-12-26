const { Op, fn, col } = require('sequelize');
const { Category, ProductVariant } = require('../models');
const { MAX_LENGTHS, parsePositiveInt, parsePagination } = require('../utils/validators');

const mapCategory = (row, includeTotal = false) => {
  const item = {
    id: row.id.toString(),
    name: row.nama_kategori,
    description: row.deskripsi || '',
  };
  if (includeTotal) {
    item.total_produk = parseInt(row.total_produk || 0, 10);
  }
  return item;
};

exports.getCategories = async (req, res) => {
  try {
    const pagination = parsePagination(req.query, 50, 100);
    if (pagination.error) {
      return res.status(400).json({ message: pagination.error });
    }

    const rawSearch = req.query.q !== undefined ? req.query.q : req.query.search;
    const searchQuery =
      typeof rawSearch === 'string' && rawSearch.trim() ? `%${rawSearch.trim()}%` : null;

    const whereClause = searchQuery
      ? { nama_kategori: { [Op.iLike]: searchQuery } }
      : undefined;

    if (pagination.enabled) {
      const total = await Category.count({ where: whereClause });
      res.setHeader('X-Total-Count', String(total));
      res.setHeader('X-Page', String(pagination.page));
      res.setHeader('X-Limit', String(pagination.limit));
    }

    const queryOptions = {
      attributes: [
        'id',
        'nama_kategori',
        'deskripsi',
        [fn('COUNT', col('products.id')), 'total_produk'],
      ],
      include: [
        {
          model: ProductVariant,
          as: 'products',
          attributes: [],
          where: { is_active: true },
          required: false,
        },
      ],
      where: whereClause,
      group: ['Category.id'],
      order: [['id', 'ASC']],
      raw: true,
      subQuery: false,
    };

    if (pagination.enabled) {
      queryOptions.limit = pagination.limit;
      queryOptions.offset = pagination.offset;
    }

    const rows = await Category.findAll(queryOptions);

    return res.json(rows.map((row) => mapCategory(row, true)));
  } catch (error) {
    console.error('[Categories] Error in getCategories:', error);
    return res.status(500).json({ message: 'Gagal memuat kategori.' });
  }
};

exports.getCategoryById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID kategori tidak valid.' });
    }

    const category = await Category.findByPk(id);
    if (!category) {
      return res.status(404).json({ message: 'Kategori tidak ditemukan.' });
    }

    const activeCount = await ProductVariant.count({
      where: { category_id: id, is_active: true },
    });

    return res.json({
      id: category.id.toString(),
      name: category.nama_kategori,
      description: category.deskripsi || '',
      total_produk: activeCount,
    });
  } catch (error) {
    console.error('[Categories] Error in getCategoryById:', error);
    return res.status(500).json({ message: 'Gagal memuat detail kategori.' });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const { name, description } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Nama kategori wajib diisi.' });
    }

    const cleanName = name.trim();
    if (cleanName.length > MAX_LENGTHS.nama_kategori) {
      return res.status(400).json({
        message: `Nama kategori maksimal ${MAX_LENGTHS.nama_kategori} karakter.`,
      });
    }

    if (description !== undefined && description !== null && typeof description !== 'string') {
      return res.status(400).json({ message: 'Deskripsi kategori harus berupa teks.' });
    }

    const cleanDescription = typeof description === 'string' ? description.trim() || null : null;

    const created = await Category.create({
      nama_kategori: cleanName,
      deskripsi: cleanDescription,
    });

    return res.status(201).json(mapCategory(created, false));
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ message: 'Nama kategori sudah ada.' });
    }
    console.error('[Categories] Error in createCategory:', error);
    return res.status(500).json({ message: 'Gagal membuat kategori.' });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID kategori tidak valid.' });
    }

    const body = req.body || {};
    const updates = {};

    if (Object.prototype.hasOwnProperty.call(body, 'name')) {
      if (typeof body.name !== 'string' || !body.name.trim()) {
        return res.status(400).json({ message: 'Nama kategori tidak boleh kosong.' });
      }
      const trimmed = body.name.trim();
      if (trimmed.length > MAX_LENGTHS.nama_kategori) {
        return res.status(400).json({
          message: `Nama kategori maksimal ${MAX_LENGTHS.nama_kategori} karakter.`,
        });
      }
      updates.nama_kategori = trimmed;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'description')) {
      if (body.description !== null && typeof body.description !== 'string') {
        return res.status(400).json({ message: 'Deskripsi kategori harus berupa teks.' });
      }
      updates.deskripsi = typeof body.description === 'string' ? body.description.trim() || null : null;
    }

    const category = await Category.findByPk(id);
    if (!category) {
      return res.status(404).json({ message: 'Kategori tidak ditemukan.' });
    }

    if (Object.keys(updates).length > 0) {
      await category.update(updates);
    }

    return res.json(mapCategory(category, false));
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ message: 'Nama kategori sudah digunakan.' });
    }
    console.error('[Categories] Error in updateCategory:', error);
    return res.status(500).json({ message: 'Gagal memperbarui kategori.' });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID kategori tidak valid.' });
    }

    const [activeCount, archivedCount] = await Promise.all([
      ProductVariant.count({ where: { category_id: id, is_active: true } }),
      ProductVariant.count({ where: { category_id: id, is_active: false } }),
    ]);

    if (activeCount > 0) {
      return res.status(409).json({
        message: 'Tidak dapat menghapus kategori yang masih memiliki produk aktif.',
      });
    }
    if (archivedCount > 0) {
      return res.status(409).json({
        message: 'Tidak dapat menghapus kategori karena masih terikat dengan produk arsip pada riwayat transaksi lama.',
      });
    }

    const deletedCount = await Category.destroy({ where: { id } });
    if (deletedCount === 0) {
      return res.status(404).json({ message: 'Kategori tidak ditemukan.' });
    }

    return res.json({ message: 'Kategori berhasil dihapus.' });
  } catch (error) {
    if (error.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(409).json({
        message: 'Tidak dapat menghapus kategori yang masih memiliki produk atau riwayat transaksi.',
      });
    }
    console.error('[Categories] Error in deleteCategory:', error);
    return res.status(500).json({ message: 'Gagal menghapus kategori.' });
  }
};
