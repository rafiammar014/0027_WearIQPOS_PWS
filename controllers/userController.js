const bcrypt = require('bcryptjs');
const { Op, fn, col, where } = require('sequelize');
const { User, UserSession, Transaction, AiInsightLog } = require('../models');
const {
  EMAIL_PATTERN,
  MAX_LENGTHS,
  parsePositiveInt,
  validateUsername,
  parsePagination,
} = require('../utils/validators');

const VALID_ROLES = ['OWNER', 'KASIR'];
const PUBLIC_ATTRIBUTES = [
  'id',
  'nama_lengkap',
  'username',
  'email',
  'role',
  'is_active',
  'created_at',
];

const envelope = (success, message, data = null) => ({ success, message, data });

const mapUserRow = (row) => ({
  id: String(row.id),
  name: row.nama_lengkap,
  nama_lengkap: row.nama_lengkap,
  username: row.username,
  email: row.email,
  role: row.role,
  is_active: row.is_active !== false,
  created_at: row.created_at,
});

function validate(payload, partial = false) {
  const required = ['nama_lengkap', 'username', 'email', 'role'];
  if (!partial && required.some((key) => typeof payload[key] !== 'string' || !payload[key].trim())) {
    return 'Nama lengkap, username, email, dan role wajib diisi.';
  }
  if (payload.nama_lengkap !== undefined) {
    if (typeof payload.nama_lengkap !== 'string' || !payload.nama_lengkap.trim()) {
      return 'Nama lengkap tidak boleh kosong.';
    }
    if (payload.nama_lengkap.trim().length > MAX_LENGTHS.nama_lengkap) {
      return `Nama lengkap maksimal ${MAX_LENGTHS.nama_lengkap} karakter.`;
    }
  }
  if (payload.username !== undefined) {
    const unameErr = validateUsername(payload.username);
    if (unameErr) return unameErr;
  }
  if (payload.email !== undefined) {
    if (typeof payload.email !== 'string') {
      return 'Format email tidak valid.';
    }
    const email = payload.email.trim();
    if (email.length > MAX_LENGTHS.email || !EMAIL_PATTERN.test(email)) {
      return 'Format email tidak valid.';
    }
  }
  if (payload.role !== undefined) {
    if (typeof payload.role !== 'string' || !VALID_ROLES.includes(payload.role)) {
      return 'Role hanya boleh OWNER atau KASIR.';
    }
  }
  if (payload.password !== undefined && payload.password !== null && payload.password !== '') {
    if (typeof payload.password !== 'string' || payload.password.length < 6) {
      return 'Password minimal 6 karakter.';
    }
  }
  if (payload.is_active !== undefined && typeof payload.is_active !== 'boolean') {
    return 'Status aktif harus berupa boolean.';
  }
  return null;
}

exports.getUsers = async (req, res) => {
  try {
    const pagination = parsePagination(req.query, 50, 100);
    if (pagination.error) {
      return res.status(400).json(envelope(false, pagination.error));
    }

    const { search, role, include_inactive } = req.query;
    const conditions = {};

    if (include_inactive !== 'true') {
      conditions.is_active = true;
    }

    if (typeof search === 'string' && search.trim()) {
      const pattern = `%${search.trim()}%`;
      conditions[Op.or] = [
        { nama_lengkap: { [Op.iLike]: pattern } },
        { username: { [Op.iLike]: pattern } },
        { email: { [Op.iLike]: pattern } },
      ];
    }

    const normalizedRole = typeof role === 'string' ? role.trim().toUpperCase() : '';
    if (normalizedRole && VALID_ROLES.includes(normalizedRole)) {
      conditions.role = normalizedRole;
    }

    const queryOptions = {
      attributes: PUBLIC_ATTRIBUTES,
      where: conditions,
      order: [
        ['is_active', 'DESC'],
        ['created_at', 'DESC'],
      ],
    };

    let users;
    if (pagination.enabled) {
      const { count, rows } = await User.findAndCountAll({
        ...queryOptions,
        limit: pagination.limit,
        offset: pagination.offset,
      });
      res.setHeader('X-Total-Count', String(count));
      res.setHeader('X-Page', String(pagination.page));
      res.setHeader('X-Limit', String(pagination.limit));
      users = rows;
    } else {
      users = await User.findAll(queryOptions);
    }

    return res.json(envelope(true, 'Daftar pengguna berhasil dimuat.', users.map(mapUserRow)));
  } catch (error) {
    console.error('[Users] Error in getUsers:', error);
    return res.status(500).json(envelope(false, 'Gagal memuat daftar pengguna.'));
  }
};

exports.getUserById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json(envelope(false, 'ID pengguna tidak valid.'));
    }

    const user = await User.findByPk(id, {
      attributes: PUBLIC_ATTRIBUTES,
    });
    if (!user) {
      return res.status(404).json(envelope(false, 'Pengguna tidak ditemukan.'));
    }

    return res.json(envelope(true, 'Detail pengguna berhasil dimuat.', mapUserRow(user)));
  } catch (error) {
    console.error('[Users] Error in getUserById:', error);
    return res.status(500).json(envelope(false, 'Gagal memuat detail pengguna.'));
  }
};

exports.createUser = async (req, res) => {
  try {
    const body = { ...(req.body || {}) };
    const validation = validate(body);
    if (validation || typeof body.password !== 'string' || body.password.length < 6) {
      return res
        .status(400)
        .json(envelope(false, validation || 'Password wajib diisi dan minimal 6 karakter.'));
    }

    const cleanName = body.nama_lengkap.trim();
    const cleanUsername = body.username.trim();
    const cleanEmail = body.email.trim();

    const duplicate = await User.findOne({
      attributes: ['id'],
      where: {
        [Op.or]: [
          where(fn('LOWER', col('username')), cleanUsername.toLowerCase()),
          where(fn('LOWER', col('email')), cleanEmail.toLowerCase()),
        ],
      },
    });
    if (duplicate) {
      return res.status(409).json(envelope(false, 'Username atau email sudah terdaftar.'));
    }

    const hash = await bcrypt.hash(body.password, 10);
    const created = await User.create({
      nama_lengkap: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      password_hash: hash,
      role: body.role,
      is_active: true,
    });

    return res.status(201).json(envelope(true, 'Staf berhasil ditambahkan.', mapUserRow(created)));
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json(envelope(false, 'Username atau email sudah terdaftar.'));
    }
    console.error('[Users] Error in createUser:', error);
    return res.status(500).json(envelope(false, 'Gagal menambahkan staf.'));
  }
};

exports.updateUser = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json(envelope(false, 'ID pengguna tidak valid.'));
    }

    const body = { ...(req.body || {}) };
    const validation = validate(body, true);
    if (validation) {
      return res.status(400).json(envelope(false, validation));
    }

    if (String(req.user.id) === String(id) && (body.is_active === false || body.role === 'KASIR')) {
      return res
        .status(400)
        .json(envelope(false, 'Anda tidak dapat menonaktifkan atau menurunkan role akun sendiri.'));
    }

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json(envelope(false, 'Pengguna tidak ditemukan.'));
    }

    const fullName = body.nama_lengkap !== undefined ? body.nama_lengkap.trim() : user.nama_lengkap;
    const username = body.username !== undefined ? body.username.trim() : user.username;
    const email = body.email !== undefined ? body.email.trim() : user.email;

    const duplicate = await User.findOne({
      attributes: ['id'],
      where: {
        id: { [Op.ne]: id },
        [Op.or]: [
          where(fn('LOWER', col('username')), username.toLowerCase()),
          where(fn('LOWER', col('email')), email.toLowerCase()),
        ],
      },
    });
    if (duplicate) {
      return res.status(409).json(envelope(false, 'Username atau email sudah digunakan pengguna lain.'));
    }

    const passwordChanged = typeof body.password === 'string' && body.password.length > 0;
    const nextPasswordHash = passwordChanged
      ? await bcrypt.hash(body.password, 10)
      : user.password_hash;
    const nextRole = body.role !== undefined ? body.role : user.role;
    const roleChanged = nextRole !== user.role;
    const nextIsActive = body.is_active !== undefined ? body.is_active : user.is_active;
    const shouldRevokeSessions = nextIsActive === false || passwordChanged || roleChanged;
    const nextRefreshToken = shouldRevokeSessions ? null : user.refresh_token;

    await user.update({
      nama_lengkap: fullName,
      username,
      email,
      role: nextRole,
      is_active: nextIsActive,
      password_hash: nextPasswordHash,
      refresh_token: nextRefreshToken,
    });

    if (shouldRevokeSessions) {
      await UserSession.destroy({ where: { user_id: id } });
    }

    return res.json(envelope(true, 'Data staf berhasil diperbarui.', mapUserRow(user)));
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json(envelope(false, 'Username atau email sudah digunakan pengguna lain.'));
    }
    console.error('[Users] Error in updateUser:', error);
    return res.status(500).json(envelope(false, 'Gagal memperbarui staf.'));
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json(envelope(false, 'ID pengguna tidak valid.'));
    }

    if (String(req.user.id) === String(id)) {
      return res
        .status(400)
        .json(envelope(false, 'Tidak dapat menghapus akun Anda sendiri yang sedang aktif login.'));
    }

    const user = await User.findByPk(id, { attributes: ['id'] });
    if (!user) {
      return res.status(404).json(envelope(false, 'Pengguna tidak ditemukan.'));
    }

    const [txCount, aiCount] = await Promise.all([
      Transaction.count({ where: { user_id: id } }),
      AiInsightLog.count({ where: { user_id: id } }),
    ]);

    if (txCount > 0 || aiCount > 0) {
      await User.update(
        { is_active: false, refresh_token: null },
        { where: { id } }
      );
      await UserSession.destroy({ where: { user_id: id } });
      return res.json(
        envelope(true, 'Akun dinonaktifkan untuk menjaga integritas riwayat transaksi.')
      );
    }

    try {
      await User.destroy({ where: { id } });
      return res.json(envelope(true, 'Akun staf berhasil dihapus.'));
    } catch (delError) {
      if (delError.name === 'SequelizeForeignKeyConstraintError') {
        await User.update(
          { is_active: false, refresh_token: null },
          { where: { id } }
        );
        await UserSession.destroy({ where: { user_id: id } });
        return res.json(
          envelope(true, 'Akun dinonaktifkan untuk menjaga integritas riwayat transaksi.')
        );
      }
      throw delError;
    }
  } catch (error) {
    console.error('[Users] Error in deleteUser:', error);
    return res.status(500).json(envelope(false, 'Gagal menghapus staf.'));
  }
};
