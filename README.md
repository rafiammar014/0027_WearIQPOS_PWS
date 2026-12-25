# 0027_WearIQPOS_PWS — WearIQ POS Backend REST API

Backend REST API untuk sistem **WearIQ POS (AI-Powered Clothing Store Point of Sale & Inventory)** yang dikembangkan menggunakan **Node.js, Express.js, Sequelize ORM, PostgreSQL (Supabase), Swagger/OpenAPI**, dan di-deploy ke **Vercel** untuk memenuhi Project Akhir mata kuliah **Pengembangan Web Services (PWS) 2026**.

- **Pengembang:** Rafi Ammar Dinata (NIM: 20240140027)
- **Program Studi:** Teknologi Informasi — Universitas Muhammadiyah Yogyakarta
- **Dokumentasi Swagger UI:** `/api-docs`

---

## Arsitektur & Teknologi
- **Runtime & Framework:** Node.js, Express.js
- **Database & ORM:** PostgreSQL (Supabase Cloud) + Sequelize ORM
- **Autentikasi & Otorisasi:** JWT (Access Token + Refresh Token), `bcryptjs`, RBAC (`OWNER` & `KASIR`)
- **Integrasi AI:** Multi-Model AI Auto-Failover (Google Gemini API & OpenAI API)
- **File Storage:** Multer + Supabase Storage
- **Dokumentasi & Deployment:** Swagger UI (`docs/openapi.js` / `GET /api-docs.json`) + Vercel Serverless

---

## Log Progress Pengerjaan (Bertahap)
- [x] **Tahap 1:** Inisialisasi repositori, konfigurasi dependensi NPM, `.gitignore`, `.sequelizerc`, dan template `.env.example`
- [x] **Tahap 2:** Konfigurasi koneksi Sequelize ke Supabase & definisi 7 model relasional (`users`, `user_sessions`, `categories`, `product_variants`, `transactions`, `transaction_items`, `ai_insight_logs`)
- [x] **Tahap 3:** Implementasi Autentikasi JWT (Register, Login, Refresh Token rotasi atomik, Logout idempoten, Me, Ganti Password) & Middleware RBAC (`OWNER` / `KASIR`)
- [x] **Tahap 4:** Implementasi 5 modul CRUDS lengkap & Dashboard WIB (`users`, `categories`, `products` + restock atomik, `transactions` + soft-void & ekspor laporan, `ai-insights`)
- [x] **Tahap 5:** Integrasi Upload & Hapus Gambar Produk (`Multer` + Supabase Storage bucket `product-images`)
- [x] **Tahap 6:** Dokumentasi lengkap OpenAPI 3.0 / Swagger UI (`/api-docs` & `/api-docs.json`) serta suite automated test (`npm test` — 40/40 pass)
- [ ] **Tahap 7:** Deployment produksi di Vercel, pengujian URL live, & finalisasi README