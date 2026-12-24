const { Op, col, where } = require('sequelize');
const { sequelize, ProductVariant, Transaction, User } = require('../models');

exports.getDashboardSummary = async (req, res) => {
  try {
    // 1. Omzet & jumlah transaksi hari ini (WIB / Asia/Jakarta)
    const [todayRows] = await sequelize.query(
      `SELECT
         COALESCE(SUM(total_harga), 0) AS today_revenue,
         COUNT(*)::int AS today_tx_count
       FROM transactions
       WHERE (created_at AT TIME ZONE 'Asia/Jakarta')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date`
    );
    const todayRevenue = parseFloat(todayRows[0]?.today_revenue || 0);
    const todayTxCount = Number(todayRows[0]?.today_tx_count || 0);

    // 2. Total varian aktif
    const totalVariants = await ProductVariant.count({
      where: { is_active: true },
    });

    // 3. Jumlah stok kritis (stok <= batas_stok_min)
    const criticalStockCount = await ProductVariant.count({
      where: {
        is_active: true,
        [Op.and]: [where(col('stok'), { [Op.lte]: col('batas_stok_min') })],
      },
    });

    // 4. 3 transaksi terakhir
    const recentTxRows = await Transaction.findAll({
      attributes: [
        'id',
        'kode_invoice',
        'nama_pelanggan',
        'total_item',
        'total_harga',
        'metode_pembayaran',
        'created_at',
      ],
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['nama_lengkap'],
          required: true,
        },
      ],
      order: [['created_at', 'DESC']],
      limit: 3,
    });

    const recentTransactions = recentTxRows.map((row) => ({
      id: row.id.toString(),
      invoice_number: row.kode_invoice,
      customer_name: row.nama_pelanggan,
      total_items: row.total_item,
      total_amount: parseFloat(row.total_harga),
      payment_method: row.metode_pembayaran,
      cashier_name: row.user ? row.user.nama_lengkap : null,
      created_at: row.created_at,
    }));

    // 5. Omzet kemarin WIB (untuk persentase tren)
    const [yesterdayRows] = await sequelize.query(
      `SELECT COALESCE(SUM(total_harga), 0) AS yesterday_revenue
       FROM transactions
       WHERE (created_at AT TIME ZONE 'Asia/Jakarta')::date = ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date - 1)`
    );
    const yesterdayRevenue = parseFloat(yesterdayRows[0]?.yesterday_revenue || 0);
    let trendPercent = 0;
    if (yesterdayRevenue > 0) {
      trendPercent = ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100;
    } else if (todayRevenue > 0) {
      trendPercent = 100;
    }

    return res.json({
      today_revenue: todayRevenue,
      today_tx_count: todayTxCount,
      total_variants: totalVariants,
      critical_stock_count: criticalStockCount,
      trend_percent: Math.round(trendPercent * 10) / 10,
      recent_transactions: recentTransactions,
    });
  } catch (error) {
    console.error('[Dashboard] Error in getDashboardSummary:', error);
    return res.status(500).json({ message: 'Gagal memuat ringkasan dashboard.' });
  }
};
