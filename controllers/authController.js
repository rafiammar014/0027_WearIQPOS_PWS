const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Op, fn, col, where } = require('sequelize');
const { sequelize, User } = require('../models');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getAccessSecret = () =>
  process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;

const getRefreshSecret = () =>
  process.env.JWT_REFRESH_SECRET ||
  process.env.JWT_ACCESS_SECRET ||
  process.env.JWT_SECRET;

const ACCESS_EXPIRES_IN =
  process.env.JWT_ACCESS_EXPIRES ||
  process.env.JWT_EXPIRES_IN ||
  process.env.JWT_ACCESS_EXPIRATION ||
  '15m';

const REFRESH_EXPIRES_IN =
  process.env.JWT_REFRESH_EXPIRES ||
  process.env.JWT_REFRESH_EXPIRES_IN ||
  process.env.JWT_REFRESH_EXPIRATION ||
  '7d';

const generateTokens = (user) => {
  const accessSecret = getAccessSecret();
  const refreshSecret = getRefreshSecret();

  if (!accessSecret || !refreshSecret) {
    throw new Error('JWT_ACCESS_SECRET dan JWT_REFRESH_SECRET wajib diatur di .env');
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
  const t = await sequelize.transaction();
  try {
    const { nama_lengkap, username, email, password, role } = req.body || {};

    if (!nama_lengkap || !username || !email || !password) {
      await t.rollback();
      return res.status(400).json({
        message: 'Semua kolom registrasi wajib diisi.',
      });
    }

    const cleanName = String(nama_lengkap).trim();
    const cleanUsername = String(username).trim();
    const cleanEmail = String(email).trim();

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      await t.rollback();
      return res.status(400).json({ message: 'Format email tidak valid.' });
    }

    if (String(password).length < 6) {
      await t.rollback();
      return res.status(400).json({ message: 'Password minimal 6 karakter.' });
    }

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
    const userRole = String(role || '').toUpperCase() === 'OWNER' ? 'OWNER' : 'KASIR';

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
    if (!t.finished) await t.rollback();
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        message: 'Email atau username sudah terdaftar.',
      });
    }
    console.error('Error in register:', error);
    return res.status(500).json({
      message: 'Terjadi kesalahan pada server saat registrasi.',
      error: error.message,
    });
  }
};

exports.login = async (req, res) => {
  try {
    const body = req.body || {};
    const identifier = String(body.email ?? body.identifier ?? body.username ?? '').trim();
    const { password } = body;

    if (!identifier || !password) {
      return res.status(400).json({
        message: 'Email dan password wajib diisi.',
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
      error: error.message,
    });
  }
};

exports.refreshToken = async (req, res) => {
  try {
    const { refresh_token } = req.body || {};
    if (!refresh_token) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token wajib disertakan.',
      });
    }

    const refreshSecret = getRefreshSecret();
    if (!refreshSecret) {
      return res.status(500).json({
        success: false,
        message: 'Konfigurasi JWT_REFRESH_SECRET belum diatur di server.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(refresh_token, refreshSecret);
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token tidak valid atau kedaluwarsa.',
      });
    }

    const user = await User.findByPk(decoded.id);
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
      error: error.message,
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
    } else if (req.body && req.body.refresh_token) {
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
      error: error.message,
    });
  }
};