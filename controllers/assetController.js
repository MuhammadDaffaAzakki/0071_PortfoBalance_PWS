const assetService = require('../services/assetService');

const getUserIdFromReq = (req) => req.user.user_id || req.user.id;

// ==================== KATEGORI ASET ====================

const getCategories = async (req, res) => {
  try {
    const { q } = req.query;
    const categories = await assetService.getCategories(q);
    return res.status(200).json({
      status: 'success',
      message: 'Daftar kategori aset berhasil dimuat.',
      data: categories
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const getCategoryById = async (req, res) => {
  try {
    const category = await assetService.getCategoryById(req.params.id);
    return res.status(200).json({
      status: 'success',
      message: 'Detail kategori aset berhasil dimuat.',
      data: category
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const createCategory = async (req, res) => {
  try {
    const { category_name, description } = req.body;
    const category = await assetService.createCategory({
      categoryName: category_name,
      description
    });
    return res.status(201).json({
      status: 'success',
      message: 'Kategori aset berhasil ditambahkan.',
      data: category
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const updateCategory = async (req, res) => {
  try {
    const { category_name, description } = req.body;
    const updated = await assetService.updateCategory(req.params.id, {
      categoryName: category_name,
      description
    });
    return res.status(200).json({
      status: 'success',
      message: 'Kategori aset berhasil diperbarui.',
      data: updated
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const deleteCategory = async (req, res) => {
  try {
    await assetService.deleteCategory(req.params.id);
    return res.status(200).json({
      status: 'success',
      message: 'Kategori aset berhasil dihapus.'
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

// ==================== MASTER ASET ====================

const getAssets = async (req, res) => {
  try {
    const { q, category_id, currency } = req.query;
    const assets = await assetService.getAssets({
      searchQuery: q,
      categoryId: category_id,
      currency,
      userId: getUserIdFromReq(req),
      role: req.user.role
    });
    return res.status(200).json({
      status: 'success',
      message: 'Daftar master aset berhasil dimuat.',
      data: assets
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const getAssetById = async (req, res) => {
  try {
    const asset = await assetService.getAssetById(req.params.id, {
      userId: getUserIdFromReq(req),
      role: req.user.role
    });
    return res.status(200).json({
      status: 'success',
      message: 'Detail master aset berhasil dimuat.',
      data: asset
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const createAsset = async (req, res) => {
  try {
    const { category_id, ticker, asset_name, currency, current_price, is_active } = req.body;
    const asset = await assetService.createAsset({
      categoryId: category_id,
      ticker,
      assetName: asset_name,
      currency,
      currentPrice: current_price,
      isActive: is_active,
      userId: getUserIdFromReq(req),
      role: req.user.role
    });
    return res.status(201).json({
      status: 'success',
      message: 'Master aset berhasil ditambahkan.',
      data: asset
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const updateAsset = async (req, res) => {
  try {
    const { category_id, ticker, asset_name, currency, current_price, is_active } = req.body;
    const updated = await assetService.updateAsset(req.params.id, {
      categoryId: category_id,
      ticker,
      assetName: asset_name,
      currency,
      currentPrice: current_price,
      isActive: is_active
    }, {
      userId: getUserIdFromReq(req),
      role: req.user.role
    });
    return res.status(200).json({
      status: 'success',
      message: 'Data master aset berhasil diperbarui.',
      data: updated
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
  }
};

const deleteAsset = async (req, res) => {
  try {
    await assetService.deleteAsset(req.params.id, {
      userId: getUserIdFromReq(req),
      role: req.user.role
    });
    return res.status(200).json({
      status: 'success',
      message: 'Master aset berhasil dihapus.'
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Terjadi kesalahan pada server.'
    });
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