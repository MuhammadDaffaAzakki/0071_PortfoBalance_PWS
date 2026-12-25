const rebalancingRepository = require('../repositories/rebalancingRepository');
const transactionService = require('./transactionService');
const exchangeRateService = require('./exchangeRateService');
const walletRepository = require('../repositories/walletRepository');
const assetRepository = require('../repositories/assetRepository');
const {
  parseScaled,
  toScaledRounded,
  scaledToNumber,
  divRoundHalfUp,
  parsePositiveInt
} = require('../utils/decimal');

const DEFAULT_DRIFT_TOLERANCE = 5;

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const round2 = (value) => scaledToNumber(toScaledRounded(value, 2), 2);

const formatTargetRow = (row) => ({
  target_id: row.target_id,
  category_id: row.category_id,
  category_name: row.category_name,
  description: row.description,
  target_percentage: round2(row.target_percentage),
  target_percent: round2(row.target_percentage),
  drift_tolerance: round2(row.drift_tolerance),
  updated_at: row.updated_at
});

const getExchangeRate = async () => {
  return await exchangeRateService.getUsdToIdrRate();
};

const getAllocationTargets = async (userId) => {
  const rows = await rebalancingRepository.findTargetsByUser(userId);
  return rows.map(formatTargetRow);
};

const saveAllocationTargets = async (userId, rawTargets) => {
  if (!Array.isArray(rawTargets)) {
    throw createHttpError(400, 'Format payload tidak valid. Field targets harus berupa array.');
  }

  const seenCategoryIds = new Set();
  const normalized = [];
  let totalBasisPoints = 0n;

  for (const item of rawTargets) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw createHttpError(400, 'Setiap target alokasi harus berupa objek yang valid.');
    }
    const categoryId = parsePositiveInt(item.category_id);
    if (!categoryId) {
      throw createHttpError(400, 'Setiap target wajib memiliki category_id yang valid.');
    }

    if (seenCategoryIds.has(categoryId)) {
      throw createHttpError(400, `Kategori dengan category_id ${categoryId} duplikat dalam daftar target.`);
    }
    seenCategoryIds.add(categoryId);

    const rawTargetPercentage = item.target_percent ?? item.target_percentage;
    if (rawTargetPercentage === undefined || rawTargetPercentage === null || String(rawTargetPercentage).trim() === '') {
      throw createHttpError(400, `target_percentage wajib diisi untuk category_id ${categoryId}.`);
    }

    const targetBp = parseScaled(rawTargetPercentage, 2);
    if (targetBp === null || targetBp < 0n || targetBp > 10000n) {
      throw createHttpError(400, `target_percentage untuk category_id ${categoryId} harus berupa angka antara 0 hingga 100 dengan maksimal 2 desimal.`);
    }

    let driftTolerance = DEFAULT_DRIFT_TOLERANCE;
    if (item.drift_tolerance !== undefined && item.drift_tolerance !== null && String(item.drift_tolerance).trim() !== '') {
      const driftBp = parseScaled(item.drift_tolerance, 2);
      if (driftBp === null || driftBp < 0n || driftBp > 10000n) {
        throw createHttpError(400, `drift_tolerance untuk category_id ${categoryId} harus berupa angka antara 0 hingga 100.`);
      }
      driftTolerance = scaledToNumber(driftBp, 2);
    }

    totalBasisPoints += targetBp;
    normalized.push({
      categoryId,
      targetPercentage: scaledToNumber(targetBp, 2),
      driftTolerance
    });
  }

  if (totalBasisPoints > 10000n) {
    const lastBp = toScaledRounded(normalized[normalized.length - 1].targetPercentage, 2);
    const prevBp = totalBasisPoints - lastBp;
    const remainingBp = prevBp < 10000n ? 10000n - prevBp : 0n;
    throw createHttpError(
      400,
      `Total target alokasi tidak boleh melebihi 100%. Sisa persentase yang tersedia sebelum target terakhir: ${scaledToNumber(remainingBp, 2)}%.`
    );
  }

  if (normalized.length > 0) {
    const categoryIds = normalized.map((item) => item.categoryId);
    const existingIds = await rebalancingRepository.findExistingCategoryIds(categoryIds);
    const existingSet = new Set(existingIds);
    const missingIds = categoryIds.filter((id) => !existingSet.has(id));

    if (missingIds.length > 0) {
      throw createHttpError(
        404,
        `Kategori aset tidak ditemukan untuk category_id: ${missingIds.join(', ')}.`
      );
    }
  }

  const savedRows = await rebalancingRepository.upsertTargets(userId, normalized);
  return savedRows.map(formatTargetRow);
};

const getRebalancingSummary = async (userId) => {
  const [holdings, targets, exchangeRate, cashBalances, cashCategory] = await Promise.all([
    transactionService.getPortfolioHoldings(userId),
    rebalancingRepository.findTargetsByUser(userId),
    exchangeRateService.getUsdToIdrRate(),
    walletRepository.getBalancesByUser(userId),
    assetRepository.findCashCategory()
  ]);

  const usdToIdrCents = toScaledRounded(exchangeRate.rate || 16000, 2);
  const categoryMap = new Map();

  for (const target of targets) {
    const key = String(target.category_id);
    categoryMap.set(key, {
      category_id: target.category_id,
      category_name: target.category_name,
      actual_cents: 0n,
      target_bp: toScaledRounded(target.target_percentage, 2),
      drift_tolerance: round2(target.drift_tolerance)
    });
  }

  let totalAssetsCents = 0n;

  for (const holding of holdings) {
    const marketValueCents = toScaledRounded(holding.market_value, 2);
    const isUsd = String(holding.currency).toUpperCase() === 'USD';
    const valueCents = isUsd
      ? divRoundHalfUp(marketValueCents * usdToIdrCents, 100n)
      : marketValueCents;

    totalAssetsCents += valueCents;

    const categoryId = holding.category_id ?? null;
    const key = categoryId !== null ? String(categoryId) : 'uncategorized';

    if (!categoryMap.has(key)) {
      categoryMap.set(key, {
        category_id: categoryId,
        category_name: holding.category_name || 'Tanpa Kategori',
        actual_cents: 0n,
        target_bp: 0n,
        drift_tolerance: DEFAULT_DRIFT_TOLERANCE
      });
    }

    categoryMap.get(key).actual_cents += valueCents;
  }

  const totalCashCents = cashBalances.reduce((total, wallet) => {
    const amountCents = toScaledRounded(wallet.balance, 2);
    const isUsd = String(wallet.currency).toUpperCase() === 'USD';
    return total + (isUsd ? divRoundHalfUp(amountCents * usdToIdrCents, 100n) : amountCents);
  }, 0n);

  const totalPortfolioCents = totalCashCents + totalAssetsCents;
  const totalAssetsIdr = scaledToNumber(totalAssetsCents, 2);
  const totalCashIdr = scaledToNumber(totalCashCents, 2);
  const totalPortfolioIdr = scaledToNumber(totalPortfolioCents, 2);

  if (cashCategory) {
    const key = String(cashCategory.category_id);
    if (!categoryMap.has(key)) {
      categoryMap.set(key, {
        category_id: cashCategory.category_id,
        category_name: cashCategory.category_name,
        actual_cents: 0n,
        target_bp: 0n,
        drift_tolerance: DEFAULT_DRIFT_TOLERANCE
      });
    }
    categoryMap.get(key).actual_cents += totalCashCents;
  }

  const totalTargetBp = targets.reduce(
    (total, target) => total + toScaledRounded(target.target_percentage, 2),
    0n
  );
  const totalTargetPercentage = scaledToNumber(totalTargetBp, 2);
  const isTargetComplete = totalTargetBp === 10000n;

  const allocations = Array.from(categoryMap.values())
    .map((entry) => {
      const actualValueIdr = scaledToNumber(entry.actual_cents, 2);
      const actualBp = totalPortfolioCents > 0n
        ? divRoundHalfUp(entry.actual_cents * 10000n, totalPortfolioCents)
        : 0n;
      const actualPercentage = scaledToNumber(actualBp, 2);
      const targetPercentage = scaledToNumber(entry.target_bp, 2);
      const driftTolerance = round2(entry.drift_tolerance);
      const driftBp = actualBp - entry.target_bp;
      const driftPercentage = scaledToNumber(driftBp, 2);
      const targetValueCents = isTargetComplete
        ? divRoundHalfUp(entry.target_bp * totalPortfolioCents, 10000n)
        : null;
      const targetValueIdr = targetValueCents !== null ? scaledToNumber(targetValueCents, 2) : null;
      const differenceIdr = targetValueCents !== null
        ? scaledToNumber(targetValueCents - entry.actual_cents, 2)
        : null;
      let status = 'Target belum 100%';
      let action = 'BELUM_LENGKAP';
      if (isTargetComplete) {
        status = driftBp > 100n
          ? 'Kelebihan'
          : driftBp < -100n
            ? 'Kekurangan'
            : 'Seimbang';
        action = status === 'Kelebihan' ? 'JUAL' : status === 'Kekurangan' ? 'BELI' : 'TAHAN';
      }

      return {
        category_id: entry.category_id,
        category_name: entry.category_name,
        actual_value_idr: actualValueIdr,
        actual_percentage: actualPercentage,
        target_percentage: targetPercentage,
        drift_tolerance: driftTolerance,
        drift_percentage: driftPercentage,
        target_value_idr: targetValueIdr,
        difference_idr: differenceIdr,
        adjustment_amount_idr: differenceIdr,
        status,
        action,
        actual_percent: actualPercentage,
        target_percent: targetPercentage
      };
    })
    .sort((a, b) => a.category_name.localeCompare(b.category_name, 'id'));

  const unallocatedBp = totalTargetBp < 10000n ? 10000n - totalTargetBp : 0n;
  const unallocatedPercentage = scaledToNumber(unallocatedBp, 2);
  const notes = cashCategory
    ? []
    : ['Saldo kas sudah dimasukkan ke total portofolio, tetapi tidak memiliki kategori bernama Kas untuk ditampilkan pada actual_percent.'];

  return {
    exchange_rate: exchangeRate,
    total_cash_idr: totalCashIdr,
    total_assets_idr: totalAssetsIdr,
    total_portfolio_idr: totalPortfolioIdr,
    total_portfolio_value_idr: totalPortfolioIdr,
    total_target_percentage: totalTargetPercentage,
    unallocated_percentage: unallocatedPercentage,
    is_target_complete: isTargetComplete,
    notes,
    holdings_count: holdings.length,
    allocations
  };
};

module.exports = {
  getExchangeRate,
  getAllocationTargets,
  saveAllocationTargets,
  getRebalancingSummary
};
