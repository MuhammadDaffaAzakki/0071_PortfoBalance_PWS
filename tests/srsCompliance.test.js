const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');

// ==================== MOCK STATE ====================
let dbHandler = async () => ({ rows: [] });
let clientHandler = async () => ({ rows: [] });

const mockDb = {
  query: (...args) => dbHandler(...args),
  connect: async () => ({
    query: (...args) => clientHandler(...args),
    release: () => {}
  })
};

const dbPath = require.resolve('../config/db');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: mockDb
};

process.env.JWT_SECRET = 'test-secret-jwt-key';
process.env.JWT_REFRESH_SECRET = 'test-secret-refresh-key';

const {
  parseScaled,
  formatScaled,
  scaledToNumber,
  mulUnitsByPriceToCents,
  getTodayWib,
  parsePositiveInt
} = require('../utils/decimal');
const loginRateLimiter = require('../services/loginRateLimiter');
const authController = require('../controllers/authController');
const walletService = require('../services/walletService');
const assetService = require('../services/assetService');
const transactionService = require('../services/transactionService');
const transactionRepository = require('../repositories/transactionRepository');
const rebalancingService = require('../services/rebalancingService');
const watchlistService = require('../services/watchlistService');
const { requireInvestor, requireAdmin } = require('../middleware/authMiddleware');

const createMockRes = () => {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    headers,
    set(key, val) {
      headers[key] = val;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
};

// ==================== 1. DECIMAL PRECISION & WIB ====================

test('decimal utilities avoid floating-point drift', () => {
  const a = parseScaled('0.1', 2);
  const b = parseScaled('0.2', 2);
  assert.equal(formatScaled(a + b, 2), '0.30');

  const units = parseScaled('1.5', 6);
  const price = parseScaled('1.01', 2);
  // 1.5 * 1.01 = 1.515 -> half-up = 1.52
  assert.equal(formatScaled(mulUnitsByPriceToCents(units, price), 2), '1.52');

  const p1 = parseScaled('33.33', 2);
  const p2 = parseScaled('33.33', 2);
  const p3 = parseScaled('33.34', 2);
  assert.equal(p1 + p2 + p3, 10000n);

  // Rejects > 2 decimal places
  assert.equal(parseScaled('10.123', 2), null);
  // Trailing zeros beyond scale are still valid
  assert.equal(parseScaled('10.500', 2), 1050n);
  // Strict positive int rejects partial numeric strings
  assert.equal(parsePositiveInt('12abc'), null);
  assert.equal(parsePositiveInt('0'), null);
  assert.equal(parsePositiveInt('12'), 12);
});

test('getTodayWib uses UTC+7 instead of UTC', () => {
  // 2026-12-25 18:00:00 UTC === 2026-12-26 01:00:00 WIB
  assert.equal(getTodayWib(new Date('2026-12-25T18:00:00.000Z')), '2026-12-26');
  // 2026-12-25 16:59:59 UTC === 2026-12-25 23:59:59 WIB
  assert.equal(getTodayWib(new Date('2026-12-25T16:59:59.000Z')), '2026-12-25');
});

// ==================== 2. WALLETS CASE-INSENSITIVE & TRIM ====================

test('wallet create rejects duplicate name differing only in case and whitespace (409)', async () => {
  const existingWallets = [{ wallet_id: 1, user_id: 7, wallet_name: 'Bibit Utama' }];
  const capturedQueries = [];

  dbHandler = async (sql, params) => {
    capturedQueries.push({ sql, params });
    if (sql.includes('LOWER(BTRIM(wallet_name)) = LOWER(BTRIM($2))')) {
      const target = String(params[1]).trim().toLowerCase();
      const found = existingWallets.find(
        (w) => w.user_id === params[0] && w.wallet_name.trim().toLowerCase() === target
      );
      return { rows: found ? [{ wallet_id: found.wallet_id }] : [] };
    }
    return { rows: [] };
  };

  await assert.rejects(
    walletService.createNewWallet(7, {
      wallet_name: '  bIbIt uTaMa  ',
      platform_name: 'Bibit',
      currency: 'IDR',
      balance: 100000
    }),
    (err) => err.statusCode === 409 && err.message === 'Nama dompet sudah digunakan'
  );

  assert.ok(capturedQueries.some((q) => q.sql.includes('LOWER(BTRIM(wallet_name))')));
});

test('wallet create handles missing platform_name with 400 (not 500 TypeError)', async () => {
  await assert.rejects(
    walletService.createNewWallet(7, {
      wallet_name: 'Dompet Baru',
      currency: 'IDR'
    }),
    (err) => err.statusCode === 400
  );
});

test('wallet update rejects duplicate case-insensitive name of another wallet but excludes self', async () => {
  const wallets = [
    { wallet_id: 1, user_id: 7, wallet_name: 'Bibit Utama', platform_name: 'Bibit', currency: 'IDR', balance: '1000.00', notes: null },
    { wallet_id: 2, user_id: 7, wallet_name: 'Stockbit', platform_name: 'Stockbit', currency: 'IDR', balance: '500.00', notes: null }
  ];

  const handleQuery = async (sql, params) => {
    if (sql.includes('SELECT currency FROM wallets WHERE wallet_id = $1')) {
      const w = wallets.find((item) => item.wallet_id === params[0] && item.user_id === params[1]);
      return { rows: w ? [{ currency: w.currency }] : [] };
    }
    if (sql.includes('WHERE wallet_id = $1 AND user_id = $2')) {
      const w = wallets.find((item) => item.wallet_id === params[0] && item.user_id === params[1]);
      return { rows: w ? [w] : [] };
    }
    if (sql.includes('LOWER(BTRIM(wallet_name)) = LOWER(BTRIM($2))')) {
      const target = String(params[1]).trim().toLowerCase();
      const excludeId = params[2] ?? null;
      const found = wallets.find(
        (w) => w.user_id === params[0] &&
               w.wallet_name.trim().toLowerCase() === target &&
               (excludeId === null || w.wallet_id !== excludeId)
      );
      return { rows: found ? [{ wallet_id: found.wallet_id }] : [] };
    }
    if (sql.startsWith('UPDATE wallets')) {
      return {
        rows: [{
          wallet_id: params[5],
          user_id: params[6],
          wallet_name: params[0],
          platform_name: params[1],
          currency: params[2],
          balance: params[3],
          notes: params[4]
        }]
      };
    }
    return { rows: [] };
  };

  dbHandler = handleQuery;
  clientHandler = handleQuery;

  // Duplicate with wallet 2's name
  await assert.rejects(
    walletService.updateExistingWallet(7, 1, {
      wallet_name: '  STOCKBIT ',
      platform_name: 'Bibit',
      currency: 'IDR',
      balance: 1000
    }),
    (err) => err.statusCode === 409 && err.message === 'Nama dompet sudah digunakan'
  );

  // Updating own name with different casing is allowed
  const updated = await walletService.updateExistingWallet(7, 1, {
    wallet_name: '  bibit utama  ',
    platform_name: 'Bibit',
    currency: 'IDR',
    balance: 1000
  });
  assert.equal(updated.wallet_name, 'bibit utama');
});

test('wallet update rejects currency change and delete when wallet has transactions (409)', async () => {
  const handleQuery = async (sql) => {
    if (sql.includes('SELECT currency FROM wallets')) {
      return { rows: [{ currency: 'IDR' }] };
    }
    if (sql.includes('SELECT wallet_id FROM wallets WHERE wallet_id = $1 AND user_id = $2 FOR UPDATE')) {
      return { rows: [{ wallet_id: 1 }] };
    }
    if (sql.includes('SELECT wallet_id, user_id, wallet_name')) {
      return { rows: [{ wallet_id: 1, user_id: 7, wallet_name: 'Bibit', platform_name: 'Bibit', currency: 'IDR', balance: '1000.00', notes: null }] };
    }
    if (sql.includes('LOWER(BTRIM(wallet_name))')) {
      return { rows: [] };
    }
    if (sql.includes('FROM transactions WHERE wallet_id = $1')) {
      return { rows: [{ '?column?': 1 }] };
    }
    return { rows: [] };
  };

  dbHandler = handleQuery;
  clientHandler = handleQuery;

  await assert.rejects(
    walletService.updateExistingWallet(7, 1, {
      wallet_name: 'Bibit',
      platform_name: 'Bibit',
      currency: 'USD',
      balance: 1000
    }),
    (err) => err.statusCode === 409
  );

  await assert.rejects(
    walletService.removeWallet(7, 1),
    (err) => err.statusCode === 409
  );
});

// ==================== 3. CATEGORIES & MASTER ASSETS ====================

test('category create checks case-insensitive duplicate and delete rejects in-use category (409)', async () => {
  dbHandler = async (sql, params) => {
    if (sql.includes('LOWER(BTRIM(category_name))')) {
      return String(params[0]).trim().toLowerCase() === 'saham'
        ? { rows: [{ category_id: 1 }] }
        : { rows: [] };
    }
    if (sql.includes('FROM asset_categories') && sql.includes('WHERE category_id = $1')) {
      return { rows: [{ category_id: 1, category_name: 'Saham' }] };
    }
    if (sql.includes('FROM master_assets WHERE category_id = $1')) {
      return { rows: [{ asset_id: 10 }] };
    }
    return { rows: [] };
  };

  await assert.rejects(
    assetService.createCategory({ categoryName: '  sAhAm  ', description: 'dup' }),
    (err) => err.statusCode === 409
  );

  await assert.rejects(
    assetService.deleteCategory(1),
    (err) => err.statusCode === 409
  );
});

test('master asset ticker uniqueness is global case-insensitive & currency change blocked if used', async () => {
  const capturedQueries = [];
  dbHandler = async (sql, params) => {
    capturedQueries.push({ sql, params });
    if (sql.includes('FROM asset_categories') && sql.includes('WHERE category_id = $1')) {
      return { rows: [{ category_id: 1, category_name: 'Saham' }] };
    }
    if (sql.includes('LOWER(BTRIM(ticker)) = LOWER(BTRIM($1))')) {
      // Simulate existing ticker owned by ANOTHER investor/global
      return String(params[0]).trim().toLowerCase() === 'bbca'
        ? { rows: [{ asset_id: 99 }] }
        : { rows: [] };
    }
    if (sql.includes('FROM master_assets a') && sql.includes('WHERE a.asset_id = $1')) {
      return { rows: [{ asset_id: 10, category_id: 1, ticker: 'TLKM', asset_name: 'Telkom', currency: 'IDR', current_price: '3000.00', created_by: null, is_active: true }] };
    }
    if (sql.includes('FROM transactions WHERE asset_id = $1')) {
      return { rows: [{ transaction_id: 1 }] };
    }
    return { rows: [] };
  };

  await assert.rejects(
    assetService.createAsset({
      categoryId: 1,
      ticker: '  bbca ',
      assetName: 'BCA',
      currency: 'IDR',
      currentPrice: 10000,
      userId: 1,
      role: 'ADMIN'
    }),
    (err) => err.statusCode === 409
  );

  const tickerCheck = capturedQueries.find((q) => q.sql.includes('LOWER(BTRIM(ticker))'));
  assert.ok(tickerCheck, 'Should check LOWER(BTRIM(ticker))');
  assert.equal(tickerCheck.sql.includes('created_by'), false, 'Ticker uniqueness must be global');

  await assert.rejects(
    assetService.updateAsset(10, {
      categoryId: 1,
      ticker: 'TLKM',
      assetName: 'Telkom Indonesia',
      currency: 'USD',
      currentPrice: 1
    }, { userId: 1, role: 'ADMIN' }),
    (err) => err.statusCode === 409
  );
});

test('master asset write operations reject INVESTOR with 403', async () => {
  await assert.rejects(
    assetService.createAsset({
      categoryId: 1,
      ticker: 'NEW1',
      assetName: 'New Asset',
      currency: 'IDR',
      currentPrice: 1000,
      userId: 7,
      role: 'INVESTOR'
    }),
    (err) => err.statusCode === 403 && err.message === 'Akses ditolak. Fitur ini hanya dapat diakses oleh Administrator.'
  );

  await assert.rejects(
    assetService.updateAsset(10, {
      categoryId: 1,
      ticker: 'TLKM',
      assetName: 'Telkom',
      currency: 'IDR',
      currentPrice: 3000
    }, { userId: 7, role: 'INVESTOR' }),
    (err) => err.statusCode === 403 && err.message === 'Akses ditolak. Fitur ini hanya dapat diakses oleh Administrator.'
  );

  await assert.rejects(
    assetService.deleteAsset(10, { userId: 7, role: 'INVESTOR' }),
    (err) => err.statusCode === 403 && err.message === 'Akses ditolak. Fitur ini hanya dapat diakses oleh Administrator.'
  );
});

// ==================== 4. AUTH, RATE LIMIT, RBAC ====================

test('register ignores role field (always INVESTOR) and enforces password complexity', async () => {
  let insertedRole = null;
  dbHandler = async (sql) => {
    if (sql.includes('SELECT user_id FROM users')) {
      return { rows: [] };
    }
    if (sql.startsWith('INSERT INTO users')) {
      insertedRole = sql.includes("'INVESTOR'") ? 'INVESTOR' : 'OTHER';
      return { rows: [{ user_id: 10, full_name: 'Budi', email: 'budi@example.com', role: 'INVESTOR' }] };
    }
    return { rows: [] };
  };

  // Weak password rejected
  const weakRes = createMockRes();
  await authController.register(
    { body: { full_name: 'Budi', email: 'budi@example.com', password: 'passwordonly', role: 'ADMIN' } },
    weakRes
  );
  assert.equal(weakRes.statusCode, 400);

  // Valid registration forces INVESTOR role
  const okRes = createMockRes();
  await authController.register(
    { body: { full_name: ' Budi ', email: '  BUDI@Example.com ', password: 'Password1', role: 'ADMIN' } },
    okRes
  );
  assert.equal(okRes.statusCode, 201);
  assert.equal(okRes.body.data.role, 'INVESTOR');
  assert.equal(insertedRole, 'INVESTOR');
});

test('login uses generic error message and locks out after 5 consecutive failures', async () => {
  loginRateLimiter.clearAll();
  const validHash = await bcrypt.hash('Secret123', 4);

  dbHandler = async (sql) => {
    if (sql.includes('SELECT user_id, full_name, email, password_hash, role FROM users')) {
      return {
        rows: [{
          user_id: 5,
          full_name: 'Investor',
          email: 'investor@example.com',
          password_hash: validHash,
          role: 'INVESTOR'
        }]
      };
    }
    if (sql.startsWith('INSERT INTO refresh_tokens')) {
      return { rows: [] };
    }
    return { rows: [] };
  };

  for (let i = 0; i < 5; i++) {
    const res = createMockRes();
    await authController.login(
      { body: { email: 'investor@example.com', password: 'WrongPassword1' } },
      res
    );
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, 'Email atau password salah');
  }

  // 6th attempt even with CORRECT password is blocked (429)
  const lockedRes = createMockRes();
  await authController.login(
    { body: { email: '  INVESTOR@example.com ', password: 'Secret123' } },
    lockedRes
  );
  assert.equal(lockedRes.statusCode, 429);
  assert.ok(Number(lockedRes.headers['Retry-After']) > 0);

  // Logout hashes refresh_token and updates revoked_at
  let capturedHash = null;
  dbHandler = async (sql, params) => {
    if (sql.includes('UPDATE refresh_tokens SET revoked_at = NOW()')) {
      capturedHash = params[0];
    }
    return { rows: [] };
  };
  const logoutRes = createMockRes();
  await authController.logout({ body: { refresh_token: 'sample-refresh-token' } }, logoutRes);
  assert.equal(logoutRes.statusCode, 200);
  assert.equal(
    capturedHash,
    crypto.createHash('sha256').update('sample-refresh-token').digest('hex')
  );

  loginRateLimiter.clearAll();
});

test('RBAC rejects ADMIN from investor routes and INVESTOR from admin routes (403)', () => {
  const adminRes = createMockRes();
  let called = false;
  requireInvestor({ user: { user_id: 1, role: 'ADMIN' } }, adminRes, () => { called = true; });
  assert.equal(adminRes.statusCode, 403);
  assert.equal(called, false);

  const investorRes = createMockRes();
  requireAdmin({ user: { user_id: 2, role: 'INVESTOR' } }, investorRes, () => { called = true; });
  assert.equal(investorRes.statusCode, 403);
  assert.equal(called, false);
});

// ==================== 5. TRANSACTIONS ATOMICITY & VALIDATION ====================

test('transaction rejects inactive asset and future date relative to WIB', async () => {
  dbHandler = async (sql) => {
    if (sql.includes('FROM wallets')) {
      return { rows: [{ wallet_id: 1, user_id: 7, currency: 'IDR', balance: '1000000.00' }] };
    }
    if (sql.includes('FROM master_assets')) {
      return { rows: [{ asset_id: 10, currency: 'IDR', is_active: false }] };
    }
    return { rows: [] };
  };

  await assert.rejects(
    transactionService.createTransaction(7, {
      walletId: 1,
      assetId: 10,
      transactionType: 'BUY',
      units: 1,
      pricePerUnit: 1000,
      fee: 0,
      transactionDate: getTodayWib()
    }),
    (err) => err.statusCode === 400 && err.message.includes('tidak aktif')
  );

  // Active asset with tomorrow date (WIB)
  dbHandler = async (sql) => {
    if (sql.includes('FROM wallets')) {
      return { rows: [{ wallet_id: 1, user_id: 7, currency: 'IDR', balance: '1000000.00' }] };
    }
    if (sql.includes('FROM master_assets')) {
      return { rows: [{ asset_id: 10, currency: 'IDR', is_active: true }] };
    }
    return { rows: [] };
  };

  const tomorrowWib = getTodayWib(new Date(Date.now() + 24 * 60 * 60 * 1000));
  await assert.rejects(
    transactionService.createTransaction(7, {
      walletId: 1,
      assetId: 10,
      transactionType: 'BUY',
      units: 1,
      pricePerUnit: 1000,
      fee: 0,
      transactionDate: tomorrowWib
    }),
    (err) => err.statusCode === 400 && err.message.includes('WIB')
  );
});

test('updating a BUY transaction that would leave negative units rolls back', async () => {
  const queries = [];
  clientHandler = async (sql) => {
    queries.push(sql);
    if (sql.startsWith('SELECT * FROM transactions WHERE transaction_id = $1')) {
      return {
        rows: [{
          transaction_id: 50,
          user_id: 7,
          wallet_id: 1,
          asset_id: 10,
          transaction_type: 'BUY',
          units: '10.000000',
          total_amount: '1000.00'
        }]
      };
    }
    if (sql.includes('FROM wallets WHERE wallet_id = ANY')) {
      return { rows: [{ wallet_id: 1, currency: 'IDR', balance: '5000.00' }] };
    }
    if (sql.includes('SELECT currency, is_active FROM master_assets')) {
      return { rows: [{ currency: 'IDR', is_active: true }] };
    }
    if (sql.includes('SELECT COALESCE(SUM(')) {
      // User already sold 8 units, so excluding this BUY leaves -8 units
      return { rows: [{ net_units: '-8.000000' }] };
    }
    return { rows: [] };
  };

  // Trying to reduce BUY from 10 units to 5 units -> -8 + 5 = -3 < 0
  await assert.rejects(
    transactionRepository.updateWithBalanceUpdate(50, 7, {
      walletId: 1,
      assetId: 10,
      transactionType: 'BUY',
      units: 5,
      pricePerUnit: 100,
      fee: 0,
      totalAmount: 500,
      newBalanceDelta: -500,
      transactionDate: getTodayWib(),
      notes: null
    }),
    (err) => err.statusCode === 400 && err.message.includes('unit kepemilikan')
  );

  assert.ok(queries.includes('ROLLBACK'));
  assert.equal(queries.some((q) => q.startsWith('UPDATE wallets')), false);
  assert.equal(queries.some((q) => q.startsWith('UPDATE transactions')), false);
});

test('deleting a DIVIDEND transaction that would cause negative cash balance rolls back', async () => {
  const queries = [];
  clientHandler = async (sql) => {
    queries.push(sql);
    if (sql.startsWith('SELECT * FROM transactions WHERE transaction_id = $1')) {
      return {
        rows: [{
          transaction_id: 60,
          user_id: 7,
          wallet_id: 1,
          asset_id: 10,
          transaction_type: 'DIVIDEND',
          units: '0.000000',
          total_amount: '500.00'
        }]
      };
    }
    if (sql.includes('SELECT balance FROM wallets WHERE wallet_id = $1')) {
      return { rows: [{ balance: '200.00' }] };
    }
    return { rows: [] };
  };

  await assert.rejects(
    transactionRepository.deleteWithBalanceUpdate(60, 7),
    (err) => err.statusCode === 400 && err.message.includes('saldo kas')
  );

  assert.ok(queries.includes('ROLLBACK'));
  assert.equal(queries.some((q) => q.startsWith('UPDATE wallets')), false);
  assert.equal(queries.some((q) => q.startsWith('DELETE FROM transactions')), false);
});

// ==================== 6. REBALANCING & WATCHLIST ====================

test('rebalancing accepts 33.33 + 33.33 + 33.34 = 100% exactly', async () => {
  dbHandler = async (sql, params) => {
    if (sql.includes('FROM asset_categories WHERE category_id = ANY')) {
      return { rows: params[0].map((id) => ({ category_id: id })) };
    }
    return { rows: [] };
  };
  clientHandler = async (sql) => {
    if (sql.includes('FROM allocation_targets t')) {
      return {
        rows: [
          { target_id: 1, category_id: 1, category_name: 'A', target_percentage: '33.33', drift_tolerance: '5.00' },
          { target_id: 2, category_id: 2, category_name: 'B', target_percentage: '33.33', drift_tolerance: '5.00' },
          { target_id: 3, category_id: 3, category_name: 'C', target_percentage: '33.34', drift_tolerance: '5.00' }
        ]
      };
    }
    return { rows: [] };
  };

  const saved = await rebalancingService.saveAllocationTargets(7, [
    { category_id: 1, target_percent: 33.33 },
    { category_id: 2, target_percent: 33.33 },
    { category_id: 3, target_percent: 33.34 }
  ]);
  assert.equal(saved.length, 3);
  const sum = scaledToNumber(
    saved.reduce((acc, row) => acc + parseScaled(row.target_percentage, 2), 0n),
    2
  );
  assert.equal(sum, 100);
});

test('watchlist enforces target_buy_price > 0, notes <= 1000, and duplicate 409', async () => {
  dbHandler = async (sql) => {
    if (sql.includes('FROM master_assets a')) {
      return { rows: [{ asset_id: 10, ticker: 'BBCA', currency: 'IDR', created_by: null }] };
    }
    if (sql.includes('FROM watchlists WHERE user_id = $1 AND asset_id = $2')) {
      return { rows: [] };
    }
    return { rows: [] };
  };

  await assert.rejects(
    watchlistService.addWatchlist(7, { asset_id: 10, target_buy_price: 0 }),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    watchlistService.addWatchlist(7, {
      asset_id: 10,
      target_buy_price: 9500,
      analysis_notes: 'x'.repeat(1001)
    }),
    (err) => err.statusCode === 400 && err.message.includes('1000')
  );

  dbHandler = async (sql) => {
    if (sql.includes('FROM master_assets a')) {
      return { rows: [{ asset_id: 10, ticker: 'BBCA', currency: 'IDR', created_by: null }] };
    }
    if (sql.includes('FROM watchlists WHERE user_id = $1 AND asset_id = $2')) {
      return { rows: [{ watchlist_id: 1 }] };
    }
    return { rows: [] };
  };

  await assert.rejects(
    watchlistService.addWatchlist(7, { asset_id: 10, target_buy_price: 9500 }),
    (err) => err.statusCode === 409
  );
});
