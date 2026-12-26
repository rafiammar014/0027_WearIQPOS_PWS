const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { Sequelize } = require('sequelize');

process.env.JWT_ACCESS_SECRET = 'test_access_secret_upload';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_upload';
process.env.SUPABASE_STORAGE_BUCKET = 'product-images';

const ROOT = path.resolve(__dirname, '..');
const dbPath = require.resolve(path.join(ROOT, 'config/db'));
const modelsPath = require.resolve(path.join(ROOT, 'models'));
const supabasePath = require.resolve(path.join(ROOT, 'config/supabase'));
const realSupabaseHelper = require(supabasePath);

const state = {
  prodFindOne: async () => null,
  supabaseClient: null,
  uploads: [],
  removes: [],
};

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
    User: {
      findByPk: async (id) => {
        if (Number(id) === 1) {
          return { id: 1, nama_lengkap: 'Owner', username: 'owner', email: 'o@x.com', role: 'OWNER', is_active: true };
        }
        if (Number(id) === 2) {
          return { id: 2, nama_lengkap: 'Kasir', username: 'kasir', email: 'k@x.com', role: 'KASIR', is_active: true };
        }
        return null;
      },
    },
    UserSession: {},
    IdempotencyKey: {},
    Category: {},
    ProductVariant: {
      findOne: (...a) => state.prodFindOne(...a),
    },
    Transaction: {},
    TransactionItem: {},
    AiInsightLog: {},
  },
};

require.cache[supabasePath] = {
  id: supabasePath,
  filename: supabasePath,
  loaded: true,
  exports: {
    getSupabaseClient: () => state.supabaseClient,
    getStorageBucket: () => 'product-images',
    extractStoragePath: realSupabaseHelper.extractStoragePath,
  },
};

const app = require(path.join(ROOT, 'index'));

const OWNER_TOKEN = jwt.sign({ id: '1', role: 'OWNER' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '10m' });
const KASIR_TOKEN = jwt.sign({ id: '2', role: 'KASIR' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '10m' });

// Minimal valid image headers (magic bytes) >= 12 bytes
const PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
]);

let server;
let port;

function buildMultipart(fieldName, filename, contentType, contentBuffer) {
  const boundary = `----WearIQTestBoundary${Date.now()}${Math.random().toString(16).slice(2)}`;
  const header = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([header, contentBuffer, footer]),
  };
}

function sendReq(method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request(
      { hostname: '127.0.0.1', port, path: urlPath, method, headers },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(raw); } catch (_) {}
          resolve({ status: res.statusCode, raw, json });
        });
      }
    );
    r.on('error', reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}

function makeMockVariant(overrides = {}) {
  return {
    id: 5,
    category_id: 1,
    kode_sku: 'TSH-BLK-L',
    nama_produk: 'Kaos Hitam',
    ukuran: 'L',
    warna: 'Hitam',
    harga_modal: '45000.00',
    harga_jual: '89000.00',
    stok: 10,
    batas_stok_min: 5,
    local_image_uri: null,
    is_active: true,
    update: async function (vals) { Object.assign(this, vals); },
    ...overrides,
  };
}

function makeStorageMock({ uploadError = null } = {}) {
  return {
    storage: {
      from: (bucket) => ({
        upload: async (storagePath, buffer, options) => {
          state.uploads.push({ bucket, storagePath, size: buffer.length, options });
          return { data: uploadError ? null : { path: storagePath }, error: uploadError };
        },
        getPublicUrl: (storagePath) => ({
          data: {
            publicUrl: `https://demo.supabase.co/storage/v1/object/public/${bucket}/${storagePath}`,
          },
        }),
        remove: async (paths) => {
          state.removes.push({ bucket, paths });
          return { data: paths, error: null };
        },
      }),
    },
  };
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

beforeEach(() => {
  state.uploads = [];
  state.removes = [];
  state.supabaseClient = makeStorageMock();
  state.prodFindOne = async () => makeMockVariant();
});

describe('Product Image Upload (Supabase Storage + Multer)', () => {
  test('RBAC: KASIR ditolak 403 pada upload & delete gambar (termasuk alias /variants)', async () => {
    const mp = buildMultipart('image', 'test.png', 'image/png', PNG_BUFFER);
    const routes = [
      ['POST', '/api/products/5/image', { Authorization: `Bearer ${KASIR_TOKEN}`, 'Content-Type': mp.contentType }, mp.body],
      ['POST', '/api/products/variants/5/image', { Authorization: `Bearer ${KASIR_TOKEN}`, 'Content-Type': mp.contentType }, mp.body],
      ['DELETE', '/api/products/5/image', { Authorization: `Bearer ${KASIR_TOKEN}` }, undefined],
      ['DELETE', '/api/products/variants/5/image', { Authorization: `Bearer ${KASIR_TOKEN}` }, undefined],
    ];
    for (const [m, p, h, b] of routes) {
      const r = await sendReq(m, p, { headers: h, body: b });
      assert.equal(r.status, 403, `Expected 403 for KASIR ${m} ${p}, got ${r.status}`);
    }
  });

  test('VAL-02: ID non-numerik -> 400 dan produk tidak ada/arsip -> 404', async () => {
    const mp = buildMultipart('image', 'test.png', 'image/png', PNG_BUFFER);
    const badId = await sendReq('POST', '/api/products/abc/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(badId.status, 400);

    const badDelId = await sendReq('DELETE', '/api/products/abc/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(badDelId.status, 400);

    state.prodFindOne = async () => null;
    const notFound = await sendReq('POST', '/api/products/999/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(notFound.status, 404);
  });

  test('Validasi file: tanpa file -> 400, > 2 MB -> 413, magic bytes palsu -> 400', async () => {
    const noFile = await sendReq('POST', '/api/products/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(noFile.status, 400);

    const tooBig = buildMultipart('image', 'big.png', 'image/png', Buffer.alloc(2 * 1024 * 1024 + 10));
    const rBig = await sendReq('POST', '/api/products/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': tooBig.contentType },
      body: tooBig.body,
    });
    assert.equal(rBig.status, 413);

    const fakeJpg = buildMultipart('image', 'evil.jpg', 'image/jpeg', Buffer.from('<html>not an image</html>'));
    const rFake = await sendReq('POST', '/api/products/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': fakeJpg.contentType },
      body: fakeJpg.body,
    });
    assert.equal(rFake.status, 400);
  });

  test('Env Supabase kosong -> 503 tanpa bocor nama env rahasia', async () => {
    state.supabaseClient = null;
    const mp = buildMultipart('image', 'ok.png', 'image/png', PNG_BUFFER);
    const r = await sendReq('POST', '/api/products/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(r.status, 503);
    assert.equal(r.raw.includes('SUPABASE_SERVICE_ROLE_KEY'), false);
    assert.equal(r.raw.includes('SUPABASE_URL'), false);
  });

  test('Storage error -> 502 aman tanpa membocorkan raw vendor error', async () => {
    state.supabaseClient = makeStorageMock({
      uploadError: { message: 'INTERNAL_BUCKET_SECRET_ERROR' },
    });
    const mp = buildMultipart('image', 'ok.png', 'image/png', PNG_BUFFER);
    const r = await sendReq('POST', '/api/products/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(r.status, 502);
    assert.equal(r.raw.includes('INTERNAL_BUCKET_SECRET_ERROR'), false);
  });

  test('Upload PNG & JPEG valid -> 200, path acak, simpan URL baru, cleanup gambar lama', async () => {
    const oldUrl = 'https://demo.supabase.co/storage/v1/object/public/product-images/products/5-old-file.png';
    const variant = makeMockVariant({ local_image_uri: oldUrl });
    state.prodFindOne = async () => variant;

    const pngMp = buildMultipart('image', '../evil-name.png', 'image/png', PNG_BUFFER);
    const rPng = await sendReq('POST', '/api/products/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': pngMp.contentType },
      body: pngMp.body,
    });
    assert.equal(rPng.status, 200);
    assert.equal(state.uploads.length, 1);
    assert.equal(state.uploads[0].options.contentType, 'image/png');
    assert.equal(state.uploads[0].options.upsert, false);
    assert.equal(state.uploads[0].storagePath.includes('evil-name'), false);
    assert.ok(rPng.json.image_url.includes('product-images/products/5-'));
    assert.equal(state.removes.length, 1);
    assert.deepEqual(state.removes[0].paths, ['products/5-old-file.png']);

    const jpgMp = buildMultipart('image', 'photo.jpg', 'image/jpeg', JPEG_BUFFER);
    const rJpg = await sendReq('POST', '/api/products/variants/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}`, 'Content-Type': jpgMp.contentType },
      body: jpgMp.body,
    });
    assert.equal(rJpg.status, 200);
    assert.equal(state.uploads[1].options.contentType, 'image/jpeg');
  });

  test('DELETE /api/products/:id/image -> 200, cleanup storage & image_url disetel null', async () => {
    const variant = makeMockVariant({
      local_image_uri: 'https://demo.supabase.co/storage/v1/object/public/product-images/products/5-abc.jpg',
    });
    state.prodFindOne = async () => variant;

    const r = await sendReq('DELETE', '/api/products/5/image', {
      headers: { Authorization: `Bearer ${OWNER_TOKEN}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.image_url, null);
    assert.equal(variant.local_image_uri, null);
    assert.equal(state.removes.length, 1);
    assert.deepEqual(state.removes[0].paths, ['products/5-abc.jpg']);
  });
});
