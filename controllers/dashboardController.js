const { Op } = require('sequelize');
const { sequelize, Transaction, User } = require('../models');
const {
  wibDateString,
  wibDayStartUtc,
  addDaysToDateStr,
} = require('../utils/validators');

exports.getDashboardSummary = async (req, res) => {
  try {
    const todayWib = wibDateString(new Date());
    const yesterdayWib = addDaysToDateStr(todayWib, -1);
    const tomorrowWib = addDaysToDateStr(todayWib, 1);

    const yesterdayStart = wibDayStartUtc(yesterdayWib).toISOString();
    const todayStart = wibDayStartUtc(todayWib).toISOString();
    const tomorrowStart = wibDayStartUtc(tomorrowWib).toISOString();

    const [revenueRes, variantRes, recentTxRows] = await Promise.all([
      sequelize.query(
        `SELECT
           COALESCE(SUM(total_harga) FILTER (WHERE created_at >= :todayStart AND created_at < :tomorrowStart), 0) AS today_revenue,
           COUNT(*) FILTER (WHERE created_at >= :todayStart AND created_at < :tomorrowStart)::int AS today_tx_count,
           COALESCE(SUM(total_harga) FILTER (WHERE created_at >= :yesterdayStart AND created_at < :todayStart), 0) AS yesterday_revenue
         FROM transactions
         WHERE created_at >= :yesterdayStart AND created_at < :tomorrowStart
           AND COALESCE(status, 'PAID') <> 'VOID'`,
        {
          replacements: { yesterdayStart, todayStart, tomorrowStart },
        }
      ),
      sequelize.query(
        `SELECT
           COUNT(*)::int AS total_variants,
           COUNT(*) FILTER (WHERE stok <= batas_stok_min)::int AS critical_stock_count
         FROM product_variants
         WHERE COALESCE(is_active, TRUE) = TRUE`
      ),
      Transaction.findAll({
        attributes: [
          'id',
          'kode_invoice',
          'nama_pelanggan',
          'total_item',
          'total_harga',
          'metode_pembayaran',
          'created_at',
        ],
        where: {
          status: { [Op.ne]: 'VOID' },
        },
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
      }),
    ]);

    const revRows = revenueRes[0] || [];
    const varRows = variantRes[0] || [];

    const todayRevenue = parseFloat(revRows[0]?.today_revenue || 0);
    const todayTxCount = Number(revRows[0]?.today_tx_count || 0);
    const yesterdayRevenue = parseFloat(revRows[0]?.yesterday_revenue || 0);

    const totalVariants = Number(varRows[0]?.total_variants || 0);
    const criticalStockCount = Number(varRows[0]?.critical_stock_count || 0);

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
