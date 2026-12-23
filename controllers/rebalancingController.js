const rebalancingService = require('../services/rebalancingService');

const getUserIdFromReq = (req) => req.user.user_id || req.user.id;

const getExchangeRate = async (req, res) => {
  try {
    const rate = await rebalancingService.getExchangeRate();

    return res.status(200).json({
      status: 'success',
      message: rate.is_fallback
        ? 'Kurs USD ke IDR menggunakan nilai cadangan (fallback).'
        : 'Kurs USD ke IDR berhasil dimuat.',
      data: rate
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Gagal memuat kurs mata uang.'
    });
  }
};

const getTargets = async (req, res) => {
  try {
    const userId = getUserIdFromReq(req);
    const targets = await rebalancingService.getAllocationTargets(userId);

    return res.status(200).json({
      status: 'success',
      message: 'Daftar target alokasi portofolio berhasil dimuat.',
      data: targets
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Gagal memuat daftar target alokasi.'
    });
  }
};

const updateTargets = async (req, res) => {
  try {
    const userId = getUserIdFromReq(req);
    const { targets } = req.body || {};

    const updated = await rebalancingService.saveAllocationTargets(userId, targets);

    return res.status(200).json({
      status: 'success',
      message: 'Target alokasi portofolio berhasil disimpan.',
      data: updated
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Gagal menyimpan target alokasi.'
    });
  }
};

const getSummary = async (req, res) => {
  try {
    const userId = getUserIdFromReq(req);
    const summary = await rebalancingService.getRebalancingSummary(userId);

    return res.status(200).json({
      status: 'success',
      message: 'Ringkasan rebalancing portofolio berhasil dimuat.',
      data: summary
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      message: err.message || 'Gagal menghitung ringkasan rebalancing portofolio.'
    });
  }
};

module.exports = {
  getExchangeRate,
  getTargets,
  updateTargets,
  getSummary
};
