const pool = require('../config/db');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const findAllByUser = async (userId, searchQuery, currency) => {
  const conditions = ['user_id = $1'];
  const values = [userId];
  let paramIndex = 2;

  if (searchQuery && searchQuery.trim() !== '') {
    conditions.push(`(wallet_name ILIKE $${paramIndex} OR platform_name ILIKE $${paramIndex})`);
    values.push(`%${searchQuery.trim()}%`);
    paramIndex++;
  }

  if (currency && (currency.toUpperCase() === 'IDR' || currency.toUpperCase() === 'USD')) {
    conditions.push(`currency = $${paramIndex}`);
    values.push(currency.toUpperCase());
    paramIndex++;
  }

  const query = `
    SELECT wallet_id, user_id, wallet_name, platform_name, currency, balance, notes, created_at, updated_at
    FROM wallets
    WHERE ${conditions.join(' AND ')}
    ORDER BY created_at DESC
  `;

  const result = await pool.query(query, values);
  return result.rows;
};

const findByIdAndUser = async (walletId, userId) => {
  const result = await pool.query(
    `SELECT wallet_id, user_id, wallet_name, platform_name, currency, balance, notes, created_at, updated_at
     FROM wallets
     WHERE wallet_id = $1 AND user_id = $2`,
    [walletId, userId]
  );
  return result.rows[0] || null;
};

const findByNameAndUser = async (userId, walletName, excludeWalletId = null, client = pool) => {
  const values = [userId, walletName];
  let excludeClause = '';

  if (excludeWalletId !== null && excludeWalletId !== undefined) {
    excludeClause = 'AND wallet_id <> $3';
    values.push(excludeWalletId);
  }

  const result = await client.query(
    `SELECT wallet_id
     FROM wallets
     WHERE user_id = $1
       AND LOWER(BTRIM(wallet_name)) = LOWER(BTRIM($2))
       ${excludeClause}
     LIMIT 1`,
    values
  );
  return result.rows[0] || null;
};

const create = async ({ userId, walletName, platformName, currency, balance, notes }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const duplicate = await findByNameAndUser(userId, walletName, null, client);
    if (duplicate) {
      throw createHttpError(409, 'Nama dompet sudah digunakan');
    }

    const result = await client.query(
      `INSERT INTO wallets (user_id, wallet_name, platform_name, currency, balance, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING wallet_id, user_id, wallet_name, platform_name, currency, balance, notes, created_at, updated_at`,
      [userId, walletName, platformName, currency, balance, notes]
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const update = async (walletId, userId, { walletName, platformName, currency, balance, notes }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      'SELECT currency FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE',
      [walletId, userId]
    );
    if (current.rows.length === 0) {
      await client.query('COMMIT');
      return null;
    }

    const duplicate = await findByNameAndUser(userId, walletName, walletId, client);
    if (duplicate) {
      throw createHttpError(409, 'Nama dompet sudah digunakan');
    }

    if (current.rows[0].currency !== currency) {
      const used = await client.query(
        'SELECT 1 FROM transactions WHERE wallet_id = $1 LIMIT 1',
        [walletId]
      );
      if (used.rows.length > 0) {
        throw createHttpError(409, 'Mata uang dompet tidak dapat diubah karena sudah memiliki riwayat transaksi.');
      }
    }

    const result = await client.query(
      `UPDATE wallets
       SET wallet_name = $1,
           platform_name = $2,
           currency = $3,
           balance = $4,
           notes = $5,
           updated_at = NOW()
       WHERE wallet_id = $6 AND user_id = $7
       RETURNING wallet_id, user_id, wallet_name, platform_name, currency, balance, notes, created_at, updated_at`,
      [walletName, platformName, currency, balance, notes, walletId, userId]
    );
    await client.query('COMMIT');
    return result.rows[0] || null;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const deleteByIdAndUser = async (walletId, userId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const wallet = await client.query(
      'SELECT wallet_id FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE',
      [walletId, userId]
    );
    if (wallet.rows.length === 0) {
      await client.query('COMMIT');
      return false;
    }
    const used = await client.query('SELECT 1 FROM transactions WHERE wallet_id = $1 LIMIT 1', [walletId]);
    if (used.rows.length > 0) {
      throw createHttpError(409, 'Dompet tidak dapat dihapus karena masih memiliki riwayat transaksi.');
    }
    await client.query('DELETE FROM wallets WHERE wallet_id = $1 AND user_id = $2', [walletId, userId]);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const hasTransactions = async (walletId) => {
  const result = await pool.query(
    'SELECT transaction_id FROM transactions WHERE wallet_id = $1 LIMIT 1',
    [walletId]
  );
  return result.rows.length > 0;
};

const getBalancesByUser = async (userId) => {
  const result = await pool.query(
    `SELECT currency, COALESCE(SUM(balance), 0) AS balance
     FROM wallets
     WHERE user_id = $1
     GROUP BY currency`,
    [userId]
  );
  return result.rows;
};

module.exports = {
  findAllByUser,
  findByIdAndUser,
  findByNameAndUser,
  create,
  update,
  deleteByIdAndUser,
  hasTransactions,
  getBalancesByUser
};