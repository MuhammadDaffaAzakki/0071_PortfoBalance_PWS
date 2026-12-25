const watchlistRepository = require('../repositories/watchlistRepository');
const assetRepository = require('../repositories/assetRepository');
const { parseScaled, scaledToNumber, parsePositiveInt } = require('../utils/decimal');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const formatWatchlistRow = (row) => ({
  ...row,
  current_price: Number(row.current_price) || 0,
  target_price: row.target_price !== null && row.target_price !== undefined ? Number(row.target_price) : null,
  target_buy_price: row.target_price !== null && row.target_price !== undefined ? Number(row.target_price) : null,
  analysis_notes: row.notes ?? null
});

const parseTargetPrice = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    throw createHttpError(400, 'target_buy_price wajib diisi dan harus lebih besar dari 0.');
  }

  const cents = parseScaled(value, 2);
  if (cents === null || cents <= 0n) {
    throw createHttpError(400, 'target_buy_price harus lebih besar dari 0 dan maksimal 2 desimal.');
  }

  return scaledToNumber(cents, 2);
};

const parseNotes = (value) => {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    throw createHttpError(400, 'analysis_notes harus berupa teks.');
  }
  const clean = String(value).trim();
  if (clean.length > 1000) {
    throw createHttpError(400, 'analysis_notes maksimal 1000 karakter.');
  }
  return clean === '' ? null : clean;
};

const getWatchlists = async (userId, searchQuery) => {
  const rows = await watchlistRepository.findAllByUser(userId, searchQuery);
  return rows.map(formatWatchlistRow);
};

const addWatchlist = async (userId, payload = {}) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createHttpError(400, 'Payload watchlist tidak valid.');
  }
  const assetId = parsePositiveInt(payload.asset_id);
  if (!assetId) {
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

  const targetPrice = parseTargetPrice(payload.target_buy_price ?? payload.target_price);
  const notesValue = payload.analysis_notes ?? payload.notes;
  const notes = notesValue !== undefined ? parseNotes(notesValue) : null;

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
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createHttpError(400, 'Payload watchlist tidak valid.');
  }
  const parsedId = parsePositiveInt(watchlistId);
  if (!parsedId) {
    throw createHttpError(400, 'ID watchlist tidak valid.');
  }

  const existing = await watchlistRepository.findByIdAndUser(parsedId, userId);
  if (!existing) {
    throw createHttpError(404, 'Item watchlist tidak ditemukan.');
  }

  const targetPrice =
    payload.target_buy_price !== undefined || payload.target_price !== undefined
      ? parseTargetPrice(payload.target_buy_price ?? payload.target_price)
      : parseTargetPrice(existing.target_price);

  const notes = payload.analysis_notes !== undefined || payload.notes !== undefined
    ? parseNotes(payload.analysis_notes ?? payload.notes)
    : existing.notes;

  const updated = await watchlistRepository.update(parsedId, userId, {
    targetPrice,
    notes
  });
  if (!updated) {
    throw createHttpError(404, 'Item watchlist tidak ditemukan.');
  }

  return formatWatchlistRow(updated);
};

const deleteWatchlist = async (watchlistId, userId) => {
  const parsedId = parsePositiveInt(watchlistId);
  if (!parsedId) {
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
