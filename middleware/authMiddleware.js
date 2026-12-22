const jwt = require('jsonwebtoken');
const { User } = require('../models');

const getAccessSecret = () =>
  process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;

const verifyToken = async (req, res, next) => {
  const accessSecret = getAccessSecret();
  if (!accessSecret) {
    return res.status(500).json({
      message: 'Konfigurasi JWT_ACCESS_SECRET belum diatur di server.',
    });
  }

  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      message: 'Akses ditolak. Token autentikasi tidak ditemukan.',
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, accessSecret);

    const user = await User.findByPk(decoded.id, {
      attributes: [
        'id',
        'nama_lengkap',
        'username',
        'email',
        'role',
        'is_active',
      ],
    });

    if (!user) {
      return res.status(401).json({
        message: 'Token tidak valid atau akun tidak ditemukan.',
      });
    }

    if (user.is_active === false) {
      return res.status(403).json({
        message: 'Akun Anda telah dinonaktifkan oleh Owner.',
      });
    }

    req.user = {
      id: user.id.toString(),
      name: user.nama_lengkap,
      nama_lengkap: user.nama_lengkap,
      username: user.username,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    return res.status(401).json({
      message: 'Token tidak valid atau telah kedaluwarsa.',
      error: error.message,
    });
  }
};

const requireRole = (allowedRoles = []) => (req, res, next) => {
  const userRole = req.user?.role?.toUpperCase();
  const normalizedAllowed = allowedRoles.map((r) => String(r).toUpperCase());
  if (!userRole || !normalizedAllowed.includes(userRole)) {
    return res.status(403).json({
      success: false,
      message: 'Akses ditolak. Fitur ini hanya diperuntukkan bagi Owner.',
    });
  }
  next();
};

const requireOwner = requireRole(['OWNER']);

module.exports = {
  verifyToken,
  requireOwner,
  requireRole,
};