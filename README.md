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
- **Dokumentasi & Deployment:** Swagger UI (`openapi.json`) + Vercel Serverless

---

## Log Progress Pengerjaan (Bertahap)
- [x] **Tahap 1:** Inisialisasi repositori, konfigurasi dependensi NPM, `.gitignore`, `.sequelizerc`, dan template `.env.example`
- [ ] **Tahap 2:** Konfigurasi koneksi Sequelize ke Supabase & definisi 6 model relasional (`users`, `categories`, `product_variants`, `transactions`, `transaction_items`, `ai_insight_logs`)
- [ ] **Tahap 3:** Implementasi Autentikasi JWT (Register, Login, Refresh Token, Logout) & Middleware RBAC (`OWNER` / `KASIR`)
- [ ] **Tahap 4:** Implementasi 5 modul CRUDS lengkap & Dashboard WIB (Users, Categories, Products + Restock atomik, Transactions + Export CSV, AI Insights)
- [ ] **Tahap 5:** Integrasi Upload Gambar Produk (`Multer` + Supabase Storage)
- [ ] **Tahap 6:** Dokumentasi lengkap Swagger / OpenAPI (`/api-docs`) & Deployment produksi di Vercel