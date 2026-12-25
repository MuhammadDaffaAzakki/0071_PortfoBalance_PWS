const pool = require('../config/db');
const { toScaledRounded, formatScaled, scaledToNumber } = require('../utils/decimal');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const balanceDeltaCents = (type, amount) => {
  const cents = toScaledRounded(amount, 2);
  return type === 'BUY' ? -cents : cents;
};

const findAllByUser = async (userId, { searchQuery, transactionType, walletId, assetId }) => {
  const conditions = ['t.user_id = $1'];
  const values = [userId];
  let idx = 2;

  if (searchQuery && searchQuery.trim() !== '') {
    conditions.push(`(a.ticker ILIKE $${idx} OR a.asset_name ILIKE $${idx} OR w.wallet_name ILIKE $${idx} OR t.notes ILIKE $${idx})`);
    values.push(`%${searchQuery.trim()}%`);
    idx++;
  }

  if (transactionType && ['BUY', 'SELL', 'DIVIDEND'].includes(transactionType.toUpperCase())) {
    conditions.push(`t.transaction_type = $${idx}`);
    values.push(transactionType.toUpperCase());
    idx++;
  }

  if (walletId) {
    conditions.push(`t.wallet_id = $${idx}`);
    values.push(walletId);
    idx++;
  }

  if (assetId) {
    conditions.push(`t.asset_id = $${idx}`);
    values.push(assetId);
    idx++;
  }

  const result = await pool.query(
    `SELECT t.transaction_id, t.user_id, t.wallet_id, w.wallet_name, w.platform_name,
            t.asset_id, a.ticker, a.asset_name, a.currency, c.category_name,
            t.transaction_type, t.units, t.price_per_unit, t.fee, t.total_amount,
            t.transaction_date, t.notes, t.created_at
     FROM transactions t
     JOIN wallets w ON t.wallet_id = w.wallet_id
     JOIN master_assets a ON t.asset_id = a.asset_id
     LEFT JOIN asset_categories c ON a.category_id = c.category_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY t.transaction_date DESC, t.created_at DESC`,
    values
  );

  return result.rows;
};

const findByIdAndUser = async (transactionId, userId, client = pool) => {
  const result = await client.query(
    `SELECT t.transaction_id, t.user_id, t.wallet_id, w.wallet_name, w.platform_name,
            t.asset_id, a.ticker, a.asset_name, a.currency, c.category_name,
            t.transaction_type, t.units, t.price_per_unit, t.fee, t.total_amount,
            t.transaction_date, t.notes, t.created_at
     FROM transactions t
     JOIN wallets w ON t.wallet_id = w.wallet_id
     JOIN master_assets a ON t.asset_id = a.asset_id
     LEFT JOIN asset_categories c ON a.category_id = c.category_id
     WHERE t.transaction_id = $1 AND t.user_id = $2`,
    [transactionId, userId]
  );

  return result.rows[0] || null;
};

const getNetUnitsMicro = async (userId, walletId, assetId, excludeTransactionId = null, client = pool) => {
  const values = [userId, walletId, assetId];
  let excludeClause = '';

  if (excludeTransactionId) {
    excludeClause = 'AND transaction_id <> $4';
    values.push(excludeTransactionId);
  }

  const result = await client.query(
    `SELECT COALESCE(SUM(
        CASE
          WHEN transaction_type = 'BUY' THEN units
          WHEN transaction_type = 'SELL' THEN -units
          ELSE 0
        END
      ), 0) AS net_units
     FROM transactions
     WHERE user_id = $1 AND wallet_id = $2 AND asset_id = $3 ${excludeClause}`,
    values
  );

  return toScaledRounded(result.rows[0].net_units, 6);
};

const getNetUnitsByUserAndAsset = async (userId, walletId, assetId, excludeTransactionId = null, client = pool) => {
  const unitsMicro = await getNetUnitsMicro(userId, walletId, assetId, excludeTransactionId, client);
  return scaledToNumber(unitsMicro, 6);
};

const getHoldingsByUser = async (userId) => {
  const result = await pool.query(
    `SELECT a.asset_id, a.ticker, a.asset_name, a.currency,
            c.category_id, c.category_name,
            COALESCE(SUM(
              CASE
                WHEN t.transaction_type = 'BUY' THEN t.units
                WHEN t.transaction_type = 'SELL' THEN -t.units
                ELSE 0
              END
            ), 0) AS total_units,
            COALESCE(SUM(
              CASE
                WHEN t.transaction_type = 'BUY' THEN t.total_amount
                ELSE 0
              END
            ), 0) AS total_buy_cost,
            COALESCE(SUM(
              CASE
                WHEN t.transaction_type = 'BUY' THEN t.units
                ELSE 0
              END
            ), 0) AS total_buy_units,
            COALESCE((
              SELECT trade.price_per_unit
              FROM transactions trade
              WHERE trade.user_id = t.user_id
                AND trade.asset_id = a.asset_id
                AND trade.transaction_type IN ('BUY', 'SELL')
              ORDER BY trade.transaction_date DESC, trade.created_at DESC, trade.transaction_id DESC
              LIMIT 1
            ), 0) AS valuation_price
     FROM transactions t
     JOIN master_assets a ON t.asset_id = a.asset_id
     LEFT JOIN asset_categories c ON a.category_id = c.category_id
     WHERE t.user_id = $1
     GROUP BY t.user_id, a.asset_id, a.ticker, a.asset_name, a.currency, c.category_id, c.category_name
     HAVING COALESCE(SUM(
       CASE
         WHEN t.transaction_type = 'BUY' THEN t.units
         WHEN t.transaction_type = 'SELL' THEN -t.units
         ELSE 0
       END
     ), 0) > 0
     ORDER BY a.ticker ASC`,
    [userId]
  );

  return result.rows;
};

const createWithBalanceUpdate = async ({
  userId,
  walletId,
  assetId,
  transactionType,
  units,
  pricePerUnit,
  fee,
  totalAmount,
  balanceDelta,
  transactionDate,
  notes
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const walletResult = await client.query(
      'SELECT currency, balance FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE',
      [walletId, userId]
    );
    if (walletResult.rows.length === 0) {
      throw createHttpError(404, 'Dompet sekuritas tidak ditemukan.');
    }
    const assetResult = await client.query(
      'SELECT currency, is_active FROM master_assets WHERE asset_id = $1 FOR UPDATE',
      [assetId]
    );
    if (assetResult.rows.length === 0) {
      throw createHttpError(404, 'Master aset tidak ditemukan.');
    }
    if (assetResult.rows[0].is_active === false) {
      throw createHttpError(400, 'Aset berstatus tidak aktif dan tidak dapat ditransaksikan.');
    }
    if (String(walletResult.rows[0].currency).toUpperCase() !== String(assetResult.rows[0].currency).toUpperCase()) {
      throw createHttpError(400, 'Mata uang dompet harus sama dengan mata uang aset.');
    }
    const nextBalanceCents = toScaledRounded(walletResult.rows[0].balance, 2) + toScaledRounded(balanceDelta, 2);
    if (nextBalanceCents < 0n) {
      throw createHttpError(400, 'Saldo kas dompet tidak mencukupi untuk menyelesaikan transaksi ini.');
    }
    if (transactionType === 'SELL') {
      const heldUnitsMicro = await getNetUnitsMicro(userId, walletId, assetId, null, client);
      const sellUnitsMicro = toScaledRounded(units, 6);
      if (sellUnitsMicro > heldUnitsMicro) {
        throw createHttpError(400, `Jumlah unit jual (${units}) melebihi kepemilikan aset pada dompet ini (${scaledToNumber(heldUnitsMicro, 6)}).`);
      }
    }

    await client.query(
      'UPDATE wallets SET balance = $1, updated_at = NOW() WHERE wallet_id = $2 AND user_id = $3',
      [formatScaled(nextBalanceCents, 2), walletId, userId]
    );

    const insertRes = await client.query(
      `INSERT INTO transactions
         (user_id, wallet_id, asset_id, transaction_type, units, price_per_unit, fee, total_amount, transaction_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING transaction_id`,
      [userId, walletId, assetId, transactionType, units, pricePerUnit, fee, totalAmount, transactionDate, notes]
    );

    const created = await findByIdAndUser(insertRes.rows[0].transaction_id, userId, client);
    await client.query('COMMIT');
    return created;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

const updateWithBalanceUpdate = async (
  transactionId,
  userId,
  {
    walletId,
    assetId,
    transactionType,
    units,
    pricePerUnit,
    fee,
    totalAmount,
    newBalanceDelta,
    transactionDate,
    notes
  }
) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const oldTransactionResult = await client.query(
      'SELECT * FROM transactions WHERE transaction_id = $1 AND user_id = $2 FOR UPDATE',
      [transactionId, userId]
    );
    if (oldTransactionResult.rows.length === 0) {
      throw createHttpError(404, 'Data transaksi tidak ditemukan.');
    }
    const oldTransaction = oldTransactionResult.rows[0];
    const oldWalletId = oldTransaction.wallet_id;
    const oldBalanceDeltaCents = balanceDeltaCents(oldTransaction.transaction_type, oldTransaction.total_amount);

    const walletIds = [...new Set([Number(oldWalletId), Number(walletId)])].sort((a, b) => a - b);
    const walletsResult = await client.query(
      'SELECT wallet_id, currency, balance FROM wallets WHERE wallet_id = ANY($1::int[]) AND user_id = $2 ORDER BY wallet_id FOR UPDATE',
      [walletIds, userId]
    );
    if (walletsResult.rows.length !== walletIds.length) {
      throw createHttpError(404, 'Dompet sekuritas tidak ditemukan.');
    }
    const wallets = new Map(walletsResult.rows.map((wallet) => [Number(wallet.wallet_id), wallet]));
    const oldWallet = wallets.get(Number(oldWalletId));
    const newWallet = wallets.get(Number(walletId));

    const assetResult = await client.query(
      'SELECT currency, is_active FROM master_assets WHERE asset_id = $1 FOR UPDATE',
      [assetId]
    );
    if (assetResult.rows.length === 0) {
      throw createHttpError(404, 'Master aset tidak ditemukan.');
    }
    if (assetResult.rows[0].is_active === false && Number(oldTransaction.asset_id) !== Number(assetId)) {
      throw createHttpError(400, 'Aset berstatus tidak aktif dan tidak dapat ditransaksikan.');
    }
    if (String(newWallet.currency).toUpperCase() !== String(assetResult.rows[0].currency).toUpperCase()) {
      throw createHttpError(400, 'Mata uang dompet harus sama dengan mata uang aset.');
    }

    const sameWallet = Number(oldWalletId) === Number(walletId);
    const newDeltaCents = toScaledRounded(newBalanceDelta, 2);
    const oldWalletBalanceCents = toScaledRounded(oldWallet.balance, 2) - oldBalanceDeltaCents;
    const newWalletBalanceCents = toScaledRounded(newWallet.balance, 2) + newDeltaCents - (sameWallet ? oldBalanceDeltaCents : 0n);

    if ((!sameWallet && oldWalletBalanceCents < 0n) || newWalletBalanceCents < 0n) {
      throw createHttpError(400, 'Perubahan transaksi tidak dapat dilakukan karena saldo kas dompet akan menjadi negatif.');
    }

    const newUnitsMicro = toScaledRounded(units, 6);

    // Pastikan mengubah transaksi BUY lama tidak menyebabkan unit kepemilikan aset menjadi negatif
    if (oldTransaction.transaction_type === 'BUY') {
      let remainingOldUnitsMicro = await getNetUnitsMicro(
        userId,
        oldWalletId,
        oldTransaction.asset_id,
        transactionId,
        client
      );
      if (transactionType === 'BUY' && sameWallet && Number(assetId) === Number(oldTransaction.asset_id)) {
        remainingOldUnitsMicro += newUnitsMicro;
      }
      if (remainingOldUnitsMicro < 0n) {
        throw createHttpError(400, 'Perubahan transaksi tidak dapat dilakukan karena unit kepemilikan aset akan menjadi negatif.');
      }
    }

    if (transactionType === 'SELL') {
      const heldUnitsMicro = await getNetUnitsMicro(userId, walletId, assetId, transactionId, client);
      if (newUnitsMicro > heldUnitsMicro) {
        throw createHttpError(400, `Jumlah unit jual (${units}) melebihi kepemilikan aset pada dompet ini (${scaledToNumber(heldUnitsMicro, 6)}).`);
      }
    }

    if (sameWallet) {
      await client.query(
        'UPDATE wallets SET balance = $1, updated_at = NOW() WHERE wallet_id = $2 AND user_id = $3',
        [formatScaled(newWalletBalanceCents, 2), walletId, userId]
      );
    } else {
      await client.query(
        'UPDATE wallets SET balance = $1, updated_at = NOW() WHERE wallet_id = $2 AND user_id = $3',
        [formatScaled(oldWalletBalanceCents, 2), oldWalletId, userId]
      );
      await client.query(
        'UPDATE wallets SET balance = $1, updated_at = NOW() WHERE wallet_id = $2 AND user_id = $3',
        [formatScaled(newWalletBalanceCents, 2), walletId, userId]
      );
    }

    await client.query(
      `UPDATE transactions
       SET wallet_id = $1,
           asset_id = $2,
           transaction_type = $3,
           units = $4,
           price_per_unit = $5,
           fee = $6,
           total_amount = $7,
           transaction_date = $8,
           notes = $9
       WHERE transaction_id = $10 AND user_id = $11`,
      [walletId, assetId, transactionType, units, pricePerUnit, fee, totalAmount, transactionDate, notes, transactionId, userId]
    );

    const updated = await findByIdAndUser(transactionId, userId, client);
    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

const deleteWithBalanceUpdate = async (transactionId, userId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const txResult = await client.query(
      'SELECT * FROM transactions WHERE transaction_id = $1 AND user_id = $2 FOR UPDATE',
      [transactionId, userId]
    );
    if (txResult.rows.length === 0) {
      throw createHttpError(404, 'Data transaksi tidak ditemukan.');
    }
    const transaction = txResult.rows[0];
    const walletId = transaction.wallet_id;
    const oldBalanceDeltaCents = balanceDeltaCents(transaction.transaction_type, transaction.total_amount);

    const walletResult = await client.query(
      'SELECT balance FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE',
      [walletId, userId]
    );
    if (walletResult.rows.length === 0) {
      throw createHttpError(404, 'Dompet sekuritas tidak ditemukan.');
    }
    const nextBalanceCents = toScaledRounded(walletResult.rows[0].balance, 2) - oldBalanceDeltaCents;
    if (nextBalanceCents < 0n) {
      throw createHttpError(400, 'Transaksi tidak dapat dihapus karena saldo kas dompet saat ini sudah terpakai untuk transaksi lain.');
    }
    if (transaction.transaction_type === 'BUY') {
      const remainingUnitsMicro = await getNetUnitsMicro(
        userId,
        walletId,
        transaction.asset_id,
        transactionId,
        client
      );
      if (remainingUnitsMicro < 0n) {
        throw createHttpError(400, 'Transaksi pembelian tidak dapat dihapus karena sebagian unit sudah terjual.');
      }
    }
    await client.query(
      'UPDATE wallets SET balance = $1, updated_at = NOW() WHERE wallet_id = $2 AND user_id = $3',
      [formatScaled(nextBalanceCents, 2), walletId, userId]
    );

    await client.query(
      'DELETE FROM transactions WHERE transaction_id = $1 AND user_id = $2',
      [transactionId, userId]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  findAllByUser,
  findByIdAndUser,
  getNetUnitsByUserAndAsset,
  getHoldingsByUser,
  createWithBalanceUpdate,
  updateWithBalanceUpdate,
  deleteWithBalanceUpdate
};