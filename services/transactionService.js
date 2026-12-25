const transactionRepository = require('../repositories/transactionRepository');
const walletRepository = require('../repositories/walletRepository');
const assetRepository = require('../repositories/assetRepository');
const {
  parseScaled,
  toScaledRounded,
  scaledToNumber,
  mulUnitsByPriceToCents,
  divRoundHalfUp,
  getTodayWib,
  parsePositiveInt
} = require('../utils/decimal');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const computeBalanceDeltaCents = (transactionType, totalAmountCents) => {
  if (transactionType === 'BUY') {
    return -totalAmountCents;
  }
  return totalAmountCents; // SELL & DIVIDEND menambah saldo kas dompet
};

const getTransactions = async (userId, filters) => {
  const parsedWalletId = filters.walletId ? parseInt(filters.walletId, 10) : null;
  const parsedAssetId = filters.assetId ? parseInt(filters.assetId, 10) : null;

  return await transactionRepository.findAllByUser(userId, {
    searchQuery: filters.searchQuery,
    transactionType: filters.transactionType,
    walletId: Number.isNaN(parsedWalletId) ? null : parsedWalletId,
    assetId: Number.isNaN(parsedAssetId) ? null : parsedAssetId
  });
};

const getTransactionById = async (transactionId, userId) => {
  const parsedId = parsePositiveInt(transactionId);
  if (!parsedId) {
    throw createHttpError(400, 'ID transaksi tidak valid.');
  }
  const tx = await transactionRepository.findByIdAndUser(parsedId, userId);
  if (!tx) {
    throw createHttpError(404, 'Data transaksi tidak ditemukan.');
  }
  return tx;
};

const getPortfolioHoldings = async (userId) => {
  const rows = await transactionRepository.getHoldingsByUser(userId);
  return rows.map((row) => {
    const totalUnitsMicro = toScaledRounded(row.total_units, 6);
    const totalBuyCostCents = toScaledRounded(row.total_buy_cost, 2);
    const totalBuyUnitsMicro = toScaledRounded(row.total_buy_units, 6);
    const valuationPriceCents = toScaledRounded(row.valuation_price, 2);
    const avgBuyPriceCents = totalBuyUnitsMicro > 0n
      ? divRoundHalfUp(totalBuyCostCents * 1000000n, totalBuyUnitsMicro)
      : 0n;
    const marketValueCents = mulUnitsByPriceToCents(totalUnitsMicro, valuationPriceCents);

    return {
      ...row,
      total_units: scaledToNumber(totalUnitsMicro, 6),
      average_buy_price: scaledToNumber(avgBuyPriceCents, 2),
      valuation_price: scaledToNumber(valuationPriceCents, 2),
      market_value: scaledToNumber(marketValueCents, 2),
      has_transaction_price: valuationPriceCents > 0n
    };
  });
};

const validateAndPrepareTransaction = async (userId, payload, existingTx = null) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createHttpError(400, 'Payload transaksi tidak valid.');
  }
  const walletId = parsePositiveInt(payload.walletId);
  const assetId = parsePositiveInt(payload.assetId);

  if (!walletId) {
    throw createHttpError(400, 'Dompet sekuritas wajib dipilih.');
  }
  if (!assetId) {
    throw createHttpError(400, 'Aset investasi wajib dipilih.');
  }

  const wallet = await walletRepository.findByIdAndUser(walletId, userId);
  if (!wallet) {
    throw createHttpError(404, 'Dompet sekuritas tidak ditemukan.');
  }

  const asset = await assetRepository.findAssetById(assetId, {
    userId,
    role: 'INVESTOR'
  });
  if (!asset) {
    throw createHttpError(404, 'Master aset tidak ditemukan.');
  }

  if (asset.is_active === false && (!existingTx || Number(existingTx.asset_id) !== assetId)) {
    throw createHttpError(400, 'Aset berstatus tidak aktif dan tidak dapat ditransaksikan.');
  }

  if (String(wallet.currency).toUpperCase() !== String(asset.currency).toUpperCase()) {
    throw createHttpError(
      400,
      `Mata uang dompet (${wallet.currency}) harus sama dengan mata uang aset (${asset.currency}).`
    );
  }

  const txType = payload.transactionType ? String(payload.transactionType).trim().toUpperCase() : '';
  if (!['BUY', 'SELL', 'DIVIDEND'].includes(txType)) {
    throw createHttpError(400, 'Jenis transaksi harus BUY, SELL, atau DIVIDEND.');
  }

  const unitsMicro = payload.units !== undefined && payload.units !== null && String(payload.units).trim() !== ''
    ? parseScaled(payload.units, 6)
    : 0n;
  const priceCents = payload.pricePerUnit !== undefined && payload.pricePerUnit !== null && String(payload.pricePerUnit).trim() !== ''
    ? parseScaled(payload.pricePerUnit, 2)
    : 0n;
  const feeCents = payload.fee !== undefined && payload.fee !== null && String(payload.fee).trim() !== ''
    ? parseScaled(payload.fee, 2)
    : 0n;

  if (unitsMicro === null || unitsMicro < 0n) {
    throw createHttpError(400, 'Jumlah unit harus berupa angka tidak negatif dengan maksimal 6 desimal.');
  }
  if (priceCents === null || priceCents < 0n) {
    throw createHttpError(400, 'Harga per unit harus berupa angka tidak negatif dengan maksimal 2 desimal.');
  }
  if (feeCents === null || feeCents < 0n) {
    throw createHttpError(400, 'Biaya transaksi harus berupa angka tidak negatif dengan maksimal 2 desimal.');
  }

  let totalAmountCents = 0n;

  if (txType === 'BUY' || txType === 'SELL') {
    if (unitsMicro <= 0n) {
      throw createHttpError(400, 'Jumlah unit wajib lebih besar dari 0 untuk transaksi beli/jual.');
    }
    if (priceCents <= 0n) {
      throw createHttpError(400, 'Harga per unit wajib lebih besar dari 0 untuk transaksi beli/jual.');
    }
    const grossCents = mulUnitsByPriceToCents(unitsMicro, priceCents);
    totalAmountCents = txType === 'BUY' ? grossCents + feeCents : grossCents - feeCents;
    if (totalAmountCents <= 0n) {
      throw createHttpError(400, 'Total nilai transaksi bersih harus lebih besar dari 0.');
    }
  } else {
    const dividendCents = parseScaled(payload.totalAmount, 2);
    if (dividendCents === null || dividendCents <= 0n) {
      throw createHttpError(400, 'Nominal dividen wajib diisi, lebih besar dari 0, dan maksimal 2 desimal.');
    }
    totalAmountCents = dividendCents;
  }

  const newBalanceDeltaCents = computeBalanceDeltaCents(txType, totalAmountCents);

  const todayWib = getTodayWib();
  const cleanDate = payload.transactionDate
    ? String(payload.transactionDate).trim()
    : todayWib;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate);
  const parsedDate = dateMatch ? new Date(`${cleanDate}T00:00:00.000Z`) : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== cleanDate ||
      cleanDate > todayWib) {
    throw createHttpError(400, 'Tanggal transaksi harus valid dan tidak boleh melewati hari ini (WIB).');
  }

  return {
    walletId,
    assetId,
    transactionType: txType,
    units: txType === 'DIVIDEND' ? 0 : scaledToNumber(unitsMicro, 6),
    pricePerUnit: txType === 'DIVIDEND' ? 0 : scaledToNumber(priceCents, 2),
    fee: scaledToNumber(feeCents, 2),
    totalAmount: scaledToNumber(totalAmountCents, 2),
    newBalanceDelta: scaledToNumber(newBalanceDeltaCents, 2),
    transactionDate: cleanDate,
    notes: typeof payload.notes === 'string' && payload.notes.trim() ? payload.notes.trim() : null
  };
};

const createTransaction = async (userId, payload) => {
  const prepared = await validateAndPrepareTransaction(userId, payload);

  return await transactionRepository.createWithBalanceUpdate({
    userId,
    walletId: prepared.walletId,
    assetId: prepared.assetId,
    transactionType: prepared.transactionType,
    units: prepared.units,
    pricePerUnit: prepared.pricePerUnit,
    fee: prepared.fee,
    totalAmount: prepared.totalAmount,
    balanceDelta: prepared.newBalanceDelta,
    transactionDate: prepared.transactionDate,
    notes: prepared.notes
  });
};

const updateTransaction = async (transactionId, userId, payload) => {
  const parsedId = parsePositiveInt(transactionId);
  if (!parsedId) {
    throw createHttpError(400, 'ID transaksi tidak valid.');
  }
  const existingTx = await transactionRepository.findByIdAndUser(parsedId, userId);
  if (!existingTx) {
    throw createHttpError(404, 'Data transaksi tidak ditemukan.');
  }

  const prepared = await validateAndPrepareTransaction(userId, payload, existingTx);

  return await transactionRepository.updateWithBalanceUpdate(parsedId, userId, {
    walletId: prepared.walletId,
    assetId: prepared.assetId,
    transactionType: prepared.transactionType,
    units: prepared.units,
    pricePerUnit: prepared.pricePerUnit,
    fee: prepared.fee,
    totalAmount: prepared.totalAmount,
    newBalanceDelta: prepared.newBalanceDelta,
    transactionDate: prepared.transactionDate,
    notes: prepared.notes
  });
};

const deleteTransaction = async (transactionId, userId) => {
  const parsedId = parsePositiveInt(transactionId);
  if (!parsedId) {
    throw createHttpError(400, 'ID transaksi tidak valid.');
  }
  const existingTx = await transactionRepository.findByIdAndUser(parsedId, userId);
  if (!existingTx) {
    throw createHttpError(404, 'Data transaksi tidak ditemukan.');
  }

  await transactionRepository.deleteWithBalanceUpdate(parsedId, userId);
};

module.exports = {
  getTransactions,
  getTransactionById,
  getPortfolioHoldings,
  createTransaction,
  updateTransaction,
  deleteTransaction
};