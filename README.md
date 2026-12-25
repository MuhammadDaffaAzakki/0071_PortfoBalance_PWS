# 0071_API_PortfoBalance
**Backend REST API untuk Aplikasi Manajemen Portofolio Multi-Aset dan Perencanaan Rebalancing**

Proyek Tugas Akhir Mata Kuliah Pengembangan Aplikasi Mobile (2026) — Program Studi Teknologi Informasi, Universitas Muhammadiyah Yogyakarta (UMY).

- **Nama:** Muhammad Daffa Azakki
- **NIM:** 20240140071
- **Tema:** Keuangan
- **Mobile Repository:** [0071_PortfoBalance](https://github.com/MuhammadDaffaAzakki/0071_PortfoBalance)

---

## 1. Deskripsi Singkat
`0071_API_PortfoBalance` adalah layanan Backend REST API berbasis **Node.js**, **Express**, dan **PostgreSQL** yang menangani autentikasi pengguna (JWT Access Token, Refresh Token, & RBAC), katalog instrumen investasi *hybrid* (global & kustom), pencatatan kepemilikan aset lintas sekuritas, riwayat transaksi, konversi kurs mata uang *real-time*, *watchlist* aset, serta kalkulasi *rebalancing* untuk aplikasi Android **PortfoBalance**.

## 2. Teknologi yang Digunakan
- **Runtime & Framework:** Node.js, Express.js (`nodemon` untuk pengembangan)
- **Database:** PostgreSQL (`pg` connection pool & transaksi ACID `BEGIN`/`COMMIT`/`ROLLBACK`)
- **Keamanan & Autentikasi:** JSON Web Token (`jsonwebtoken`), `bcryptjs`, `crypto` (SHA-256 token hashing), Role-Based Access Control (`ADMIN` & `INVESTOR`)
- **External API:** Frankfurter API (kurs nilai tukar `USD` ke `IDR` dengan *in-memory cache* 1 jam dan nilai *fallback*)
- **Konfigurasi:** `dotenv`, `cors`

## 3. Cara Menjalankan Server Secara Lokal
1. Clone repositori ini:
   ```bash
   git clone https://github.com/MuhammadDaffaAzakki/0071_API_PortfoBalance.git
   ```
2. Masuk ke direktori proyek dan pasang *dependencies*:
   ```bash
   cd 0071_API_PortfoBalance
   npm install
   ```
3. Salin file `.env.example` menjadi `.env`, lalu sesuaikan konfigurasi koneksi PostgreSQL (`DB_USER`, `DB_PASSWORD`, `DB_NAME`) dan `JWT_SECRET`.
4. Buat database `portfobalance_db` di PostgreSQL dan jalankan `database/schema.sql`, `database/migration_week4.sql`, `database/migration_week5.sql`, `database/migration_week6.sql`, lalu `database/migration_week7.sql` secara berurutan.
5. Jalankan server:
   ```bash
   npm run dev
   ```
   atau:
   ```bash
   npm start
   ```
   Server akan berjalan di `http://localhost:3000`.

## 4. Daftar Endpoint Tersedia
### Autentikasi & Profil
- `GET /` — Cek status server REST API
- `POST /api/auth/register` — Registrasi akun baru; role selalu `INVESTOR` (nama/email wajib, password minimal 8 karakter dengan huruf dan angka)
- `POST /api/auth/login` — Autentikasi pengguna dan penerbitan *Access Token* serta *Refresh Token*
- `POST /api/auth/refresh` — Memperbarui *Access Token* menggunakan *Refresh Token*
- `POST /api/auth/logout` — Mencabut (*revoke*) *Refresh Token* aktif saat pengguna keluar
- `GET /api/auth/me` — Mengambil data profil pengguna aktif (memerlukan header `Authorization: Bearer <token>`)

### Dompet Sekuritas (Wallets)
- `GET /api/wallets` — Mengambil dan mencari (`?q=&currency=`) daftar dompet sekuritas milik pengguna
- `GET /api/wallets/:id` — Mengambil detail dompet sekuritas berdasarkan ID
- `POST /api/wallets` — Menambahkan dompet sekuritas baru
- `PUT /api/wallets/:id` — Memperbarui data dan saldo kas dompet sekuritas
- `DELETE /api/wallets/:id` — Menghapus dompet sekuritas (ditolak jika sudah memiliki transaksi)

### Kategori & Master Aset (Katalog Hybrid RBAC)
- `GET /api/asset-categories` — Mengambil daftar kategori aset (`ADMIN` & `INVESTOR`)
- `GET /api/asset-categories/:id` — Mengambil detail kategori aset berdasarkan ID (`ADMIN` & `INVESTOR`)
- `POST /api/asset-categories` — Menambahkan kategori aset baru (khusus `ADMIN`)
- `PUT /api/asset-categories/:id` — Memperbarui kategori aset (khusus `ADMIN`)
- `DELETE /api/asset-categories/:id` — Menghapus kategori aset (khusus `ADMIN`)
- `GET /api/master-assets` — Mengambil dan mencari (`?q=&category_id=&currency=`) katalog aset global dan aset kustom milik pengguna
- `GET /api/master-assets/:id` — Mengambil detail instrumen aset berdasarkan ID
- `POST /api/master-assets` — Menambahkan aset global (`ADMIN`) atau instrumen kustom milik pengguna (`INVESTOR`) dengan harga pasar opsional
- `PUT /api/master-assets/:id` — Memperbarui aset global (`ADMIN`) atau instrumen kustom milik sendiri (`INVESTOR`)
- `DELETE /api/master-assets/:id` — Menghapus aset global (`ADMIN`) atau instrumen kustom milik sendiri (`INVESTOR`)

### Transaksi & Kepemilikan Portofolio
- `GET /api/transactions` — Mengambil riwayat transaksi dengan pencarian dan filter (`?q=&type=&wallet_id=&asset_id=`)
- `GET /api/transactions/holdings` — Mengambil ringkasan kepemilikan aset aktif, `average_buy_price`, dan valuasi memakai harga transaksi `BUY`/`SELL` terbaru; `valuation_price` menggantikan acuan `master_assets.current_price`
- `GET /api/transactions/:id` — Mengambil detail transaksi berdasarkan ID
- `POST /api/transactions` — Mencatat transaksi baru (`BUY`, `SELL`, `DIVIDEND`) serta memperbarui saldo kas dompet otomatis
- `PUT /api/transactions/:id` — Memperbarui transaksi dan menyesuaikan ulang saldo kas dompet
- `DELETE /api/transactions/:id` — Menghapus transaksi dan mengembalikan perubahan saldo kas dompet

### Target Alokasi & Rebalancing Engine
- `GET /api/rebalancing/exchange-rate` — Mengambil kurs *real-time* `USD` ke `IDR` dari Frankfurter API (*cache* 1 jam, *fallback* `16000`)
- `GET /api/rebalancing/targets` — Mengambil daftar target alokasi per kategori milik pengguna
- `PUT /api/rebalancing/targets` — Menyimpan/memperbarui (*upsert*) daftar target alokasi (total maksimal `100%`)
- `GET /api/rebalancing/summary` — Mengembalikan `total_cash_idr`, `total_assets_idr`, dan `total_portfolio_idr`; `is_target_complete` menentukan apakah saran nominal dihitung. Jika lengkap, status alokasi `Kelebihan` / `Kekurangan` / `Seimbang` memakai ambang tetap ±1 poin persentase.

### Watchlist Aset
- `GET /api/watchlists` — Mengambil daftar pantauan instrumen milik pengguna (mendukung `?q=`)
- `POST /api/watchlists` — Menambahkan aset ke watchlist (`asset_id`, `target_buy_price` wajib > 0, `analysis_notes` opsional maksimal 1000 karakter)
- `PUT /api/watchlists/:id` — Memperbarui harga target atau catatan item watchlist milik pengguna
- `DELETE /api/watchlists/:id` — Menghapus item watchlist milik pengguna

## 5. Catatan Kontrak Android dan Migrasi SRS
- Prefix seluruh endpoint tetap `/api/` dan ID tabel tidak berubah. Akses investor-only pada wallets, transactions, rebalancing, dan watchlists menolak token `ADMIN` dengan `403`; tulis kategori aset hanya untuk `ADMIN`.
- Aset kustom investor tetap didukung. Investor dapat membuat aset kustom dan hanya memperbarui/menghapus aset yang dibuatnya; aset katalog global hanya dapat diubah/dihapus `ADMIN`.
- Request watchlist menerima field lama `target_price`/`notes` dan field SRS `target_buy_price`/`analysis_notes`. Respons mempertahankan `target_price`/`notes` serta menambahkan alias SRS `target_buy_price`/`analysis_notes`.
- Target alokasi menerima `target_percent` maupun `target_percentage`; respons mengirim keduanya, serta `actual_percent` sebagai alias `actual_percentage`. Ringkasan menambahkan `total_cash_idr`, `total_assets_idr`, `total_portfolio_idr`, `is_target_complete`, `notes`, dan `adjustment_amount_idr`. Saat target belum tepat 100%, nominal penyesuaian bernilai `null` dan `action` bernilai `BELUM_LENGKAP`; saat lengkap, `status` bernilai `Kelebihan`, `Kekurangan`, atau `Seimbang`.
- Data holdings tidak lagi mengirim `current_price`/`has_market_price`; keduanya digantikan `valuation_price` dan `has_transaction_price`, dengan nilai berasal dari transaksi `BUY`/`SELL` terbaru. Respons kurs menyertakan `date`.
- Semua kegagalan login memakai HTTP `401` dan pesan umum `Email atau password salah`. Pendaftaran dengan kredensial lemah ditolak `400`, sedangkan email yang sudah terdaftar ditolak `409`.
- Jalankan `database/migration_week7.sql` di pgAdmin 4 setelah migrasi Minggu 6. Skrip aman dijalankan ulang, mempertahankan data/ID, menyelaraskan kolom ticker/nominal lama, dan menjamin kolom `transactions.fee` tersedia dengan default `0`.

---

## 6. Progress Mingguan (Weekly Progress)

Berikut adalah linimasa pengembangan backend **PortfoBalance** berdasarkan riwayat git commit:

### 🗓️ Minggu 1 — Pertemuan 9 (25 November 2026)
- **Inisialisasi & Setup Lingkungan Backend** ( `c61b9ce` ): Inisialisasi proyek Node.js dan Express, pemasangan *dependencies* utama (`express`, `pg`, `cors`, `dotenv`, `bcryptjs`, `jsonwebtoken`), konfigurasi `.gitignore`, serta template `.env.example`.

### 🗓️ Minggu 2 — Pertemuan 10 (25 November 2026)
- **Skema Database PostgreSQL** ( `6d6d985` ): Pembuatan skrip DDL 8 tabel relasional (`users`, `asset_categories`, `master_assets`, `wallets`, `portfolio_holdings`, `transactions`, `allocation_targets`, `watchlists`) beserta data awal (*seeding*) kategori dan instrumen investasi.
- **Koneksi Database & Autentikasi JWT** ( `167dc80` ): Konfigurasi *connection pool* PostgreSQL (`config/db.js`) serta pembuatan *endpoint* `POST /api/auth/register` (dengan *hashing* `bcryptjs`) dan `POST /api/auth/login` (penerbitan token JWT).

### 🗓️ Minggu 3 — Pertemuan 11 (2 Desember 2026)
- **Middleware Autentikasi JWT & Endpoint Profil** ( `4f568bb` ): Pembuatan *middleware* `verifyToken` (`middleware/authMiddleware.js`) untuk memvalidasi *Bearer Token* pada *request* terproteksi serta penambahan *endpoint* `GET /api/auth/me` untuk mengambil profil pengguna aktif dan mendukung integrasi sesi login aplikasi Android.

### 🗓️ Minggu 4 — Pertemuan 12 (9 Desember 2026)
- **Migrasi Tabel Refresh Token & Pembaruan Wallets** ( `7e4a32b` ): Pembuatan tabel `refresh_tokens` untuk penyimpanan *hash* token penyegar serta penambahan kolom `currency` (`IDR`/`USD`), `notes`, dan `updated_at` pada tabel `wallets`.
- **Mekanisme Refresh Token & Logout** ( `a69890c` ): Pembaruan autentikasi JWT menjadi *Access Token* (15 menit) dan *Refresh Token* (7 hari) beserta penambahan *endpoint* `POST /api/auth/refresh` dan `POST /api/auth/logout`.
- **Lapisan Repository Dompet Sekuritas** ( `92622cb` ): Pembuatan `repositories/walletRepository.js` untuk kueri PostgreSQL terisolasi per pengguna, pencarian kata kunci (`ILIKE`), filter mata uang, dan pengecekan relasi transaksi.
- **Lapisan Service & Controller Wallets** ( `eb36d7e` ): Implementasi `walletService.js` dan `walletController.js` untuk validasi aturan bisnis dompet sekuritas (`REQ-16` sampai `REQ-22`).
- **Rute Endpoint CRUDS Wallets** ( `3a43201` ): Pendaftaran rute terproteksi JWT `/api/wallets` (`GET`, `POST`, `PUT`, `DELETE`) pada `routes/walletRoutes.js` dan `index.js`.

### 🗓️ Minggu 5 — Pertemuan 13 (16 Desember 2026)
- **Penyesuaian Skema Wallets & Listener Server** ( `95e5b46`, `28af420`, `783915a` ): Penyelarasan kolom tabel `wallets` pada migrasi SQL, pengikatan listener server ke `0.0.0.0` agar dapat diakses emulator/perangkat lokal, serta penambahan skrip `npm start` dan `npm run dev` (`nodemon`) pada `package.json`.
- **Migrasi Database & Repository Master Aset** ( `5a708ae` ): Pembuatan skrip migrasi Minggu ke-5 dan `repositories/assetRepository.js` untuk operasi CRUDS kategori dan instrumen investasi.
- **Service, Controller & Rute RBAC Master Aset** ( `1036652`, `fe5e1c3` ): Implementasi `assetService.js`, `assetController.js`, dan *middleware* RBAC pada `routes/assetRoutes.js` untuk endpoint `/api/asset-categories` dan `/api/master-assets`.
- **Repository, Service & Controller Transaksi Portofolio** ( `748d02e`, `fc0a84d` ): Implementasi pencatatan transaksi (`BUY`, `SELL`, `DIVIDEND`) berbasis transaksi database ACID (`BEGIN`/`COMMIT`/`ROLLBACK`) yang memperbarui saldo dompet otomatis serta menyediakan ringkasan kepemilikan aset (`/api/transactions/holdings`).
- **Katalog Hybrid Global-Kustom, Fallback Valuasi & Dokumentasi** ( `4d2c58d`, `0265d98`, `bf50a92` ): Pengembangan dukungan instrumen kustom per investor (`created_by`) tanpa memengaruhi katalog global Admin, pembukaan akses baca kategori aset untuk investor, penerapan *fallback* valuasi acuan harga beli rata-rata ketika harga pasar belum diatur (`0`), serta pembaruan `README.md`.

### 🗓️ Minggu 6 — Pertemuan 14 (23 Desember 2026)
- **Rebalancing Engine, Kurs Frankfurter API & Watchlist** ( `d50a606` ): Penambahan skrip `database/migration_week6.sql` untuk tabel `allocation_targets` dan `watchlists`, *service* kurs `USD` ke `IDR` *real-time* dari Frankfurter API (`services/exchangeRateService.js`, *cache* 1 jam & *fallback* `16000`), modul lengkap Target Alokasi & Rebalancing (`/api/rebalancing` dengan kalkulasi aksi `BELI` / `JUAL` / `TAHAN`), modul Watchlist Aset (`/api/watchlists` dengan validasi kepemilikan & pencegahan duplikat `409`), serta registrasi rute pada `index.js` yang telah lolos *syntax check* dan *smoke test* logika.
