const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { Sequelize } = require('sequelize');

process.env.JWT_ACCESS_SECRET = 'test_access_secret_rl';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_rl';
process.env.AUTH_RATE_LIMIT_MAX = '2';
process.env.AI_RATE_LIMIT_MAX = '2';

const ROOT = path.resolve(__dirname, '..');
const dbPath = require.resolve(path.join(ROOT, 'config/db'));
const modelsPath = require.resolve(path.join(ROOT, 'models'));
const geminiPath = require.resolve(path.join(ROOT, 'config/gemini'));
const realGemini = require(geminiPath);

const mockSequelize = {
  query: async () => [[{ total_pendapatan: '0', total_transaksi: 0, total_item: 0, rata_rata_transaksi: '0', tunai: 0, qris: 0, debit: 0 }]],
  transaction: async () => ({
    LOCK: { UPDATE: 'UPDATE' },
    finished: false,
    commit: async function () { this.finished = true; },
    rollback: async function () { this.finished = true; },
  }),
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { sequelize: mockSequelize, Sequelize, connectDB: async () => mockSequelize },
};

require.cache[modelsPath] = {
  id: modelsPath,
  filename: modelsPath,
  loaded: true,
  exports: {
    sequelize: mockSequelize,
    Sequelize,
    User: {
      findByPk: async (id) => ({ id: Number(id), nama_lengkap: 'Owner', username: 'owner', email: 'o@x.com', role: 'OWNER', is_active: true }),
      findOne: async () => null,
    },
    UserSession: {
      create: async (d) => ({ id: 1, ...d }),
      update: async () => [1],
      destroy: async () => 1,
    },
    IdempotencyKey: {},
    Category: {},
    ProductVariant: {},
    Transaction: {},
    TransactionItem: {},
    AiInsightLog: {
      create: async (d) => ({ id: 1, ...d, created_at: new Date() }),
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
    generateStoreInsight: async () => ({
      text: 'ok',
      providerUsed: 'GEMINI_1',
      modelUsed: 'gemini-3.5-flash',
    }),
  },
};

const app = require(path.join(ROOT, 'index'));
const OWNER_TOKEN = jwt.sign({ id: '1', role: 'OWNER' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '5m' });

let server;
let port;

function post(urlPath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const r = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => resolve({ status: res.statusCode, raw }));
      }
    );
    r.on('error', reject);
    r.write(payload);
    r.end();
  });
}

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

describe('Rate Limit (SEC-06)', () => {
  test('authLimiter mengembalikan 429 setelah batas tercapai pada /api/auth/login', async () => {
    const r1 = await post('/api/auth/login', {});
    const r2 = await post('/api/auth/login', {});
    const r3 = await post('/api/auth/login', {});
    assert.equal(r1.status, 400);
    assert.equal(r2.status, 400);
    assert.equal(r3.status, 429);
  });

  test('aiGenerateLimiter mengembalikan 429 pada /api/ai-insights/generate dan alias /api/ai/generate', async () => {
    const authHeader = { Authorization: `Bearer ${OWNER_TOKEN}` };
    const r1 = await post('/api/ai-insights/generate', { type: 'RESTOCK_PREDICTION' }, authHeader);
    const r2 = await post('/api/ai/generate', { type: 'RESTOCK_PREDICTION' }, authHeader);
    const r3 = await post('/api/ai/generate', { type: 'RESTOCK_PREDICTION' }, authHeader);
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r3.status, 429);
  });
});
