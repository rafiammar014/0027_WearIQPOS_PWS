# 0027_WearIQPOS_PWS — WearIQ POS Backend REST API

Backend REST API untuk sistem **WearIQ POS (AI-Powered Clothing Store Point of Sale & Inventory)** yang dikembangkan menggunakan **Node.js, Express 5, Sequelize ORM, PostgreSQL (Supabase), Supabase Storage, Multi-Model AI, dan OpenAPI 3.0 / Swagger UI**, serta di-deploy ke **Vercel Serverless** untuk memenuhi Project Akhir mata kuliah **Pengembangan Web Services (PWS) 2026**.

- **Pengembang:** Rafi Ammar Dinata (NIM: `20240140027`)
- **Program Studi:** Teknologi Informasi — Universitas Muhammadiyah Yogyakarta
- **Repositori GitHub:** https://github.com/rafiammar014/0027_WearIQPOS_PWS
- **URL Produksi (Vercel):** https://0027-wear-iqpos-pws.vercel.app
- **Swagger UI:** https://0027-wear-iqpos-pws.vercel.app/api-docs
- **OpenAPI JSON:** https://0027-wear-iqpos-pws.vercel.app/api-docs.json
- **Health Check:** https://0027-wear-iqpos-pws.vercel.app/health
- **Folder Bukti Pengujian (Google Drive):** https://drive.google.com/drive/folders/1jp8lYxY8bPOLJTPDdoTqe1EiDB369-DW

---

## Dokumen Perancangan (Pengumpulan)
- **Folder Google Drive (G-Docs-PWS):** https://drive.google.com/drive/folders/1R8F7G57GqV0V2e_3uZPEVVXnyP519NOv
- **Entity Relationship Diagram (ERD):** [ERD.png (Google Drive)](https://drive.google.com/file/d/1SXOKA6H278sjH1ZZy4NJZOI31Kwwxwr6/view)
- **Use Case Diagram:** [Use Case Diagram.png (Google Drive)](https://drive.google.com/file/d/1Beu9yKOlVY5m09_6kj_6gdf0hdEK4bcz/view)

| Entity Relationship Diagram (ERD) | Use Case Diagram |
| --- | --- |
| ![ERD WearIQ POS](https://drive.google.com/thumbnail?id=1SXOKA6H278sjH1ZZy4NJZOI31Kwwxwr6&sz=w1000) | ![Use Case Diagram WearIQ POS](https://drive.google.com/thumbnail?id=1Beu9yKOlVY5m09_6kj_6gdf0hdEK4bcz&sz=w1000) |

---

## Tech Stack & Arsitektur
- **Runtime & Framework:** Node.js, Express `5.x` (`index.js` mengekspor `app` untuk Vercel Serverless)
- **Database & ORM:** PostgreSQL Cloud (Supabase Session Pooler) + Sequelize ORM `6.x` (`dialectModule: pg`, SSL aktif)
- **Autentikasi & Sesi:** JWT (`access_token` + `refresh_token`), `bcryptjs`, tabel `user_sessions` (multi-device, hash SHA-256, rotasi atomik), RBAC (`OWNER` & `KASIR`)
- **File Storage:** Multer (`memoryStorage`, maks. **2 MB**, allowlist MIME + validasi *magic bytes* JPEG/PNG/WebP) + Supabase Storage bucket `product-images`
- **AI Analytics:** Multi-provider failover (`GEMINI_1` → `GEMINI_2` → `OPENAI`) dengan deadline total 40 detik & ringkasan error aman
- **Keamanan & Stabilitas:** `express-rate-limit` (`authLimiter`, `refreshLimiter`, `aiGenerateLimiter`), CORS allowlist (`CORS_ORIGINS`), security headers (`nosniff`, `DENY`, `no-referrer`), `trust proxy` Vercel
- **Dokumentasi:** OpenAPI `3.0.3` (`docs/openapi.js`) + Swagger UI via CDN `unpkg` (`swagger-ui-dist@5.18.2`) agar kompatibel dengan Vercel Serverless
- **Automated Testing:** Node.js built-in test runner (`node --test tests/*.test.js`)

### Struktur Folder
```text
├── config/          # Konfigurasi Sequelize, Supabase Storage, dan Multi-Model AI
├── controllers/     # Logika bisnis per modul (auth, dashboard, users, categories, products, transactions, ai)
├── docs/            # Spesifikasi OpenAPI 3.0.3 (openapi.js)
├── middleware/      # verifyToken, requireOwner/requireRole, rate limiter, multer upload
├── models/          # 7 model Sequelize & relasi (users, user_sessions, categories, product_variants, transactions, transaction_items, ai_insight_logs)
├── routes/          # Routing Express per modul & agregator routes/api.js
├── seeders/         # Skrip seed idempoten (seedDatabase.js)
├── tests/           # Suite pengujian otomatis (api, rateLimit, upload, swagger)
├── utils/           # Helper validasi, batas PostgreSQL, tanggal WIB, & paginasi
├── index.js         # Entrypoint aplikasi Express (lokal & Vercel)
└── vercel.json      # Konfigurasi routing Vercel Serverless
```

---

## Daftar Endpoint API (`30` path / `49` operasi)

> **Catatan Umum:**
> - Endpoint terproteksi memerlukan header `Authorization: Bearer <access_token>`.
> - Daftar `GET` pada `users`, `categories`, `products`, `transactions`, dan `ai-insights` mendukung **paginasi opsional** `?page=<n>&limit=<n>` (maks. `100`) dengan header respons `X-Total-Count`, `X-Page`, dan `X-Limit`.
> - Zona waktu bisnis harian (omzet, tren, invoice `INV-YYYYMMDD-XXX`, ekspor, agregasi AI) memakai **`Asia/Jakarta` (WIB)**.

| Modul | Method | Endpoint | Akses | Catatan |
| --- | --- | --- | --- | --- |
| **System** | `GET` | `/` | Publik | Status server, versi, dan timestamp |
| **System** | `GET` | `/health` | Publik | Cek konektivitas DB (`SELECT 1`), `200` / `503` aman |
| **System** | `GET` | `/api-docs` | Publik | Antarmuka Swagger UI (CDN `swagger-ui-dist`) |
| **System** | `GET` | `/api-docs.json` | Publik | Spesifikasi OpenAPI `3.0.3` mentah |
| **Auth** | `POST` | `/api/auth/register` | Publik | Rate limited; **`SEC-01`**: role selalu dipaksa `KASIR` |
| **Auth** | `POST` | `/api/auth/login` | Publik | Rate limited; login email/username + bcrypt |
| **Auth** | `POST` | `/api/auth/refresh` | Publik | `refreshLimiter`; rotasi atomik di `user_sessions` |
| **Auth** | `POST` | `/api/auth/logout` | Idempoten | Cabut sesi via `refresh_token` body atau Bearer token |
| **Auth** | `GET` | `/api/auth/me` | `OWNER`, `KASIR` | Profil pengguna yang sedang aktif |
| **Auth** | `PUT` | `/api/auth/password` | `OWNER`, `KASIR` | Ganti password & cabut seluruh sesi lain |
| **Dashboard** | `GET` | `/api/dashboard/summary` | `OWNER`, `KASIR` | Omzet & transaksi hari ini (WIB), stok kritis, tren %, 3 tx terakhir (exclude `VOID`) |
| **Users** | `GET` | `/api/users` | `OWNER` | Envelope `{ success, message, data }`; filter `search`, `role`, `include_inactive`, paginasi |
| **Users** | `POST` | `/api/users` | `OWNER` | Tambah akun staf baru (tanpa bocor `password_hash`/`refresh_token`) |
| **Users** | `PUT` | `/api/users/:id` | `OWNER` | Update staf; nonaktif/ganti role/ganti password mencabut seluruh sesi |
| **Users** | `DELETE` | `/api/users/:id` | `OWNER` | Proteksi akun sendiri (`400`); soft-delete bila punya riwayat |
| **Categories** | `GET` | `/api/categories` | `OWNER`, `KASIR` | Flat JSON + `total_produk` varian aktif (`required: false`), `q`/`search`, paginasi |
| **Categories** | `POST` | `/api/categories` | `OWNER` | Duplikat `nama_kategori` → `409` |
| **Categories** | `PUT` | `/api/categories/:id` | `OWNER` | Update parsial aman; tolak `name` spasi kosong (`400`) |
| **Categories** | `DELETE` | `/api/categories/:id` | `OWNER` | Ditolak `409` bila masih punya produk aktif/arsip |
| **Products** | `GET` | `/api/products` *(+ `/variants`)* | `OWNER`, `KASIR` | Filter `q`/`search`, `category_id`, `ukuran`/`size`, `low_stock`, `include_inactive` (`OWNER`), paginasi; `cost_price` disembunyikan dari `KASIR` |
| **Products** | `GET` | `/api/products/:id` *(+ `/variants/:id`)* | `OWNER`, `KASIR` | Detail varian; produk arsip hanya terlihat oleh `OWNER` |
| **Products** | `POST` | `/api/products` *(+ `/variants`)* | `OWNER` | Validasi `VALID_SIZES`, angka `>= 0`, SKU unik case-insensitive (`409`) |
| **Products** | `PUT` | `/api/products/:id` *(+ `/variants/:id`)* | `OWNER` | Update parsial & mendukung re-aktivasi arsip (`is_active: true`) |
| **Products** | `PATCH` | `/api/products/:id/restock` *(+ `/variants/:id/restock`)* | `OWNER` | Restock atomik (`FOR UPDATE`), terima `qty`/`added_stock`/`stock` |
| **Products** | `POST` | `/api/products/:id/image` *(+ `/variants/:id/image`)* | `OWNER` | `multipart/form-data` field `image` (maks. 2 MB, JPEG/PNG/WebP + *magic bytes*) |
| **Products** | `DELETE` | `/api/products/:id/image` *(+ `/variants/:id/image`)* | `OWNER` | Hapus gambar dari Storage (best-effort) & set `image_url: null` |
| **Products** | `DELETE` | `/api/products/:id` *(+ `/variants/:id`)* | `OWNER` | Soft-delete (`is_active: false`) bila pernah terjual, hard-delete bila belum |
| **Transactions** | `GET` | `/api/transactions` | `OWNER`, `KASIR` | Single query `include` (tanpa N+1); filter `q`, `start_date`, `end_date`, `cashier_id`, `payment_method`, `include_void`, paginasi |
| **Transactions** | `GET` | `/api/transactions/export` | `OWNER` | Envelope ekspor laporan (`ALL`/`TODAY`/`7D`/`30D` atau rentang tanggal WIB) |
| **Transactions** | `GET` | `/api/transactions/:id` | `OWNER`, `KASIR` | Detail transaksi dengan snapshot `nama_produk` |
| **Transactions** | `POST` | `/api/transactions` | `OWNER`, `KASIR` | Checkout atomik: harga/total/kembalian dari DB, lock ASC, advisory lock invoice WIB, snapshot `nama_produk` & `harga_modal` |
| **Transactions** | `PUT` | `/api/transactions/:id` | `OWNER`, `KASIR` | `{ message, data }`; `KASIR` hanya milik sendiri (`403`), transaksi `VOID` ditolak `409` |
| **Transactions** | `DELETE` | `/api/transactions/:id` | `OWNER` | **Soft-void** (`status='VOID'`, `voided_at`, `voided_by`), kembalikan stok atomik, double-void → `409` |
| **AI Insights** | `GET` | `/api/ai-insights` *(+ `/api/ai`)* | `OWNER` | Envelope `camelCase`; filter `q`/`search`, `tipe`/`type`, paginasi |
| **AI Insights** | `POST` | `/api/ai-insights/generate` *(+ `/api/ai/generate`)* | `OWNER` | `aiGenerateLimiter`; analisis 30 hari WIB (exclude `VOID`); `502` bila provider gagal |
| **AI Insights** | `GET` | `/api/ai-insights/:id` *(+ `/api/ai/:id`)* | `OWNER` | Detail log analisis AI |
| **AI Insights** | `PUT` | `/api/ai-insights/:id` *(+ `/api/ai/:id`)* | `OWNER` | Update parsial `judul_insight` / `catatan_owner` |
| **AI Insights** | `DELETE` | `/api/ai-insights/:id` *(+ `/api/ai/:id`)* | `OWNER` | Hapus log analisis AI |

---

## Keamanan & Integritas Data
- **`user_sessions` (Multi-Device Session):** `refresh_token` di-hash dengan **SHA-256** dan dirotasi atomik saat `/api/auth/refresh`; reuse token lama ditolak `401`.
- **`SEC-01` – `SEC-09`:** Registrasi publik dipaksa `KASIR`; harga/kasir/invoice pada checkout dihitung server; `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` terpisah tanpa fallback; password wajib hash `bcryptjs`; `verifyToken` cek `is_active` ke DB; rate limiter (`authLimiter`, `refreshLimiter`, `aiGenerateLimiter`); tidak ada `error.message` mentah pada respons `500`; CORS allowlist (`!origin` tetap diizinkan untuk klien mobile/cURL); penonaktifan/ganti role/ganti password mencabut seluruh sesi aktif.
- **`DAT-01` – `DAT-05`:** Advisory lock harian WIB untuk penomoran invoice `INV-YYYYMMDD-XXX`; proteksi kategori terikat & duplikat (`409`); filter `is_active: true` & validasi angka non-negatif; `FOR UPDATE` pada transaksi sebelum baca item & restock saat soft-void.
- **Skema & Constraint PostgreSQL Supabase:** 7 tabel berelasi dengan constraint `UNIQUE` dan `CHECK` aktif (terverifikasi 14+ baris constraint di Supabase termasuk `categories_nama_kategori_key`, `transactions_status_check`, dan keunikan `user_sessions.token_hash`), serta index pada foreign key dan kolom filter utama.

---

## Environment Variables
Seluruh daftar nama variabel mengacu pada [`.env.example`](.env.example) (jangan pernah commit nilai `.env` asli):

| Kategori | Nama Variabel |
| --- | --- |
| **Server & Proxy** | `PORT`, `NODE_ENV`, `TRUST_PROXY` |
| **Database** | `DATABASE_URL`, `DB_SSL` |
| **JWT** | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES`, `JWT_REFRESH_EXPIRES` |
| **Keamanan & Rate Limit** | `CORS_ORIGINS`, `AUTH_RATE_LIMIT_MAX`, `REFRESH_RATE_LIMIT_MAX`, `AI_RATE_LIMIT_MAX` |
| **Multi-Model AI** | `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_MODEL_1`, `GEMINI_MODEL_2`, `OPENAI_API_KEY`, `OPENAI_MODEL` |
| **Supabase Storage** | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` |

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
- **OWNER:** `owner@weariq.com` / `owner123`
- **KASIR:** `kasir@weariq.com` / `kasir123`

### Hasil Pengujian Otomatis (`npm test`)
- **40 / 40 tests PASS** (11 suites, `0 fail`, `~1.1s`) — mencakup `tests/api.test.js`, `tests/rateLimit.test.js`, `tests/upload.test.js`, dan `tests/swagger.test.js`.
- **Riwayat Git:** **31 commit** bertahap di branch `main` (melebihi target minimal 25 commit).

---

## Screenshot Bukti Pengujian (Produksi Vercel & Swagger UI)

Seluruh tangkapan layar disimpan terpisah di [Folder Google Drive — Last Project PWS](https://drive.google.com/drive/folders/1jp8lYxY8bPOLJTPDdoTqe1EiDB369-DW) agar ukuran repositori tetap ringan.

| Pengujian | Pratinjau |
| --- | --- |
| **Swagger UI — `GET /health` (`200 OK`, DB terkoneksi)** | ![GET /health](https://drive.google.com/thumbnail?id=1clbe8sQkHvEIrwjD1Fuja-JMfvD7xuW4&sz=w1000) |
| **Swagger UI — `POST /api/auth/login` (`200 OK`)** | ![POST /api/auth/login](https://drive.google.com/thumbnail?id=1Y2cXhyN7IGpVI0b7rvSu5_a6nNnRchf2&sz=w1000) |
| **Swagger UI — `GET /api/products` (`200 OK`, OWNER)** | ![GET /api/products](https://drive.google.com/thumbnail?id=1dkL0i8X4t12t07cptnQfUbRZjm9uKA10&sz=w1000) |
| **Swagger UI — `POST /api/products/1/image` (`200 OK`, Supabase Storage)** | ![POST /api/products/1/image](https://drive.google.com/thumbnail?id=1jgnyH_gCJjrP4UVT-NadYJ3_BWwU762B&sz=w1000) |

<details>
<summary>Lihat seluruh 16 tangkapan layar pengujian lainnya (Google Drive)</summary>

- [Screenshot 2026-12-26 083910.png](https://drive.google.com/file/d/1wSKqkKJJfAX-TTwRqe24tqLXYdvJ1Vni/view)
- [Screenshot 2026-12-26 083934.png](https://drive.google.com/file/d/1jEY2FJqH_h44joXpT21M0Y3jHWB1mjRf/view)
- [Screenshot 2026-12-26 084011.png](https://drive.google.com/file/d/1JfOzbpqjl20xt74MTeqcEnOMtAe96Ak3/view)
- [Screenshot 2026-12-26 084037.png](https://drive.google.com/file/d/1CRelsnjalXml_cym9En-XMSv452pvXup/view)
- [Screenshot 2026-12-26 084134.png](https://drive.google.com/file/d/1Yx_-xkDE6W1yY1PEZn5kjSN3JCKbWMKc/view)
- [Screenshot 2026-12-26 084659.png](https://drive.google.com/file/d/1SRbGyjLjPV7H1HhhpYozJvS5tOZvnGoo/view)
- [Screenshot 2026-12-26 084746.png](https://drive.google.com/file/d/1kcB7xc9r1XhxrhXmlY8JGRpt5FiyWDbb/view)
- [Screenshot 2026-12-26 084821.png](https://drive.google.com/file/d/1S5g5QWRr1g5jcrLqW-us5P_GhXlfoGJ2/view)
- [Screenshot 2026-12-26 084846.png](https://drive.google.com/file/d/1uyTKjrcu_YM1FY3gQcEfBuTZUnkF-FEP/view)
- [Screenshot 2026-12-26 085113.png](https://drive.google.com/file/d/1XsUhSbDdmb_ZdX4hIJBW1ewR5-IipJRZ/view)
- [Screenshot 2026-12-26 085134.png](https://drive.google.com/file/d/1qGn_xr_hLR_ljAgL24EijjzvkUZ6_kpI/view)
- [Screenshot 2026-12-26 090033.png](https://drive.google.com/file/d/12InblGWrXYbpnYsPF7-KSUrEzH4CsPjU/view)
- [Screenshot 2026-12-26 090045.png](https://drive.google.com/file/d/1xaKWQHSKGfMqUASuwg9gOSQBL4mkS3SO/view)
- [Screenshot 2026-12-26 090123.png](https://drive.google.com/file/d/11gX6gvittkvx3PKhkhCjgOA41Rt-Hkhj/view)
- [Screenshot 2026-12-26 090402.png](https://drive.google.com/file/d/1bXNkBeMxNHklXLW2g9g7yLKwhVCpbgnG/view)
- [Screenshot 2026-12-26 090516.png](https://drive.google.com/file/d/1VU1FuwuUHU8AvamD8hd7bIxYTYd9mJSN/view)

</details>

---

## Log Progress Pengerjaan (Milestone)
- [x] **Tahap 1:** Inisialisasi repositori, konfigurasi dependensi NPM, `.gitignore`, `.sequelizerc`, dan template `.env.example`
- [x] **Tahap 2:** Konfigurasi koneksi Sequelize ke Supabase & definisi 7 model relasional (`users`, `user_sessions`, `categories`, `product_variants`, `transactions`, `transaction_items`, `ai_insight_logs`)
- [x] **Tahap 3:** Implementasi Autentikasi JWT (Register, Login, Refresh Token rotasi atomik, Logout idempoten, Me, Ganti Password) & Middleware RBAC (`OWNER` / `KASIR`)
- [x] **Tahap 4:** Implementasi 5 modul CRUDS lengkap & Dashboard WIB (`users`, `categories`, `products` + restock atomik, `transactions` + soft-void & ekspor laporan, `ai-insights`)
- [x] **Tahap 5:** Integrasi Upload & Hapus Gambar Produk (`Multer` + Supabase Storage bucket `product-images`)
- [x] **Tahap 6:** Dokumentasi lengkap OpenAPI `3.0.3` / Swagger UI (`/api-docs` & `/api-docs.json`) serta suite automated test (`npm test` — `40/40 pass`)
- [x] **Tahap 7:** Deployment produksi di Vercel (`https://0027-wear-iqpos-pws.vercel.app`), pengujian live Swagger UI, & finalisasi README
