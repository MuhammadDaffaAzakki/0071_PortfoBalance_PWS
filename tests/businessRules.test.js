const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const serviceDependencies = {
  '../repositories/rebalancingRepository': {
    findTargetsByUser: async () => targets,
    findExistingCategoryIds: async (ids) => ids,
    upsertTargets: async () => {
      targetsWereSaved = true;
      return [];
    }
  },
  './transactionService': {
    getPortfolioHoldings: async () => holdings
  },
  './exchangeRateService': {
    getUsdToIdrRate: async () => ({ rate: 16000, date: '2026-12-25' })
  },
  '../repositories/walletRepository': {
    getBalancesByUser: async () => cashBalances
  },
  '../repositories/assetRepository': {
    findCashCategory: async () => cashCategory
  }
};

let targets = [];
let holdings = [];
let cashBalances = [];
let cashCategory = { category_id: 2, category_name: 'Kas' };
let targetsWereSaved = false;
let transactionScenario = {};
let transactionQueries = [];

const transactionClient = {
  async query(statement) {
    transactionQueries.push(statement);
    if (statement === 'SELECT currency, balance FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE') {
      return { rows: [{ currency: 'IDR', balance: transactionScenario.balance }] };
    }
    if (statement === 'SELECT currency, is_active FROM master_assets WHERE asset_id = $1 FOR UPDATE') {
      return { rows: [{ currency: 'IDR', is_active: true }] };
    }
    if (statement.includes('SELECT COALESCE(SUM(')) {
      return { rows: [{ net_units: transactionScenario.units }] };
    }
    return { rows: [] };
  },
  release() {}
};

for (const [requestPath, exports] of Object.entries(serviceDependencies)) {
  const modulePath = requestPath.startsWith('../')
    ? path.join(__dirname, '..', requestPath.slice(3))
    : path.join(__dirname, '..', 'services', requestPath.slice(2));
  const resolvedPath = require.resolve(modulePath);
  require.cache[resolvedPath] = {
    id: resolvedPath,
    filename: resolvedPath,
    loaded: true,
    exports
  };
}

const rebalancingService = require('../services/rebalancingService');
const { requireInvestor } = require('../middleware/authMiddleware');
const databasePath = require.resolve('../config/db');
require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: { connect: async () => transactionClient }
};
const transactionRepository = require('../repositories/transactionRepository');

test('summary does not calculate nominal adjustments before targets reach 100%', async () => {
  targets = [{
    category_id: 1,
    category_name: 'Saham',
    target_percentage: 80,
    drift_tolerance: 5
  }];
  holdings = [{
    asset_id: 10,
    category_id: 1,
    category_name: 'Saham',
    currency: 'IDR',
    market_value: 100
  }];
  cashBalances = [];

  const summary = await rebalancingService.getRebalancingSummary(7);

  assert.equal(summary.is_target_complete, false);
  assert.equal(summary.total_cash_idr, 0);
  assert.equal(summary.total_assets_idr, 100);
  assert.equal(summary.total_portfolio_idr, 100);
  assert.equal(summary.allocations[0].target_value_idr, null);
  assert.equal(summary.allocations[0].adjustment_amount_idr, null);
  assert.equal(summary.allocations[0].status, 'Target belum 100%');
});

test('complete target summary uses Kas and fixed one-point status threshold', async () => {
  targets = [
    { category_id: 1, category_name: 'Saham', target_percentage: 80, drift_tolerance: 5 },
    { category_id: 2, category_name: 'Kas', target_percentage: 20, drift_tolerance: 5 }
  ];
  holdings = [{
    asset_id: 10,
    category_id: 1,
    category_name: 'Saham',
    currency: 'IDR',
    market_value: 90
  }];
  cashBalances = [{ currency: 'IDR', balance: 10 }];

  const summary = await rebalancingService.getRebalancingSummary(7);
  const allocations = new Map(summary.allocations.map((item) => [item.category_name, item]));

  assert.equal(summary.is_target_complete, true);
  assert.equal(summary.total_cash_idr, 10);
  assert.equal(summary.total_assets_idr, 90);
  assert.equal(summary.total_portfolio_idr, 100);
  assert.equal(allocations.get('Saham').status, 'Kelebihan');
  assert.equal(allocations.get('Kas').status, 'Kekurangan');
});

test('exactly one percentage point of drift remains balanced', async () => {
  targets = [
    { category_id: 1, category_name: 'Saham', target_percentage: 99, drift_tolerance: 0 },
    { category_id: 2, category_name: 'Kas', target_percentage: 1, drift_tolerance: 0 }
  ];
  holdings = [{
    asset_id: 10,
    category_id: 1,
    category_name: 'Saham',
    currency: 'IDR',
    market_value: 98
  }];
  cashBalances = [{ currency: 'IDR', balance: 2 }];

  const summary = await rebalancingService.getRebalancingSummary(7);

  assert.ok(summary.allocations.every((item) => item.status === 'Seimbang'));
});

test('target allocation rejects totals above 100 percent without saving', async () => {
  targetsWereSaved = false;

  await assert.rejects(
    rebalancingService.saveAllocationTargets(7, [
      { category_id: 1, target_percent: 70 },
      { category_id: 2, target_percent: 31 }
    ]),
    (error) => error.statusCode === 400 && error.message.includes('Sisa persentase')
  );
  assert.equal(targetsWereSaved, false);
});

test('ADMIN is rejected by investor-only middleware', () => {
  let responseStatus;
  let nextCalled = false;
  const response = {
    status(code) {
      responseStatus = code;
      return this;
    },
    json() {
      return this;
    }
  };

  requireInvestor(
    { user: { role: 'ADMIN' } },
    response,
    () => { nextCalled = true; }
  );

  assert.equal(responseStatus, 403);
  assert.equal(nextCalled, false);
});

test('BUY with insufficient cash rolls back before changing wallet or inserting transaction', async () => {
  transactionScenario = { balance: 10, units: 0 };
  transactionQueries = [];

  await assert.rejects(
    transactionRepository.createWithBalanceUpdate({
      userId: 7,
      walletId: 3,
      assetId: 10,
      transactionType: 'BUY',
      units: 1,
      pricePerUnit: 100,
      fee: 0,
      totalAmount: 100,
      balanceDelta: -100,
      transactionDate: '2026-12-25',
      notes: null
    }),
    (error) => error.statusCode === 400 && error.message.includes('Saldo kas')
  );

  assert.ok(transactionQueries.includes('ROLLBACK'));
  assert.equal(transactionQueries.some((query) => query.startsWith('UPDATE wallets')), false);
  assert.equal(transactionQueries.some((query) => query.startsWith('INSERT INTO transactions')), false);
});

test('SELL above wallet holdings rolls back without changing cash balance', async () => {
  transactionScenario = { balance: 100, units: 2 };
  transactionQueries = [];

  await assert.rejects(
    transactionRepository.createWithBalanceUpdate({
      userId: 7,
      walletId: 3,
      assetId: 10,
      transactionType: 'SELL',
      units: 3,
      pricePerUnit: 10,
      fee: 0,
      totalAmount: 30,
      balanceDelta: 30,
      transactionDate: '2026-12-25',
      notes: null
    }),
    (error) => error.statusCode === 400 && error.message.includes('melebihi kepemilikan')
  );

  assert.ok(transactionQueries.includes('ROLLBACK'));
  assert.equal(transactionQueries.some((query) => query.startsWith('UPDATE wallets')), false);
  assert.equal(transactionQueries.some((query) => query.startsWith('INSERT INTO transactions')), false);
});
