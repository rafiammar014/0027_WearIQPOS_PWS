const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Op, Sequelize } = require('sequelize');

process.env.JWT_ACCESS_SECRET = 'test_access_secret_api';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_api';
process.env.JWT_ACCESS_EXPIRES = '15m';
process.env.JWT_REFRESH_EXPIRES = '7d';
process.env.CORS_ORIGINS = 'http://localhost:3000,https://allowed.weariq.test';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.AI_RATE_LIMIT_MAX = '1000';

const ROOT = path.resolve(__dirname, '..');
const dbPath = require.resolve(path.join(ROOT, 'config/db'));
const modelsPath = require.resolve(path.join(ROOT, 'models'));
const geminiPath = require.resolve(path.join(ROOT, 'config/gemini'));

// Keep real AiProviderError & summarizeVendorError while mocking generateStoreInsight
const realGemini = require(geminiPath);

const state = {
  dbQuery: async () => [[{ '?column?': 1 }]],
  txMeta: { committed: 0, rolledBack: 0 },
  userFindByPk: async () => null,
  userFindOne: async () => null,
  userFindAll: async () => [],
  userCreate: async (d) => ({ id: 10, ...d, created_at: new Date(), update: async function (p) { Object.assign(this, p); } }),
  userUpdate: async () => [1],
  userDestroy: async () => 1,
  sessionCreate: async (d) => ({ id: 1, ...d }),
  sessionUpdate: async () => [1],
  sessionDestroy: async () => 1,
  idemFindOne: async () => null,
  idemCreate: async (d) => d,
  catFindAll: async () => [],
  catFindByPk: async () => null,
  catCreate: async (d) => ({ id: 1, ...d }),
  catDestroy: async () => 1,
  prodFindAll: async () => [],
  prodFindOne: async () => null,
  prodFindByPk: async () => null,
  prodCreate: async (d) => ({ id: 1, ...d }),
  prodCount: async () => 0,
  prodUpdate: async () => [1],
  prodDestroy: async () => 1,
  prodIncrement: async () => [1],
  txFindAll: async () => [],
  txFindByPk: async () => null,
  txCreate: async (d) => ({ id: 50, ...d, created_at: new Date('2026-12-24T10:00:00Z') }),
  txItemCount: async () => 0,
  txItemCreate: async (d) => d,
  txItemFindAll: async () => [],
  aiFindAll: async () => [],
  aiFindByPk: async () => null,
  aiCreate: async (d) => ({ id: 7, ...d, created_at: new Date('2026-12-24T10:00:00Z') }),
  aiDestroy: async () => 1,
  generateStoreInsight: async () => ({
    text: 'Analisis berhasil',
    providerUsed: 'GEMINI_1',
    modelUsed: 'gemini-3.5-flash',
  }),
};

const mockSequelize = {
  query: (...args) => state.dbQuery(...args),
  transaction: async () => ({
    LOCK: { UPDATE: 'UPDATE' },
    finished: false,
    commit: async function () { this.finished = true; state.txMeta.committed += 1; },
    rollback: async function () { this.finished = true; state.txMeta.rolledBack += 1; },
  }),
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    sequelize: mockSequelize,
    Sequelize,
    connectDB: async () => mockSequelize,
  },
};

require.cache[modelsPath] = {
  id: modelsPath,
  filename: modelsPath,
  loaded: true,
  exports: {
    sequelize: mockSequelize,
    Sequelize,
    User: {
      findByPk: (...a) => state.userFindByPk(...a),
      findOne: (...a) => state.userFindOne(...a),
      findAll: (...a) => state.userFindAll(...a),
      findAndCountAll: async (o) => {
        const rows = await state.userFindAll(o);
        return { count: rows.length, rows };
      },
      create: (...a) => state.userCreate(...a),
      update: (...a) => state.userUpdate(...a),
      destroy: (...a) => state.userDestroy(...a),
    },
    UserSession: {
      create: (...a) => state.sessionCreate(...a),
      update: (...a) => state.sessionUpdate(...a),
      destroy: (...a) => state.sessionDestroy(...a),
    },
    IdempotencyKey: {
      findOne: (...a) => state.idemFindOne(...a),
      create: (...a) => state.idemCreate(...a),
    },
    Category: {
      findAll: (...a) => state.catFindAll(...a),
      findByPk: (...a) => state.catFindByPk(...a),
      count: async () => (await state.catFindAll()).length,
      create: (...a) => state.catCreate(...a),
      destroy: (...a) => state.catDestroy(...a),
    },
    ProductVariant: {
      findAll: (...a) => state.prodFindAll(...a),
      findAndCountAll: async (o) => {
        const rows = await state.prodFindAll(o);
        return { count: rows.length, rows };
      },
      findOne: (...a) => state.prodFindOne(...a),
      findByPk: (...a) => state.prodFindByPk(...a),
      create: (...a) => state.prodCreate(...a),
      count: (...a) => state.prodCount(...a),
      update: (...a) => state.prodUpdate(...a),
      destroy: (...a) => state.prodDestroy(...a),
      increment: (...a) => state.prodIncrement(...a),
    },
    Transaction: {
      findAll: (...a) => state.txFindAll(...a),
      count: async () => 0,
      findByPk: (...a) => state.txFindByPk(...a),
      create: (...a) => state.txCreate(...a),
    },
    TransactionItem: {
      count: (...a) => state.txItemCount(...a),
      create: (...a) => state.txItemCreate(...a),
      findAll: (...a) => state.txItemFindAll(...a),
    },
    AiInsightLog: {
      findAll: (...a) => state.aiFindAll(...a),
      findAndCountAll: async (o) => {
        const rows = await state.aiFindAll(o);
        return { count: rows.length, rows };
      },
      findByPk: (...a) => state.aiFindByPk(...a),
      create: (...a) => state.aiCreate(...a),
      destroy: (...a) => state.aiDestroy(...a),
    },
  },
};

require.cache[geminiPath] = {
  id: geminiPath,
  filename: geminiPath,
  loaded: true,
  exports: {
    TYPES: realGemini.TYPES,
    PROVIDERS: realGemini.PROVIDERS,
    AiProviderError: realGemini.AiProviderError,
    summarizeVendorError: realGemini.summarizeVendorError,
    generateStoreInsight: (...a) => state.generateStoreInsight(...a),
  },
};

const app = require(path.join(ROOT, 'index'));
const { verifyToken } = require(path.join(ROOT, 'middleware/authMiddleware'));

const makeToken = (id, role = 'OWNER') =>
  jwt.sign({ id: String(id), role }, process.env.JWT_ACCESS_SECRET, { expiresIn: '10m' });

const OWNER_TOKEN = makeToken(1, 'OWNER');
const KASIR_TOKEN = makeToken(2, 'KASIR');

let server;
let port;

function req(method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const finalHeaders = { ...headers };
    let payload = body;
    if (body !== undefined && typeof body === 'object' && !Buffer.isBuffer(body)) {
      payload = JSON.stringify(body);
      if (!finalHeaders['Content-Type']) finalHeaders['Content-Type'] = 'application/json';
    }
    const r = http.request(
      { hostname: '127.0.0.1', port, path: urlPath, method, headers: finalHeaders },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(raw); } catch (_) {}
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    r.on('error', reject);
    if (payload !== undefined) r.write(payload);
    r.end();
  });
}

function makeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(c) { this.statusCode = c; return this; },
    json(d) { this.body = d; return this; },
  };
}

const OWNER_USER = { id: 1, nama_lengkap: 'Budi Owner', username: 'owner_budi', email: 'owner@weariq.com', role: 'OWNER', is_active: true };
const KASIR_USER = { id: 2, nama_lengkap: 'Siti Kasir', username: 'kasir_siti', email: 'kasir@weariq.com', role: 'KASIR', is_active: true };

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

beforeEach(() => {
  state.txMeta = { committed: 0, rolledBack: 0 };
  state.dbQuery = async () => [[{ '?column?': 1 }]];
  state.userFindByPk = async (id) => {
    if (Number(id) === 1) return { ...OWNER_USER };
    if (Number(id) === 2) return { ...KASIR_USER };
    return null;
  };
  state.userFindOne = async () => null;
  state.userFindAll = async () => [];
  state.userCreate = async (d) => ({ id: 10, ...d, created_at: new Date(), update: async function (p) { Object.assign(this, p); } });
  state.userUpdate = async () => [1];
  state.userDestroy = async () => 1;
  state.sessionCreate = async (d) => ({ id: 1, ...d });
  state.sessionUpdate = async () => [1];
  state.sessionDestroy = async () => 1;
  state.idemFindOne = async () => null;
  state.idemCreate = async (d) => d;
  state.catFindAll = async () => [];
  state.catFindByPk = async () => null;
  state.catCreate = async (d) => ({ id: 1, ...d });
  state.catDestroy = async () => 1;
  state.prodFindAll = async () => [];
  state.prodFindOne = async () => null;
  state.prodFindByPk = async () => null;
  state.prodCreate = async (d) => ({ id: 1, ...d });
  state.prodCount = async () => 0;
  state.prodUpdate = async () => [1];
  state.prodDestroy = async () => 1;
  state.prodIncrement = async () => [1];
  state.txFindAll = async () => [];
  state.txFindByPk = async () => null;
  state.txCreate = async (d) => ({ id: 50, ...d, created_at: new Date('2026-12-24T10:00:00Z') });
  state.txItemCount = async () => 0;
  state.txItemCreate = async (d) => d;
  state.txItemFindAll = async () => [];
  state.aiFindAll = async () => [];
  state.aiFindByPk = async () => null;
  state.aiCreate = async (d) => ({ id: 7, ...d, created_at: new Date('2026-12-24T10:00:00Z') });
  state.aiDestroy = async () => 1;
  state.generateStoreInsight = async () => ({
    text: 'Analisis berhasil',
    providerUsed: 'GEMINI_1',
    modelUsed: 'gemini-3.5-flash',
  });
});

describe('Health, CORS & Error Handler', () => {
  test('GET / mengembalikan status online', async () => {
    const r = await req('GET', '/');
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'online');
  });

  test('GET /health mengembalikan 200 saat DB sehat dan 503 saat gagal tanpa bocor detail', async () => {
    const ok = await req('GET', '/health');
    assert.equal(ok.status, 200);
    assert.deepEqual(
      { status: ok.json.status, database: ok.json.database },
      { status: 'ok', database: 'ok' }
    );

    state.dbQuery = async () => {
      const err = new Error('SENSITIVE_DB_PASSWORD');
      err.code = 'ECONNREFUSED';
      throw err;
    };
    const fail = await req('GET', '/health');
    assert.equal(fail.status, 503);
    assert.equal(fail.json.status, 'error');
    assert.equal(fail.json.database, 'error');
    assert.equal(fail.raw.includes('SENSITIVE_DB_PASSWORD'), false);
  });

  test('CORS allowlist mengizinkan tanpa Origin & allowlist, menolak origin asing 403', async () => {
    const noOrigin = await req('GET', '/');
    assert.equal(noOrigin.status, 200);

    const allowed = await req('GET', '/', { headers: { Origin: 'http://localhost:3000' } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:3000');

    const blocked = await req('GET', '/', { headers: { Origin: 'https://evil.example' } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.message, 'Origin tidak diizinkan oleh kebijakan CORS.');
  });

  test('JSON malformed mengembalikan 400 tanpa membocorkan stack', async () => {
    const r = await req('POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(r.status, 400);
    assert.equal(r.json.message, 'Format JSON pada request body tidak valid.');
  });

  test('Global error handler 500 tidak membocorkan error.message', async () => {
    state.catFindAll = async () => { throw new Error('INTERNAL_SQL_SECRET'); };
    const r = await req('GET', '/api/categories', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(r.status, 500);
    assert.equal('error' in r.json, false);
    assert.equal(r.raw.includes('INTERNAL_SQL_SECRET'), false);
  });
});

describe('Auth, JWT & RBAC', () => {
  test('SEC-01 register memaksa role KASIR walau body mengirim OWNER', async () => {
    let createdRole = null;
    state.userCreate = async (d) => {
      createdRole = d.role;
      return { id: 9, ...d, update: async () => {} };
    };
    const r = await req('POST', '/api/auth/register', {
      body: {
        nama_lengkap: 'Calon Kasir',
        username: 'calon_kasir',
        email: 'calon@weariq.test',
        password: 'password123',
        role: 'OWNER',
      },
    });
    assert.equal(r.status, 201);
    assert.equal(createdRole, 'KASIR');
    assert.equal(r.json.user.role, 'KASIR');
  });

  test('SEC-03 missing JWT secret mengembalikan 500 tanpa fallback', async () => {
    const savedAccess = process.env.JWT_ACCESS_SECRET;
    const savedRefresh = process.env.JWT_REFRESH_SECRET;
    try {
      delete process.env.JWT_ACCESS_SECRET;
      delete process.env.JWT_REFRESH_SECRET;
      const r = await req('POST', '/api/auth/login', {
        body: { email: 'owner@weariq.com', password: 'owner123' },
      });
      assert.equal(r.status, 500);
      assert.equal(r.raw.includes('JWT_ACCESS_SECRET'), false);
    } finally {
      process.env.JWT_ACCESS_SECRET = savedAccess;
      process.env.JWT_REFRESH_SECRET = savedRefresh;
    }
  });

  test('SEC-04 login menolak plain-text password terhadap hash bcrypt', async () => {
    const realHash = await bcrypt.hash('owner123', 10);
    state.userFindOne = async () => ({ ...OWNER_USER, password_hash: realHash, update: async () => {} });
    const r = await req('POST', '/api/auth/login', {
      body: { email: 'owner@weariq.com', password: 'wrong-password' },
    });
    assert.equal(r.status, 401);

    // Pastikan jika DB berisi plain-text (bukan hash), bcrypt.compare tetap menolak
    state.userFindOne = async () => ({ ...OWNER_USER, password_hash: 'owner123', update: async () => {} });
    const rPlain = await req('POST', '/api/auth/login', {
      body: { email: 'owner@weariq.com', password: 'owner123' },
    });
    assert.equal(rPlain.status, 401);
  });

  test('SEC-05 verifyToken menolak akun nonaktif (403) dan error DB (500)', async () => {
    state.userFindByPk = async () => ({ ...KASIR_USER, is_active: false });
    const resInactive = makeRes();
    await verifyToken({ headers: { authorization: `Bearer ${KASIR_TOKEN}` } }, resInactive, () => {});
    assert.equal(resInactive.statusCode, 403);

    state.userFindByPk = async () => { throw new Error('DB_DOWN'); };
    const resDbErr = makeRes();
    await verifyToken({ headers: { authorization: `Bearer ${KASIR_TOKEN}` } }, resDbErr, () => {});
    assert.equal(resDbErr.statusCode, 500);
    assert.equal(JSON.stringify(resDbErr.body).includes('DB_DOWN'), false);

    const resInvalidJwt = makeRes();
    await verifyToken({ headers: { authorization: 'Bearer invalid.jwt.token' } }, resInvalidJwt, () => {});
    assert.equal(resInvalidJwt.statusCode, 401);
  });

  test('VAL-01/VAL-04 menolak body kosong, non-string, dan password pendek (400)', async () => {
    assert.equal((await req('POST', '/api/auth/register', { body: {} })).status, 400);
    assert.equal(
      (await req('POST', '/api/auth/register', {
        body: { nama_lengkap: '   ', username: 'u1', email: 'a@b.com', password: 'password123' },
      })).status,
      400
    );
    assert.equal(
      (await req('POST', '/api/auth/register', {
        body: { nama_lengkap: 'A', username: 'u1', email: 'a@b.com', password: 123456 },
      })).status,
      400
    );
    assert.equal(
      (await req('POST', '/api/auth/register', {
        body: { nama_lengkap: 'A', username: 'u1', email: 'a@b.com', password: '123' },
      })).status,
      400
    );
  });

  test('RBAC menolak KASIR (403) pada seluruh route khusus OWNER termasuk alias', async () => {
    const ownerOnlyCalls = [
      ['GET', '/api/users'],
      ['POST', '/api/users'],
      ['POST', '/api/categories'],
      ['PUT', '/api/categories/1'],
      ['DELETE', '/api/categories/1'],
      ['POST', '/api/products'],
      ['POST', '/api/products/variants'],
      ['PUT', '/api/products/variants/1'],
      ['PATCH', '/api/products/variants/1/restock'],
      ['DELETE', '/api/products/variants/1'],
      ['GET', '/api/transactions/export'],
      ['DELETE', '/api/transactions/1'],
      ['GET', '/api/ai-insights'],
      ['GET', '/api/ai'],
      ['POST', '/api/ai/generate'],
    ];

    for (const [m, p] of ownerOnlyCalls) {
      const r = await req(m, p, { headers: { Authorization: `Bearer ${KASIR_TOKEN}` }, body: m === 'GET' || m === 'DELETE' ? undefined : {} });
      assert.equal(r.status, 403, `Expected 403 for KASIR ${m} ${p}, got ${r.status}`);
    }
  });
});

describe('Users', () => {
  test('GET /api/users tidak menyertakan password_hash atau refresh_token', async () => {
    state.userFindAll = async () => [{ ...KASIR_USER, password_hash: 'HASH', refresh_token: 'RT', created_at: new Date() }];
    const r = await req('GET', '/api/users', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(r.status, 200);
    assert.equal('password_hash' in r.json.data[0], false);
    assert.equal('refresh_token' in r.json.data[0], false);
  });

  test('SEC-09 updateUser nonaktifkan user mengosongkan refresh_token & proteksi diri sendiri 400', async () => {
    const selfRes = await req('PUT', '/api/users/1', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { is_active: false },
    });
    assert.equal(selfRes.status, 400);

    let updated = null;
    state.userFindByPk = async (id) => {
      if (Number(id) === 1) return { ...OWNER_USER };
      if (Number(id) === 2) {
        return {
          ...KASIR_USER,
          password_hash: 'HASH',
          refresh_token: 'OLD_RT',
          update: async function (p) { updated = p; Object.assign(this, p); },
        };
      }
      return null;
    };
    const r = await req('PUT', '/api/users/2', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { is_active: false },
    });
    assert.equal(r.status, 200);
    assert.equal(updated.is_active, false);
    assert.equal(updated.refresh_token, null);
  });

  test('Duplicate user -> 409, PUT /api/users/abc -> 400, soft vs hard delete', async () => {
    assert.equal(
      (await req('PUT', '/api/users/abc', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` }, body: {} })).status,
      400
    );

    state.userCreate = async () => {
      const e = new Error('dup');
      e.name = 'SequelizeUniqueConstraintError';
      throw e;
    };
    const dupRes = await req('POST', '/api/users', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { nama_lengkap: 'A', username: 'dup_user', email: 'dup@weariq.test', role: 'KASIR', password: 'password123' },
    });
    assert.equal(dupRes.status, 409);

    let softUpdated = null;
    state.txItemCount = async () => 0;
    state.dbQuery = async () => [[{ '?column?': 1 }]];
    // Mock Transaction.count & AiInsightLog.count
    const models = require(modelsPath);
    models.Transaction.count = async () => 1;
    models.AiInsightLog.count = async () => 0;
    state.userUpdate = async (vals) => { softUpdated = vals; return [1]; };
    const softDel = await req('DELETE', '/api/users/2', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(softDel.status, 200);
    assert.deepEqual(softUpdated, { is_active: false, refresh_token: null });

    let hardDeleted = false;
    models.Transaction.count = async () => 0;
    state.userDestroy = async () => { hardDeleted = true; return 1; };
    const hardDel = await req('DELETE', '/api/users/2', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(hardDel.status, 200);
    assert.equal(hardDeleted, true);
  });
});

describe('Categories', () => {
  test('PRF-02 menggunakan required: false dan filter is_active: true', async () => {
    let capturedOpts = null;
    state.catFindAll = async (opts) => {
      capturedOpts = opts;
      return [{ id: 1, nama_kategori: 'Kaos', deskripsi: '', total_produk: '2' }];
    };
    const r = await req('GET', '/api/categories', { headers: { Authorization: `Bearer ${KASIR_TOKEN}` } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, [{ id: '1', name: 'Kaos', description: '', total_produk: 2 }]);
    assert.equal(capturedOpts.include[0].required, false);
    assert.deepEqual(capturedOpts.include[0].where, { is_active: true });
  });

  test('DAT-03 duplicate -> 409, DELETE terpakai -> 409, VAL-05 spasi kosong -> 400 & update parsial', async () => {
    assert.equal(
      (await req('POST', '/api/categories', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` }, body: { name: '   ' } })).status,
      400
    );

    state.catCreate = async () => {
      const e = new Error('dup');
      e.name = 'SequelizeUniqueConstraintError';
      throw e;
    };
    assert.equal(
      (await req('POST', '/api/categories', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` }, body: { name: 'Kaos' } })).status,
      409
    );

    let updated = null;
    state.catFindByPk = async () => ({
      id: 1,
      nama_kategori: 'Kaos',
      deskripsi: 'Lama',
      update: async function (p) { updated = p; Object.assign(this, p); },
    });
    const upd = await req('PUT', '/api/categories/1', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { description: 'Baru' },
    });
    assert.equal(upd.status, 200);
    assert.deepEqual(updated, { deskripsi: 'Baru' });

    state.prodCount = async () => 1;
    assert.equal(
      (await req('DELETE', '/api/categories/1', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } })).status,
      409
    );
  });
});

describe('Products', () => {
  test('RBAC menyembunyikan cost_price untuk KASIR & menampilkan untuk OWNER', async () => {
    state.prodFindAll = async () => [
      { id: 1, category_id: 1, kode_sku: 'TSH-1', nama_produk: 'Kaos', ukuran: 'L', warna: 'Hitam', harga_modal: '40000.00', harga_jual: '80000.00', stok: 5, batas_stok_min: 3, local_image_uri: null },
    ];
    const rKasir = await req('GET', '/api/products', { headers: { Authorization: `Bearer ${KASIR_TOKEN}` } });
    assert.equal(rKasir.status, 200);
    assert.equal('cost_price' in rKasir.json[0], false);
    assert.equal('is_active' in rKasir.json[0], false);
    assert.equal(typeof rKasir.json[0].price, 'number');

    const rOwner = await req('GET', '/api/products', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(rOwner.status, 200);
    assert.equal(rOwner.json[0].cost_price, 40000);
  });

  test('DAT-04/VAL-03 validasi negatif, ukuran invalid, duplicate SKU 409, PUT abc 400', async () => {
    assert.equal(
      (await req('PUT', '/api/products/abc', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` }, body: {} })).status,
      400
    );
    assert.equal(
      (await req('POST', '/api/products', {
        headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
        body: { category_id: 1, sku: 'A', name: 'B', size: 'XXXL', color: 'Red', price: 1000 },
      })).status,
      400
    );
    assert.equal(
      (await req('POST', '/api/products', {
        headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
        body: { category_id: 1, sku: 'A', name: 'B', size: 'L', color: 'Red', price: -10 },
      })).status,
      400
    );
    assert.equal(
      (await req('PATCH', '/api/products/1/restock', {
        headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
        body: { qty: 0 },
      })).status,
      400
    );

    state.prodCreate = async () => {
      const e = new Error('dup');
      e.name = 'SequelizeUniqueConstraintError';
      throw e;
    };
    assert.equal(
      (await req('POST', '/api/products', {
        headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
        body: { category_id: 1, sku: 'A', name: 'B', size: 'L', color: 'Red', price: 1000 },
      })).status,
      409
    );
  });

  test('Restock atomik menggunakan t.LOCK.UPDATE dan soft vs hard delete', async () => {
    let lockUsed = null;
    state.prodFindOne = async (opts) => {
      lockUsed = opts.lock;
      return {
        id: 1,
        category_id: 1,
        kode_sku: 'TSH-1',
        nama_produk: 'Kaos',
        ukuran: 'L',
        warna: 'Hitam',
        harga_modal: '40000.00',
        harga_jual: '80000.00',
        stok: 5,
        batas_stok_min: 3,
        local_image_uri: null,
        increment: async function (_f, o) { this.stok += o.by; },
        reload: async () => {},
      };
    };
    const r = await req('PATCH', '/api/products/1/restock', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { qty: 4 },
    });
    assert.equal(r.status, 200);
    assert.equal(lockUsed, 'UPDATE');
    assert.equal(r.json.stock, 9);

    state.prodFindByPk = async () => ({ id: 1, is_active: true });

    let soft = false;
    state.txItemCount = async () => 2;
    state.prodUpdate = async () => { soft = true; return [1]; };
    assert.equal((await req('DELETE', '/api/products/1', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } })).status, 200);
    assert.equal(soft, true);

    let hard = false;
    state.txItemCount = async () => 0;
    state.prodDestroy = async () => { hard = true; return 1; };
    assert.equal((await req('DELETE', '/api/products/1', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } })).status, 200);
    assert.equal(hard, true);
  });
});

describe('Transactions & Dashboard', () => {
  test('SEC-02 & DAT-01 createTransaction merge duplikat, lock ASC, hitung server, advisory lock', async () => {
    const lockedIds = [];
    const seenSql = [];
    const variants = new Map([
      [1, { id: 1, nama_produk: 'Kaos', harga_jual: '50000.00', stok: 10, is_active: true, decrement: async () => {} }],
      [2, { id: 2, nama_produk: 'Jaket', harga_jual: '100000.00', stok: 5, is_active: true, decrement: async () => {} }],
    ]);
    state.prodFindByPk = async (id, opts) => {
      if (opts?.lock === 'UPDATE') lockedIds.push(id);
      return variants.get(id) || null;
    };
    state.dbQuery = async (sql) => {
      seenSql.push(sql);
      if (sql.includes('max_seq')) return [[{ max_seq: 2 }]];
      return [[]];
    };

    const r = await req('POST', '/api/transactions', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
      body: {
        cashier_id: '999',
        invoice_number: 'SPOOF',
        payment_method: 'QRIS',
        total_amount: 1,
        items: [
          { variant_id: 2, quantity: 1, unit_price: 1 },
          { variant_id: 1, quantity: 1, unit_price: 1 },
          { variant_id: 1, quantity: 1, unit_price: 1 },
        ],
      },
    });
    assert.equal(r.status, 201);
    assert.deepEqual(lockedIds, [1, 2]);
    assert.equal(r.json.cashier_id, '2');
    assert.equal(r.json.total_amount, 200000);
    assert.equal(r.json.amount_paid, 200000);
    assert.equal(r.json.change, 0);
    assert.ok(r.json.invoice_number.endsWith('-003'));
    assert.ok(seenSql.some((s) => s.includes('pg_advisory_xact_lock')));

    // TUNAI kurang bayar -> 400
    const underpay = await req('POST', '/api/transactions', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
      body: { payment_method: 'TUNAI', amount_paid: 1000, items: [{ variant_id: 1, quantity: 1 }] },
    });
    assert.equal(underpay.status, 400);

    // Qty pecahan -> 400
    const floatQty = await req('POST', '/api/transactions', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
      body: { payment_method: 'QRIS', items: [{ variant_id: 1, quantity: 1.5 }] },
    });
    assert.equal(floatQty.status, 400);
  });

  test('DAT-05 deleteTransaction soft-void mengunci baris transaksi sebelum baca item & restock', async () => {
    const order = [];
    let voidPayload = null;
    state.txFindByPk = async (id, opts) => {
      order.push(`lock:${opts.lock}`);
      return {
        id,
        status: 'PAID',
        update: async (p) => { voidPayload = p; order.push('void_update'); },
      };
    };
    state.txItemFindAll = async () => {
      order.push('read_items');
      return [{ variant_id: 1, qty: 2 }];
    };
    state.prodIncrement = async () => { order.push('increment'); return [1]; };

    const r = await req('DELETE', '/api/transactions/50', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(r.status, 200);
    assert.deepEqual(order, ['lock:UPDATE', 'read_items', 'increment', 'void_update']);
    assert.equal(voidPayload.status, 'VOID');
    assert.equal(voidPayload.voided_by, 1);
    assert.ok(voidPayload.voided_at instanceof Date);

    // Double-void ditolak 409
    state.txFindByPk = async (id) => ({ id, status: 'VOID' });
    const rDup = await req('DELETE', '/api/transactions/50', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(rDup.status, 409);
  });

  test('PUT /api/transactions/:id tetap { message, data }, cek kepemilikan KASIR 403, VOID 409 & PUT /abc -> 400', async () => {
    assert.equal(
      (await req('PUT', '/api/transactions/abc', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` }, body: {} })).status,
      400
    );
    state.txFindByPk = async () => ({
      id: 50,
      user_id: 2,
      status: 'PAID',
      kode_invoice: 'INV-50',
      nama_pelanggan: 'Lama',
      catatan: null,
      update: async function (p) { Object.assign(this, p); },
    });
    const r = await req('PUT', '/api/transactions/50', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
      body: { note: 'Diproses' },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.message, 'Catatan transaksi berhasil diperbarui.');
    assert.equal(r.json.data.note, 'Diproses');

    // KASIR lain tidak boleh ubah transaksi milik user_id 99
    state.txFindByPk = async () => ({ id: 51, user_id: 99, status: 'PAID' });
    const rForbidden = await req('PUT', '/api/transactions/51', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
      body: { note: 'Ubah ilegal' },
    });
    assert.equal(rForbidden.status, 403);

    // Transaksi VOID tidak boleh diubah
    state.txFindByPk = async () => ({ id: 52, user_id: 2, status: 'VOID' });
    const rVoid = await req('PUT', '/api/transactions/52', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { note: 'Ubah void' },
    });
    assert.equal(rVoid.status, 409);
  });

  test('PRF-01 getTransactions tanpa N+1 & TZ-01/TZ-02 rentang WIB UTC di dashboard & export', async () => {
    let findAllCalls = 0;
    let exportOpts = null;
    state.txFindAll = async (opts) => {
      findAllCalls += 1;
      exportOpts = opts;
      return [
        {
          id: 1, kode_invoice: 'INV-1', status: 'PAID', user_id: 2, user: { nama_lengkap: 'Siti Kasir' },
          nama_pelanggan: 'Umum', total_item: 1, total_harga: '50000.00', metode_pembayaran: 'QRIS',
          uang_bayar: '50000.00', kembalian: '0.00', catatan: null, created_at: new Date(),
          items: [{ variant_id: 1, qty: 1, harga_satuan: '50000.00', subtotal: '50000.00', variant: { nama_produk: 'Kaos' } }],
        },
      ];
    };
    const rTx = await req('GET', '/api/transactions', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(rTx.status, 200);
    assert.equal(findAllCalls, 1);
    assert.equal(rTx.json[0].status, 'PAID');

    const rExp = await req('GET', '/api/transactions/export?period=7D', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(rExp.status, 200);
    assert.ok(exportOpts.where.created_at[Op.gte] instanceof Date);
    assert.ok(exportOpts.where.created_at[Op.lt] instanceof Date);

    const dashCalls = [];
    state.dbQuery = async (sql, opts) => {
      dashCalls.push({ sql, opts });
      if (sql.includes('today_revenue')) {
        return [[{ today_revenue: '50000', today_tx_count: 1, yesterday_revenue: '0' }]];
      }
      return [[{ total_variants: 5, critical_stock_count: 2 }]];
    };
    const rDash = await req('GET', '/api/dashboard/summary', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(rDash.status, 200);
    assert.equal(rDash.json.total_variants, 5);
    assert.equal(rDash.json.critical_stock_count, 2);
    assert.ok(dashCalls[0].opts.replacements.todayStart.endsWith('17:00:00.000Z'));
  });
});

describe('AI Insights', () => {
  test('AI-01 AiProviderError -> 502 & error internal -> 500 tanpa simpan log', async () => {
    let createdCount = 0;
    state.aiCreate = async (d) => { createdCount += 1; return { id: 7, ...d, created_at: new Date() }; };
    state.generateStoreInsight = async () => {
      throw new realGemini.AiProviderError('Semua provider gagal', 502);
    };
    const r502 = await req('POST', '/api/ai-insights/generate', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { type: 'RESTOCK_PREDICTION' },
    });
    assert.equal(r502.status, 502);
    assert.equal(createdCount, 0);

    state.generateStoreInsight = async () => { throw new Error('internal bug'); };
    const r500 = await req('POST', '/api/ai-insights/generate', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { type: 'RESTOCK_PREDICTION' },
    });
    assert.equal(r500.status, 500);
    assert.equal(createdCount, 0);
  });

  test('LOG-01 summarizeVendorError memotong output & format camelCase + GET /abc -> 400', async () => {
    const truncated = realGemini.summarizeVendorError(JSON.stringify({ error: { message: 'z'.repeat(300) } }));
    assert.equal(truncated.length, 160);

    state.aiFindAll = async () => [
      { id: 1, user_id: 1, tipe_insight: 'REVENUE_SUMMARY', judul_insight: 'Ringkasan', konteks_data_json: {}, hasil_analisis_ai: 'Ok', catatan_owner: null, created_at: new Date() },
    ];
    const r = await req('GET', '/api/ai-insights', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
    assert.equal(r.status, 200);
    assert.equal(r.json.data[0].tipeInsight, 'REVENUE_SUMMARY');
    assert.equal(r.json.data[0].hasilAnalisisAi, 'Ok');

    assert.equal(
      (await req('GET', '/api/ai-insights/abc', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } })).status,
      400
    );
  });
});

describe('Endpoint Baru & Pagination (Sinkronisasi PAM Terbaru)', () => {
  test('GET /api/auth/me & PUT /api/auth/password mencabut sesi lain', async () => {
    const me = await req('GET', '/api/auth/me', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(me.status, 200);
    assert.equal(me.json.data.role, 'OWNER');

    const oldHash = await bcrypt.hash('oldpass123', 10);
    let sessionDestroyed = false;
    state.userFindByPk = async () => ({ ...OWNER_USER, password_hash: oldHash });
    state.sessionDestroy = async () => { sessionDestroyed = true; return 2; };

    const wrong = await req('PUT', '/api/auth/password', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { current_password: 'salah', new_password: 'newpassword123' },
    });
    assert.equal(wrong.status, 400);

    const ok = await req('PUT', '/api/auth/password', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
      body: { current_password: 'oldpass123', new_password: 'newpassword123' },
    });
    assert.equal(ok.status, 200);
    assert.equal(sessionDestroyed, true);
  });

  test('GET /api/products/:id sembunyikan arsip dari KASIR & tampilkan untuk OWNER', async () => {
    state.prodFindByPk = async () => ({
      id: 9,
      category_id: 1,
      kode_sku: 'ARC-1',
      nama_produk: 'Arsip',
      ukuran: 'L',
      warna: 'Hitam',
      harga_modal: '40000.00',
      harga_jual: '80000.00',
      stok: 0,
      batas_stok_min: 5,
      local_image_uri: null,
      is_active: false,
    });
    const rKasir = await req('GET', '/api/products/9', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
    });
    assert.equal(rKasir.status, 404);

    const rOwner = await req('GET', '/api/products/9', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(rOwner.status, 200);
    assert.equal(rOwner.json.is_active, false);
    assert.equal(rOwner.json.cost_price, 40000);
  });

  test('GET /api/transactions/:id mengembalikan detail transaksi & 400 untuk ID invalid', async () => {
    assert.equal(
      (await req('GET', '/api/transactions/abc', { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } })).status,
      400
    );
    state.txFindByPk = async () => ({
      id: 50,
      kode_invoice: 'INV-50',
      status: 'PAID',
      user_id: 2,
      user: { nama_lengkap: 'Siti Kasir' },
      nama_pelanggan: 'Umum',
      total_harga: '50000.00',
      metode_pembayaran: 'QRIS',
      uang_bayar: '50000.00',
      kembalian: '0.00',
      catatan: null,
      created_at: new Date(),
      items: [{ variant_id: 1, nama_produk: 'Snapshot Kaos', qty: 1, harga_satuan: '50000.00', subtotal: '50000.00' }],
    });
    const r = await req('GET', '/api/transactions/50', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.items[0].product_name, 'Snapshot Kaos');
  });

  test('Pagination ?page=&limit= menyertakan header X-Total-Count, X-Page, X-Limit', async () => {
    state.prodFindAll = async () => [
      { id: 1, category_id: 1, kode_sku: 'TSH-1', nama_produk: 'Kaos', ukuran: 'L', warna: 'Hitam', harga_modal: '40000.00', harga_jual: '80000.00', stok: 5, batas_stok_min: 3, local_image_uri: null, is_active: true },
    ];
    const r = await req('GET', '/api/products?page=1&limit=10', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-total-count'], '1');
    assert.equal(r.headers['x-page'], '1');
    assert.equal(r.headers['x-limit'], '10');

    const bad = await req('GET', '/api/products?page=0', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(bad.status, 400);
  });

  test('Prefix /api/v1, GET /users/:id, GET /categories/:id, dan Idempotency-Key', async () => {
    const v1Me = await req('GET', '/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(v1Me.status, 200);

    const uDetail = await req('GET', '/api/v1/users/2', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(uDetail.status, 200);
    assert.equal(uDetail.json.data.role, 'KASIR');

    state.catFindByPk = async () => ({ id: 1, nama_kategori: 'Kaos', deskripsi: '' });
    state.prodCount = async () => 2;
    const cDetail = await req('GET', '/api/v1/categories/1', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
    });
    assert.equal(cDetail.status, 200);
    assert.equal(cDetail.json.total_produk, 2);

    // Idempotency replay & conflict 409
    let savedIdem = null;
    state.prodFindByPk = async () => ({ id: 1, nama_produk: 'Kaos', harga_jual: '50000.00', stok: 10, is_active: true, decrement: async () => {} });
    state.dbQuery = async (sql) => (sql.includes('max_seq') ? [[{ max_seq: 0 }]] : [[]]);
    state.idemFindOne = async () => savedIdem;
    state.idemCreate = async (d) => { savedIdem = d; return d; };

    const first = await req('POST', '/api/v1/transactions', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}`, 'Idempotency-Key': 'idem-key-123' },
      body: { payment_method: 'QRIS', items: [{ variant_id: 1, quantity: 1 }] },
    });
    assert.equal(first.status, 201);

    const replay = await req('POST', '/api/v1/transactions', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}`, 'Idempotency-Key': 'idem-key-123' },
      body: { payment_method: 'QRIS', items: [{ variant_id: 1, quantity: 1 }] },
    });
    assert.equal(replay.status, 201);
    assert.equal(replay.json.invoice_number, first.json.invoice_number);

    const conflict = await req('POST', '/api/v1/transactions', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}`, 'Idempotency-Key': 'idem-key-123' },
      body: { payment_method: 'QRIS', items: [{ variant_id: 1, quantity: 2 }] },
    });
    assert.equal(conflict.status, 409);

    // GET /transactions/:id cek kepemilikan KASIR -> 403
    state.txFindByPk = async () => ({ id: 77, user_id: 99, status: 'PAID' });
    const forbiddenTx = await req('GET', '/api/transactions/77', {
      headers: { Authorization: `Bearer ${KASIR_TOKEN}` },
    });
    assert.equal(forbiddenTx.status, 403);

    // Body JSON > 1mb -> 413
    const huge = JSON.stringify({ data: 'x'.repeat(1024 * 1024 + 100) });
    const tooLarge = await req('POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: huge,
    });
    assert.equal(tooLarge.status, 413);
  });
});
