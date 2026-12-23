const pool = require('../config/db');

const findAllByUser = async (userId, searchQuery) => {
  const conditions = ['w.user_id = $1'];
  const values = [userId];

  if (searchQuery && searchQuery.trim() !== '') {
    conditions.push('(a.ticker ILIKE $2 OR a.asset_name ILIKE $2 OR c.category_name ILIKE $2 OR w.notes ILIKE $2)');
    values.push(`%${searchQuery.trim()}%`);
  }

  const result = await pool.query(
    `SELECT w.watchlist_id, w.user_id, w.asset_id,
            a.ticker, a.asset_name, a.currency, a.current_price,
            a.category_id, c.category_name,
            w.target_price, w.notes, w.created_at, w.updated_at
     FROM watchlists w
     JOIN master_assets a ON w.asset_id = a.asset_id
     LEFT JOIN asset_categories c ON a.category_id = c.category_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY w.created_at DESC, w.watchlist_id DESC`,
    values
  );

  return result.rows;
};

const findByIdAndUser = async (watchlistId, userId) => {
  const result = await pool.query(
    `SELECT w.watchlist_id, w.user_id, w.asset_id,
            a.ticker, a.asset_name, a.currency, a.current_price,
            a.category_id, c.category_name,
            w.target_price, w.notes, w.created_at, w.updated_at
     FROM watchlists w
     JOIN master_assets a ON w.asset_id = a.asset_id
     LEFT JOIN asset_categories c ON a.category_id = c.category_id
     WHERE w.watchlist_id = $1 AND w.user_id = $2`,
    [watchlistId, userId]
  );

  return result.rows[0] || null;
};

const findByUserAndAsset = async (userId, assetId) => {
  const result = await pool.query(
    'SELECT watchlist_id FROM watchlists WHERE user_id = $1 AND asset_id = $2 LIMIT 1',
    [userId, assetId]
  );

  return result.rows[0] || null;
};

const create = async ({ userId, assetId, targetPrice, notes }) => {
  const insertRes = await pool.query(
    `INSERT INTO watchlists (user_id, asset_id, target_price, notes)
     VALUES ($1, $2, $3, $4)
     RETURNING watchlist_id`,
    [userId, assetId, targetPrice, notes]
  );

  return await findByIdAndUser(insertRes.rows[0].watchlist_id, userId);
};

const update = async (watchlistId, userId, { targetPrice, notes }) => {
  const result = await pool.query(
    `UPDATE watchlists
     SET target_price = $1,
         notes = $2,
         updated_at = NOW()
     WHERE watchlist_id = $3 AND user_id = $4
     RETURNING watchlist_id`,
    [targetPrice, notes, watchlistId, userId]
  );

  if (result.rows.length === 0) {
    return null;
  }

  return await findByIdAndUser(result.rows[0].watchlist_id, userId);
};

const remove = async (watchlistId, userId) => {
  const result = await pool.query(
    'DELETE FROM watchlists WHERE watchlist_id = $1 AND user_id = $2 RETURNING watchlist_id',
    [watchlistId, userId]
  );

  return result.rows.length > 0;
};

module.exports = {
  findAllByUser,
  findByIdAndUser,
  findByUserAndAsset,
  create,
  update,
  remove
};
