const rebalancingRepository = require('../repositories/rebalancingRepository');
const transactionService = require('./transactionService');
const exchangeRateService = require('./exchangeRateService');

const DEFAULT_DRIFT_TOLERANCE = 5;

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const round2 = (value) => Number((Number(value) || 0).toFixed(2));

const formatTargetRow = (row) => ({
  target_id: row.target_id,
  category_id: row.category_id,
  category_name: row.category_name,
  description: row.description,
  target_percentage: round2(row.target_percentage),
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
  let totalPercentage = 0;

  for (const item of rawTargets) {
    const categoryId = parseInt(item?.category_id, 10);
    if (Number.isNaN(categoryId) || categoryId <= 0) {
      throw createHttpError(400, 'Setiap target wajib memiliki category_id yang valid.');
    }

    if (seenCategoryIds.has(categoryId)) {
      throw createHttpError(400, `Kategori dengan category_id ${categoryId} duplikat dalam daftar target.`);
    }
    seenCategoryIds.add(categoryId);

    if (item.target_percentage === undefined || item.target_percentage === null || String(item.target_percentage).trim() === '') {
      throw createHttpError(400, `target_percentage wajib diisi untuk category_id ${categoryId}.`);
    }

    const targetPercentage = Number(item.target_percentage);
    if (!Number.isFinite(targetPercentage) || targetPercentage < 0 || targetPercentage > 100) {
      throw createHttpError(400, `target_percentage untuk category_id ${categoryId} harus berupa angka antara 0 hingga 100.`);
    }

    let driftTolerance = DEFAULT_DRIFT_TOLERANCE;
    if (item.drift_tolerance !== undefined && item.drift_tolerance !== null && String(item.drift_tolerance).trim() !== '') {
      driftTolerance = Number(item.drift_tolerance);
      if (!Number.isFinite(driftTolerance) || driftTolerance < 0 || driftTolerance > 100) {
        throw createHttpError(400, `drift_tolerance untuk category_id ${categoryId} harus berupa angka antara 0 hingga 100.`);
      }
    }

    totalPercentage += targetPercentage;
    normalized.push({
      categoryId,
      targetPercentage: round2(targetPercentage),
      driftTolerance: round2(driftTolerance)
    });
  }

  if (round2(totalPercentage) > 100) {
    throw createHttpError(
      400,
      `Total target_percentage tidak boleh melebihi 100% (saat ini ${round2(totalPercentage)}%).`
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
  const [holdings, targets, exchangeRate] = await Promise.all([
    transactionService.getPortfolioHoldings(userId),
    rebalancingRepository.findTargetsByUser(userId),
    exchangeRateService.getUsdToIdrRate()
  ]);

  const usdToIdr = Number(exchangeRate.rate) || 16000;
  const categoryMap = new Map();

  for (const target of targets) {
    const key = String(target.category_id);
    categoryMap.set(key, {
      category_id: target.category_id,
      category_name: target.category_name,
      actual_value_idr: 0,
      target_percentage: round2(target.target_percentage),
      drift_tolerance: round2(target.drift_tolerance)
    });
  }

  let totalPortfolioValueIdr = 0;

  for (const holding of holdings) {
    const marketValue = Number(holding.market_value) || 0;
    const isUsd = String(holding.currency).toUpperCase() === 'USD';
    const valueIdr = isUsd ? marketValue * usdToIdr : marketValue;

    totalPortfolioValueIdr += valueIdr;

    const categoryId = holding.category_id ?? null;
    const key = categoryId !== null ? String(categoryId) : 'uncategorized';

    if (!categoryMap.has(key)) {
      categoryMap.set(key, {
        category_id: categoryId,
        category_name: holding.category_name || 'Tanpa Kategori',
        actual_value_idr: 0,
        target_percentage: 0,
        drift_tolerance: DEFAULT_DRIFT_TOLERANCE
      });
    }

    categoryMap.get(key).actual_value_idr += valueIdr;
  }

  totalPortfolioValueIdr = round2(totalPortfolioValueIdr);

  let totalTargetPercentage = 0;
  const allocations = Array.from(categoryMap.values())
    .map((entry) => {
      const actualValueIdr = round2(entry.actual_value_idr);
      const actualPercentage =
        totalPortfolioValueIdr > 0 ? round2((actualValueIdr / totalPortfolioValueIdr) * 100) : 0;
      const targetPercentage = round2(entry.target_percentage);
      const driftTolerance = round2(entry.drift_tolerance);
      const driftPercentage = round2(actualPercentage - targetPercentage);
      const targetValueIdr = round2((targetPercentage / 100) * totalPortfolioValueIdr);
      const differenceIdr = round2(targetValueIdr - actualValueIdr);

      let action = 'TAHAN';
      if (driftPercentage < -driftTolerance) {
        action = 'BELI';
      } else if (driftPercentage > driftTolerance) {
        action = 'JUAL';
      }

      totalTargetPercentage += targetPercentage;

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
        action
      };
    })
    .sort((a, b) => a.category_name.localeCompare(b.category_name, 'id'));

  totalTargetPercentage = round2(totalTargetPercentage);
  const unallocatedPercentage = round2(Math.max(0, 100 - totalTargetPercentage));

  return {
    exchange_rate: exchangeRate,
    total_portfolio_value_idr: totalPortfolioValueIdr,
    total_target_percentage: totalTargetPercentage,
    unallocated_percentage: unallocatedPercentage,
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
