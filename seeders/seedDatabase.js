require('dotenv').config();
const bcrypt = require('bcryptjs');
const {
  sequelize,
  User,
  Category,
  ProductVariant,
} = require('../models');

const DEFAULT_CATEGORIES = [
  {
    nama_kategori: 'Kaos & T-Shirt',
    deskripsi: 'Koleksi kaos polos combed 24s dan 30s premium',
  },
  {
    nama_kategori: 'Kemeja',
    deskripsi: 'Kemeja formal, kasual flanel, dan oxford shirt',
  },
  {
    nama_kategori: 'Celana Chino & Jeans',
    deskripsi: 'Celana panjang chino slim fit dan denim casual',
  },
  {
    nama_kategori: 'Outerwear & Jaket',
    deskripsi: 'Hoodie zipper, sweater crewneck, dan coach jacket',
  },
];

const DEFAULT_PRODUCTS = [
  {
    category_name: 'Kaos & T-Shirt',
    kode_sku: 'TSH-BLK-L',
    nama_produk: 'Kaos Polos Combed 24s Hitam',
    ukuran: 'L',
    warna: 'Hitam Solid',
    harga_modal: 45000,
    harga_jual: 89000,
    stok: 25,
    batas_stok_min: 5,
  },
  {
    category_name: 'Kaos & T-Shirt',
    kode_sku: 'TSH-WHT-M',
    nama_produk: 'Kaos Polos Combed 24s Putih',
    ukuran: 'M',
    warna: 'Putih Cerah',
    harga_modal: 45000,
    harga_jual: 89000,
    stok: 4,
    batas_stok_min: 5,
  },
  {
    category_name: 'Kemeja',
    kode_sku: 'KMJ-NVY-XL',
    nama_produk: 'Kemeja Oxford Button Down Navy',
    ukuran: 'XL',
    warna: 'Navy Blue',
    harga_modal: 85000,
    harga_jual: 169000,
    stok: 15,
    batas_stok_min: 3,
  },
  {
    category_name: 'Celana Chino & Jeans',
    kode_sku: 'CHN-KHK-32',
    nama_produk: 'Celana Chino Slim Fit Khaki',
    ukuran: 'L',
    warna: 'Khaki',
    harga_modal: 95000,
    harga_jual: 189000,
    stok: 8,
    batas_stok_min: 4,
  },
  {
    category_name: 'Outerwear & Jaket',
    kode_sku: 'HD-GRY-L',
    nama_produk: 'Hoodie Fleece Heavyweight Abu',
    ukuran: 'L',
    warna: 'Abu Misty',
    harga_modal: 110000,
    harga_jual: 229000,
    stok: 2,
    batas_stok_min: 5,
  },
];

async function seedDatabase() {
  try {
    console.log('Menghubungkan ke database PostgreSQL (Sequelize)...');
    await sequelize.authenticate();
    console.log('Koneksi database berhasil.');

    console.log('Mensinkronkan tabel Sequelize (tanpa force/drop)...');
    await sequelize.sync();
    console.log('Sinkronisasi tabel selesai.');

    // 1. Seed akun default (generate hash valid untuk owner123 & kasir123)
    const ownerPasswordHash = await bcrypt.hash('owner123', 10);
    const kasirPasswordHash = await bcrypt.hash('kasir123', 10);

    const defaultUsers = [
      {
        nama_lengkap: 'Rafi Ammar Dinata',
        username: 'owner_budi',
        email: 'owner@weariq.com',
        password_hash: ownerPasswordHash,
        role: 'OWNER',
        is_active: true,
      },
      {
        nama_lengkap: 'Siti Kasir',
        username: 'kasir_siti',
        email: 'kasir@weariq.com',
        password_hash: kasirPasswordHash,
        role: 'KASIR',
        is_active: true,
      },
    ];

    for (const userData of defaultUsers) {
      const [, created] = await User.findOrCreate({
        where: { email: userData.email },
        defaults: userData,
      });
      console.log(
        `User ${userData.username} (${userData.email}): ${created ? 'dibuat' : 'sudah ada'}`
      );
    }

    // 2. Seed 4 kategori awal
    const categoryMap = new Map();
    for (const catData of DEFAULT_CATEGORIES) {
      const [category, created] = await Category.findOrCreate({
        where: { nama_kategori: catData.nama_kategori },
        defaults: catData,
      });
      categoryMap.set(catData.nama_kategori, category.id);
      console.log(
        `Kategori "${catData.nama_kategori}": ${created ? 'dibuat' : 'sudah ada'} (id=${category.id})`
      );
    }

    // 3. Seed 5 varian produk awal
    for (const prodData of DEFAULT_PRODUCTS) {
      const { category_name, ...fields } = prodData;
      const categoryId = categoryMap.get(category_name);
      if (!categoryId) {
        throw new Error(`Kategori "${category_name}" tidak ditemukan untuk SKU ${fields.kode_sku}`);
      }

      const [, created] = await ProductVariant.findOrCreate({
        where: { kode_sku: fields.kode_sku },
        defaults: {
          ...fields,
          category_id: categoryId,
          is_active: true,
        },
      });
      console.log(
        `SKU ${fields.kode_sku}: ${created ? 'dibuat' : 'sudah ada'}`
      );
    }

    console.log('Seed database WearIQ POS selesai.');
  } catch (error) {
    console.error('Gagal melakukan seed database:', error.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  seedDatabase();
}

module.exports = { seedDatabase };
