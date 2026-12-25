const assetRepository = require('../repositories/assetRepository');
const { parseScaled, scaledToNumber, parsePositiveInt } = require('../utils/decimal');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// ==================== KATEGORI ASET ====================

const getCategories = async (searchQuery) => {
  return await assetRepository.findAllCategories(searchQuery);
};

const getCategoryById = async (categoryId) => {
  const parsedId = parsePositiveInt(categoryId);
  if (!parsedId) {
    throw createHttpError(400, 'ID kategori aset tidak valid.');
  }
  const category = await assetRepository.findCategoryById(parsedId);
  if (!category) {
    throw createHttpError(404, 'Kategori aset tidak ditemukan.');
  }
  return category;
};

const createCategory = async ({ categoryName, description }) => {
  const cleanName = typeof categoryName === 'string' ? categoryName.trim() : '';
  if (!cleanName) {
    throw createHttpError(400, 'Nama kategori aset wajib diisi.');
  }
  if (cleanName.length > 50) {
    throw createHttpError(400, 'Nama kategori aset maksimal 50 karakter.');
  }

  const duplicate = await assetRepository.findCategoryByName(cleanName);
  if (duplicate) {
    throw createHttpError(409, 'Nama kategori aset sudah terdaftar.');
  }

  try {
    return await assetRepository.createCategory({
      categoryName: cleanName,
      description: description ? String(description).trim() : null
    });
  } catch (err) {
    if (err.code === '23505') {
      throw createHttpError(409, 'Nama kategori aset sudah terdaftar.');
    }
    throw err;
  }
};

const updateCategory = async (categoryId, { categoryName, description }) => {
  const parsedId = parsePositiveInt(categoryId);
  if (!parsedId) {
    throw createHttpError(400, 'ID kategori aset tidak valid.');
  }
  const existing = await assetRepository.findCategoryById(parsedId);
  if (!existing) {
    throw createHttpError(404, 'Kategori aset tidak ditemukan.');
  }

  const cleanName = typeof categoryName === 'string' ? categoryName.trim() : '';
  if (!cleanName) {
    throw createHttpError(400, 'Nama kategori aset wajib diisi.');
  }
  if (cleanName.length > 50) {
    throw createHttpError(400, 'Nama kategori aset maksimal 50 karakter.');
  }

  const duplicate = await assetRepository.findCategoryByName(cleanName, parsedId);
  if (duplicate) {
    throw createHttpError(409, 'Nama kategori aset sudah digunakan.');
  }

  try {
    return await assetRepository.updateCategory(parsedId, {
      categoryName: cleanName,
      description: description ? String(description).trim() : null
    });
  } catch (err) {
    if (err.code === '23505') {
      throw createHttpError(409, 'Nama kategori aset sudah digunakan.');
    }
    throw err;
  }
};

const deleteCategory = async (categoryId) => {
  const parsedId = parsePositiveInt(categoryId);
  if (!parsedId) {
    throw createHttpError(400, 'ID kategori aset tidak valid.');
  }
  const existing = await assetRepository.findCategoryById(parsedId);
  if (!existing) {
    throw createHttpError(404, 'Kategori aset tidak ditemukan.');
  }

  const inUse = await assetRepository.hasAssetsInCategory(parsedId);
  const hasTargets = await assetRepository.hasTargetsInCategory(parsedId);
  if (inUse || hasTargets) {
    throw createHttpError(409, 'Kategori tidak dapat dihapus karena masih digunakan oleh aset atau target alokasi.');
  }

  try {
    const deleted = await assetRepository.deleteCategory(parsedId);
    if (!deleted) {
      throw createHttpError(404, 'Kategori aset tidak ditemukan.');
    }
  } catch (err) {
    if (err.code === '23503') {
      throw createHttpError(409, 'Kategori tidak dapat dihapus karena masih digunakan oleh aset atau target alokasi.');
    }
    throw err;
  }
};

// ==================== MASTER ASET ====================

const validateRole = (role, userId) => {
  if (role !== 'ADMIN' && role !== 'INVESTOR') {
    throw createHttpError(403, 'Akses ditolak. Hanya ADMIN atau INVESTOR yang dapat mengakses master aset.');
  }
  if (role === 'INVESTOR' && (userId === undefined || userId === null || userId === '')) {
    throw createHttpError(403, 'Akses ditolak. Identitas investor tidak valid.');
  }
};

const validateAssetOwnership = (asset, userId, role) => {
  validateRole(role, userId);
  if (role === 'ADMIN' && asset.created_by !== null) {
    throw createHttpError(403, 'Administrator hanya dapat mengubah atau menghapus aset katalog global.');
  }
  if (role === 'INVESTOR' && asset.created_by !== userId) {
    throw createHttpError(403, 'Investor tidak memiliki akses mengubah atau menghapus aset katalog global atau aset milik investor lain.');
  }
};

const getAssets = async ({ searchQuery, categoryId, currency, userId, role }) => {
  validateRole(role, userId);
  const parsedCategoryId = categoryId ? parseInt(categoryId, 10) : null;
  return await assetRepository.findAllAssets({
    searchQuery,
    categoryId: Number.isNaN(parsedCategoryId) ? null : parsedCategoryId,
    currency,
    userId,
    role
  });
};

const getAssetById = async (assetId, { userId, role }) => {
  validateRole(role, userId);
  const parsedId = parsePositiveInt(assetId);
  if (!parsedId) {
    throw createHttpError(400, 'ID master aset tidak valid.');
  }
  const asset = await assetRepository.findAssetById(parsedId, { userId, role });
  if (!asset) {
    throw createHttpError(404, 'Data master aset tidak ditemukan.');
  }
  return asset;
};

const validateAssetInput = async ({ categoryId, ticker, assetName, currency, currentPrice }) => {
  const parsedCategoryId = parsePositiveInt(categoryId);
  if (!parsedCategoryId) {
    throw createHttpError(400, 'Kategori aset wajib dipilih.');
  }

  const category = await assetRepository.findCategoryById(parsedCategoryId);
  if (!category) {
    throw createHttpError(404, 'Kategori aset yang dipilih tidak ditemukan.');
  }

  const cleanTicker = typeof ticker === 'string' ? ticker.trim().toUpperCase() : '';
  if (!cleanTicker) {
    throw createHttpError(400, 'Kode ticker aset wajib diisi.');
  }
  if (cleanTicker.length > 20) {
    throw createHttpError(400, 'Kode ticker aset maksimal 20 karakter.');
  }

  const cleanName = typeof assetName === 'string' ? assetName.trim() : '';
  if (!cleanName) {
    throw createHttpError(400, 'Nama aset wajib diisi.');
  }
  if (cleanName.length > 150) {
    throw createHttpError(400, 'Nama aset maksimal 150 karakter.');
  }

  const cleanCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  if (cleanCurrency !== 'IDR' && cleanCurrency !== 'USD') {
    throw createHttpError(400, 'Mata uang aset harus IDR atau USD.');
  }

  const parsedPriceCents =
    currentPrice === undefined || currentPrice === null || String(currentPrice).trim() === ''
      ? 0n
      : parseScaled(currentPrice, 2);
  if (parsedPriceCents === null || parsedPriceCents < 0n) {
    throw createHttpError(400, 'Harga pasar aset harus berupa angka tidak negatif dengan maksimal 2 desimal.');
  }

  return {
    categoryId: parsedCategoryId,
    ticker: cleanTicker,
    assetName: cleanName,
    currency: cleanCurrency,
    currentPrice: scaledToNumber(parsedPriceCents, 2)
  };
};

const createAsset = async (payload) => {
  validateRole(payload.role, payload.userId);
  if (payload.isActive !== undefined && typeof payload.isActive !== 'boolean') {
    throw createHttpError(400, 'is_active harus berupa nilai boolean.');
  }
  const validated = await validateAssetInput(payload);

  try {
    const duplicate = await assetRepository.findTickerConflict(
      validated.ticker,
      payload.userId,
      payload.role
    );
    if (duplicate) {
      throw createHttpError(409, 'Kode ticker sudah terdaftar pada katalog global atau aset milik Anda.');
    }

    return await assetRepository.createAsset({
      ...validated,
      isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
      createdBy: payload.role === 'INVESTOR' ? payload.userId : null
    });
  } catch (err) {
    if (err.statusCode) throw err;
    if (err.code === '23505') {
      throw createHttpError(409, 'Kode ticker sudah terdaftar pada katalog global atau aset milik Anda.');
    }
    throw err;
  }
};

const updateAsset = async (assetId, payload, { userId, role }) => {
  const parsedId = parsePositiveInt(assetId);
  if (!parsedId) {
    throw createHttpError(400, 'ID master aset tidak valid.');
  }
  const existing = await assetRepository.findAssetById(parsedId);
  if (!existing) {
    throw createHttpError(404, 'Data master aset tidak ditemukan.');
  }
  validateAssetOwnership(existing, userId, role);
  if (payload.isActive !== undefined && typeof payload.isActive !== 'boolean') {
    throw createHttpError(400, 'is_active harus berupa nilai boolean.');
  }

  const validated = await validateAssetInput(payload);
  if (String(existing.currency).toUpperCase() !== validated.currency &&
      await assetRepository.hasTransactionsForAsset(parsedId)) {
    throw createHttpError(409, 'Mata uang aset tidak dapat diubah karena sudah digunakan dalam transaksi.');
  }

  try {
    const duplicate = await assetRepository.findTickerConflict(
      validated.ticker,
      userId,
      role,
      parsedId
    );
    if (duplicate) {
      throw createHttpError(409, 'Kode ticker sudah terdaftar pada katalog global atau aset milik Anda.');
    }

    const updated = await assetRepository.updateAsset(parsedId, {
      ...validated,
      isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : existing.is_active
    });
    if (!updated) {
      throw createHttpError(404, 'Data master aset tidak ditemukan.');
    }
    return updated;
  } catch (err) {
    if (err.statusCode) throw err;
    if (err.code === '23505') {
      throw createHttpError(409, 'Kode ticker aset sudah digunakan aset lain.');
    }
    throw err;
  }
};

const deleteAsset = async (assetId, { userId, role }) => {
  const parsedId = parsePositiveInt(assetId);
  if (!parsedId) {
    throw createHttpError(400, 'ID master aset tidak valid.');
  }
  const existing = await assetRepository.findAssetById(parsedId);
  if (!existing) {
    throw createHttpError(404, 'Data master aset tidak ditemukan.');
  }
  validateAssetOwnership(existing, userId, role);

  const hasTransactions = await assetRepository.hasTransactionsForAsset(parsedId);
  const hasWatchlists = await assetRepository.hasWatchlistsForAsset(parsedId);
  if (hasTransactions || hasWatchlists) {
    throw createHttpError(
      409,
      'Master aset tidak dapat dihapus karena masih dirujuk transaksi atau watchlist. Nonaktifkan aset (is_active=false) sebagai gantinya.'
    );
  }

  const deleted = await assetRepository.deleteAsset(parsedId);
  if (!deleted) {
    throw createHttpError(404, 'Data master aset tidak ditemukan.');
  }
};

module.exports = {
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
  getAssets,
  getAssetById,
  createAsset,
  updateAsset,
  deleteAsset
};