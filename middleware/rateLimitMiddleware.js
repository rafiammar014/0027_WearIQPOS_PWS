const { rateLimit } = require('express-rate-limit');

const parseLimit = (rawValue, fallback) => {
  const parsed = parseInt(rawValue || '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseLimit(process.env.AUTH_RATE_LIMIT_MAX, 30),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Terlalu banyak percobaan autentikasi. Silakan coba lagi dalam beberapa menit.',
  },
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseLimit(process.env.REFRESH_RATE_LIMIT_MAX, 120),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak permintaan pembaruan token. Silakan coba lagi sebentar.',
  },
});

const aiGenerateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: parseLimit(process.env.AI_RATE_LIMIT_MAX, 15),
  keyGenerator: (req) => {
    if (req.user && req.user.id) {
      return `user:${req.user.id}`;
    }
    return req.ip || 'unknown';
  },
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak permintaan analisis AI. Silakan tunggu sebentar sebelum mencoba lagi.',
    data: null,
  },
});

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: parseLimit(process.env.CHAT_RATE_LIMIT_MAX, 20),
  keyGenerator: (req) => {
    if (req.user && req.user.id) {
      return `user:${req.user.id}`;
    }
    return req.ip || 'unknown';
  },
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak pesan chatbot dalam waktu singkat. Silakan tunggu sebentar.',
    data: null,
  },
});

module.exports = {
  authLimiter,
  refreshLimiter,
  aiGenerateLimiter,
  chatLimiter,
};
