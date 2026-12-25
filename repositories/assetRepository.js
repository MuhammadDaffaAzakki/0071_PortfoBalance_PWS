const pool = require('../config/db');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// ==================== KATEGORI ASET ====================

const findAllCategories = async (searchQuery) => {
  if (searchQuery && searchQuery.trim() !== '') {
    const result = await pool.query(
      `SELECT category_id, category_name, description
       FROM asset_categories
       WHERE category_name ILIKE $1 OR description ILIKE $1
       ORDER BY category_name ASC`,
      [`%${searchQuery.trim()}%`]
    );
    return result.rows;
  }

  const result = await pool.query(
    `SELECT category_id, category_name, description
     FROM asset_categories
     ORDER BY category_name ASC`
  );
  return result.rows;
};

const findCategoryByName = async (categoryName, excludeCategoryId = null) => {
  const values = [categoryName];
  let excludeClause = '';
  if (excludeCategoryId !== null && excludeCategoryId !== undefined) {
    excludeClause = 'AND category_id <> $2';
    values.push(excludeCategoryId);
  }
  const result = await pool.query(
    `SELECT category_id
     FROM asset_categories
     WHERE LOWER(BTRIM(category_name)) = LOWER(BTRIM($1))
       ${excludeClause}
     LIMIT 1`,
    values
  );
  return result.rows[0] || null;
};

const findCategoryById = async (categoryId) => {
  const result = await pool.query(
    `SELECT category_id, category_name, description
     FROM asset_categories
     WHERE category_id = $1`,
    [categoryId]
  );
  return result.rows[0] || null;
};

const createCategory = async ({ categoryName, description }) => {
  const result = await pool.query(
    `INSERT INTO asset_categories (category_name, description)
     VALUES ($1, $2)
     RETURNING category_id, category_name, description, created_at`,
    [categoryName, description || null]
  );
  return result.rows[0];
};

const updateCategory = async (categoryId, { categoryName, description }) => {
  const result = await pool.query(
    `UPDATE asset_categories
     SET category_name = $1,
         description = $2
     WHERE category_id = $3
     RETURNING category_id, category_name, description, created_at`,
    [categoryName, description || null, categoryId]
  );
  return result.rows[0] || null;
};

const deleteCategory = async (categoryId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const category = await client.query(
      'SELECT category_id FROM asset_categories WHERE category_id = $1 FOR UPDATE',
      [categoryId]
    );
    if (category.rows.length === 0) {
      await client.query('COMMIT');
      return false;
    }
    const [assets, targets] = await Promise.all([
      client.query('SELECT 1 FROM master_assets WHERE category_id = $1 LIMIT 1', [categoryId]),
      client.query('SELECT 1 FROM allocation_targets WHERE category_id = $1 LIMIT 1', [categoryId])
    ]);
    if (assets.rows.length > 0 || targets.rows.length > 0) {
      throw createHttpError(409, 'Kategori tidak dapat dihapus karena masih digunakan oleh aset atau target alokasi.');
    }
    await client.query('DELETE FROM asset_categories WHERE category_id = $1', [categoryId]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const hasAssetsInCategory = async (categoryId) => {
  const result = await pool.query(
    'SELECT asset_id FROM master_assets WHERE category_id = $1 LIMIT 1',
    [categoryId]
  );
  return result.rows.length > 0;
};

const hasTargetsInCategory = async (categoryId) => {
  const result = await pool.query(
    'SELECT target_id FROM allocation_targets WHERE category_id = $1 LIMIT 1',
    [categoryId]
  );
  return result.rows.length > 0;
};

// ==================== MASTER ASET ====================

const findAllAssets = async ({ searchQuery, categoryId, currency, userId, role }) => {
  const conditions = [role === 'ADMIN' ? 'a.created_by IS NULL' : '(a.created_by IS NULL OR a.created_by = $1)'];
  const values = role === 'ADMIN' ? [] : [userId];
  let idx = values.length + 1;

  if (searchQuery && searchQuery.trim() !== '') {
    conditions.push(`(a.ticker ILIKE $${idx} OR a.asset_name ILIKE $${idx})`);
    values.push(`%${searchQuery.trim()}%`);
    idx++;
  }

  if (categoryId) {
    conditions.push(`a.category_id = $${idx}`);
    values.push(categoryId);
    idx++;
  }

  if (currency && (currency.toUpperCase() === 'IDR' || currency.toUpperCase() === 'USD')) {
    conditions.push(`a.currency = $${idx}`);
    values.push(currency.toUpperCase());
    idx++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await pool.query(
    `SELECT a.asset_id, a.category_id, c.category_name, a.ticker, a.asset_name,
            a.created_by,
            a.currency, a.current_price, a.is_active, a.created_at, a.updated_at
     FROM master_assets a
     LEFT JOIN asset_categories c ON a.category_id = c.category_id
     ${whereClause}
     ORDER BY a.ticker ASC`,
    values
  );
  return result.rows;
};

const findAssetById = async (assetId, { userId, role } = {}) => {
  const conditions = ['a.asset_id = $1'];
  const values = [assetId];
  if (role === 'ADMIN') {
    conditions.push('a.created_by IS NULL');
  } else if (role === 'INVESTOR') {
    values.push(userId);
    conditions.push('(a.created_by IS NULL OR a.created_by = $2)');
  }

  const result = await pool.query(
    `SELECT a.asset_id, a.category_id, c.category_name, a.ticker, a.asset_name,
            a.created_by, a.currency, a.current_price, a.is_active, a.created_at, a.updated_at
     FROM master_assets a
     LEFT JOIN asset_categories c ON a.category_id = c.category_id
     WHERE ${conditions.join(' AND ')}`,
    values
  );
  return result.rows[0] || null;
};

const findTickerConflict = async (ticker, _userId, _role, excludeAssetId = null) => {
  const values = [ticker];
  let excludeCondition = '';
  if (excludeAssetId !== null && excludeAssetId !== undefined) {
    values.push(excludeAssetId);
    excludeCondition = `AND asset_id <> $2`;
  }

  const result = await pool.query(
    `SELECT asset_id
     FROM master_assets
     WHERE LOWER(BTRIM(ticker)) = LOWER(BTRIM($1))
       ${excludeCondition}
     LIMIT 1`,
    values
  );
  return result.rows[0] || null;
};

const createAsset = async ({ categoryId, ticker, assetName, currency, currentPrice, isActive, createdBy }) => {
  const result = await pool.query(
    `INSERT INTO master_assets (category_id, ticker, asset_name, currency, current_price, is_active, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING asset_id`,
    [categoryId, ticker.toUpperCase(), assetName, currency.toUpperCase(), currentPrice, isActive ?? true, createdBy]
  );
  return findAssetById(result.rows[0].asset_id);
};

const updateAsset = async (assetId, { categoryId, ticker, assetName, currency, currentPrice, isActive }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      'SELECT currency FROM master_assets WHERE asset_id = $1 FOR UPDATE',
      [assetId]
    );
    if (current.rows.length === 0) {
      await client.query('COMMIT');
      return null;
    }
    if (String(current.rows[0].currency).toUpperCase() !== currency.toUpperCase()) {
      const used = await client.query(
        'SELECT 1 FROM transactions WHERE asset_id = $1 LIMIT 1',
        [assetId]
      );
      if (used.rows.length > 0) {
        throw createHttpError(409, 'Mata uang aset tidak dapat diubah karena sudah digunakan dalam transaksi.');
      }
    }

    await client.query(
      `UPDATE master_assets
       SET category_id = $1,
           ticker = $2,
           asset_name = $3,
           currency = $4,
           current_price = $5,
           is_active = $6,
           updated_at = NOW()
       WHERE asset_id = $7`,
      [categoryId, ticker.toUpperCase(), assetName, currency.toUpperCase(), currentPrice, isActive ?? true, assetId]
    );
    await client.query('COMMIT');
    return findAssetById(assetId);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const deleteAsset = async (assetId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const asset = await client.query(
      'SELECT asset_id FROM master_assets WHERE asset_id = $1 FOR UPDATE',
      [assetId]
    );
    if (asset.rows.length === 0) {
      await client.query('COMMIT');
      return false;
    }
    const [transactions, watchlists, holdings] = await Promise.all([
      client.query('SELECT 1 FROM transactions WHERE asset_id = $1 LIMIT 1', [assetId]),
      client.query('SELECT 1 FROM watchlists WHERE asset_id = $1 LIMIT 1', [assetId]),
      client.query('SELECT 1 FROM portfolio_holdings WHERE asset_id = $1 LIMIT 1', [assetId])
    ]);
    if (transactions.rows.length > 0 || watchlists.rows.length > 0 || holdings.rows.length > 0) {
      throw createHttpError(
        409,
        'Master aset tidak dapat dihapus karena masih dirujuk transaksi, watchlist, atau kepemilikan. Nonaktifkan aset (is_active=false) sebagai gantinya.'
      );
    }
    await client.query('DELETE FROM master_assets WHERE asset_id = $1', [assetId]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const hasTransactionsForAsset = async (assetId) => {
  const result = await pool.query(
    'SELECT transaction_id FROM transactions WHERE asset_id = $1 LIMIT 1',
    [assetId]
  );
  return result.rows.length > 0;
};

const hasWatchlistsForAsset = async (assetId) => {
  const result = await pool.query(
    'SELECT watchlist_id FROM watchlists WHERE asset_id = $1 LIMIT 1',
    [assetId]
  );
  return result.rows.length > 0;
};

const findCashCategory = async () => {
  const result = await pool.query(
    `SELECT category_id, category_name
     FROM asset_categories
     WHERE LOWER(BTRIM(category_name)) = 'kas'
     ORDER BY category_id
     LIMIT 1`
  );
  return result.rows[0] || null;
};

module.exports = {
  findAllCategories,
  findCategoryByName,
  findCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
  hasAssetsInCategory,
  hasTargetsInCategory,
  findAllAssets,
  findAssetById,
  findTickerConflict,
  createAsset,
  updateAsset,
  deleteAsset,
  hasTransactionsForAsset,
  hasWatchlistsForAsset,
  findCashCategory
};