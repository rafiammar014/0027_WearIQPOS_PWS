const { Op, fn, col } = require('sequelize');
const { Category, ProductVariant } = require('../models');
const { parsePositiveInt } = require('../utils/validators');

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
    const rawSearch = req.query.q !== undefined ? req.query.q : req.query.search;
    const searchQuery =
      typeof rawSearch === 'string' && rawSearch.trim() ? `%${rawSearch.trim()}%` : null;

    const whereClause = searchQuery
      ? { nama_kategori: { [Op.iLike]: searchQuery } }
      : undefined;

    const rows = await Category.findAll({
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
    });

    return res.json(rows.map((row) => mapCategory(row, true)));
  } catch (error) {
    console.error('[Categories] Error in getCategories:', error);
    return res.status(500).json({ message: 'Gagal memuat kategori.' });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const { name, description } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Nama kategori wajib diisi.' });
    }

    if (description !== undefined && description !== null && typeof description !== 'string') {
      return res.status(400).json({ message: 'Deskripsi kategori harus berupa teks.' });
    }

    const cleanName = name.trim();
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
      updates.nama_kategori = body.name.trim();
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

    const productCount = await ProductVariant.count({
      where: { category_id: id },
    });
    if (productCount > 0) {
      return res.status(409).json({
        message: 'Tidak dapat menghapus kategori yang masih memiliki produk.',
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
        message: 'Tidak dapat menghapus kategori yang masih memiliki produk.',
      });
    }
    console.error('[Categories] Error in deleteCategory:', error);
    return res.status(500).json({ message: 'Gagal menghapus kategori.' });
  }
};
