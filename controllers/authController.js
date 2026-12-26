const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Op, fn, col, where } = require('sequelize');
const { sequelize, User, UserSession } = require('../models');
const { getJwtSignOptions, getJwtVerifyOptions } = require('../middleware/authMiddleware');
const {
  EMAIL_PATTERN,
  MAX_LENGTHS,
  parsePositiveInt,
  validateUsername,
} = require('../utils/validators');

const getAccessSecret = () => (process.env.JWT_ACCESS_SECRET || '').trim();
const getRefreshSecret = () => (process.env.JWT_REFRESH_SECRET || '').trim();

const ACCESS_EXPIRES_IN = (
  process.env.JWT_ACCESS_EXPIRES ||
  process.env.JWT_EXPIRES_IN ||
  '15m'
).trim();

const REFRESH_EXPIRES_IN = (
  process.env.JWT_REFRESH_EXPIRES ||
  process.env.JWT_REFRESH_EXPIRES_IN ||
  '7d'
).trim();

if (!getAccessSecret() || !getRefreshSecret()) {
  console.warn('[Auth] PERINGATAN: JWT_ACCESS_SECRET dan/atau JWT_REFRESH_SECRET belum diatur di environment.');
}

const hashToken = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

const getRefreshExpiryDate = (refreshToken) => {
  const decoded = jwt.decode(refreshToken);
  if (decoded && typeof decoded.exp === 'number') {
    return new Date(decoded.exp * 1000);
  }
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
};

const generateTokens = (user) => {
  const accessSecret = getAccessSecret();
  const refreshSecret = getRefreshSecret();

  if (!accessSecret || !refreshSecret) {
    const err = new Error('JWT_SECRET_MISSING');
    err.code = 'JWT_SECRET_MISSING';
    throw err;
  }

  const payload = {
    id: user.id.toString(),
    name: user.nama_lengkap,
    username: user.username,
    email: user.email,
    role: user.role,
  };

  const accessToken = jwt.sign(payload, accessSecret, getJwtSignOptions(ACCESS_EXPIRES_IN));

  const refreshToken = jwt.sign(
    { id: user.id.toString(), jti: crypto.randomUUID() },
    refreshSecret,
    getJwtSignOptions(REFRESH_EXPIRES_IN)
  );

  return { accessToken, refreshToken };
};

const mapAuthUser = (user) => ({
  id: user.id.toString(),
  name: user.nama_lengkap,
  nama_lengkap: user.nama_lengkap,
  username: user.username,
  email: user.email,
  role: user.role,
  is_active: user.is_active !== false,
});

exports.register = async (req, res) => {
  const body = req.body || {};
  const { nama_lengkap, username, email, password } = body;

  const cleanName = typeof nama_lengkap === 'string' ? nama_lengkap.trim() : '';
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim() : '';

  if (
    !cleanName ||
    !cleanUsername ||
    !cleanEmail ||
    password === undefined ||
    password === null ||
    password === ''
  ) {
    return res.status(400).json({
      message: 'Semua kolom registrasi wajib diisi.',
    });
  }

  if (cleanName.length > MAX_LENGTHS.nama_lengkap) {
    return res.status(400).json({
      message: `Nama lengkap maksimal ${MAX_LENGTHS.nama_lengkap} karakter.`,
    });
  }

  const usernameError = validateUsername(username);
  if (usernameError) {
    return res.status(400).json({ message: usernameError });
  }

  if (cleanEmail.length > MAX_LENGTHS.email || !EMAIL_PATTERN.test(cleanEmail)) {
    return res.status(400).json({ message: 'Format email tidak valid.' });
  }

  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ message: 'Password minimal 6 karakter.' });
  }

  if (!getAccessSecret() || !getRefreshSecret()) {
    console.error('[Auth] register gagal: JWT_ACCESS_SECRET atau JWT_REFRESH_SECRET belum diatur.');
    return res.status(500).json({ message: 'Konfigurasi autentikasi server belum lengkap.' });
  }

  const t = await sequelize.transaction();
  try {
    const existingUser = await User.findOne({
      attributes: ['id'],
      where: {
        [Op.or]: [
          where(fn('LOWER', col('email')), cleanEmail.toLowerCase()),
          where(fn('LOWER', col('username')), cleanUsername.toLowerCase()),
        ],
      },
      transaction: t,
    });

    if (existingUser) {
      await t.rollback();
      return res.status(409).json({
        message: 'Email atau username sudah terdaftar.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Registrasi publik selalu diberi role KASIR untuk mencegah privilege escalation (SEC-01).
    const userRole = 'KASIR';

    const newUser = await User.create(
      {
        nama_lengkap: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        password_hash: passwordHash,
        role: userRole,
        is_active: true,
      },
      { transaction: t }
    );

    const { accessToken, refreshToken } = generateTokens(newUser);
    const tokenHash = hashToken(refreshToken);
    const expiresAt = getRefreshExpiryDate(refreshToken);

    await UserSession.create(
      {
        user_id: newUser.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
      { transaction: t }
    );

    await t.commit();

    return res.status(201).json({
      access_token: accessToken,
      refresh_token: refreshToken,
      user: mapAuthUser(newUser),
    });
  } catch (error) {
    if (!t.finished) {
      try {
        await t.rollback();
      } catch (_) {
        // ignore rollback error
      }
    }
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        message: 'Email atau username sudah terdaftar.',
      });
    }
    console.error('Error in register:', error);
    return res.status(500).json({
      message: 'Terjadi kesalahan pada server saat registrasi.',
    });
  }
};

exports.login = async (req, res) => {
  try {
    const body = req.body || {};
    const rawIdentifier = body.email !== undefined ? body.email : (body.identifier ?? body.username);
    const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';
    const { password } = body;

    if (!identifier || typeof password !== 'string' || !password) {
      return res.status(400).json({
        message: 'Email dan password wajib diisi.',
      });
    }

    if (!getAccessSecret() || !getRefreshSecret()) {
      console.error('[Auth] login gagal: JWT_ACCESS_SECRET atau JWT_REFRESH_SECRET belum diatur.');
      return res.status(500).json({
        message: 'Konfigurasi autentikasi server belum lengkap.',
      });
    }

    const user = await User.findOne({
      where: {
        [Op.or]: [
          where(fn('LOWER', col('email')), identifier.toLowerCase()),
          where(fn('LOWER', col('username')), identifier.toLowerCase()),
        ],
      },
    });

    if (!user) {
      return res.status(401).json({
        message: 'Email atau kata sandi tidak valid.',
      });
    }

    if (user.is_active === false) {
      return res.status(403).json({
        message: 'Akun Anda telah dinonaktifkan oleh Owner.',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        message: 'Email atau kata sandi tidak valid.',
      });
    }

    const { accessToken, refreshToken } = generateTokens(user);
    const tokenHash = hashToken(refreshToken);
    const expiresAt = getRefreshExpiryDate(refreshToken);

    await UserSession.destroy({
      where: {
        user_id: user.id,
        expires_at: { [Op.lte]: new Date() },
      },
    });
    await UserSession.create({
      user_id: user.id,
      token_hash: tokenHash,
      expires_at: expiresAt,
    });

    return res.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      user: mapAuthUser(user),
    });
  } catch (error) {
    console.error('Error in login:', error);
    return res.status(500).json({
      message: 'Terjadi kesalahan pada server saat login.',
    });
  }
};

exports.refreshToken = async (req, res) => {
  try {
    const rawToken = req.body?.refresh_token;
    const refresh_token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!refresh_token) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token wajib disertakan.',
      });
    }

    const accessSecret = getAccessSecret();
    const refreshSecret = getRefreshSecret();
    if (!accessSecret || !refreshSecret) {
      console.error('[Auth] refreshToken gagal: JWT_ACCESS_SECRET atau JWT_REFRESH_SECRET belum diatur.');
      return res.status(500).json({
        success: false,
        message: 'Konfigurasi autentikasi server belum lengkap.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(refresh_token, refreshSecret, getJwtVerifyOptions());
    } catch (_) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token tidak valid atau kedaluwarsa.',
      });
    }

    const userId = parsePositiveInt(decoded?.id);
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token tidak valid atau kedaluwarsa.',
      });
    }

    const user = await User.findByPk(userId, {
      attributes: ['id', 'nama_lengkap', 'username', 'email', 'role', 'is_active'],
    });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Pengguna tidak ditemukan.',
      });
    }

    if (user.is_active === false) {
      return res.status(401).json({
        success: false,
        message: 'Akun Anda telah dinonaktifkan oleh Owner.',
      });
    }

    const oldHash = hashToken(refresh_token);
    const { accessToken, refreshToken: newRefreshToken } = generateTokens(user);
    const newHash = hashToken(newRefreshToken);
    const newExpiresAt = getRefreshExpiryDate(newRefreshToken);

    // Rotasi atomik: hanya berhasil jika sesi lama dengan hash tersebut masih ada dan belum expired
    const [rotatedCount] = await UserSession.update(
      {
        token_hash: newHash,
        expires_at: newExpiresAt,
      },
      {
        where: {
          user_id: user.id,
          token_hash: oldHash,
          expires_at: { [Op.gt]: new Date() },
        },
      }
    );

    if (rotatedCount === 0) {
      return res.status(401).json({
        success: false,
        message: 'Sesi refresh token telah kedaluwarsa atau dicabut.',
      });
    }

    return res.json({
      success: true,
      message: 'Token berhasil diperbarui.',
      data: {
        access_token: accessToken,
        refresh_token: newRefreshToken,
      },
    });
  } catch (error) {
    console.error('Error in refreshToken:', error);
    return res.status(500).json({
      success: false,
      message: 'Gagal memperbarui token.',
    });
  }
};

exports.logout = async (req, res) => {
  try {
    const rawRefresh = req.body?.refresh_token;
    const refreshToken = typeof rawRefresh === 'string' ? rawRefresh.trim() : '';

    if (refreshToken) {
      await UserSession.destroy({
        where: { token_hash: hashToken(refreshToken) },
      });
    } else {
      const authHeader = req.headers['authorization'];
      const accessSecret = getAccessSecret();
      if (authHeader && authHeader.startsWith('Bearer ') && accessSecret) {
        try {
          const decoded = jwt.verify(authHeader.split(' ')[1], accessSecret, getJwtVerifyOptions());
          const userId = parsePositiveInt(decoded?.id);
          if (userId) {
            await UserSession.destroy({ where: { user_id: userId } });
            await User.update({ refresh_token: null }, { where: { id: userId } });
          }
        } catch (_) {
          // Abaikan token kadaluarsa/invalid saat logout agar tetap idempoten
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Logout berhasil.',
    });
  } catch (error) {
    console.error('Error in logout:', error);
    return res.status(500).json({
      success: false,
      message: 'Gagal melakukan logout.',
    });
  }
};

exports.getMe = async (req, res) => {
  return res.json({
    success: true,
    message: 'Profil pengguna berhasil dimuat.',
    data: {
      id: req.user.id,
      name: req.user.nama_lengkap,
      nama_lengkap: req.user.nama_lengkap,
      username: req.user.username,
      email: req.user.email,
      role: req.user.role,
      is_active: true,
    },
  });
};

exports.changePassword = async (req, res) => {
  try {
    const userId = parsePositiveInt(req.user?.id);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Sesi pengguna tidak valid.' });
    }

    const body = req.body || {};
    const currentPassword = body.current_password ?? body.old_password;
    const newPassword = body.new_password ?? body.password;

    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ success: false, message: 'Password lama wajib diisi.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter.' });
    }

    const user = await User.findByPk(userId, {
      attributes: ['id', 'password_hash'],
    });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
    }

    const isValid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Password lama tidak sesuai.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await User.update(
      { password_hash: newHash, refresh_token: null },
      { where: { id: userId } }
    );
    await UserSession.destroy({ where: { user_id: userId } });

    return res.json({
      success: true,
      message: 'Password berhasil diperbarui. Silakan login kembali di perangkat lain.',
    });
  } catch (error) {
    console.error('Error in changePassword:', error);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui password.' });
  }
};
