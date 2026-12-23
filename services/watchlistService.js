const watchlistRepository = require('../repositories/watchlistRepository');
const assetRepository = require('../repositories/assetRepository');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const formatWatchlistRow = (row) => ({
  ...row,
  current_price: Number(row.current_price) || 0,
  target_price: row.target_price !== null && row.target_price !== undefined ? Number(row.target_price) : null
});

const parseTargetPrice = (value) => {
  if (value === null || String(value).trim() === '') {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw createHttpError(400, 'target_price harus berupa angka tidak negatif.');
  }

  return Number(parsed.toFixed(2));
};

const parseNotes = (value) => {
  if (value === null) {
    return null;
  }
  const clean = String(value).trim();
  return clean === '' ? null : clean;
};

const getWatchlists = async (userId, searchQuery) => {
  const rows = await watchlistRepository.findAllByUser(userId, searchQuery);
  return rows.map(formatWatchlistRow);
};

const addWatchlist = async (userId, payload = {}) => {
  const assetId = parseInt(payload.asset_id, 10);
  if (Number.isNaN(assetId) || assetId <= 0) {
    throw createHttpError(400, 'asset_id wajib diisi dengan angka yang valid.');
  }

  const asset = await assetRepository.findAssetById(assetId, {
    userId,
    role: 'INVESTOR'
  });
  if (!asset) {
    throw createHttpError(404, 'Aset tidak ditemukan atau Anda tidak memiliki akses ke aset tersebut.');
  }

  const duplicate = await watchlistRepository.findByUserAndAsset(userId, assetId);
  if (duplicate) {
    throw createHttpError(409, 'Aset tersebut sudah ada di dalam watchlist Anda.');
  }

  const targetPrice = payload.target_price !== undefined ? parseTargetPrice(payload.target_price) : null;
  const notes = payload.notes !== undefined ? parseNotes(payload.notes) : null;

  try {
    const created = await watchlistRepository.create({
      userId,
      assetId,
      targetPrice,
      notes
    });
    return formatWatchlistRow(created);
  } catch (err) {
    if (err.code === '23505') {
      throw createHttpError(409, 'Aset tersebut sudah ada di dalam watchlist Anda.');
    }
    throw err;
  }
};

const updateWatchlist = async (watchlistId, userId, payload = {}) => {
  const parsedId = parseInt(watchlistId, 10);
  if (Number.isNaN(parsedId) || parsedId <= 0) {
    throw createHttpError(400, 'ID watchlist tidak valid.');
  }

  const existing = await watchlistRepository.findByIdAndUser(parsedId, userId);
  if (!existing) {
    throw createHttpError(404, 'Item watchlist tidak ditemukan.');
  }

  const targetPrice =
    payload.target_price !== undefined
      ? parseTargetPrice(payload.target_price)
      : existing.target_price !== null && existing.target_price !== undefined
        ? Number(existing.target_price)
        : null;

  const notes = payload.notes !== undefined ? parseNotes(payload.notes) : existing.notes;

  const updated = await watchlistRepository.update(parsedId, userId, {
    targetPrice,
    notes
  });

  return formatWatchlistRow(updated);
};

const deleteWatchlist = async (watchlistId, userId) => {
  const parsedId = parseInt(watchlistId, 10);
  if (Number.isNaN(parsedId) || parsedId <= 0) {
    throw createHttpError(400, 'ID watchlist tidak valid.');
  }

  const deleted = await watchlistRepository.remove(parsedId, userId);
  if (!deleted) {
    throw createHttpError(404, 'Item watchlist tidak ditemukan.');
  }
};

module.exports = {
  getWatchlists,
  addWatchlist,
  updateWatchlist,
  deleteWatchlist
};
