-- MIGRASI MINGGU 7: Konsolidasi kolom API dan dukungan biaya transaksi
-- Aman dijalankan ulang; tidak menghapus tabel, data, maupun mengubah ID.

ALTER TABLE master_assets
    ADD COLUMN IF NOT EXISTS ticker VARCHAR(20),
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS created_by INT REFERENCES users(user_id) ON DELETE CASCADE;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'master_assets'
          AND column_name = 'ticker_symbol'
    ) THEN
        EXECUTE $query$UPDATE master_assets SET ticker = ticker_symbol WHERE ticker IS NULL OR BTRIM(ticker) = ''$query$;
    END IF;
END $$;

UPDATE master_assets
SET ticker = 'ASSET-' || asset_id
WHERE ticker IS NULL OR BTRIM(ticker) = '';

ALTER TABLE master_assets ALTER COLUMN ticker SET NOT NULL;
ALTER TABLE master_assets ALTER COLUMN asset_name TYPE VARCHAR(150);
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'master_assets'
          AND column_name = 'ticker_symbol'
    ) THEN
        ALTER TABLE master_assets ALTER COLUMN ticker_symbol DROP NOT NULL;
    END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_master_assets_ticker_case_insensitive
    ON master_assets (UPPER(ticker));

ALTER TABLE transactions
    ADD COLUMN IF NOT EXISTS fee NUMERIC(18, 2) NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'transactions'
          AND column_name = 'total_amount_idr'
    ) THEN
        ALTER TABLE transactions ALTER COLUMN total_amount_idr DROP NOT NULL;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'transactions'
          AND column_name = 'total_amount'
    ) THEN
        ALTER TABLE transactions ADD COLUMN total_amount NUMERIC(18, 2) DEFAULT 0;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'transactions'
              AND column_name = 'total_amount_idr'
        ) THEN
            EXECUTE 'UPDATE transactions SET total_amount = total_amount_idr';
        END IF;
        UPDATE transactions SET total_amount = 0 WHERE total_amount IS NULL;
        ALTER TABLE transactions ALTER COLUMN total_amount SET DEFAULT 0;
        ALTER TABLE transactions ALTER COLUMN total_amount SET NOT NULL;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'wallets'
          AND column_name = 'balance'
    ) THEN
        ALTER TABLE wallets ADD COLUMN balance NUMERIC(18, 2) NOT NULL DEFAULT 0;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'wallets'
              AND column_name = 'cash_balance_idr'
        ) THEN
            EXECUTE 'UPDATE wallets SET balance = cash_balance_idr';
        END IF;
    END IF;
END $$;

ALTER TABLE wallets
    ADD COLUMN IF NOT EXISTS platform_name VARCHAR(100) NOT NULL DEFAULT 'Umum',
    ADD COLUMN IF NOT EXISTS currency VARCHAR(3) NOT NULL DEFAULT 'IDR',
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX IF NOT EXISTS uq_wallets_user_wallet_name
    ON wallets (user_id, wallet_name);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'watchlists'
          AND column_name = 'target_price'
    ) THEN
        ALTER TABLE watchlists ADD COLUMN target_price NUMERIC(18, 2);
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'watchlists'
              AND column_name = 'target_buy_price'
        ) THEN
            EXECUTE 'UPDATE watchlists SET target_price = target_buy_price';
        END IF;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'watchlists'
          AND column_name = 'notes'
    ) THEN
        ALTER TABLE watchlists ADD COLUMN notes TEXT;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'watchlists'
              AND column_name = 'analysis_notes'
        ) THEN
            EXECUTE 'UPDATE watchlists SET notes = analysis_notes';
        END IF;
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'watchlists'
          AND column_name = 'target_buy_price'
    ) THEN
        EXECUTE 'UPDATE watchlists SET target_price = target_buy_price WHERE target_price IS NULL';
    END IF;
END $$;

ALTER TABLE watchlists
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX IF NOT EXISTS uq_watchlists_user_asset
    ON watchlists (user_id, asset_id);
