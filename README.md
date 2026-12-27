# PortfoBalance REST API + Swagger (PWS)

Backend REST API **PortfoBalance** menggunakan Express.js, PostgreSQL (Supabase), Sequelize ORM, autentikasi JWT (Access Token & Refresh Token), RBAC (`ADMIN` / `INVESTOR`), dokumentasi Swagger/OpenAPI, serta fitur bonus **Asisten Chatbot PortfoBalance**.

- **Nama:** Muhammad Daffa Azakki
- **NIM:** 20240140071
- **Kelas:** B (Semester 5)
- **Mata Kuliah:** Pengembangan Web Service (PWS)

## Tautan Proyek & Pengumpulan

- **GitHub Repository:** https://github.com/MuhammadDaffaAzakki/0071_PortfoBalance_PWS
- **Production API (Vercel):** https://0071portfobalancepws.vercel.app
- **Swagger UI:** https://0071portfobalancepws.vercel.app/api-docs
- **OpenAPI JSON:** https://0071portfobalancepws.vercel.app/openapi.json
- **Chatbot Web UI (Bonus):** https://0071portfobalancepws.vercel.app/chat
- **ERD & Use Case Diagram (Google Docs):** https://docs.google.com/document/d/1xbxO_woUYj6U0S7j8NX-CAfOxFtnecwfVPabbPcDCec/edit?usp=sharing

> **Catatan ERD & Use Case:** Diagram ERD dan Use Case pada Google Docs telah disesuaikan dengan implementasi aktual backend PWS (PostgreSQL/Supabase & Sequelize ORM) yang mencakup 9 tabel (`users`, `refresh_tokens`, `asset_categories`, `master_assets`, `wallets`, `portfolio_holdings`, `transactions`, `allocation_targets`, `watchlists`), pemisahan RBAC (`ADMIN`/`INVESTOR`), serta fitur bonus `POST /api/chatbot` & `/chat`.

## Teknologi Utama

- **Runtime & Framework:** Node.js, Express.js (`^5.3.0`)
- **Database & ORM:** PostgreSQL (Supabase Transaction Pooler), `pg`, Sequelize ORM (`^6.37.8`)
- **Keamanan & Autentikasi:** JWT (`jsonwebtoken`), `bcryptjs`, RBAC (`ADMIN` / `INVESTOR`), validasi input, rate limiter login
- **Dokumentasi API:** OpenAPI 3.0.3 & Swagger UI v5.36.0 (CDN jsDelivr)
- **Deployment:** Vercel Serverless (`vercel.json`)

## Progress Pengembangan

- **Pondasi & Skema Awal (`schema.sql`):** Setup Express.js, arsitektur modular, dan tabel inti portofolio.
- **Autentikasi & Keamanan (`migration_week4.sql`):** Implementasi Register/Login JWT (access & refresh token + `revoked_at`), hashing `bcrypt`, RBAC (`ADMIN`/`INVESTOR`), dan rate limiter login.
- **CRUD & Logika Bisnis (`migration_week5.sql` s.d. `migration_week7.sql`):** Modul Wallets, Asset Categories, Master Assets, Transactions & Holdings (validasi mata uang & transaksi atomik), Rebalancing (kurs live Frankfurter API), dan Watchlists.
- **Optimasi & Kepatuhan SRS (`migration_srs_indexes.sql`):** Penambahan index database, penguncian tulis master data (`asset-categories` & `master-assets`) khusus `ADMIN`, serta `srsCompliance.test.js` (25/25 lulus).
- **Dokumentasi, Deployment & Bonus:** Swagger/OpenAPI 3.0.3 (34 operasi), deploy Vercel + Supabase PostgreSQL, serta fitur bonus Asisten Chatbot (`/api/chatbot` & `/chat`).

## Menjalankan di Lokal

1. Clone repositori dan masuk ke folder proyek:
   ```bash
   git clone https://github.com/MuhammadDaffaAzakki/0071_PortfoBalance_PWS.git
   cd 0071_PortfoBalance_PWS
   ```
2. Install dependensi:
   ```bash
   npm install
   ```
3. Salin `.env.example` menjadi `.env`, lalu isi konfigurasi PostgreSQL/Supabase (`POSTGRES_URL` atau variabel `DB_*`) dan secret JWT (`JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_EXPIRES`).
4. Jalankan seluruh skrip SQL di folder `database/` secara berurutan pada database PostgreSQL/Supabase (`schema.sql`, `migration_week4.sql` s.d. `migration_week7.sql`, dan `migration_srs_indexes.sql`).
5. Jalankan server:
   ```bash
   npm start
   ```
   Untuk mode pengembangan dengan auto-reload:
   ```bash
   npm run dev
   ```
6. Akses di browser:
   - Root API: `http://localhost:3000`
   - Swagger UI: `http://localhost:3000/api-docs`
   - OpenAPI JSON: `http://localhost:3000/openapi.json`
   - Chatbot UI: `http://localhost:3000/chat`

## Pengujian Melalui Swagger UI

1. Buka `/api-docs`.
2. Gunakan `POST /auth/register`, klik **Try it out**, isi data akun, lalu **Execute**.
3. Gunakan `POST /auth/login` dengan email dan password yang sama, lalu salin nilai **access token** dari response.
4. Klik tombol **Authorize** di pojok kanan atas, masukkan token saja (tanpa awalan `Bearer `), klik **Authorize**, lalu **Close**.
5. Uji endpoint CRUDS lainnya sesuai kebutuhan (`wallets`, `asset-categories`, `master-assets`, `transactions`, `rebalancing`, `watchlists`). Endpoint tulis pada `asset-categories` dan `master-assets` dibatasi oleh role `ADMIN`.

## Daftar Grup Endpoint

Terdapat **34 operasi OpenAPI** yang terdokumentasi di `/openapi.json`, ditambah **fitur bonus Chatbot**:

| Grup | Base Path | Operasi | Keterangan |
| :--- | :--- | :---: | :--- |
| Auth | `/api/auth` | 5 | `register`, `login`, `refresh`, `logout`, `me` |
| Wallets | `/api/wallets` | 5 | CRUDS dompet/akun sekuritas |
| Asset Categories | `/api/asset-categories` | 5 | Read (`ADMIN`/`INVESTOR`), Write (`ADMIN`) |
| Master Assets | `/api/master-assets` | 5 | Read (`ADMIN`/`INVESTOR`), Write (`ADMIN`) |
| Transactions & Holdings | `/api/transactions` | 6 | CRUDS transaksi + `GET /holdings` |
| Rebalancing | `/api/rebalancing` | 4 | Kurs USD→IDR (Frankfurter API), target alokasi, & ringkasan rebalancing |
| Watchlists | `/api/watchlists` | 4 | Daftar pantau aset & proteksi duplikat |
| Chatbot (Bonus) | `/api/chatbot` & `/chat` | 1 API + UI | Asisten PortfoBalance mode umum & personal (JWT opsional) |

## Struktur Proyek & Requirement

- `index.js` : Entry point Express; memasang dokumentasi Swagger sebelum koneksi DB, melayani `/chat` & `/api/chatbot`, serta mengekspor `app` untuk Vercel.
- `config/` : Konfigurasi koneksi PostgreSQL/Supabase (`db.js`) dan Sequelize (`sequelize.js`).
- `models/index.js` : Definisi 8 model relasional Sequelize (`users`, `asset_categories`, `master_assets`, `wallets`, `portfolio_holdings`, `transactions`, `allocation_targets`, `watchlists`) beserta asosiasinya.
- `routes/`, `controllers/`, `services/`, `repositories/`, `middleware/` : Arsitektur backend terpisah (termasuk autentikasi JWT, RBAC, validasi transaksi atomik, dan rate limiter login).
- `docs/openapi.json` & `docs/swagger.js` : Spesifikasi OpenAPI 3.0.3 dan antarmuka Swagger UI via jsDelivr CDN.
- `public/chat.html` : Antarmuka web responsif untuk bonus Asisten Chatbot PortfoBalance.
- `database/` : DDL `schema.sql` serta migrasi `migration_week4.sql` s.d. `migration_week7.sql` dan `migration_srs_indexes.sql`.
- `.env.example` : Contoh konfigurasi environment tanpa kredensial asli.
- `vercel.json` : Konfigurasi deployment serverless Vercel.

## Deployment Vercel

Repositori terhubung ke Vercel (`0071portfobalancepws.vercel.app`). Pastikan Environment Variables berikut sudah diatur pada dashboard Vercel:

- `POSTGRES_URL` (connection string Supabase Transaction Pooler port `6543`)
- `JWT_SECRET`
- `JWT_REFRESH_SECRET`
- `JWT_EXPIRES` (contoh: `15m`)
- `GEMINI_API_KEY` *(opsional, jika tidak diisi chatbot otomatis menggunakan mode `rule-based`)*

Aset Swagger UI v5.36.0 dimuat melalui jsDelivr CDN sehingga tidak menambah dependensi npm dan membutuhkan akses internet pada browser.

## Pengujian Otomatis

- **Smoke Test Swagger & Keamanan Dasar:**
  ```bash
  npm test
  ```
  Memeriksa HTTP 200 pada `/api-docs` dan `/openapi.json`, kelengkapan 34 operasi OpenAPI, proteksi endpoint privat tanpa token (`401`), dan validasi login kosong (`401`).
- **Uji Kepatuhan SRS & Aturan Bisnis:**
  ```bash
  npm run test:srs
  ```
  Menjalankan unit & compliance test pada aturan bisnis dan keamanan SRS.

> **Keamanan Repositori:** Folder `node_modules` dan file `.env` tidak diunggah ke GitHub. Seluruh kredensial database dan secret JWT hanya disimpan pada environment lokal dan Vercel.

## Catatan Keamanan & Batas Pengujian

- Mode default chatbot adalah `rule-based` dengan sanitasi tampilan (`textContent`) dan query terparameterisasi (`$1`) sehingga aman dari XSS, SQL injection, maupun prompt injection pada mode default.
- `loginRateLimiter` berjalan di memori proses; pada lingkungan serverless Vercel nilainya dapat ter-reset saat terjadi *cold start*.
