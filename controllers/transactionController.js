const { Op } = require('sequelize');
const {
  sequelize,
  Transaction,
  TransactionItem,
  ProductVariant,
  User,
  IdempotencyKey,
} = require('../models');
const {
  VALID_PAYMENT_METHODS,
  PG_INT4_MAX,
  PG_NUMERIC_12_2_MAX,
  MAX_LENGTHS,
  roundMoney,
  parsePositiveInt,
  parseNonNegativeNumber,
  parseIsoDate,
  wibDateString,
  wibDayStartUtc,
  addDaysToDateStr,
  parsePagination,
  hashSha256,
} = require('../utils/validators');

const safeRollback = async (t) => {
  if (t && !t.finished) {
    try {
      await t.rollback();
    } catch (_) {
      // Abaikan error rollback jika transaksi sudah tidak aktif
    }
  }
};

const mapTransactionRow = (row, items = []) => ({
  id: row.id.toString(),
  invoice_number: row.kode_invoice,
  status: row.status || 'PAID',
  voided_at: row.voided_at || null,
  cashier_id: row.user_id.toString(),
  cashier_name: row.user ? row.user.nama_lengkap : '',
  customer_name: row.nama_pelanggan,
  total_amount: parseFloat(row.total_harga),
  payment_method: row.metode_pembayaran,
  amount_paid: parseFloat(row.uang_bayar || 0),
  change: parseFloat(row.kembalian || 0),
  note: row.catatan || '',
  created_at: row.created_at,
  items,
});

const mapTxItem = (item) => ({
  variant_id: item.variant_id.toString(),
  product_name: item.nama_produk || (item.variant ? item.variant.nama_produk : '') || 'Produk',
  quantity: item.qty,
  unit_price: parseFloat(item.harga_satuan),
  subtotal: parseFloat(item.subtotal),
});

exports.getTransactions = async (req, res) => {
  try {
    const pagination = parsePagination(req.query, 50, 100);
    if (pagination.error) {
      return res.status(400).json({ message: pagination.error });
    }

    const {
      q,
      search,
      start_date: startDate,
      end_date: endDate,
      cashier_id: cashierId,
      payment_method: paymentMethod,
      status: statusFilter,
      include_void,
    } = req.query;

    const whereClause = {};
    if (statusFilter !== undefined && statusFilter !== '') {
      const normalizedStatus = String(statusFilter).trim().toUpperCase();
      if (!['PAID', 'VOID', 'ALL'].includes(normalizedStatus)) {
        return res.status(400).json({
          message: 'Filter status hanya boleh PAID, VOID, atau ALL.',
        });
      }
      if (normalizedStatus !== 'ALL') {
        whereClause.status = normalizedStatus;
      }
    } else if (include_void !== 'true') {
      whereClause.status = { [Op.ne]: 'VOID' };
    }

    const rawSearch = q !== undefined ? q : search;
    if (typeof rawSearch === 'string' && rawSearch.trim()) {
      const pattern = `%${rawSearch.trim()}%`;
      whereClause[Op.or] = [
        { kode_invoice: { [Op.iLike]: pattern } },
        { nama_pelanggan: { [Op.iLike]: pattern } },
      ];
    }

    if (paymentMethod !== undefined && paymentMethod !== '') {
      const normalizedPay = String(paymentMethod).trim().toUpperCase();
      if (!VALID_PAYMENT_METHODS.includes(normalizedPay)) {
        return res.status(400).json({
          message: 'Filter metode pembayaran hanya boleh TUNAI, QRIS, atau DEBIT.',
        });
      }
      whereClause.metode_pembayaran = normalizedPay;
    }

    if (cashierId !== undefined && cashierId !== '') {
      const parsedCashierId = parsePositiveInt(cashierId);
      if (!parsedCashierId) {
        return res.status(400).json({ message: 'ID kasir filter tidak valid.' });
      }
      whereClause.user_id = parsedCashierId;
    }

    let parsedStart = null;
    let parsedEnd = null;
    if (startDate !== undefined && startDate !== '') {
      parsedStart = parseIsoDate(startDate);
      if (!parsedStart) {
        return res.status(400).json({
          message: 'Format start_date tidak valid (gunakan YYYY-MM-DD).',
        });
      }
    }
    if (endDate !== undefined && endDate !== '') {
      parsedEnd = parseIsoDate(endDate);
      if (!parsedEnd) {
        return res.status(400).json({
          message: 'Format end_date tidak valid (gunakan YYYY-MM-DD).',
        });
      }
    }
    if (parsedStart && parsedEnd && parsedStart > parsedEnd) {
      return res.status(400).json({
        message: 'start_date tidak boleh lebih besar dari end_date.',
      });
    }

    if (parsedStart || parsedEnd) {
      whereClause.created_at = {};
      if (parsedStart) {
        whereClause.created_at[Op.gte] = wibDayStartUtc(parsedStart);
      }
      if (parsedEnd) {
        whereClause.created_at[Op.lt] = wibDayStartUtc(addDaysToDateStr(parsedEnd, 1));
      }
    }

    if (pagination.enabled) {
      const total = await Transaction.count({ where: whereClause });
      res.setHeader('X-Total-Count', String(total));
      res.setHeader('X-Page', String(pagination.page));
      res.setHeader('X-Limit', String(pagination.limit));
    }

    const queryOptions = {
      where: whereClause,
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['nama_lengkap'],
          required: true,
        },
        {
          model: TransactionItem,
          as: 'items',
          required: false,
          include: [
            {
              model: ProductVariant,
              as: 'variant',
              attributes: ['nama_produk'],
              required: false,
            },
          ],
        },
      ],
      order: [
        ['created_at', 'DESC'],
        [{ model: TransactionItem, as: 'items' }, 'id', 'ASC'],
      ],
    };

    if (pagination.enabled) {
      queryOptions.limit = pagination.limit;
      queryOptions.offset = pagination.offset;
      queryOptions.subQuery = false;
    }

    const rows = await Transaction.findAll(queryOptions);

    const transactions = rows.map((row) =>
      mapTransactionRow(row, (row.items || []).map(mapTxItem))
    );

    return res.json(transactions);
  } catch (error) {
    console.error('[Transactions] Error in getTransactions:', error);
    return res.status(500).json({ message: 'Gagal memuat transaksi.' });
  }
};

exports.getTransactionById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID transaksi tidak valid.' });
    }

    const row = await Transaction.findByPk(id, {
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['nama_lengkap'],
          required: true,
        },
        {
          model: TransactionItem,
          as: 'items',
          required: false,
          include: [
            {
              model: ProductVariant,
              as: 'variant',
              attributes: ['nama_produk'],
              required: false,
            },
          ],
        },
      ],
      order: [[{ model: TransactionItem, as: 'items' }, 'id', 'ASC']],
    });

    if (!row) {
      return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
    }

    const actorId = parsePositiveInt(req.user?.id);
    const isOwner = req.user?.role?.toUpperCase() === 'OWNER';
    if (!isOwner && String(row.user_id) !== String(actorId)) {
      return res.status(403).json({
        message: 'Anda tidak memiliki izin untuk melihat transaksi kasir lain.',
      });
    }

    return res.json(mapTransactionRow(row, (row.items || []).map(mapTxItem)));
  } catch (error) {
    console.error('[Transactions] Error in getTransactionById:', error);
    return res.status(500).json({ message: 'Gagal memuat detail transaksi.' });
  }
};

exports.createTransaction = async (req, res) => {
  const body = req.body || {};
  const { customer_name, payment_method, amount_paid, note, items } = body;

  const userId = parsePositiveInt(req.user?.id);
  if (!userId) {
    return res.status(401).json({ message: 'Sesi pengguna tidak valid.' });
  }

  if (customer_name !== undefined && customer_name !== null && typeof customer_name !== 'string') {
    return res.status(400).json({ message: 'Nama pelanggan harus berupa teks.' });
  }
  if (typeof customer_name === 'string' && customer_name.trim().length > MAX_LENGTHS.nama_pelanggan) {
    return res.status(400).json({
      message: `Nama pelanggan maksimal ${MAX_LENGTHS.nama_pelanggan} karakter.`,
    });
  }
  if (note !== undefined && note !== null && typeof note !== 'string') {
    return res.status(400).json({ message: 'Catatan transaksi harus berupa teks.' });
  }

  const payMethod = String(payment_method || 'TUNAI').trim().toUpperCase();
  if (!VALID_PAYMENT_METHODS.includes(payMethod)) {
    return res.status(400).json({
      message: 'Metode pembayaran hanya boleh TUNAI, QRIS, atau DEBIT.',
    });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Keranjang belanja tidak boleh kosong.' });
  }

  // Validasi dan gabungkan kuantitas untuk variant_id duplikat sebelum mengunci baris DB
  const aggregatedMap = new Map();
  for (const rawItem of items) {
    const variantId = parsePositiveInt(rawItem?.variant_id);
    const qty = parsePositiveInt(rawItem?.quantity);

    if (!variantId) {
      return res.status(400).json({ message: 'ID varian produk pada keranjang tidak valid.' });
    }
    if (!qty) {
      return res.status(400).json({
        message: 'Kuantitas setiap item harus berupa bilangan bulat lebih dari 0.',
      });
    }

    aggregatedMap.set(variantId, (aggregatedMap.get(variantId) || 0) + qty);
  }

  let parsedPaidInput = null;
  if (payMethod === 'TUNAI') {
    if (amount_paid === undefined || amount_paid === null || amount_paid === '') {
      return res.status(400).json({
        message: 'Nominal uang bayar wajib diisi untuk metode TUNAI.',
      });
    }
    parsedPaidInput = parseNonNegativeNumber(amount_paid);
    if (parsedPaidInput === null) {
      return res.status(400).json({ message: 'Nominal uang bayar harus berupa angka >= 0.' });
    }
  }

  // Urutkan berdasarkan variant_id ASC untuk mencegah deadlock antar transaksi paralel
  const sortedItems = Array.from(aggregatedMap.entries())
    .map(([variant_id, quantity]) => ({ variant_id, quantity }))
    .sort((a, b) => a.variant_id - b.variant_id);

  // Idempotency-Key opsional (1-128 karakter) untuk mencegah transaksi ganda saat retry jaringan
  const rawIdemKey = req.headers?.['idempotency-key'];
  let idempotencyKey = null;
  let requestHash = null;
  if (rawIdemKey !== undefined) {
    if (typeof rawIdemKey !== 'string' || rawIdemKey.trim().length < 1 || rawIdemKey.trim().length > 128) {
      return res.status(400).json({
        message: 'Header Idempotency-Key harus berupa string 1-128 karakter.',
      });
    }
    idempotencyKey = rawIdemKey.trim();
    requestHash = hashSha256(
      JSON.stringify({
        customer_name: typeof customer_name === 'string' ? customer_name.trim() : null,
        payment_method: payMethod,
        amount_paid: payMethod === 'TUNAI' ? roundMoney(parsedPaidInput) : null,
        note: typeof note === 'string' ? note.trim() : null,
        items: sortedItems,
      })
    );
  }

  const t = await sequelize.transaction();
  try {
    if (idempotencyKey) {
      await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:lockKey))', {
        replacements: { lockKey: `weariq_idem_${userId}_${idempotencyKey}` },
        transaction: t,
      });

      const existingIdem = await IdempotencyKey.findOne({
        where: { user_id: userId, idempotency_key: idempotencyKey },
        transaction: t,
      });
      if (existingIdem) {
        if (existingIdem.request_hash !== requestHash) {
          await safeRollback(t);
          return res.status(409).json({
            message: 'Idempotency-Key sudah digunakan dengan payload transaksi yang berbeda.',
          });
        }
        await t.commit();
        return res.status(existingIdem.response_status).json(existingIdem.response_body);
      }
    }
    const verifiedItems = [];
    let calculatedTotal = 0;
    let totalItemsCount = 0;

    // 1. Kunci baris produk (FOR UPDATE), pastikan aktif & stok cukup, ambil harga_jual & harga_modal dari DB
    for (const item of sortedItems) {
      const variant = await ProductVariant.findByPk(item.variant_id, {
        attributes: ['id', 'nama_produk', 'harga_modal', 'harga_jual', 'stok', 'is_active'],
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!variant || variant.is_active === false) {
        await safeRollback(t);
        return res.status(404).json({
          message: `Produk ID ${item.variant_id} tidak ditemukan atau sudah diarsipkan.`,
        });
      }

      const currentStock = parseInt(variant.stok, 10);
      if (currentStock < item.quantity) {
        await safeRollback(t);
        return res.status(409).json({
          message: `Stok "${variant.nama_produk}" tidak mencukupi (sisa: ${currentStock}, dipesan: ${item.quantity}).`,
        });
      }

      const unitPrice = roundMoney(parseFloat(variant.harga_jual));
      const unitCost = roundMoney(parseFloat(variant.harga_modal || 0));
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        await safeRollback(t);
        return res.status(409).json({
          message: `Harga produk "${variant.nama_produk}" tidak valid di database.`,
        });
      }

      const subtotal = roundMoney(unitPrice * item.quantity);
      calculatedTotal = roundMoney(calculatedTotal + subtotal);
      totalItemsCount += item.quantity;

      if (totalItemsCount > PG_INT4_MAX || calculatedTotal > PG_NUMERIC_12_2_MAX) {
        await safeRollback(t);
        return res.status(400).json({
          message: 'Total item atau total belanja melebihi kapasitas maksimum sistem.',
        });
      }

      verifiedItems.push({
        variant,
        variant_id: variant.id,
        product_name: variant.nama_produk,
        cost_price: Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : 0,
        quantity: item.quantity,
        unit_price: unitPrice,
        subtotal,
      });
    }

    // 2. Hitung uang_bayar & kembalian di server
    let finalPaid;
    let finalChange;
    if (payMethod === 'TUNAI') {
      finalPaid = roundMoney(parsedPaidInput);
      if (finalPaid < calculatedTotal) {
        await safeRollback(t);
        return res.status(400).json({ message: 'Uang bayar kurang dari total belanja.' });
      }
      finalChange = roundMoney(finalPaid - calculatedTotal);
    } else {
      finalPaid = calculatedTotal;
      finalChange = 0;
    }

    // 3. Nomor invoice unik harian WIB (advisory lock per tanggal)
    const wibDate = wibDateString(new Date());
    const datePart = wibDate.replace(/-/g, '');

    await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:lockKey))', {
      replacements: { lockKey: `weariq_invoice_${datePart}` },
      transaction: t,
    });

    const [seqRows] = await sequelize.query(
      `SELECT COALESCE(MAX(
         CASE
           WHEN SUBSTRING(kode_invoice FROM '^INV-[0-9]{8}-([0-9]+)$') IS NOT NULL
           THEN SUBSTRING(kode_invoice FROM '^INV-[0-9]{8}-([0-9]+)$')::int
           ELSE 0
         END
       ), 0) AS max_seq
       FROM transactions
       WHERE kode_invoice LIKE :prefix`,
      {
        replacements: { prefix: `INV-${datePart}-%` },
        transaction: t,
      }
    );
    const nextSeq = Number(seqRows[0]?.max_seq || 0) + 1;
    const invNumber = `INV-${datePart}-${String(nextSeq).padStart(3, '0')}`;

    const cleanCustomer =
      typeof customer_name === 'string' && customer_name.trim()
        ? customer_name.trim()
        : 'Pelanggan Umum';
    const cleanNote =
      typeof note === 'string' && note.trim() ? note.trim() : null;

    // 4. Simpan transaksi
    const newTx = await Transaction.create(
      {
        kode_invoice: invNumber,
        user_id: userId,
        nama_pelanggan: cleanCustomer,
        total_item: totalItemsCount,
        total_harga: calculatedTotal,
        metode_pembayaran: payMethod,
        uang_bayar: finalPaid,
        kembalian: finalChange,
        catatan: cleanNote,
        status: 'PAID',
      },
      { transaction: t }
    );

    // 5. Simpan item transaksi (beserta snapshot nama_produk & harga_modal) dan potong stok atomik
    const savedItems = [];
    for (const item of verifiedItems) {
      await TransactionItem.create(
        {
          transaction_id: newTx.id,
          variant_id: item.variant_id,
          nama_produk: item.product_name,
          harga_modal: item.cost_price,
          qty: item.quantity,
          harga_satuan: item.unit_price,
          subtotal: item.subtotal,
        },
        { transaction: t }
      );

      await item.variant.decrement('stok', { by: item.quantity, transaction: t });

      savedItems.push({
        variant_id: item.variant_id.toString(),
        product_name: item.product_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
      });
    }

    const responseBody = {
      id: newTx.id.toString(),
      invoice_number: newTx.kode_invoice,
      status: newTx.status || 'PAID',
      voided_at: newTx.voided_at || null,
      cashier_id: newTx.user_id.toString(),
      cashier_name: req.user?.nama_lengkap || req.user?.name || 'Kasir',
      customer_name: newTx.nama_pelanggan,
      total_amount: parseFloat(newTx.total_harga),
      payment_method: newTx.metode_pembayaran,
      amount_paid: parseFloat(newTx.uang_bayar || 0),
      change: parseFloat(newTx.kembalian || 0),
      note: newTx.catatan || '',
      created_at: newTx.created_at,
      items: savedItems,
    };

    if (idempotencyKey) {
      await IdempotencyKey.create(
        {
          user_id: userId,
          idempotency_key: idempotencyKey,
          request_hash: requestHash,
          response_status: 201,
          response_body: responseBody,
        },
        { transaction: t }
      );
    }

    await t.commit();

    return res.status(201).json(responseBody);
  } catch (error) {
    await safeRollback(t);
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        message: 'Nomor invoice konflik. Silakan ulangi transaksi.',
      });
    }
    console.error('[Transactions] Error in createTransaction:', error);
    return res.status(500).json({ message: 'Gagal memproses transaksi kasir.' });
  }
};

exports.deleteTransaction = async (req, res) => {
  const txId = parsePositiveInt(req.params.id);
  if (!txId) {
    return res.status(400).json({ message: 'ID transaksi tidak valid.' });
  }
  const voidedBy = parsePositiveInt(req.user?.id);

  const t = await sequelize.transaction();
  try {
    // Kunci baris transaksi terlebih dahulu untuk mencegah double restock saat pembatalan paralel (DAT-05)
    const tx = await Transaction.findByPk(txId, {
      attributes: ['id', 'status'],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!tx) {
      await safeRollback(t);
      return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
    }

    if (tx.status === 'VOID') {
      await safeRollback(t);
      return res.status(409).json({ message: 'Transaksi ini sudah dibatalkan sebelumnya.' });
    }

    // Ambil item terurut variant_id ASC untuk mencegah deadlock saat mengembalikan stok
    const items = await TransactionItem.findAll({
      attributes: ['variant_id', 'qty'],
      where: { transaction_id: txId },
      order: [['variant_id', 'ASC']],
      transaction: t,
    });

    for (const item of items) {
      await ProductVariant.increment('stok', {
        by: item.qty,
        where: { id: item.variant_id },
        transaction: t,
      });
    }

    // Soft-void agar nomor invoice tidak pernah terduplikasi dan jejak audit tetap tersimpan
    await tx.update(
      {
        status: 'VOID',
        voided_at: new Date(),
        voided_by: voidedBy || null,
      },
      { transaction: t }
    );

    await t.commit();
    return res.json({
      message: 'Transaksi berhasil dibatalkan dan stok dikembalikan.',
    });
  } catch (error) {
    await safeRollback(t);
    console.error('[Transactions] Error in deleteTransaction:', error);
    return res.status(500).json({ message: 'Gagal membatalkan transaksi.' });
  }
};

exports.updateTransaction = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID transaksi tidak valid.' });
    }

    const actorId = parsePositiveInt(req.user?.id);
    const isOwner = req.user?.role?.toUpperCase() === 'OWNER';

    const tx = await Transaction.findByPk(id);
    if (!tx) {
      return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
    }

    if (!isOwner && String(tx.user_id) !== String(actorId)) {
      return res.status(403).json({
        message: 'Anda tidak memiliki izin untuk mengubah transaksi kasir lain.',
      });
    }
    if (tx.status === 'VOID') {
      return res.status(409).json({
        message: 'Transaksi yang sudah dibatalkan tidak dapat diubah.',
      });
    }

    const body = req.body || {};
    const updates = {};

    if (Object.prototype.hasOwnProperty.call(body, 'customer_name')) {
      if (typeof body.customer_name !== 'string' || !body.customer_name.trim()) {
        return res.status(400).json({ message: 'Nama pelanggan tidak boleh kosong.' });
      }
      const trimmedName = body.customer_name.trim();
      if (trimmedName.length > MAX_LENGTHS.nama_pelanggan) {
        return res.status(400).json({
          message: `Nama pelanggan maksimal ${MAX_LENGTHS.nama_pelanggan} karakter.`,
        });
      }
      updates.nama_pelanggan = trimmedName;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'note')) {
      if (body.note !== null && typeof body.note !== 'string') {
        return res.status(400).json({ message: 'Catatan transaksi harus berupa teks.' });
      }
      updates.catatan = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;
    }

    if (Object.keys(updates).length > 0) {
      await tx.update(updates);
    }

    return res.json({
      message: 'Catatan transaksi berhasil diperbarui.',
      data: {
        id: tx.id.toString(),
        invoice_number: tx.kode_invoice,
        customer_name: tx.nama_pelanggan,
        note: tx.catatan || '',
      },
    });
  } catch (error) {
    console.error('[Transactions] Error in updateTransaction:', error);
    return res.status(500).json({ message: 'Gagal memperbarui transaksi.' });
  }
};

exports.exportTransactions = async (req, res) => {
  try {
    const rawPeriod = String(req.query.period || 'ALL').toUpperCase().trim();
    const { start_date: startDate, end_date: endDate, include_void: includeVoid } = req.query;

    const allowedPeriods = ['ALL', 'TODAY', '7D', '30D'];
    const period = allowedPeriods.includes(rawPeriod) ? rawPeriod : 'ALL';

    const whereClause = {};
    if (includeVoid !== 'true') {
      whereClause.status = { [Op.ne]: 'VOID' };
    }

    if (startDate || endDate) {
      let parsedStart = null;
      let parsedEnd = null;
      if (startDate) {
        parsedStart = parseIsoDate(startDate);
        if (!parsedStart) {
          return res.status(400).json({
            success: false,
            message: 'Format start_date tidak valid (gunakan YYYY-MM-DD).',
            data: null,
          });
        }
      }
      if (endDate) {
        parsedEnd = parseIsoDate(endDate);
        if (!parsedEnd) {
          return res.status(400).json({
            success: false,
            message: 'Format end_date tidak valid (gunakan YYYY-MM-DD).',
            data: null,
          });
        }
      }
      if (parsedStart && parsedEnd && parsedStart > parsedEnd) {
        return res.status(400).json({
          success: false,
          message: 'start_date tidak boleh lebih besar dari end_date.',
          data: null,
        });
      }
      whereClause.created_at = {};
      if (parsedStart) {
        whereClause.created_at[Op.gte] = wibDayStartUtc(parsedStart);
      }
      if (parsedEnd) {
        whereClause.created_at[Op.lt] = wibDayStartUtc(addDaysToDateStr(parsedEnd, 1));
      }
    } else if (period === 'TODAY' || period === '7D' || period === '30D') {
      const todayWib = wibDateString(new Date());
      const daysBack = period === 'TODAY' ? 0 : period === '7D' ? 6 : 29;
      const startWib = addDaysToDateStr(todayWib, -daysBack);
      const endExclusiveWib = addDaysToDateStr(todayWib, 1);

      whereClause.created_at = {
        [Op.gte]: wibDayStartUtc(startWib),
        [Op.lt]: wibDayStartUtc(endExclusiveWib),
      };
    }

    const rows = await Transaction.findAll({
      where: whereClause,
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['nama_lengkap'],
          required: true,
        },
        {
          model: TransactionItem,
          as: 'items',
          attributes: ['id', 'nama_produk', 'qty'],
          required: false,
          include: [
            {
              model: ProductVariant,
              as: 'variant',
              attributes: ['nama_produk'],
              required: false,
            },
          ],
        },
      ],
      order: [
        ['created_at', 'DESC'],
        [{ model: TransactionItem, as: 'items' }, 'id', 'ASC'],
      ],
    });

    const transactions = rows.map((row) => {
      const summaryItems = (row.items || [])
        .map((item) => {
          const productName = item.nama_produk || (item.variant ? item.variant.nama_produk : '') || 'Produk';
          return `${productName} (${item.qty}x)`;
        })
        .join('; ');

      return {
        id: row.id.toString(),
        kode_invoice: row.kode_invoice,
        status: row.status || 'PAID',
        created_at: row.created_at,
        nama_pelanggan: row.nama_pelanggan || 'Pelanggan Umum',
        nama_kasir: row.user ? row.user.nama_lengkap : 'Kasir Toko',
        total_item: Number(row.total_item || 0),
        total_harga: parseFloat(row.total_harga || 0),
        metode_pembayaran: row.metode_pembayaran || 'TUNAI',
        uang_bayar: parseFloat(row.uang_bayar || 0),
        kembalian: parseFloat(row.kembalian || 0),
        catatan: row.catatan || '',
        ringkasan_item: summaryItems,
      };
    });

    const activeTransactions = transactions.filter((tx) => tx.status !== 'VOID');
    const totalOmzet = activeTransactions.reduce((sum, tx) => sum + tx.total_harga, 0);
    const totalItemTerjual = activeTransactions.reduce((sum, tx) => sum + tx.total_item, 0);

    return res.json({
      success: true,
      message: 'Data ekspor laporan penjualan berhasil diambil.',
      data: {
        period,
        summary: {
          total_transaksi: activeTransactions.length,
          total_omzet: totalOmzet,
          total_item_terjual: totalItemTerjual,
        },
        transactions,
      },
    });
  } catch (error) {
    console.error('[Transactions] Error in exportTransactions:', error);
    return res.status(500).json({
      success: false,
      message: 'Gagal mengekspor data laporan penjualan.',
      data: null,
    });
  }
};
