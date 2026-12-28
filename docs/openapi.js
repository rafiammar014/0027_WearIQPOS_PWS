const errorResponse = (description) => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          message: { type: 'string' },
        },
      },
    },
  },
});

const envelopeErrorResponse = (description) => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          data: { nullable: true, example: null },
        },
      },
    },
  },
});

const idParam = (description = 'ID numerik positif') => ({
  name: 'id',
  in: 'path',
  required: true,
  description,
  schema: { type: 'integer', minimum: 1 },
});

const imageUploadOperation = (summary, tag = 'Products') => ({
  tags: [tag],
  summary,
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID varian produk aktif')],
  requestBody: {
    required: true,
    content: {
      'multipart/form-data': {
        schema: {
          type: 'object',
          required: ['image'],
          properties: {
            image: {
              type: 'string',
              format: 'binary',
              description: 'File gambar JPEG, PNG, atau WebP (maksimal 2 MB).',
            },
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Gambar berhasil diunggah dan URL publik tersimpan.',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } },
    },
    400: errorResponse('ID tidak valid, file tidak ada, tipe file tidak didukung, atau magic bytes tidak valid.'),
    401: errorResponse('Token autentikasi tidak valid atau tidak ditemukan.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: errorResponse('Produk tidak ditemukan atau sudah diarsipkan.'),
    413: errorResponse('Ukuran file melebihi batas maksimal 2 MB.'),
    502: errorResponse('Gagal mengunggah gambar ke layanan penyimpanan.'),
    503: errorResponse('Layanan penyimpanan gambar sedang tidak tersedia.'),
  },
});

const imageDeleteOperation = (summary, tag = 'Products') => ({
  tags: [tag],
  summary,
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID varian produk aktif')],
  responses: {
    200: {
      description: 'Gambar produk berhasil dihapus dan image_url disetel null.',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              message: { type: 'string', example: 'Gambar produk berhasil dihapus.' },
              image_url: { nullable: true, example: null },
            },
          },
        },
      },
    },
    400: errorResponse('ID varian produk tidak valid.'),
    401: errorResponse('Token autentikasi tidak valid atau tidak ditemukan.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: errorResponse('Produk tidak ditemukan atau sudah diarsipkan.'),
  },
});

const paginationParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 }, description: 'Nomor halaman (opsional).' },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 }, description: 'Jumlah item per halaman (maks 100). Header X-Total-Count, X-Page, X-Limit akan dikembalikan.' },
];

const productListOperation = (summary) => ({
  tags: ['Products'],
  summary,
  description: 'Field cost_price hanya dikembalikan untuk role OWNER dan disembunyikan dari KASIR. OWNER dapat mengirim include_inactive=true.',
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Kata kunci pencarian (nama, SKU, ukuran, warna).' },
    { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Alias dari parameter q.' },
    { name: 'category_id', in: 'query', schema: { type: 'integer', minimum: 1 }, description: 'Filter ID kategori.' },
    { name: 'ukuran', in: 'query', schema: { type: 'string', enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] } },
    { name: 'size', in: 'query', schema: { type: 'string', enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] }, description: 'Alias dari parameter ukuran.' },
    { name: 'low_stock', in: 'query', schema: { type: 'string', enum: ['true', 'false'] }, description: 'Jika true, hanya tampilkan stok <= batas_stok_min.' },
    { name: 'include_inactive', in: 'query', schema: { type: 'string', enum: ['true', 'false'] }, description: 'Khusus OWNER: sertakan produk arsip.' },
    ...paginationParams,
  ],
  responses: {
    200: {
      description: 'Daftar varian produk aktif.',
      content: {
        'application/json': {
          schema: { type: 'array', items: { $ref: '#/components/schemas/Product' } },
        },
      },
    },
    400: errorResponse('Parameter filter tidak valid.'),
    401: errorResponse('Token tidak valid atau tidak ditemukan.'),
  },
});

const productDetailOperation = (summary) => ({
  tags: ['Products'],
  summary,
  description: 'Mengembalikan detail satu varian produk. Produk arsip hanya terlihat oleh OWNER.',
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID varian produk')],
  responses: {
    200: {
      description: 'Detail varian produk.',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } },
    },
    400: errorResponse('ID varian produk tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    404: errorResponse('Varian produk tidak ditemukan.'),
  },
});

const productCreateOperation = (summary) => ({
  tags: ['Products'],
  summary,
  security: [{ bearerAuth: [] }],
  requestBody: {
    required: true,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } },
  },
  responses: {
    201: {
      description: 'Varian produk berhasil ditambahkan.',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } },
    },
    400: errorResponse('Data produk tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    409: errorResponse('Kode SKU sudah digunakan.'),
  },
});

const productUpdateOperation = (summary) => ({
  tags: ['Products'],
  summary,
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID varian produk aktif')],
  requestBody: {
    required: true,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } },
  },
  responses: {
    200: {
      description: 'Varian produk berhasil diperbarui.',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } },
    },
    400: errorResponse('ID atau data produk tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: errorResponse('Varian produk tidak ditemukan atau sudah diarsipkan.'),
    409: errorResponse('Kode SKU sudah digunakan produk lain.'),
  },
});

const productRestockOperation = (summary) => ({
  tags: ['Products'],
  summary,
  description: 'Menambah stok secara atomik di dalam transaksi database dengan row lock (FOR UPDATE).',
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID varian produk aktif')],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            qty: { type: 'integer', minimum: 1, example: 10 },
            added_stock: { type: 'integer', minimum: 1, description: 'Alias dari qty.' },
            stock: { type: 'integer', minimum: 1, description: 'Alias dari qty.' },
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Stok berhasil ditambahkan.',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } },
    },
    400: errorResponse('ID atau jumlah restock tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: errorResponse('Produk tidak ditemukan atau sudah diarsipkan.'),
  },
});

const productDeleteOperation = (summary) => ({
  tags: ['Products'],
  summary,
  description: 'Soft delete (is_active=false) jika pernah tercatat di transaksi, atau hard delete jika belum.',
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID varian produk')],
  responses: {
    200: errorResponse('Produk berhasil dihapus atau diarsipkan.'),
    400: errorResponse('ID varian produk tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: errorResponse('Produk tidak ditemukan.'),
  },
});

const aiListOperation = (summary) => ({
  tags: ['AI Insights'],
  summary,
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: 'search', in: 'query', schema: { type: 'string' } },
    { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Alias dari search.' },
    { name: 'tipe', in: 'query', schema: { type: 'string', enum: ['RESTOCK_PREDICTION', 'BESTSELLER_TREND', 'REVENUE_SUMMARY'] } },
    { name: 'type', in: 'query', schema: { type: 'string', enum: ['RESTOCK_PREDICTION', 'BESTSELLER_TREND', 'REVENUE_SUMMARY'] } },
    ...paginationParams,
  ],
  responses: {
    200: { description: 'Riwayat insight AI berhasil dimuat.' },
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
  },
});

const aiGenerateOperation = (summary) => ({
  tags: ['AI Insights'],
  summary,
  description: 'Menghasilkan analisis bisnis 30 hari terakhir (WIB) via Gemini/OpenAI. Dilindungi rate limiter.',
  security: [{ bearerAuth: [] }],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            tipe_insight: { type: 'string', enum: ['RESTOCK_PREDICTION', 'BESTSELLER_TREND', 'REVENUE_SUMMARY'], example: 'RESTOCK_PREDICTION' },
            type: { type: 'string', enum: ['RESTOCK_PREDICTION', 'BESTSELLER_TREND', 'REVENUE_SUMMARY'] },
            provider: { type: 'string', enum: ['AUTO', 'GEMINI_1', 'GEMINI_2', 'OPENAI'], default: 'AUTO' },
          },
        },
      },
    },
  },
  responses: {
    201: { description: 'Analisis AI berhasil dibuat dan disimpan.' },
    400: envelopeErrorResponse('Tipe insight atau provider tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    429: envelopeErrorResponse('Melebihi batas permintaan analisis AI.'),
    502: envelopeErrorResponse('Layanan AI provider sedang tidak tersedia.'),
  },
});

const aiDetailOperation = (summary) => ({
  tags: ['AI Insights'],
  summary,
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID log insight AI')],
  responses: {
    200: { description: 'Detail insight AI berhasil dimuat.' },
    400: envelopeErrorResponse('ID insight AI tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: envelopeErrorResponse('Insight AI tidak ditemukan.'),
  },
});

const aiUpdateOperation = (summary) => ({
  tags: ['AI Insights'],
  summary,
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID log insight AI')],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: ['judul_insight'],
          properties: {
            judul_insight: { type: 'string', example: 'Prediksi Restock Desember' },
            catatan_owner: { type: 'string', nullable: true, example: 'Prioritaskan restock hoodie.' },
          },
        },
      },
    },
  },
  responses: {
    200: { description: 'Insight AI berhasil diperbarui.' },
    400: envelopeErrorResponse('ID atau judul insight tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: envelopeErrorResponse('Insight AI tidak ditemukan.'),
  },
});

const aiDeleteOperation = (summary) => ({
  tags: ['AI Insights'],
  summary,
  security: [{ bearerAuth: [] }],
  parameters: [idParam('ID log insight AI')],
  responses: {
    200: { description: 'Insight AI berhasil dihapus.' },
    400: envelopeErrorResponse('ID insight AI tidak valid.'),
    401: errorResponse('Token tidak valid.'),
    403: errorResponse('Akses ditolak. Khusus OWNER.'),
    404: envelopeErrorResponse('Insight AI tidak ditemukan.'),
  },
});

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'WearIQ POS REST API',
    version: '1.0.0',
    description:
      'Dokumentasi resmi REST API Backend WearIQ POS (Node.js, Express 5, Sequelize ORM, Supabase PostgreSQL & Storage, Multi-Model AI). Seluruh endpoint tersedia pada prefix `/api` dan `/api/v1`. Batas ukuran request JSON maksimal 1 MB (`413`).',
  },
  servers: [
    {
      url: '/',
      description: 'Server aktif (otomatis mengikuti localhost atau domain Vercel)',
    },
  ],
  tags: [
    { name: 'System', description: 'Status server & konektivitas database' },
    { name: 'Auth', description: 'Registrasi, login, refresh token, dan logout' },
    { name: 'Dashboard', description: 'Ringkasan omzet & operasional harian (WIB)' },
    { name: 'Users', description: 'Manajemen akun staf (khusus OWNER)' },
    { name: 'Categories', description: 'Manajemen kategori produk' },
    { name: 'Products', description: 'Manajemen varian produk, restock atomik, dan upload gambar' },
    { name: 'Transactions', description: 'Checkout kasir atomik, riwayat, pembatalan, dan ekspor laporan' },
    { name: 'AI Insights', description: 'Analisis bisnis toko otomatis (khusus OWNER)' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Masukkan access_token hasil login/register tanpa awalan "Bearer ".',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', example: '1' },
          name: { type: 'string', example: 'Rafi Ammar Dinata' },
          nama_lengkap: { type: 'string', example: 'Rafi Ammar Dinata' },
          username: { type: 'string', example: 'owner_budi' },
          email: { type: 'string', format: 'email', example: 'owner@weariq.com' },
          role: { type: 'string', enum: ['OWNER', 'KASIR'] },
          is_active: { type: 'boolean', example: true },
        },
      },
      Category: {
        type: 'object',
        properties: {
          id: { type: 'string', example: '1' },
          name: { type: 'string', example: 'Kaos & T-Shirt' },
          description: { type: 'string', example: 'Koleksi kaos polos combed 24s' },
          total_produk: { type: 'integer', example: 2 },
        },
      },
      Product: {
        type: 'object',
        properties: {
          id: { type: 'string', example: '1' },
          product_id: { type: 'string', example: '1' },
          sku: { type: 'string', example: 'TSH-BLK-L' },
          name: { type: 'string', example: 'Kaos Polos Combed 24s Hitam' },
          size: { type: 'string', enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
          color: { type: 'string', example: 'Hitam Solid' },
          price: { type: 'number', example: 89000 },
          cost_price: { type: 'number', example: 45000, description: 'Hanya ditampilkan untuk role OWNER.' },
          stock: { type: 'integer', example: 25 },
          min_stock: { type: 'integer', example: 5 },
          is_active: { type: 'boolean', example: true },
          image_url: { type: 'string', nullable: true, example: null },
        },
      },
      ProductInput: {
        type: 'object',
        properties: {
          category_id: { type: 'integer', example: 1 },
          sku: { type: 'string', example: 'TSH-NVY-M' },
          name: { type: 'string', example: 'Kaos Polos Navy' },
          size: { type: 'string', enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], example: 'M' },
          color: { type: 'string', example: 'Navy' },
          price: { type: 'number', minimum: 0, example: 95000 },
          cost_price: { type: 'number', minimum: 0, example: 48000 },
          stock: { type: 'integer', minimum: 0, example: 20 },
          min_stock: { type: 'integer', minimum: 0, example: 5 },
          image_url: { type: 'string', nullable: true },
        },
      },
    },
  },
  paths: {
    '/': {
      get: {
        tags: ['System'],
        summary: 'Status server',
        responses: {
          200: { description: 'Server online.' },
        },
      },
    },
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check server & konektivitas database',
        responses: {
          200: { description: 'Server dan database sehat.' },
          503: { description: 'Koneksi database gagal.' },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Registrasi akun publik (role otomatis KASIR)',
        description: 'Demi keamanan (SEC-01), field role dari request body diabaikan dan akun baru selalu diberi role KASIR. Akun OWNER hanya dibuat melalui seeder atau endpoint /api/users oleh OWNER.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['nama_lengkap', 'username', 'email', 'password'],
                properties: {
                  nama_lengkap: { type: 'string', example: 'Rani Kasir' },
                  username: { type: 'string', example: 'kasir_rani' },
                  email: { type: 'string', format: 'email', example: 'rani@weariq.com' },
                  password: { type: 'string', minLength: 6, example: 'password123' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Registrasi berhasil, mengembalikan access_token, refresh_token, dan user (role KASIR).' },
          400: errorResponse('Input tidak lengkap, format email salah, atau password < 6 karakter.'),
          409: errorResponse('Email atau username sudah terdaftar.'),
          429: errorResponse('Terlalu banyak percobaan autentikasi.'),
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login menggunakan email/username dan password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'owner@weariq.com' },
                  password: { type: 'string', example: 'owner123' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Login berhasil, mengembalikan access_token, refresh_token, dan user.' },
          400: errorResponse('Email atau password wajib diisi.'),
          401: errorResponse('Kredensial tidak valid.'),
          403: errorResponse('Akun telah dinonaktifkan oleh Owner.'),
          429: errorResponse('Terlalu banyak percobaan autentikasi.'),
        },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Perbarui access_token dengan refresh_token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refresh_token'],
                properties: {
                  refresh_token: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Token berhasil diperbarui (envelope success/message/data).' },
          401: envelopeErrorResponse('Refresh token tidak valid, dicabut, atau kedaluwarsa.'),
          429: envelopeErrorResponse('Terlalu banyak percobaan autentikasi.'),
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Logout & cabut sesi refresh token (idempoten)',
        description: 'Mencabut sesi berdasarkan refresh_token pada body (multi-perangkat), atau mencabut seluruh sesi user jika Bearer access_token valid dikirimkan.',
        responses: {
          200: { description: 'Logout berhasil.' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Ambil profil pengguna yang sedang login',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Profil pengguna berhasil dimuat.' },
          401: errorResponse('Token tidak valid.'),
        },
      },
    },
    '/api/auth/password': {
      put: {
        tags: ['Auth'],
        summary: 'Ganti password akun sendiri & cabut seluruh sesi lain',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['current_password', 'new_password'],
                properties: {
                  current_password: { type: 'string' },
                  new_password: { type: 'string', minLength: 6 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Password berhasil diperbarui dan sesi lama dicabut.' },
          400: envelopeErrorResponse('Password lama salah atau password baru < 6 karakter.'),
          401: errorResponse('Token tidak valid.'),
        },
      },
    },
    '/api/dashboard/summary': {
      get: {
        tags: ['Dashboard'],
        summary: 'Ringkasan dashboard harian (zona waktu Asia/Jakarta)',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Ringkasan omzet, transaksi hari ini, varian aktif, stok kritis, tren %, dan 3 transaksi terakhir.' },
          401: errorResponse('Token tidak valid.'),
        },
      },
    },
    '/api/users': {
      get: {
        tags: ['Users'],
        summary: 'Daftar pengguna staf (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'role', in: 'query', schema: { type: 'string', enum: ['OWNER', 'KASIR'] } },
          { name: 'include_inactive', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          ...paginationParams,
        ],
        responses: {
          200: { description: 'Daftar pengguna tanpa field sensitif password_hash/refresh_token.' },
          401: errorResponse('Token tidak valid.'),
          403: errorResponse('Akses ditolak. Khusus OWNER.'),
        },
      },
      post: {
        tags: ['Users'],
        summary: 'Tambah akun staf baru (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['nama_lengkap', 'username', 'email', 'role', 'password'],
                properties: {
                  nama_lengkap: { type: 'string' },
                  username: { type: 'string' },
                  email: { type: 'string', format: 'email' },
                  role: { type: 'string', enum: ['OWNER', 'KASIR'] },
                  password: { type: 'string', minLength: 6 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Staf berhasil ditambahkan.' },
          400: envelopeErrorResponse('Validasi gagal.'),
          403: errorResponse('Khusus OWNER.'),
          409: envelopeErrorResponse('Username atau email sudah terdaftar.'),
        },
      },
    },
    '/api/users/{id}': {
      get: {
        tags: ['Users'],
        summary: 'Detail pengguna staf (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID pengguna')],
        responses: {
          200: { description: 'Detail pengguna tanpa field sensitif.' },
          400: envelopeErrorResponse('ID pengguna tidak valid.'),
          403: errorResponse('Khusus OWNER.'),
          404: envelopeErrorResponse('Pengguna tidak ditemukan.'),
        },
      },
      put: {
        tags: ['Users'],
        summary: 'Perbarui data staf (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID pengguna')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  nama_lengkap: { type: 'string' },
                  username: { type: 'string' },
                  email: { type: 'string', format: 'email' },
                  role: { type: 'string', enum: ['OWNER', 'KASIR'] },
                  is_active: { type: 'boolean' },
                  password: { type: 'string', minLength: 6 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Data staf berhasil diperbarui.' },
          400: envelopeErrorResponse('ID/input tidak valid atau mencoba menonaktifkan akun sendiri.'),
          403: errorResponse('Khusus OWNER.'),
          404: envelopeErrorResponse('Pengguna tidak ditemukan.'),
          409: envelopeErrorResponse('Username atau email sudah digunakan.'),
        },
      },
      delete: {
        tags: ['Users'],
        summary: 'Hapus atau nonaktifkan staf (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID pengguna')],
        responses: {
          200: { description: 'Staf berhasil dihapus (atau dinonaktifkan jika punya riwayat).' },
          400: envelopeErrorResponse('ID tidak valid atau mencoba menghapus akun sendiri.'),
          403: errorResponse('Khusus OWNER.'),
          404: envelopeErrorResponse('Pengguna tidak ditemukan.'),
        },
      },
    },
    '/api/categories': {
      get: {
        tags: ['Categories'],
        summary: 'Daftar kategori beserta jumlah varian aktif',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Alias dari q.' },
          ...paginationParams,
        ],
        responses: {
          200: {
            description: 'Daftar kategori.',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Category' } },
              },
            },
          },
          401: errorResponse('Token tidak valid.'),
        },
      },
      post: {
        tags: ['Categories'],
        summary: 'Buat kategori baru (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: {
                  name: { type: 'string', example: 'Celana Cargo' },
                  description: { type: 'string', nullable: true, example: 'Koleksi celana cargo casual' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Kategori berhasil dibuat.' },
          400: errorResponse('Nama kategori wajib diisi.'),
          403: errorResponse('Khusus OWNER.'),
          409: errorResponse('Nama kategori sudah ada.'),
        },
      },
    },
    '/api/categories/{id}': {
      get: {
        tags: ['Categories'],
        summary: 'Detail kategori beserta jumlah varian aktif',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID kategori')],
        responses: {
          200: {
            description: 'Detail kategori.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Category' } } },
          },
          400: errorResponse('ID kategori tidak valid.'),
          404: errorResponse('Kategori tidak ditemukan.'),
        },
      },
      put: {
        tags: ['Categories'],
        summary: 'Perbarui kategori (mendukung update parsial, khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID kategori')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  description: { type: 'string', nullable: true },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Kategori berhasil diperbarui.' },
          400: errorResponse('ID atau nama kategori tidak valid.'),
          403: errorResponse('Khusus OWNER.'),
          404: errorResponse('Kategori tidak ditemukan.'),
          409: errorResponse('Nama kategori sudah digunakan.'),
        },
      },
      delete: {
        tags: ['Categories'],
        summary: 'Hapus kategori (ditolak 409 jika masih punya produk, khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID kategori')],
        responses: {
          200: { description: 'Kategori berhasil dihapus.' },
          400: errorResponse('ID kategori tidak valid.'),
          403: errorResponse('Khusus OWNER.'),
          404: errorResponse('Kategori tidak ditemukan.'),
          409: errorResponse('Kategori masih memiliki produk.'),
        },
      },
    },
    '/api/products': {
      get: productListOperation('Daftar varian produk aktif'),
      post: productCreateOperation('Tambah varian produk baru (khusus OWNER)'),
    },
    '/api/products/variants': {
      get: productListOperation('Alias daftar varian produk aktif'),
      post: productCreateOperation('Alias tambah varian produk baru (khusus OWNER)'),
    },
    '/api/products/{id}': {
      get: productDetailOperation('Detail varian produk'),
      put: productUpdateOperation('Perbarui varian produk (khusus OWNER)'),
      delete: productDeleteOperation('Hapus atau arsipkan varian produk (khusus OWNER)'),
    },
    '/api/products/variants/{id}': {
      get: productDetailOperation('Alias detail varian produk'),
      put: productUpdateOperation('Alias perbarui varian produk (khusus OWNER)'),
      delete: productDeleteOperation('Alias hapus atau arsipkan varian produk (khusus OWNER)'),
    },
    '/api/products/{id}/restock': {
      patch: productRestockOperation('Restock atomik varian produk (khusus OWNER)'),
    },
    '/api/products/variants/{id}/restock': {
      patch: productRestockOperation('Alias restock atomik varian produk (khusus OWNER)'),
    },
    '/api/products/{id}/image': {
      post: imageUploadOperation('Unggah gambar produk ke Supabase Storage (khusus OWNER)'),
      delete: imageDeleteOperation('Hapus gambar produk dari katalog & Storage (khusus OWNER)'),
    },
    '/api/products/variants/{id}/image': {
      post: imageUploadOperation('Alias unggah gambar produk ke Supabase Storage (khusus OWNER)'),
      delete: imageDeleteOperation('Alias hapus gambar produk dari katalog & Storage (khusus OWNER)'),
    },
    '/api/transactions': {
      get: {
        tags: ['Transactions'],
        summary: 'Riwayat transaksi beserta detail item',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Cari nomor invoice atau nama pelanggan.' },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Alias dari q.' },
          { name: 'start_date', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'end_date', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'cashier_id', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'payment_method', in: 'query', schema: { type: 'string', enum: ['TUNAI', 'QRIS', 'DEBIT'] } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['PAID', 'VOID', 'ALL'] }, description: 'Filter status transaksi.' },
          { name: 'include_void', in: 'query', schema: { type: 'string', enum: ['true', 'false'] }, description: 'Jika true, sertakan transaksi berstatus VOID.' },
          ...paginationParams,
        ],
        responses: {
          200: { description: 'Daftar transaksi.' },
          401: errorResponse('Token tidak valid.'),
        },
      },
      post: {
        tags: ['Transactions'],
        summary: 'Buat transaksi kasir baru secara atomik',
        description: 'Harga satuan, subtotal, total, kembalian, identitas kasir, dan nomor invoice (WIB) seluruhnya dihitung ulang di server. Mendukung header opsional `Idempotency-Key` (1-128 karakter).',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', minLength: 1, maxLength: 128 }, description: 'Kunci idempoten opsional untuk mencegah transaksi ganda saat retry.' },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['payment_method', 'items'],
                properties: {
                  customer_name: { type: 'string', example: 'Pelanggan Umum' },
                  payment_method: { type: 'string', enum: ['TUNAI', 'QRIS', 'DEBIT'], example: 'QRIS' },
                  amount_paid: { type: 'number', example: 100000 },
                  note: { type: 'string', nullable: true },
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['variant_id', 'quantity'],
                      properties: {
                        variant_id: { type: 'integer', example: 1 },
                        quantity: { type: 'integer', minimum: 1, example: 2 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Transaksi berhasil diproses.' },
          400: errorResponse('Keranjang kosong, qty invalid, metode bayar invalid, atau TUNAI kurang bayar.'),
          404: errorResponse('Produk tidak ditemukan atau diarsipkan.'),
          409: errorResponse('Stok tidak mencukupi atau konflik nomor invoice.'),
        },
      },
    },
    '/api/transactions/export': {
      get: {
        tags: ['Transactions'],
        summary: 'Ekspor ringkasan & daftar transaksi laporan penjualan (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'period', in: 'query', schema: { type: 'string', enum: ['ALL', 'TODAY', '7D', '30D'], default: 'ALL' } },
          { name: 'start_date', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'end_date', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'include_void', in: 'query', schema: { type: 'string', enum: ['true', 'false'] }, description: 'Jika true, ikutkan baris VOID di daftar (tetap dikecualikan dari summary).' },
        ],
        responses: {
          200: { description: 'Data ekspor laporan penjualan (envelope success/message/data).' },
          400: envelopeErrorResponse('Format start_date atau end_date tidak valid.'),
          403: errorResponse('Khusus OWNER.'),
        },
      },
    },
    '/api/transactions/{id}': {
      get: {
        tags: ['Transactions'],
        summary: 'Detail transaksi beserta daftar item',
        description: 'OWNER dapat melihat semua transaksi; KASIR hanya dapat melihat transaksi miliknya sendiri.',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID transaksi')],
        responses: {
          200: { description: 'Detail transaksi.' },
          400: errorResponse('ID transaksi tidak valid.'),
          403: errorResponse('KASIR tidak boleh melihat transaksi kasir lain.'),
          404: errorResponse('Transaksi tidak ditemukan.'),
        },
      },
      put: {
        tags: ['Transactions'],
        summary: 'Perbarui nama pelanggan / catatan transaksi',
        description: 'KASIR hanya dapat mengubah transaksi miliknya sendiri. Transaksi VOID ditolak 409.',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID transaksi')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  customer_name: { type: 'string' },
                  note: { type: 'string', nullable: true },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Catatan transaksi berhasil diperbarui ({ message, data }).' },
          400: errorResponse('ID transaksi atau input tidak valid.'),
          403: errorResponse('KASIR tidak boleh mengubah transaksi kasir lain.'),
          404: errorResponse('Transaksi tidak ditemukan.'),
          409: errorResponse('Transaksi sudah berstatus VOID.'),
        },
      },
      delete: {
        tags: ['Transactions'],
        summary: 'Batalkan transaksi (soft-void) & kembalikan stok secara atomik (khusus OWNER)',
        security: [{ bearerAuth: [] }],
        parameters: [idParam('ID transaksi')],
        responses: {
          200: { description: 'Transaksi di-VOID dan stok dikembalikan.' },
          400: errorResponse('ID transaksi tidak valid.'),
          403: errorResponse('Khusus OWNER.'),
          404: errorResponse('Transaksi tidak ditemukan.'),
          409: errorResponse('Transaksi sudah dibatalkan sebelumnya.'),
        },
      },
    },
    '/api/ai-insights': {
      get: aiListOperation('Daftar riwayat insight AI (khusus OWNER)'),
    },
    '/api/ai-insights/generate': {
      post: aiGenerateOperation('Generate analisis bisnis AI baru (khusus OWNER)'),
    },
    '/api/ai-insights/{id}': {
      get: aiDetailOperation('Detail insight AI (khusus OWNER)'),
      put: aiUpdateOperation('Perbarui judul & catatan owner insight AI (khusus OWNER)'),
      delete: aiDeleteOperation('Hapus log insight AI (khusus OWNER)'),
    },
    '/api/ai': {
      get: aiListOperation('Alias daftar riwayat insight AI (khusus OWNER)'),
    },
    '/api/ai/generate': {
      post: aiGenerateOperation('Alias generate analisis bisnis AI baru (khusus OWNER)'),
    },
    '/api/ai/{id}': {
      get: aiDetailOperation('Alias detail insight AI (khusus OWNER)'),
      put: aiUpdateOperation('Alias perbarui judul & catatan owner insight AI (khusus OWNER)'),
      delete: aiDeleteOperation('Alias hapus log insight AI (khusus OWNER)'),
    },
    '/api/chat/message': {
      post: {
        tags: ['AI Chatbot'],
        summary: 'Kirim pesan ke WearIQ Assistant (2 arah, read-only, OWNER & KASIR)',
        description: 'Chatbot kontekstual 3 tahap (intent JSON → RBAC allowlist di server → sintesis fakta dari <DATA_TOKO>). Tidak menyimpan ke tabel database baru dan tidak menulis ke ai_insight_logs. Juga tersedia pada prefix /api/v1/chat/message.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['message'],
                properties: {
                  message: { type: 'string', minLength: 1, maxLength: 800, example: 'Bandingkan omzet 7 hari terakhir dengan minggu sebelumnya' },
                  history: {
                    type: 'array',
                    maxItems: 12,
                    items: {
                      type: 'object',
                      required: ['role', 'content'],
                      properties: {
                        role: { type: 'string', enum: ['user', 'assistant'] },
                        content: { type: 'string', maxLength: 1200 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Balasan chatbot berhasil dibuat.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    message: { type: 'string', example: 'OK' },
                    data: {
                      type: 'object',
                      properties: {
                        reply: { type: 'string' },
                        intent: { type: 'string' },
                        restricted: { type: 'boolean' },
                        period: {
                          nullable: true,
                          type: 'object',
                          properties: {
                            start_date: { type: 'string' },
                            end_date: { type: 'string' },
                          },
                        },
                        quick_replies: { type: 'array', items: { type: 'string' } },
                        data_freshness_wib: { type: 'string' },
                        provider_used: { type: 'string' },
                        model_used: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
          400: envelopeErrorResponse('Pesan kosong, melebihi 800 karakter, atau history tidak valid (mis. role: system).'),
          401: errorResponse('Token autentikasi tidak valid atau tidak ditemukan.'),
          403: envelopeErrorResponse('Role tidak diizinkan atau akun dinonaktifkan.'),
          429: envelopeErrorResponse('Melewati batas rate limit chatbot (CHAT_RATE_LIMIT_MAX).'),
          502: envelopeErrorResponse('Layanan asisten AI sedang tidak tersedia.'),
        },
      },
    },
  },
};

module.exports = openApiSpec;
