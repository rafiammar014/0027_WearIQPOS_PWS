const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { Sequelize } = require('sequelize');

process.env.JWT_ACCESS_SECRET = 'test_access_secret_swagger';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_swagger';

const ROOT = path.resolve(__dirname, '..');
const dbPath = require.resolve(path.join(ROOT, 'config/db'));
const modelsPath = require.resolve(path.join(ROOT, 'models'));

const mockSequelize = {
  query: async () => [[{ '?column?': 1 }]],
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
    User: {},
    UserSession: {},
    IdempotencyKey: {},
    Category: {},
    ProductVariant: {},
    Transaction: {},
    TransactionItem: {},
    AiInsightLog: {},
  },
};

const app = require(path.join(ROOT, 'index'));

let server;
let port;

function get(urlPath) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port, path: urlPath }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, raw, json });
      });
    }).on('error', reject);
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

describe('Swagger / OpenAPI Documentation', () => {
  test('GET /api-docs.json mengembalikan spesifikasi OpenAPI 3.0.3 lengkap dengan bearerAuth', async () => {
    const r = await get('/api-docs.json');
    assert.equal(r.status, 200);
    assert.equal(r.json.openapi, '3.0.3');
    assert.ok(r.json.components?.securitySchemes?.bearerAuth);
    assert.equal(r.json.servers[0].url, '/');

    const requiredPaths = [
      '/',
      '/health',
      '/api/auth/register',
      '/api/auth/login',
      '/api/auth/refresh',
      '/api/auth/logout',
      '/api/auth/me',
      '/api/auth/password',
      '/api/dashboard/summary',
      '/api/users',
      '/api/categories',
      '/api/products',
      '/api/products/{id}',
      '/api/products/variants',
      '/api/products/variants/{id}',
      '/api/products/{id}/image',
      '/api/products/variants/{id}/image',
      '/api/transactions',
      '/api/transactions/{id}',
      '/api/transactions/export',
      '/api/ai-insights',
      '/api/ai-insights/generate',
      '/api/ai',
      '/api/ai/generate',
    ];
    for (const p of requiredPaths) {
      assert.ok(r.json.paths[p], `Missing path in OpenAPI spec: ${p}`);
    }
  });

  test('GET /api-docs/ mengembalikan HTML Swagger UI dengan CDN swagger-ui-dist dan referensi /api-docs.json', async () => {
    const r = await get('/api-docs/');
    assert.equal(r.status, 200);
    assert.ok(String(r.headers['content-type'] || '').includes('text/html'));
    assert.ok(r.raw.includes('swagger-ui-dist'));
    assert.ok(r.raw.includes('swagger-ui-init.js'));

    const initJs = await get('/api-docs/swagger-ui-init.js');
    assert.equal(initJs.status, 200);
    assert.ok(initJs.raw.includes('/api-docs.json'));
  });
});
