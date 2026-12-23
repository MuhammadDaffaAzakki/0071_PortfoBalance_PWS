-- ==========================================================
-- MIGRASI MINGGU 6: KURS, TARGET ALOKASI & WATCHLIST ASET
-- Aman dijalankan ulang (idempotent) di pgAdmin 4
-- ==========================================================

-- 1. Tabel Target Alokasi Portofolio (allocation_targets)
CREATE TABLE IF NOT EXISTS allocation_targets (
    target_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    category_id INT NOT NULL REFERENCES asset_categories(category_id) ON DELETE CASCADE,
    target_percentage NUMERIC(5, 2) NOT NULL CHECK (target_percentage >= 0 AND target_percentage <= 100),
    drift_tolerance NUMERIC(5, 2) NOT NULL DEFAULT 5.00 CHECK (drift_tolerance >= 0 AND drift_tolerance <= 100),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, category_id)
);

ALTER TABLE allocation_targets
    ADD COLUMN IF NOT EXISTS drift_tolerance NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

DO $$
BEGIN
    -- Pastikan constraint range drift_tolerance (0..100) tersedia
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'allocation_targets'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%drift_tolerance%'
    ) THEN
        ALTER TABLE allocation_targets
            ADD CONSTRAINT chk_allocation_targets_drift_tolerance
            CHECK (drift_tolerance >= 0 AND drift_tolerance <= 100);
    END IF;

    -- Pastikan constraint range target_percentage (0..100) tersedia
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'allocation_targets'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%target_percentage%'
    ) THEN
        ALTER TABLE allocation_targets
            ADD CONSTRAINT chk_allocation_targets_target_percentage
            CHECK (target_percentage >= 0 AND target_percentage <= 100);
    END IF;

    -- Pastikan unique constraint (user_id, category_id) tersedia
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'allocation_targets'::regclass
          AND contype = 'u'
          AND pg_get_constraintdef(oid) ILIKE '%(user_id, category_id)%'
    ) THEN
        ALTER TABLE allocation_targets
            ADD CONSTRAINT uq_allocation_targets_user_category
            UNIQUE (user_id, category_id);
    END IF;
END $$;

-- 2. Tabel Watchlist Aset (watchlists)
CREATE TABLE IF NOT EXISTS watchlists (
    watchlist_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    asset_id INT NOT NULL REFERENCES master_assets(asset_id) ON DELETE CASCADE,
    target_price NUMERIC(18, 2),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, asset_id)
);

-- Sinkronisasi kolom lama (target_buy_price -> target_price) dan kolom tambahan
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'watchlists'
          AND column_name = 'target_buy_price'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'watchlists'
          AND column_name = 'target_price'
    ) THEN
        ALTER TABLE watchlists RENAME COLUMN target_buy_price TO target_price;
    END IF;
END $$;

ALTER TABLE watchlists
    ADD COLUMN IF NOT EXISTS target_price NUMERIC(18, 2),
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

DO $$
BEGIN
    -- Pastikan unique constraint (user_id, asset_id) tersedia
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'watchlists'::regclass
          AND contype = 'u'
          AND pg_get_constraintdef(oid) ILIKE '%(user_id, asset_id)%'
    ) THEN
        ALTER TABLE watchlists
            ADD CONSTRAINT uq_watchlists_user_asset
            UNIQUE (user_id, asset_id);
    END IF;
END $$;
