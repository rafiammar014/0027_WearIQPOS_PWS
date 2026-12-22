const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Op, fn, col, where } = require('sequelize');
const { sequelize, User } = require('../models');
const { EMAIL_PATTERN, parsePositiveInt } = require('../utils/validators');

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

  const accessToken = jwt.sign(payload, accessSecret, {
    expiresIn: ACCESS_EXPIRES_IN,
  });

  const refreshToken = jwt.sign(
    { id: user.id.toString(), jti: crypto.randomUUID() },
    refreshSecret,
    { expiresIn: REFRESH_EXPIRES_IN }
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

  if (!EMAIL_PATTERN.test(cleanEmail)) {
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
    // Akun OWNER hanya dibuat melalui seeder database atau endpoint manajemen user oleh OWNER.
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
    await newUser.update({ refresh_token: refreshToken }, { transaction: t });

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
    const rawIdentifier = body.email ?? body.identifier ?? body.username;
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

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        message: 'Email atau kata sandi tidak valid.',
      });
    }

    if (user.is_active === false) {
      return res.status(403).json({
        message: 'Akun Anda telah dinonaktifkan oleh Owner.',
      });
    }

    const { accessToken, refreshToken } = generateTokens(user);
    await user.update({ refresh_token: refreshToken });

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
    const { refresh_token } = req.body || {};
    if (!refresh_token || typeof refresh_token !== 'string') {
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
      decoded = jwt.verify(refresh_token, refreshSecret);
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

    const user = await User.findByPk(userId);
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

    if (!user.refresh_token || user.refresh_token !== refresh_token) {
      return res.status(401).json({
        success: false,
        message: 'Sesi refresh token telah kedaluwarsa atau dicabut.',
      });
    }

    const { accessToken, refreshToken: newRefreshToken } = generateTokens(user);
    await user.update({ refresh_token: newRefreshToken });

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
    if (req.user && req.user.id) {
      await User.update(
        { refresh_token: null },
        { where: { id: req.user.id } }
      );
    } else if (req.body && typeof req.body.refresh_token === 'string' && req.body.refresh_token) {
      await User.update(
        { refresh_token: null },
        { where: { refresh_token: req.body.refresh_token } }
      );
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
