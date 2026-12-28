const path = require('path');
const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
require('dotenv').config();

const { connectDB, sequelize } = require('./config/db');
const apiRoutes = require('./routes/api');
const openApiSpec = require('./docs/openapi');

const SWAGGER_UI_CDN = 'https://unpkg.com/swagger-ui-dist@5.18.2';
const swaggerOptions = {
  swaggerOptions: {
    url: '/api-docs.json',
    persistAuthorization: true,
  },
  customSiteTitle: 'WearIQ POS API Docs',
  customCssUrl: `${SWAGGER_UI_CDN}/swagger-ui.css`,
  customJs: [
    `${SWAGGER_UI_CDN}/swagger-ui-bundle.js`,
    `${SWAGGER_UI_CDN}/swagger-ui-standalone-preset.js`,
  ],
};

const app = express();
app.disable('x-powered-by');

// Diperlukan agar express-rate-limit membaca IP klien asli di balik reverse proxy (Vercel).
// Default 1 untuk Vercel; dapat dikonfigurasi via env TRUST_PROXY (false, true, angka, dsb.).
const parseTrustProxy = (raw) => {
  if (raw === undefined || raw === null || raw === '') return 1;
  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  return String(raw).trim();
};

const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
if (trustProxy !== false) {
  app.set('trust proxy', trustProxy);
}

// Konfigurasi CORS allowlist (tetap izinkan request tanpa header Origin untuk klien Android/Postman/cURL)
const parseAllowedOrigins = () =>
  String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const getRequestOrigin = (req) => {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = protoHeader
    ? String(protoHeader).split(',')[0].trim()
    : req.protocol || 'http';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  if (!hostHeader) return null;
  const host = String(hostHeader).split(',')[0].trim();
  return `${proto}://${host}`;
};

const corsOptionsDelegate = (req, callback) => {
  const origin = req.headers.origin;
  if (!origin) {
    return callback(null, { origin: true, credentials: true });
  }
  const sameOrigin = getRequestOrigin(req);
  if (sameOrigin && origin === sameOrigin) {
    return callback(null, { origin: true, credentials: true });
  }
  const allowedOrigins = parseAllowedOrigins();
  if (allowedOrigins.includes(origin)) {
    return callback(null, { origin: true, credentials: true });
  }
  const err = new Error('Origin tidak diizinkan oleh kebijakan CORS.');
  err.status = 403;
  err.code = 'CORS_NOT_ALLOWED';
  return callback(err);
};

// Middleware Global (security headers dasar)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  next();
});
app.use(cors(corsOptionsDelegate));
app.use(express.json({ limit: '1mb' }));

// Request Logger sederhana (tanpa query string agar parameter sensitif tidak tercatat)
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Dokumentasi interaktif OpenAPI 3.0 / Swagger UI (kompatibel Vercel Serverless via CDN)
app.get('/api-docs.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.status(200).json(openApiSpec);
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(null, swaggerOptions));

// Routing API (mendukung prefix /api dan /api/v1)
app.use('/api', apiRoutes);
app.use('/api/v1', apiRoutes);

// Health check endpoint (kontrak lama tidak diubah)
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    app: 'WearIQ POS REST API Backend',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Health check dengan verifikasi konektivitas database (tanpa membocorkan detail internal)
app.get('/health', async (req, res) => {
  const timestamp = new Date().toISOString();
  try {
    await sequelize.query('SELECT 1');
    return res.status(200).json({
      status: 'ok',
      database: 'ok',
      timestamp,
    });
  } catch (error) {
    console.error('[Health] Database check failed:', error.code || error.name);
    return res.status(503).json({
      status: 'error',
      database: 'error',
      timestamp,
    });
  }
});

// Web Chatbot UI statis (CSP ketat HANYA di /chat agar Swagger UI CDN /api-docs tetap aman)
const chatCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

app.use('/chat', (req, res, next) => {
  res.setHeader('Content-Security-Policy', chatCsp);
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  next();
});
app.get('/chat', (req, res, next) => {
  if (req.originalUrl.split('?')[0] === '/chat') {
    return res.redirect(302, '/chat/');
  }
  return next();
});
app.use('/chat', express.static(path.join(__dirname, 'public', 'chat'), {
  index: 'index.html',
  maxAge: 0,
  etag: true,
}));

// Global 404 handler
app.use((req, res) => {
  res.status(404).json({
    message: `Endpoint ${req.method} ${req.path} tidak ditemukan.`,
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  if (err && err.code === 'CORS_NOT_ALLOWED') {
    return res.status(403).json({
      message: 'Origin tidak diizinkan oleh kebijakan CORS.',
    });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      message: 'Ukuran request body terlalu besar. Maksimal 1 MB.',
    });
  }
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err))) {
    return res.status(400).json({
      message: 'Format JSON pada request body tidak valid.',
    });
  }
  const pgCode = err?.original?.code || err?.parent?.code || err?.code;
  if (pgCode === '22001' || pgCode === '22003') {
    return res.status(400).json({
      message: 'Nilai input melebihi batas panjang atau kapasitas yang diizinkan.',
    });
  }
  console.error('Unhandled server error:', err);
  return res.status(500).json({
    message: 'Terjadi kesalahan internal server.',
  });
});

const PORT = parseInt(process.env.PORT || '8000', 10);

if (require.main === module) {
  connectDB()
    .then(() => {
      console.log('Terhubung ke database PostgreSQL via Sequelize.');
    })
    .catch((err) => {
      console.error('Peringatan: gagal koneksi database saat startup:', err.message);
    })
    .finally(() => {
      const server = app.listen(PORT, '0.0.0.0', () => {
        console.log('====================================================');
        console.log(`WearIQ POS Server aktif pada: http://localhost:${PORT}`);
        console.log(`Alamat untuk Android Emulator: http://10.0.2.2:${PORT}/api/`);
        console.log('====================================================');
      });

      const shutdown = (signal) => {
        console.log(`\n[${signal}] Menutup server WearIQ POS secara aman...`);
        server.close(async () => {
          try {
            if (sequelize && typeof sequelize.close === 'function') {
              await sequelize.close();
            }
            console.log('Server dan koneksi database berhasil ditutup.');
            process.exit(0);
          } catch (err) {
            console.error('Gagal menutup koneksi database:', err.message);
            process.exit(1);
          }
        });
        setTimeout(() => {
          console.error('Shutdown paksa karena timeout.');
          process.exit(1);
        }, 10000).unref();
      };

      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    });
}

module.exports = app;
