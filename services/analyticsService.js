const { Op, col, fn, where } = require('sequelize');
const {
  sequelize,
  Category,
  ProductVariant,
  Transaction,
  TransactionItem,
} = require('../models');
const {
  VALID_SIZES,
  VALID_PAYMENT_METHODS,
  parseIsoDate,
  parsePositiveInt,
  wibDateString,
  wibDayStartUtc,
  addDaysToDateStr,
} = require('../utils/validators');

// Ubah ke false jika KASIR hanya boleh melihat jumlah nota & item miliknya tanpa nominal rupiah.
const KASIR_SHOW_OWN_TOTAL = true;
const MAX_RANGE_DAYS = 90;

const diffDaysInclusive = (startDate, endDate) => {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  return Math.floor((end - start) / (24 * 60 * 60 * 1000)) + 1;
};

const normalizeDateRange = (rawStart, rawEnd, defaultDays = 7) => {
  const todayWib = wibDateString(new Date());
  let startDate = parseIsoDate(rawStart);
  let endDate = parseIsoDate(rawEnd);

  if (!startDate && !endDate) {
    endDate = todayWib;
    startDate = addDaysToDateStr(todayWib, -(defaultDays - 1));
  } else if (startDate && !endDate) {
    endDate = startDate;
  } else if (!startDate && endDate) {
    startDate = endDate;
  }

  if (startDate > endDate) {
    const tmp = startDate;
    startDate = endDate;
    endDate = tmp;
  }

  let clamped = false;
  if (diffDaysInclusive(startDate, endDate) > MAX_RANGE_DAYS) {
    startDate = addDaysToDateStr(endDate, -(MAX_RANGE_DAYS - 1));
    clamped = true;
  }

  return {
    startDate,
    endDate,
    startUtc: wibDayStartUtc(startDate),
    endUtcExclusive: wibDayStartUtc(addDaysToDateStr(endDate, 1)),
    days: diffDaysInclusive(startDate, endDate),
    clamped,
  };
};

const isOwnerRole = (role) => String(role || '').toUpperCase() === 'OWNER';

const formatVariantForRole = (row, role) => {
  const base = {
    id: String(row.id),
    sku: row.kode_sku,
    name: row.nama_produk,
    category: row.category ? row.category.nama_kategori : null,
    size: row.ukuran,
    color: row.warna,
    price: Number(row.harga_jual) || 0,
    stock: Number(row.stok) || 0,
    min_stock: Number(row.batas_stok_min) || 0,
    status_stok: Number(row.stok) <= Number(row.batas_stok_min) ? 'KRITIS' : 'AMAN',
  };
  if (isOwnerRole(role)) {
    base.cost_price = Number(row.harga_modal) || 0;
    base.is_active = row.is_active !== false;
  }
  return base;
};

async function searchStock({ role, query, ukuran, categoryName, limit = 25 } = {}) {
  const owner = isOwnerRole(role);
  const attributes = [
    'id',
    'category_id',
    'kode_sku',
    'nama_produk',
    'ukuran',
    'warna',
    'harga_jual',
    'stok',
    'batas_stok_min',
    ...(owner ? ['harga_modal', 'is_active'] : []),
  ];

  const whereClause = { is_active: true };
  const andConditions = [];

  if (typeof query === 'string' && query.trim()) {
    const tokens = query
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2)
      .slice(0, 4);
    for (const token of tokens) {
      const pattern = `%${token}%`;
      andConditions.push({
        [Op.or]: [
          { nama_produk: { [Op.iLike]: pattern } },
          { kode_sku: { [Op.iLike]: pattern } },
          { warna: { [Op.iLike]: pattern } },
          { ukuran: { [Op.iLike]: pattern } },
        ],
      });
    }
  }

  if (typeof ukuran === 'string' && ukuran.trim()) {
    const normSize = ukuran.trim().toUpperCase();
    if (VALID_SIZES.includes(normSize)) {
      andConditions.push(where(fn('UPPER', col('ProductVariant.ukuran')), normSize));
    }
  }

  if (andConditions.length > 0) {
    whereClause[Op.and] = andConditions;
  }

  const categoryInclude = {
    model: Category,
    as: 'category',
    attributes: ['nama_kategori'],
    required: false,
  };
  if (typeof categoryName === 'string' && categoryName.trim()) {
    categoryInclude.where = {
      nama_kategori: { [Op.iLike]: `%${categoryName.trim()}%` },
    };
    categoryInclude.required = true;
  }

  const rows = await ProductVariant.findAll({
    attributes,
    where: whereClause,
    include: [categoryInclude],
    order: [
      ['stok', 'ASC'],
      ['nama_produk', 'ASC'],
    ],
    limit: Math.min(Math.max(Number(limit) || 25, 1), 30),
  });

  const items = rows.map((row) => formatVariantForRole(row, role));
  return {
    total_ditemukan: items.length,
    total_unit_stok: items.reduce((sum, item) => sum + item.stock, 0),
    varian_kritis: items.filter((item) => item.status_stok === 'KRITIS').length,
    items,
  };
}

async function getLowStock({ role, limit = 30 } = {}) {
  const owner = isOwnerRole(role);
  const attributes = [
    'id',
    'category_id',
    'kode_sku',
    'nama_produk',
    'ukuran',
    'warna',
    'harga_jual',
    'stok',
    'batas_stok_min',
    ...(owner ? ['harga_modal', 'is_active'] : []),
  ];

  const rows = await ProductVariant.findAll({
    attributes,
    where: {
      is_active: true,
      [Op.and]: [where(col('stok'), { [Op.lte]: col('batas_stok_min') })],
    },
    include: [
      {
        model: Category,
        as: 'category',
        attributes: ['nama_kategori'],
        required: false,
      },
    ],
    order: [
      ['stok', 'ASC'],
      ['nama_produk', 'ASC'],
    ],
    limit: Math.min(Math.max(Number(limit) || 30, 1), 30),
  });

  const items = rows.map((row) => formatVariantForRole(row, role));
  return {
    total_varian_kritis: items.length,
    items,
  };
}

async function getCategoryOverview() {
  const rows = await Category.findAll({
    attributes: [
      'id',
      'nama_kategori',
      'deskripsi',
      [fn('COUNT', col('products.id')), 'total_varian'],
      [fn('COALESCE', fn('SUM', col('products.stok')), 0), 'total_stok'],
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
    group: ['Category.id'],
    order: [['nama_kategori', 'ASC']],
    raw: true,
    subQuery: false,
  });

  return {
    total_kategori: rows.length,
    categories: rows.map((row) => ({
      id: String(row.id),
      name: row.nama_kategori,
      description: row.deskripsi || '',
      total_varian: parseInt(row.total_varian || 0, 10),
      total_stok: parseInt(row.total_stok || 0, 10),
    })),
  };
}

async function getMyTransactionsToday({ userId, includeTotal = KASIR_SHOW_OWN_TOTAL } = {}) {
  const parsedUserId = parsePositiveInt(userId);
  if (!parsedUserId) {
    throw new Error('ID pengguna tidak valid.');
  }

  const todayWib = wibDateString(new Date());
  const startUtc = wibDayStartUtc(todayWib);
  const endUtcExclusive = wibDayStartUtc(addDaysToDateStr(todayWib, 1));

  const whereClause = {
    user_id: parsedUserId,
    status: 'PAID',
    created_at: {
      [Op.gte]: startUtc,
      [Op.lt]: endUtcExclusive,
    },
  };

  const rows = await Transaction.findAll({
    attributes: [
      'id',
      'kode_invoice',
      'total_item',
      'metode_pembayaran',
      'created_at',
      ...(includeTotal ? ['total_harga'] : []),
    ],
    where: whereClause,
    order: [['created_at', 'DESC']],
    limit: 20,
  });

  const paymentBreakdown = { TUNAI: 0, QRIS: 0, DEBIT: 0 };
  let totalItem = 0;
  let totalNominal = 0;

  for (const row of rows) {
    totalItem += Number(row.total_item) || 0;
    if (paymentBreakdown[row.metode_pembayaran] !== undefined) {
      paymentBreakdown[row.metode_pembayaran] += 1;
    }
    if (includeTotal) {
      totalNominal += Number(row.total_harga) || 0;
    }
  }

  const summary = {
    tanggal_wib: todayWib,
    total_transaksi: rows.length,
    total_item: totalItem,
    metode_pembayaran: paymentBreakdown,
    nominal_disembunyikan: !includeTotal,
  };
  if (includeTotal) {
    summary.total_nominal_shift = totalNominal;
  }

  return {
    ...summary,
    recent: rows.slice(0, 10).map((row) => {
      const item = {
        invoice_number: row.kode_invoice,
        total_item: Number(row.total_item) || 0,
        payment_method: row.metode_pembayaran,
        created_at: row.created_at,
      };
      if (includeTotal) {
        item.total_amount = Number(row.total_harga) || 0;
      }
      return item;
    }),
  };
}

async function getTransactionSummary({ startDate, endDate, paymentMethod, cashierId } = {}) {
  const range = normalizeDateRange(startDate, endDate, 7);
  const replacements = {
    startUtc: range.startUtc.toISOString(),
    endUtc: range.endUtcExclusive.toISOString(),
  };

  let extraSql = '';
  const normPay =
    typeof paymentMethod === 'string' && paymentMethod.trim()
      ? paymentMethod.trim().toUpperCase()
      : null;
  if (normPay && VALID_PAYMENT_METHODS.includes(normPay)) {
    extraSql += ' AND metode_pembayaran = :paymentMethod';
    replacements.paymentMethod = normPay;
  }

  const parsedCashierId = parsePositiveInt(cashierId);
  if (parsedCashierId) {
    extraSql += ' AND user_id = :cashierId';
    replacements.cashierId = parsedCashierId;
  }

  const [rows] = await sequelize.query(
    `SELECT
       COUNT(*) FILTER (WHERE COALESCE(status, 'PAID') = 'PAID')::int AS total_transaksi_paid,
       COUNT(*) FILTER (WHERE status = 'VOID')::int AS total_transaksi_void,
       COALESCE(SUM(total_harga) FILTER (WHERE COALESCE(status, 'PAID') = 'PAID'), 0) AS total_omzet,
       COALESCE(SUM(total_item) FILTER (WHERE COALESCE(status, 'PAID') = 'PAID'), 0)::int AS total_item,
       COALESCE(AVG(total_harga) FILTER (WHERE COALESCE(status, 'PAID') = 'PAID'), 0) AS rata_rata_transaksi,
       COUNT(*) FILTER (WHERE COALESCE(status, 'PAID') = 'PAID' AND metode_pembayaran = 'TUNAI')::int AS tunai,
       COUNT(*) FILTER (WHERE COALESCE(status, 'PAID') = 'PAID' AND metode_pembayaran = 'QRIS')::int AS qris,
       COUNT(*) FILTER (WHERE COALESCE(status, 'PAID') = 'PAID' AND metode_pembayaran = 'DEBIT')::int AS debit
     FROM transactions
     WHERE created_at >= :startUtc AND created_at < :endUtc${extraSql}`,
    { replacements }
  );

  const stat = rows[0] || {};
  return {
    periode: {
      start_date: range.startDate,
      end_date: range.endDate,
      days: range.days,
      clamped_to_90_days: range.clamped,
    },
    filter_metode_pembayaran: normPay && VALID_PAYMENT_METHODS.includes(normPay) ? normPay : null,
    total_transaksi_paid: Number(stat.total_transaksi_paid) || 0,
    total_transaksi_void: Number(stat.total_transaksi_void) || 0,
    total_omzet: Number(stat.total_omzet) || 0,
    total_item: Number(stat.total_item) || 0,
    rata_rata_transaksi: Math.round((Number(stat.rata_rata_transaksi) || 0) * 100) / 100,
    metode_pembayaran: {
      TUNAI: Number(stat.tunai) || 0,
      QRIS: Number(stat.qris) || 0,
      DEBIT: Number(stat.debit) || 0,
    },
  };
}

async function fetchPeriodRevenueStats(range) {
  const [rows] = await sequelize.query(
    `SELECT
       COUNT(DISTINCT t.id)::int AS total_transaksi,
       COALESCE(SUM(ti.qty), 0)::int AS total_item,
       COALESCE(SUM(ti.subtotal), 0) AS omzet_item,
       COALESCE(SUM(ti.qty * COALESCE(ti.harga_modal, 0)), 0) AS total_hpp
     FROM transactions t
     LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
     WHERE t.created_at >= :startUtc AND t.created_at < :endUtc
       AND COALESCE(t.status, 'PAID') = 'PAID'`,
    {
      replacements: {
        startUtc: range.startUtc.toISOString(),
        endUtc: range.endUtcExclusive.toISOString(),
      },
    }
  );

  const [txRows] = await sequelize.query(
    `SELECT
       COUNT(*)::int AS total_transaksi,
       COALESCE(SUM(total_harga), 0) AS total_omzet,
       COALESCE(SUM(total_item), 0)::int AS total_item
     FROM transactions
     WHERE created_at >= :startUtc AND created_at < :endUtc
       AND COALESCE(status, 'PAID') = 'PAID'`,
    {
      replacements: {
        startUtc: range.startUtc.toISOString(),
        endUtc: range.endUtcExclusive.toISOString(),
      },
    }
  );

  const txStat = txRows[0] || {};
  const itemStat = rows[0] || {};
  const totalOmzet = Number(txStat.total_omzet) || 0;
  const totalHpp = Number(itemStat.total_hpp) || 0;
  const estimasiLabaKotor = Math.round((totalOmzet - totalHpp) * 100) / 100;
  const marginPersen = totalOmzet > 0 ? Math.round((estimasiLabaKotor / totalOmzet) * 1000) / 10 : 0;

  return {
    start_date: range.startDate,
    end_date: range.endDate,
    days: range.days,
    total_transaksi: Number(txStat.total_transaksi) || 0,
    total_item: Number(txStat.total_item) || 0,
    total_omzet: totalOmzet,
    estimasi_hpp: totalHpp,
    estimasi_laba_kotor: estimasiLabaKotor,
    estimasi_margin_persen: marginPersen,
  };
}

async function compareRevenue({
  startDate,
  endDate,
  compareStartDate,
  compareEndDate,
} = {}) {
  const currentRange = normalizeDateRange(startDate, endDate, 7);

  let previousRange;
  if (parseIsoDate(compareStartDate) || parseIsoDate(compareEndDate)) {
    previousRange = normalizeDateRange(compareStartDate, compareEndDate, currentRange.days);
  } else {
    const prevEnd = addDaysToDateStr(currentRange.startDate, -1);
    const prevStart = addDaysToDateStr(prevEnd, -(currentRange.days - 1));
    previousRange = normalizeDateRange(prevStart, prevEnd, currentRange.days);
  }

  const [current, previous] = await Promise.all([
    fetchPeriodRevenueStats(currentRange),
    fetchPeriodRevenueStats(previousRange),
  ]);

  const selisihOmzet = Math.round((current.total_omzet - previous.total_omzet) * 100) / 100;
  let pertumbuhanPersen = null;
  let catatanPerbandingan = null;

  if (previous.total_omzet > 0) {
    pertumbuhanPersen = Math.round((selisihOmzet / previous.total_omzet) * 1000) / 10;
  } else if (current.total_omzet > 0) {
    catatanPerbandingan = 'Periode pembanding memiliki omzet Rp 0 sehingga persentase pertumbuhan tidak terdefinisi.';
  } else {
    pertumbuhanPersen = 0;
  }

  return {
    periode_saat_ini: current,
    periode_pembanding: previous,
    selisih_omzet: selisihOmzet,
    pertumbuhan_omzet_persen: pertumbuhanPersen,
    selisih_transaksi: current.total_transaksi - previous.total_transaksi,
    catatan_perbandingan: catatanPerbandingan,
  };
}

async function getBestsellerTrend({ startDate, endDate, limit = 10 } = {}) {
  const range = normalizeDateRange(startDate, endDate, 30);
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 15);

  const [topRows] = await sequelize.query(
    `SELECT
       pv.id,
       pv.kode_sku,
       COALESCE(ti.nama_produk, pv.nama_produk) AS nama_produk,
       pv.ukuran,
       pv.warna,
       pv.stok,
       SUM(ti.qty)::int AS total_terjual,
       COALESCE(SUM(ti.subtotal), 0) AS total_omzet
     FROM transaction_items ti
     JOIN transactions t ON t.id = ti.transaction_id
     JOIN product_variants pv ON pv.id = ti.variant_id
     WHERE t.created_at >= :startUtc AND t.created_at < :endUtc
       AND COALESCE(t.status, 'PAID') = 'PAID'
     GROUP BY pv.id, COALESCE(ti.nama_produk, pv.nama_produk)
     ORDER BY total_terjual DESC
     LIMIT :limit`,
    {
      replacements: {
        startUtc: range.startUtc.toISOString(),
        endUtc: range.endUtcExclusive.toISOString(),
        limit: safeLimit,
      },
    }
  );

  const [slowRows] = await sequelize.query(
    `SELECT
       pv.kode_sku,
       pv.nama_produk,
       pv.ukuran,
       pv.warna,
       pv.stok,
       COALESCE(SUM(ti.qty), 0)::int AS total_terjual
     FROM product_variants pv
     LEFT JOIN (
       SELECT ti.variant_id, ti.qty
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       WHERE t.created_at >= :startUtc AND t.created_at < :endUtc
         AND COALESCE(t.status, 'PAID') = 'PAID'
     ) ti ON ti.variant_id = pv.id
     WHERE COALESCE(pv.is_active, TRUE) = TRUE
     GROUP BY pv.id
     ORDER BY total_terjual ASC, pv.stok DESC
     LIMIT 5`,
    {
      replacements: {
        startUtc: range.startUtc.toISOString(),
        endUtc: range.endUtcExclusive.toISOString(),
      },
    }
  );

  return {
    periode: {
      start_date: range.startDate,
      end_date: range.endDate,
      days: range.days,
    },
    produk_terlaris: topRows.map((r) => ({
      sku: r.kode_sku,
      name: r.nama_produk,
      size: r.ukuran,
      color: r.warna,
      stock: Number(r.stok) || 0,
      qty_terjual: Number(r.total_terjual) || 0,
      omzet: Number(r.total_omzet) || 0,
    })),
    produk_lambat: slowRows.map((r) => ({
      sku: r.kode_sku,
      name: r.nama_produk,
      size: r.ukuran,
      color: r.warna,
      stock: Number(r.stok) || 0,
      qty_terjual: Number(r.total_terjual) || 0,
    })),
  };
}

async function getBusinessAnalysis() {
  const todayWib = wibDateString(new Date());
  const start30 = addDaysToDateStr(todayWib, -29);
  const start7 = addDaysToDateStr(todayWib, -6);

  const [summary30, compare7, trend30, lowStockRes] = await Promise.all([
    getTransactionSummary({ startDate: start30, endDate: todayWib }),
    compareRevenue({ startDate: start7, endDate: todayWib }),
    getBestsellerTrend({ startDate: start30, endDate: todayWib, limit: 5 }),
    sequelize.query(
      `SELECT
         pv.kode_sku,
         pv.nama_produk,
         pv.ukuran,
         pv.warna,
         pv.stok,
         pv.batas_stok_min,
         COALESCE(SUM(ti.qty), 0)::int AS terjual_30_hari
       FROM product_variants pv
       LEFT JOIN (
         SELECT ti.variant_id, ti.qty
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
         WHERE t.created_at >= :startUtc AND t.created_at < :endUtc
           AND COALESCE(t.status, 'PAID') = 'PAID'
       ) ti ON ti.variant_id = pv.id
       WHERE COALESCE(pv.is_active, TRUE) = TRUE
         AND pv.stok <= pv.batas_stok_min
       GROUP BY pv.id
       ORDER BY pv.stok ASC
       LIMIT 10`,
      {
        replacements: {
          startUtc: wibDayStartUtc(start30).toISOString(),
          endUtc: wibDayStartUtc(addDaysToDateStr(todayWib, 1)).toISOString(),
        },
      }
    ),
  ]);

  const lowStockRows = lowStockRes[0] || [];
  const stokKritis = lowStockRows.map((r) => {
    const sold30 = Number(r.terjual_30_hari) || 0;
    const stock = Number(r.stok) || 0;
    const avgPerDay = Math.round((sold30 / 30) * 100) / 100;
    const estDaysLeft = avgPerDay > 0 ? Math.floor(stock / avgPerDay) : null;
    return {
      sku: r.kode_sku,
      name: r.nama_produk,
      size: r.ukuran,
      color: r.warna,
      stock,
      min_stock: Number(r.batas_stok_min) || 0,
      terjual_30_hari: sold30,
      rata_rata_terjual_per_hari: avgPerDay,
      estimasi_hari_habis: estDaysLeft,
    };
  });

  return {
    tanggal_wib: todayWib,
    ringkasan_30_hari: summary30,
    perbandingan_7_hari: compare7,
    top_5_terlaris_30_hari: trend30.produk_terlaris,
    top_10_stok_kritis: stokKritis,
  };
}

module.exports = {
  KASIR_SHOW_OWN_TOTAL,
  MAX_RANGE_DAYS,
  normalizeDateRange,
  searchStock,
  getLowStock,
  getCategoryOverview,
  getMyTransactionsToday,
  getTransactionSummary,
  compareRevenue,
  getBestsellerTrend,
  getBusinessAnalysis,
};
