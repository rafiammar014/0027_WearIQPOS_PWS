# 0027_WearIQPOS_PWS — WearIQ POS Backend REST API

Backend REST API untuk sistem **WearIQ POS (AI-Powered Clothing Store Point of Sale & Inventory)** yang dikembangkan menggunakan **Node.js, Express 5, Sequelize ORM, PostgreSQL (Supabase), Supabase Storage, Multi-Model AI, dan OpenAPI 3.0 / Swagger UI**, serta di-deploy ke **Vercel Serverless** untuk memenuhi Project Akhir mata kuliah **Pengembangan Web Services (PWS) 2026**.

- **Pengembang:** Rafi Ammar Dinata (NIM: `20240140027`)
- **Program Studi:** Teknologi Informasi — Universitas Muhammadiyah Yogyakarta

---

## Tautan Utama
- **Repositori Backend PWS:** https://github.com/rafiammar014/0027_WearIQPOS_PWS
- **Repositori Terkait (PAM):**
  - Mobile Android: https://github.com/rafiammar014/0027_WearIQPOS
  - Backend PAM (Referensi): https://github.com/rafiammar014/0027_API_WearIQPOS
- **URL Produksi (Vercel):** https://0027-wear-iqpos-pws.vercel.app
- **Swagger UI (OpenAPI `3.0.3`):** https://0027-wear-iqpos-pws.vercel.app/api-docs
- **OpenAPI JSON:** https://0027-wear-iqpos-pws.vercel.app/api-docs.json
- **Health Check:** https://0027-wear-iqpos-pws.vercel.app/health
- **Dokumentasi Desain (`G-Docs-PWS`):** https://drive.google.com/drive/folders/1R8F7G57GqV0V2e_3uZPEVVXnyP519NOv
  - **Entity Relationship Diagram (ERD):** [ERD.png](https://drive.google.com/file/d/1SXOKA6H278sjH1ZZy4NJZOI31Kwwxwr6/view?usp=drivesdk)
  - **Use Case Diagram:** [Use Case Diagram.png](https://drive.google.com/file/d/1Beu9yKOlVY5m09_6kj_6gdf0hdEK4bcz/view?usp=drivesdk)
- **Bukti Screenshot Pengujian (`Last Project PWS`):** https://drive.google.com/drive/folders/1jp8lYxY8bPOLJTPDdoTqe1EiDB369-DW?usp=sharing

| Entity Relationship Diagram (ERD) | Use Case Diagram |
| --- | --- |
| ![ERD WearIQ POS](https://drive.google.com/thumbnail?id=1SXOKA6H278sjH1ZZy4NJZOI31Kwwxwr6&sz=w1000&v=2) | ![Use Case Diagram WearIQ POS](https://drive.google.com/thumbnail?id=1Beu9yKOlVY5m09_6kj_6gdf0hdEK4bcz&sz=w1000) |

> *Catatan:* `ERD.png` sudah memuat skema aktual Supabase lengkap (**8 tabel, 67 kolom, 30 constraint**). Untuk `Use Case Diagram.png` (22 Des 2026 UTC / 23 Des 2026 WIB), perluasan teknis terbaru mencakup `GET /api/auth/me`, `PUT /api/auth/password`, `GET /api/users/{id}`, `GET /api/categories/{id}`, prefix `/api/v1`, *soft-void*, dan `Idempotency-Key`.

---

## Tech Stack & Arsitektur
- **Runtime & Framework:** Node.js, Express `5.x` (`index.js` mengekspor `app` untuk Vercel Serverless)
- **Database & ORM:** PostgreSQL Cloud (Supabase Session Pooler IPv4) + Sequelize ORM `6.x` (`dialectModule: pg`, SSL aktif)
- **Autentikasi & Sesi:** JWT (`access_token` + `refresh_token`, dikunci `HS256` + opsi `issuer`/`audience`), `bcryptjs`, tabel `user_sessions` (multi-device, hash SHA-256, rotasi atomik), RBAC (`OWNER` & `KASIR`)
- **File Storage:** Multer (`memoryStorage`, maks. **2 MB**, allowlist MIME + validasi *magic bytes* JPEG/PNG/WebP) + Supabase Storage bucket `product-images` (Public)
- **AI Analytics & Chat:** Multi-provider auto-failover (`GEMINI_1` → `GEMINI_2` → `OPENAI`); chat memprioritaskan model Gemini yang dikonfigurasi dan berpindah provider saat timeout (maks. 8 detik per panggilan, 30 detik per tahap), sementara AI Insights menggunakan budget `AI_TOTAL_TIMEOUT_MS` (default 45 detik); isolasi `systemInstruction` dari blok `<DATA_TOKO>`, ringkasan error aman, log audit JSON terstruktur
- **Keamanan & Stabilitas:** `express-rate-limit` (`authLimiter`, `refreshLimiter`, `aiGenerateLimiter` per `req.user.id`), CORS allowlist (`CORS_ORIGINS`), security headers (`nosniff`, `DENY`, `no-referrer`), limit body JSON `1mb` (`413`), `TRUST_PROXY`, prefix versioning `/api` & `/api/v1`, *graceful shutdown* (`SIGTERM`/`SIGINT`)
- **Dokumentasi:** OpenAPI `3.0.3` (`docs/openapi.js`) + Swagger UI via CDN `unpkg` (`swagger-ui-dist@5.18.2`) agar kompatibel penuh dengan Vercel Serverless
- **Automated Testing:** Node.js built-in test runner (`node --test tests/*.test.js`)

### Struktur Folder
```text
├── config/          # Konfigurasi Sequelize (config.js, db.js), Supabase Storage (supabase.js), & AI (gemini.js)
├── controllers/     # Logika bisnis per modul (auth, dashboard, users, categories, products, transactions, ai)
├── docs/            # Spesifikasi OpenAPI 3.0.3 (openapi.js)
├── middleware/      # verifyToken, requireOwner/requireRole, rate limiter, multer upload
├── models/          # 8 model Sequelize & relasi (users, user_sessions, idempotency_keys, categories, product_variants, transactions, transaction_items, ai_insight_logs)
├── routes/          # Routing Express per modul & agregator routes/api.js
├── seeders/         # Skrip seed idempoten (seedDatabase.js)
├── tests/           # Suite pengujian otomatis (api, rateLimit, upload, swagger)
├── utils/           # Helper validasi, SHA-256, batas PostgreSQL, tanggal WIB, & paginasi
├── .env.example     # Template environment variables
├── .sequelizerc     # Konfigurasi path Sequelize CLI
├── index.js         # Entrypoint aplikasi Express (lokal & Vercel)
└── vercel.json      # Konfigurasi routing Vercel Serverless
```

---

## Daftar Endpoint API (`30` path / `51` operasi)

> **Catatan Umum:**
> - Seluruh endpoint tersedia pada prefix **`/api`** maupun **`/api/v1`** (kompatibilitas mundur klien Android/PAM).
> - Endpoint terproteksi memerlukan header `Authorization: Bearer <access_token>`.
> - Daftar `GET` pada `users`, `categories`, `products`, `transactions`, dan `ai-insights` mendukung **paginasi opsional** `?page=<n>&limit=<n>` (maks. `100`) dengan header respons `X-Total-Count`, `X-Page`, dan `X-Limit`.
> - Ukuran request body JSON dibatasi maksimal **`1mb`** (`413 Payload Too Large`).
> - Zona waktu bisnis harian (omzet, tren, invoice `INV-YYYYMMDD-XXX`, ekspor, agregasi AI) memakai **`Asia/Jakarta` (WIB)**.

| Modul | Method | Endpoint | Akses | Catatan |
| --- | --- | --- | --- | --- |
| **System** | `GET` | `/` | Publik | Status server, versi, dan timestamp |
| **System** | `GET` | `/health` | Publik | Cek konektivitas DB (`SELECT 1`), `200` / `503` aman |
| **System** | `GET` | `/api-docs` | Publik | Antarmuka Swagger UI (CDN `swagger-ui-dist@5.18.2`) |
| **System** | `GET` | `/api-docs.json` | Publik | Spesifikasi OpenAPI `3.0.3` mentah |
| **Auth** | `POST` | `/api/auth/register` | Publik | `authLimiter`; **`SEC-01`**: role selalu dipaksa `KASIR` |
| **Auth** | `POST` | `/api/auth/login` | Publik | `authLimiter`; login email/username + bcrypt |
| **Auth** | `POST` | `/api/auth/refresh` | Publik | `refreshLimiter`; rotasi atomik di `user_sessions` |
| **Auth** | `POST` | `/api/auth/logout` | Idempoten | Cabut sesi via `refresh_token` body atau Bearer token |
| **Auth** | `GET` | `/api/auth/me` | `OWNER`, `KASIR` | Profil pengguna yang sedang aktif |
| **Auth** | `PUT` | `/api/auth/password` | `OWNER`, `KASIR` | Ganti password & cabut seluruh sesi lain |
| **Dashboard** | `GET` | `/api/dashboard/summary` | `OWNER`, `KASIR` | Omzet & transaksi hari ini (WIB), stok kritis, tren %, 3 tx terakhir (exclude `VOID`) |
| **Users** | `GET` | `/api/users` | `OWNER` | Envelope `{ success, message, data }`; filter `search`, `role`, `include_inactive`, paginasi |
| **Users** | `GET` | `/api/users/:id` | `OWNER` | Detail satu pengguna tanpa `password_hash`/`refresh_token` |
| **Users** | `POST` | `/api/users` | `OWNER` | Tambah akun staf baru |
| **Users** | `PUT` | `/api/users/:id` | `OWNER` | Update staf; nonaktif/ganti role/ganti password mencabut seluruh sesi |
| **Users** | `DELETE` | `/api/users/:id` | `OWNER` | Proteksi akun sendiri (`400`); soft-delete bila punya riwayat |
| **Categories** | `GET` | `/api/categories` | `OWNER`, `KASIR` | Flat JSON + `total_produk` varian aktif (`required: false`), `q`/`search`, paginasi |
| **Categories** | `GET` | `/api/categories/:id` | `OWNER`, `KASIR` | Detail satu kategori beserta `total_produk` aktif |
| **Categories** | `POST` | `/api/categories` | `OWNER` | Duplikat `nama_kategori` → `409` |
| **Categories** | `PUT` | `/api/categories/:id` | `OWNER` | Update parsial aman; tolak `name` spasi kosong (`400`) |
| **Categories** | `DELETE` | `/api/categories/:id` | `OWNER` | Ditolak `409` (membedakan produk aktif vs arsip) |
| **Products** | `GET` | `/api/products` *(+ `/variants`)* | `OWNER`, `KASIR` | Filter `q`/`search`, `category_id`, `ukuran`/`size`, `low_stock`, `include_inactive` (`OWNER`), paginasi; `cost_price` & `is_active` hanya `OWNER` |
| **Products** | `GET` | `/api/products/:id` *(+ `/variants/:id`)* | `OWNER`, `KASIR` | Detail varian; produk arsip hanya terlihat oleh `OWNER` |
| **Products** | `POST` | `/api/products` *(+ `/variants`)* | `OWNER` | Validasi `VALID_SIZES`, angka `>= 0`, SKU unik case-insensitive (`409`) |
| **Products** | `PUT` | `/api/products/:id` *(+ `/variants/:id`)* | `OWNER` | Update parsial, alias `product_id`, `image_url: null`, re-aktivasi arsip (`is_active: true`) |
| **Products** | `PATCH` | `/api/products/:id/restock` *(+ `/variants/:id/restock`)* | `OWNER` | Restock atomik (`FOR UPDATE`), terima `qty`/`added_stock`/`stock` |
| **Products** | `POST` | `/api/products/:id/image` *(+ `/variants/:id/image`)* | `OWNER` | `multipart/form-data` field `image` (maks. 2 MB, JPEG/PNG/WebP + *magic bytes*) |
| **Products** | `DELETE` | `/api/products/:id/image` *(+ `/variants/:id/image`)* | `OWNER` | Hapus gambar dari Storage (best-effort) & set `image_url: null` |
| **Products** | `DELETE` | `/api/products/:id` *(+ `/variants/:id`)* | `OWNER` | Soft-delete (`is_active: false`) bila pernah terjual, hard-delete bila belum |
| **Transactions** | `GET` | `/api/transactions` | `OWNER`, `KASIR` | Single query `include` (tanpa N+1); filter `q`, `start_date`, `end_date`, `cashier_id`, `payment_method`, `status` (`PAID`/`VOID`/`ALL`), `include_void`, paginasi |
| **Transactions** | `GET` | `/api/transactions/export` | `OWNER` | Envelope ekspor laporan (`ALL`/`TODAY`/`7D`/`30D` atau rentang tanggal WIB); `include_void=true` (tetap dikecualikan dari `summary`) |
| **Transactions** | `GET` | `/api/transactions/:id` | `OWNER`, `KASIR` | Detail transaksi dengan snapshot `nama_produk`; `KASIR` hanya milik sendiri (`403`) |
| **Transactions** | `POST` | `/api/transactions` | `OWNER`, `KASIR` | Checkout atomik + header opsional **`Idempotency-Key`** (1–128 char, replay cache / konflik `409`); harga/total/kembalian dari DB, lock ASC, advisory lock invoice WIB, snapshot `nama_produk` & `harga_modal` |
| **Transactions** | `PUT` | `/api/transactions/:id` | `OWNER`, `KASIR` | `{ message, data }`; `KASIR` hanya milik sendiri (`403`), transaksi `VOID` ditolak `409` |
| **Transactions** | `DELETE` | `/api/transactions/:id` | `OWNER` | **Soft-void** (`status='VOID'`, `voided_at`, `voided_by`), kembalikan stok atomik, double-void → `409` |
| **AI Insights** | `GET` | `/api/ai-insights` *(+ `/api/ai`)* | `OWNER` | Envelope `camelCase`; filter `q`/`search`, `tipe`/`type`, paginasi |
| **AI Insights** | `POST` | `/api/ai-insights/generate` *(+ `/api/ai/generate`)* | `OWNER` | `aiGenerateLimiter` per user; analisis 30 hari WIB (exclude `VOID`); `502` bila provider gagal |
| **AI Insights** | `GET` | `/api/ai-insights/:id` *(+ `/api/ai/:id`)* | `OWNER` | Detail log analisis AI |
| **AI Insights** | `PUT` | `/api/ai-insights/:id` *(+ `/api/ai/:id`)* | `OWNER` | Update parsial independen `judul_insight` / `catatan_owner` |
| **AI Insights** | `DELETE` | `/api/ai-insights/:id` *(+ `/api/ai/:id`)* | `OWNER` | Hapus log analisis AI |

---

## Keamanan & Integritas Data
- **`user_sessions` (Multi-Device Session, 5 kolom):** `id`, `user_id` (`ON DELETE CASCADE`), `token_hash VARCHAR(64) <<UQ>>`, `expires_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ` (tanpa `revoked_at`; sesi logout/rotasi langsung dihapus). `refresh_token` di-hash dengan **SHA-256** dan dirotasi atomik saat `/api/auth/refresh`; reuse token lama ditolak `401`.
- **`idempotency_keys` (Anti-Duplikat Checkout, 6 kolom):** `user_id` PK/FK (`ON DELETE CASCADE`), `idempotency_key VARCHAR(128)` PK, `request_hash VARCHAR(64) NOT NULL`, `response_status INT NOT NULL`, `response_body JSONB NOT NULL`, `created_at TIMESTAMPTZ`. Retry dengan payload sama mengembalikan respons cache (`201`), payload berbeda ditolak `409`.
- **`SEC-01` – `SEC-09`:** Registrasi publik dipaksa `KASIR`; harga/kasir/invoice pada checkout dihitung server; `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` terpisah tanpa fallback (dikunci `HS256` + opsi `JWT_ISSUER`/`JWT_AUDIENCE`); password wajib hash `bcryptjs`; `verifyToken` cek `is_active` ke DB; rate limiter (`authLimiter`, `refreshLimiter`, `aiGenerateLimiter`); larangan kebocoran `error.message`/stack pada respons `500`; CORS allowlist (`!origin` tetap diizinkan untuk klien mobile/cURL); masking `cost_price` & `is_active` dari `KASIR`; pencabutan seluruh sesi saat user dinonaktifkan/ganti role/ganti password.
- **`DAT-01` – `DAT-05`:** Advisory lock harian WIB untuk penomoran invoice `INV-YYYYMMDD-XXX`; proteksi kategori terikat & duplikat (`409`); filter `is_active: true` & validasi angka non-negatif; `FOR UPDATE` pada transaksi sebelum baca item & restock saat soft-void.
- **Constraint Database Aktual Supabase vs Validasi Sequelize:** Di PostgreSQL Supabase terdapat **30 constraint** aktif pada **8 tabel**: **8 PK**, **8 FK** (5 dengan `ON UPDATE CASCADE`, 3 hanya `ON DELETE`), **6 `UNIQUE`**, dan **8 `CHECK`** (`= 14 UNIQUE/CHECK`). Sementara **3** validasi enum (`users.role`, `product_variants.ukuran`, `transactions.metode_pembayaran`) ditegakkan sebagai validasi `isIn` level aplikasi/Sequelize (`validate.isIn`). *Catatan sinkronisasi:* `transaction_items.nama_produk` dan `transaction_items.harga_modal` bersifat nullable di DB (`harga_modal` tertulis `allowNull: false` di model), asosiasi `idempotency_keys.user_id` dan `transactions.voided_by` belum didaftarkan di `models/index.js`, dan repositori ini tidak memuat file `.sql`/`migrations/`.

---

## Keselarasan dengan SRS WearIQ POS v1.1

Seluruh **5 entitas bisnis utama (6 tabel inti)** pada SRS WearIQ POS v1.1 tetap utuh (`users`, `categories`, `product_variants`, `transactions`, `transaction_items`, `ai_insight_logs`). Berikut perluasan teknis hasil audit keamanan & reliabilitas:

| Tambahan pada Implementasi Akhir | Status vs SRS WearIQ POS v1.1 | Alasan Teknis |
| --- | --- | --- |
| `user_sessions` *(tabel ke-7)* | Tambahan keamanan | Multi-device login, simpan hash SHA-256 refresh token, dan rotasi atomik |
| `idempotency_keys` *(tabel ke-8)* | Tambahan reliabilitas | PK gabungan `(user_id, idempotency_key)`, mencegah duplikasi transaksi via header `Idempotency-Key` |
| `transactions.status`, `voided_at`, `voided_by` | Perluasan `REQ-TRX-08` | Mengubah pembatalan menjadi *soft-void* (`PAID`/`VOID`) agar nomor invoice & jejak audit utuh |
| `transaction_items.nama_produk`, `harga_modal` | Perluasan histori | Snapshot nama produk & harga modal saat checkout agar laporan lama tidak berubah saat produk diedit |
| `users.refresh_token` | Kolom legacy | Dipertahankan untuk kompatibilitas skema awal; sesi aktif multi-perangkat dikelola via `user_sessions` |
| `product_variants.local_image_uri` | Adaptasi kontrak PAM | Nama kolom dipertahankan untuk kontrak PAM, menyimpan URL publik Supabase Storage bucket `product-images` |

> *Catatan: `user_sessions` dan `idempotency_keys` merupakan tabel teknis pendukung keamanan dan reliabilitas di atas 5 entitas bisnis utama (6 tabel inti) pada SRS WearIQ POS v1.1.*

---

## Environment Variables
Seluruh daftar nama variabel mengacu langsung pada [`.env.example`](.env.example) (jangan pernah commit file `.env` asli):

| Kategori | Nama Variabel | Wajib / Opsional | Keterangan |
| --- | --- | --- | --- |
| **Server & Proxy** | `PORT` | Opsional | Port lokal (default `8000`) |
| **Server & Proxy** | `NODE_ENV` | Opsional | `development` / `production` |
| **Server & Proxy** | `TRUST_PROXY` | Opsional | Default `1` untuk Vercel (agar rate limiter membaca IP asli) |
| **Database** | `DATABASE_URL` | **Wajib** | Connection string **PostgreSQL Pooler IPv4** Supabase |
| **Database** | `DB_SSL` | **Wajib** | `true` untuk koneksi SSL Supabase |
| **JWT** | `JWT_ACCESS_SECRET` | **Wajib** | Secret access token (terpisah, disarankan ≥ 32 karakter) |
| **JWT** | `JWT_REFRESH_SECRET` | **Wajib** | Secret refresh token (berbeda dari access secret) |
| **JWT** | `JWT_ACCESS_EXPIRES` | Opsional | TTL access token (default `15m`) |
| **JWT** | `JWT_REFRESH_EXPIRES` | Opsional | TTL refresh token (default `7d`) |
| **JWT** | `JWT_ISSUER` | Opsional | Klaim `iss` JWT |
| **JWT** | `JWT_AUDIENCE` | Opsional | Klaim `aud` JWT |
| **Keamanan & Rate Limit** | `CORS_ORIGINS` | Opsional | Allowlist origin browser (pisahkan dengan koma, **tanpa trailing slash**; daftarkan `https://0027-wear-iqpos-pws.vercel.app`) |
| **Keamanan & Rate Limit** | `AUTH_RATE_LIMIT_MAX` | Opsional | Batas request login/register per 15 menit (default `30`) |
| **Keamanan & Rate Limit** | `REFRESH_RATE_LIMIT_MAX` | Opsional | Batas request refresh per 15 menit (default `120`) |
| **Keamanan & Rate Limit** | `AI_RATE_LIMIT_MAX` | Opsional | Batas generate AI per user per menit (default `15`) |
| **AI Timeout** | `AI_TOTAL_TIMEOUT_MS` | Opsional | Deadline total fallback multi-model AI (default `45000` ms) |
| **Multi-Model AI** | `GEMINI_API_KEY`, `GEMINI_API_KEY_2` | Opsional* | API key Google Gemini (*minimal 1 provider AI aktif untuk fitur insight) |
| **Multi-Model AI** | `GEMINI_MODEL_1`, `GEMINI_MODEL_2` | Opsional | Model utama Gemini (`gemini-3.5-flash`, `gemini-3.6-flash`) |
| **Multi-Model AI** | `OPENAI_API_KEY`, `OPENAI_MODEL` | Opsional | Fallback OpenAI (`gpt-4o-mini`) |
| **Supabase Storage** | `SUPABASE_URL` | **Wajib (upload)** | URL project Supabase |
| **Supabase Storage** | `SUPABASE_SERVICE_ROLE_KEY` | **Wajib (upload)** | Service role key server-side (hanya di backend / Vercel) |
| **Supabase Storage** | `SUPABASE_STORAGE_BUCKET` | Opsional | Nama bucket publik (default `product-images`) |

> **Catatan Deployment Vercel:** Gunakan connection string **Pooler IPv4** Supabase pada `DATABASE_URL` dan pastikan `CORS_ORIGINS` memuat `https://0027-wear-iqpos-pws.vercel.app` tanpa garis miring di akhir.

---

## Cara Menjalankan Lokal, Seeder, & Pengujian

```powershell
# 1. Install dependensi
npm install

# 2. Salin template environment & isi kredensial Anda
Copy-Item .env.example .env

# 3. (Opsional) Seed data awal idempoten (4 kategori, 5 SKU, 2 akun demo)
node seeders/seedDatabase.js

# 4. Jalankan server lokal (default http://localhost:8000)
npm run dev

# 5. Jalankan seluruh automated test suite (node --test)
npm test
```

### Akun Demo Seeder
- **OWNER (`Rafi Ammar Dinata`):** `owner@weariq.com` / `owner123`
- **KASIR (`Siti Kasir`):** `kasir@weariq.com` / `kasir123`

### Hasil Pengujian Otomatis (`npm test`)
- **41 / 41 tests PASS** (**11 suites**, `0 fail`, `0 skipped`, `~1.34s`):
  - `tests/api.test.js` — Health, CORS, Error Handler, Auth/JWT/RBAC, Users, Categories, Products, Transactions, Dashboard, AI Insights, `/api/v1`, `GET /:id`, `Idempotency-Key`, & JSON `1mb` (`413`)
  - `tests/rateLimit.test.js` — `authLimiter` & `aiGenerateLimiter` (`429`)
  - `tests/upload.test.js` — Multer + Supabase Storage, *magic bytes*, batas 2 MB, RBAC, `503`/`502`, & cleanup
  - `tests/swagger.test.js` — Spesifikasi OpenAPI `3.0.3` & HTML Swagger UI CDN
- **Riwayat Git:** **39 commit** bertahap di branch `main` (melebihi syarat minimal 25 commit).

---

## Screenshot Bukti Pengujian (Produksi Vercel & Swagger UI)

Seluruh tangkapan layar disimpan di [Folder Google Drive — Last Project PWS](https://drive.google.com/drive/folders/1jp8lYxY8bPOLJTPDdoTqe1EiDB369-DW?usp=sharing) agar ukuran repositori tetap ringan. Folder Drive memuat **46 file** (`01`–`40b`); file `30`/`31`/`33`–`35` adalah potret awal yang sudah dilengkapi `37a`–`40b`.

| Pengujian | Pratinjau |
| --- | --- |
| **Swagger UI — `GET /health` (`200 OK`, DB terkoneksi)** | ![GET /health](https://drive.google.com/thumbnail?id=1clbe8sQkHvEIrwjD1Fuja-JMfvD7xuW4&sz=w1000) |
| **Swagger UI — `POST /api/auth/login` (`200 OK`)** | ![POST /api/auth/login](https://drive.google.com/thumbnail?id=1Y2cXhyN7IGpVI0b7rvSu5_a6nNnRchf2&sz=w1000) |
| **Swagger UI — `GET /api/products` (`200 OK`, OWNER)** | ![GET /api/products](https://drive.google.com/thumbnail?id=1dkL0i8X4t12t07cptnQfUbRZjm9uKA10&sz=w1000) |
| **Swagger UI — `POST /api/products/1/image` (`200 OK`, Supabase Storage)** | ![POST /api/products/1/image](https://drive.google.com/thumbnail?id=1jgnyH_gCJjrP4UVT-NadYJ3_BWwU762B&sz=w1000) |

<details>
<summary>Lihat seluruh 16 tangkapan layar pengujian lainnya (Google Drive)</summary>

- [01_Swagger_Overview_Atas_System_Auth_Authorize.png](https://drive.google.com/file/d/1jEY2FJqH_h44joXpT21M0Y3jHWB1mjRf/view)
- [02_Swagger_Overview_Tengah_Dashboard_Users_Categories.png](https://drive.google.com/file/d/12InblGWrXYbpnYsPF7-KSUrEzH4CsPjU/view)
- [04_Swagger_Overview_Bawah_Transactions_AI.png](https://drive.google.com/file/d/1xaKWQHSKGfMqUASuwg9gOSQBL4mkS3SO/view)
- [05_OpenAPI_Spec_api-docs-json_3.0.3.png](https://drive.google.com/file/d/11gX6gvittkvx3PKhkhCjgOA41Rt-Hkhj/view)
- [08_API_GET_auth-me_OWNER_200.png](https://drive.google.com/file/d/1wSKqkKJJfAX-TTwRqe24tqLXYdvJ1Vni/view)
- [09_API_GET_dashboard-summary_OWNER_200.png](https://drive.google.com/file/d/1JfOzbpqjl20xt74MTeqcEnOMtAe96Ak3/view)
- [10_API_GET_users_OWNER_200.png](https://drive.google.com/file/d/1CRelsnjalXml_cym9En-XMSv452pvXup/view)
- [11_API_GET_categories_OWNER_200.png](https://drive.google.com/file/d/1Yx_-xkDE6W1yY1PEZn5kjSN3JCKbWMKc/view)
- [13_API_GET_products-paginasi_OWNER_200.png](https://drive.google.com/file/d/1bXNkBeMxNHklXLW2g9g7yLKwhVCpbgnG/view)
- [15_API_DELETE_products-variants-image_OWNER_200.png](https://drive.google.com/file/d/1SRbGyjLjPV7H1HhhpYozJvS5tOZvnGoo/view)
- [16_API_GET_transactions_OWNER_200.png](https://drive.google.com/file/d/1kcB7xc9r1XhxrhXmlY8JGRpt5FiyWDbb/view)
- [17_API_GET_transactions-export_OWNER_200.png](https://drive.google.com/file/d/1S5g5QWRr1g5jcrLqW-us5P_GhXlfoGJ2/view)
- [18_Swagger_Skema_POST_transactions.png](https://drive.google.com/file/d/1XsUhSbDdmb_ZdX4hIJBW1ewR5-IipJRZ/view)
- [19_Swagger_Skema_DELETE_transactions-soft-void.png](https://drive.google.com/file/d/1qGn_xr_hLR_ljAgL24EijjzvkUZ6_kpI/view)
- [20_API_GET_ai-insights_OWNER_200.png](https://drive.google.com/file/d/1uyTKjrcu_YM1FY3gQcEfBuTZUnkF-FEP/view)
- [23_RBAC_POST_auth-login_KASIR_200.png](https://drive.google.com/file/d/1VU1FuwuUHU8AvamD8hd7bIxYTYd9mJSN/view)

</details>

---

## Checklist Milestone / Progres Akhir
- [x] **Tahap 1:** Inisialisasi repositori, konfigurasi dependensi NPM, `.gitignore`, `.sequelizerc`, dan template `.env.example`
- [x] **Tahap 2:** Koneksi Sequelize ke Supabase Pooler IPv4 & definisi **8 model relasional** (`users`, `user_sessions`, `idempotency_keys`, `categories`, `product_variants`, `transactions`, `transaction_items`, `ai_insight_logs`)
- [x] **Tahap 3:** Autentikasi JWT (`HS256`, opsi `iss`/`aud`), `user_sessions` rotasi atomik SHA-256, `logout` idempoten, `GET /api/auth/me`, `PUT /api/auth/password`, & RBAC (`OWNER` / `KASIR`)
- [x] **Tahap 4:** 5 modul CRUDS lengkap + Dashboard WIB + prefix `/api/v1` + `GET /:id` + `Idempotency-Key` + *soft-void* + snapshot item + paginasi opsional
- [x] **Tahap 5:** Upload & hapus gambar produk (`Multer memoryStorage`, maks. 2 MB + *magic bytes*) ke Supabase Storage bucket `product-images`
- [x] **Tahap 6:** Dokumentasi OpenAPI `3.0.3` / Swagger UI (`/api-docs` & `/api-docs.json`, `30` path / `51` operasi) & automated test suite (`npm test` — `41/41 pass`, 11 suites)
- [x] **Tahap 7:** Deployment produksi di Vercel (`https://0027-wear-iqpos-pws.vercel.app`), pengujian live Swagger UI, riwayat **39 commit** bertahap (≥ 25), tautan ERD/Use Case (`G-Docs-PWS`), & finalisasi `README.md`
