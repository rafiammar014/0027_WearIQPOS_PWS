const { Op, fn, col, where } = require('sequelize');
const { sequelize, AiInsightLog } = require('../models');
const { generateStoreInsight, TYPES, PROVIDERS } = require('../config/gemini');
const {
  MAX_LENGTHS,
  parsePositiveInt,
  wibDateString,
  wibDayStartUtc,
  addDaysToDateStr,
  parsePagination,
} = require('../utils/validators');

const envelope = (success, message, data = null) => ({ success, message, data });

const PUBLIC_ATTRIBUTES = [
  'id',
  'user_id',
  'tipe_insight',
  'judul_insight',
  'konteks_data_json',
  'hasil_analisis_ai',
  'catatan_owner',
  'created_at',
];

const mapRow = (r) => ({
  id: String(r.id),
  userId: String(r.user_id),
  tipeInsight: r.tipe_insight,
  judulInsight: r.judul_insight,
  konteksDataJson: r.konteks_data_json,
  hasilAnalisisAi: r.hasil_analisis_ai,
  catatanOwner: r.catatan_owner,
  createdAt: r.created_at,
});

async function aggregate() {
  const todayWib = wibDateString(new Date());
  const startWib = addDaysToDateStr(todayWib, -29);
  const endExclusiveWib = addDaysToDateStr(todayWib, 1);
  const startUtc = wibDayStartUtc(startWib).toISOString();
  const endUtc = wibDayStartUtc(endExclusiveWib).toISOString();

  const [summaryRes, topRes, lowRes] = await Promise.all([
    sequelize.query(
      `SELECT
        COALESCE(SUM(total_harga), 0) AS total_pendapatan,
        COUNT(*)::int AS total_transaksi,
        COALESCE(SUM(total_item), 0)::int AS total_item,
        COALESCE(AVG(total_harga), 0) AS rata_rata_transaksi,
        COUNT(*) FILTER (WHERE metode_pembayaran = 'TUNAI')::int AS tunai,
        COUNT(*) FILTER (WHERE metode_pembayaran = 'QRIS')::int AS qris,
        COUNT(*) FILTER (WHERE metode_pembayaran = 'DEBIT')::int AS debit
      FROM transactions t
      WHERE t.created_at >= :startUtc AND t.created_at < :endUtc
        AND COALESCE(t.status, 'PAID') <> 'VOID'`,
      { replacements: { startUtc, endUtc } }
    ),
    sequelize.query(
      `SELECT
        pv.kode_sku,
        pv.nama_produk,
        pv.ukuran,
        pv.warna,
        SUM(ti.qty)::int AS total_terjual,
        SUM(ti.subtotal) AS total_omzet
      FROM transaction_items ti
      JOIN transactions t ON t.id = ti.transaction_id
      JOIN product_variants pv ON pv.id = ti.variant_id
      WHERE t.created_at >= :startUtc AND t.created_at < :endUtc
        AND COALESCE(t.status, 'PAID') <> 'VOID'
      GROUP BY pv.id
      ORDER BY total_terjual DESC
      LIMIT 10`,
      { replacements: { startUtc, endUtc } }
    ),
    sequelize.query(
      `SELECT
        pv.kode_sku,
        pv.nama_produk,
        pv.ukuran,
        pv.warna,
        pv.stok,
        pv.batas_stok_min,
        COALESCE(SUM(ti.qty), 0)::int AS total_terjual
      FROM product_variants pv
      LEFT JOIN (
        SELECT ti.variant_id, ti.qty
        FROM transaction_items ti
        JOIN transactions t ON t.id = ti.transaction_id
        WHERE t.created_at >= :startUtc AND t.created_at < :endUtc
          AND COALESCE(t.status, 'PAID') <> 'VOID'
      ) ti ON ti.variant_id = pv.id
      WHERE COALESCE(pv.is_active, TRUE) = TRUE AND pv.stok <= pv.batas_stok_min
      GROUP BY pv.id
      ORDER BY pv.stok ASC
      LIMIT 30`,
      { replacements: { startUtc, endUtc } }
    ),
  ]);

  const summaryRows = summaryRes[0] || [];
  const topRows = topRes[0] || [];
  const lowRows = lowRes[0] || [];

  return {
    ringkasanOmzet: summaryRows[0] || {},
    produkTerlaris: topRows,
    stokKritis: lowRows,
    periode: '30 hari terakhir',
  };
}

const getInsightTitle = (type) => {
  if (type === 'RESTOCK_PREDICTION') return 'Prediksi Restock';
  if (type === 'BESTSELLER_TREND') return 'Tren Produk Terlaris';
  return 'Ringkasan Omzet 30 Hari';
};

exports.getAiInsights = async (req, res) => {
  try {
    const pagination = parsePagination(req.query, 50, 100);
    if (pagination.error) {
      return res.status(400).json(envelope(false, pagination.error));
    }

    const { search, q, tipe, type } = req.query;
    const rawTerm = search !== undefined ? search : q;
    const term = typeof rawTerm === 'string' ? rawTerm.trim() : '';
    const filterType = tipe !== undefined ? tipe : type;

    const conditions = {};

    if (term) {
      const pattern = `%${term}%`;
      conditions[Op.or] = [
        { judul_insight: { [Op.iLike]: pattern } },
        { tipe_insight: { [Op.iLike]: pattern } },
        { hasil_analisis_ai: { [Op.iLike]: pattern } },
        where(fn('COALESCE', col('catatan_owner'), ''), { [Op.iLike]: pattern }),
      ];
    }

    if (typeof filterType === 'string' && filterType.trim()) {
      conditions.tipe_insight = filterType.trim();
    }

    const queryOptions = {
      attributes: PUBLIC_ATTRIBUTES,
      where: conditions,
      order: [['created_at', 'DESC']],
    };

    let rows;
    if (pagination.enabled) {
      const result = await AiInsightLog.findAndCountAll({
        ...queryOptions,
        limit: pagination.limit,
        offset: pagination.offset,
      });
      res.setHeader('X-Total-Count', String(result.count));
      res.setHeader('X-Page', String(pagination.page));
      res.setHeader('X-Limit', String(pagination.limit));
      rows = result.rows;
    } else {
      rows = await AiInsightLog.findAll(queryOptions);
    }

    return res.json(envelope(true, 'Riwayat insight berhasil dimuat.', rows.map(mapRow)));
  } catch (error) {
    console.error('[AI] Error in getAiInsights:', error);
    return res.status(500).json(envelope(false, 'Gagal memuat insight AI.'));
  }
};

exports.getAiInsight = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json(envelope(false, 'ID insight AI tidak valid.'));
    }

    const row = await AiInsightLog.findByPk(id, {
      attributes: PUBLIC_ATTRIBUTES,
    });
    if (!row) {
      return res.status(404).json(envelope(false, 'Insight AI tidak ditemukan.'));
    }

    return res.json(envelope(true, 'Detail insight berhasil dimuat.', mapRow(row)));
  } catch (error) {
    console.error('[AI] Error in getAiInsight:', error);
    return res.status(500).json(envelope(false, 'Gagal memuat detail insight.'));
  }
};

exports.generateInsight = async (req, res) => {
  try {
    const body = req.body || {};
    const type = body.tipe_insight || body.type;
    const provider = body.provider || 'AUTO';

    if (!TYPES.includes(type)) {
      return res.status(400).json(envelope(false, 'Tipe insight tidak valid.'));
    }
    if (!PROVIDERS.includes(provider)) {
      return res.status(400).json(envelope(false, 'Provider AI tidak valid.'));
    }

    const context = await aggregate();
    const result = await generateStoreInsight(type, context, provider);
    const contextWithModel = {
      ...context,
      ai_provider_used: result.providerUsed,
      ai_model_used: result.modelUsed,
    };

    const dateLabel = new Date().toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
    });
    const title = `${getInsightTitle(type)} — ${dateLabel}`;

    const created = await AiInsightLog.create({
      user_id: req.user.id,
      tipe_insight: type,
      judul_insight: title,
      konteks_data_json: contextWithModel,
      hasil_analisis_ai: result.text,
    });

    // Log audit JSON terstruktur tanpa prompt atau isi hasil mentah
    console.log(
      JSON.stringify({
        event: 'ai_insight_generated',
        insightId: String(created.id),
        userId: String(req.user.id),
        type,
        provider: result.providerUsed,
        model: result.modelUsed,
        latencyMs: result.latencyMs ?? null,
        tokenUsage: result.tokenUsage ?? null,
      })
    );

    return res
      .status(201)
      .json(envelope(true, 'Analisis AI berhasil dibuat.', mapRow(created)));
  } catch (error) {
    console.error('[AI] Generate insight error:', error);
    const isProviderError = Boolean(error && error.isAiProviderError);
    return res
      .status(isProviderError ? 502 : 500)
      .json(
        envelope(
          false,
          isProviderError
            ? 'Layanan analisis AI sedang tidak tersedia. Silakan coba beberapa saat lagi.'
            : 'Gagal membuat analisis AI.'
        )
      );
  }
};

exports.updateInsight = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json(envelope(false, 'ID insight AI tidak valid.'));
    }

    const body = req.body || {};
    const hasTitle = Object.prototype.hasOwnProperty.call(body, 'judul_insight');
    const hasOwnerNote = Object.prototype.hasOwnProperty.call(body, 'catatan_owner');

    if (!hasTitle && !hasOwnerNote) {
      return res.status(400).json(
        envelope(false, 'Minimal satu kolom (judul_insight atau catatan_owner) harus disertakan.')
      );
    }

    const updates = {};

    if (hasTitle) {
      if (typeof body.judul_insight !== 'string' || !body.judul_insight.trim()) {
        return res.status(400).json(envelope(false, 'Judul insight tidak boleh kosong.'));
      }
      const nextTitle = body.judul_insight.trim();
      if (nextTitle.length > MAX_LENGTHS.judul_insight) {
        return res.status(400).json(
          envelope(false, `Judul insight maksimal ${MAX_LENGTHS.judul_insight} karakter.`)
        );
      }
      updates.judul_insight = nextTitle;
    }

    if (hasOwnerNote) {
      if (body.catatan_owner !== null && typeof body.catatan_owner !== 'string') {
        return res.status(400).json(envelope(false, 'Catatan owner harus berupa teks.'));
      }
      updates.catatan_owner =
        typeof body.catatan_owner === 'string' && body.catatan_owner.trim()
          ? body.catatan_owner.trim()
          : null;
    }

    const insight = await AiInsightLog.findByPk(id, {
      attributes: PUBLIC_ATTRIBUTES,
    });
    if (!insight) {
      return res.status(404).json(envelope(false, 'Insight AI tidak ditemukan.'));
    }

    await insight.update(updates);

    return res.json(envelope(true, 'Insight berhasil diperbarui.', mapRow(insight)));
  } catch (error) {
    console.error('[AI] Error in updateInsight:', error);
    return res.status(500).json(envelope(false, 'Gagal memperbarui insight.'));
  }
};

exports.deleteInsight = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json(envelope(false, 'ID insight AI tidak valid.'));
    }

    const deletedCount = await AiInsightLog.destroy({ where: { id } });
    if (deletedCount === 0) {
      return res.status(404).json(envelope(false, 'Insight AI tidak ditemukan.'));
    }

    return res.json(envelope(true, 'Insight AI berhasil dihapus.'));
  } catch (error) {
    console.error('[AI] Error in deleteInsight:', error);
    return res.status(500).json(envelope(false, 'Gagal menghapus insight AI.'));
  }
};
