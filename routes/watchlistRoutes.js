const express = require('express');
const router = express.Router();
const watchlistController = require('../controllers/watchlistController');
const { verifyToken, requireInvestor } = require('../middleware/authMiddleware');

router.use(verifyToken, requireInvestor);

router.get('/', watchlistController.getWatchlists);
router.post('/', watchlistController.addWatchlist);
router.put('/:id', watchlistController.updateWatchlist);
router.delete('/:id', watchlistController.deleteWatchlist);

module.exports = router;
