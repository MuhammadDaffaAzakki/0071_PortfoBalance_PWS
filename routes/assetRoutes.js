const express = require('express');
const router = express.Router();
const assetController = require('../controllers/assetController');
const { verifyToken, requireAdmin } = require('../middleware/authMiddleware');

const requireAdminOrInvestor = (req, res, next) => {
  if (!req.user || !['ADMIN', 'INVESTOR'].includes(req.user.role)) {
    return res.status(403).json({
      status: 'error',
      message: 'Akses ditolak. Fitur ini hanya dapat diakses oleh Administrator atau Investor.'
    });
  }
  next();
};

// Endpoint Kategori Aset (Semua pengguna login bisa baca; hanya ADMIN yang bisa kelola)
router.get('/asset-categories', verifyToken, requireAdminOrInvestor, assetController.getCategories);
router.get('/asset-categories/:id', verifyToken, requireAdminOrInvestor, assetController.getCategoryById);
router.post('/asset-categories', verifyToken, requireAdmin, assetController.createCategory);
router.put('/asset-categories/:id', verifyToken, requireAdmin, assetController.updateCategory);
router.delete('/asset-categories/:id', verifyToken, requireAdmin, assetController.deleteCategory);

// Endpoint Master Aset (Semua pengguna login bisa baca; hanya ADMIN yang bisa kelola)
router.get('/master-assets', verifyToken, requireAdminOrInvestor, assetController.getAssets);
router.get('/master-assets/:id', verifyToken, requireAdminOrInvestor, assetController.getAssetById);
router.post('/master-assets', verifyToken, requireAdmin, assetController.createAsset);
router.put('/master-assets/:id', verifyToken, requireAdmin, assetController.updateAsset);
router.delete('/master-assets/:id', verifyToken, requireAdmin, assetController.deleteAsset);

module.exports = router;