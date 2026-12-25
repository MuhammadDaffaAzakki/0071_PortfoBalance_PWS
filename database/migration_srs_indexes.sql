-- ==========================================================
-- MIGRASI MINGGU 8 (AUDIT SRS): UNIQUE INDEX CASE-INSENSITIVE & TRIM
-- Aman dijalankan ulang (idempotent) di pgAdmin 4
-- ==========================================================

-- 1. Dompet unik per user secara case-insensitive & trim
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallets_user_wallet_name_ci
    ON wallets (user_id, LOWER(BTRIM(wallet_name)));

-- 2. Kategori aset unik secara case-insensitive & trim
CREATE UNIQUE INDEX IF NOT EXISTS uq_asset_categories_name_ci
    ON asset_categories (LOWER(BTRIM(category_name)));

-- 3. Master aset (ticker) unik global secara case-insensitive & trim
CREATE UNIQUE INDEX IF NOT EXISTS uq_master_assets_ticker_ci
    ON master_assets (LOWER(BTRIM(ticker)));

-- 4. Email pengguna unik secara case-insensitive & trim
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_ci
    ON users (LOWER(BTRIM(email)));

-- 5. Watchlist unik per (user_id, asset_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_watchlists_user_asset
    ON watchlists (user_id, asset_id);
