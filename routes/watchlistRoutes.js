const express = require('express');
const router = express.Router();
const watchlistController = require('../controllers/watchlistController');
const { verifyToken } = require('../middleware/authMiddleware');

router.use(verifyToken);

router.get('/', watchlistController.getWatchlists);
router.post('/', watchlistController.addWatchlist);
router.put('/:id', watchlistController.updateWatchlist);
router.delete('/:id', watchlistController.deleteWatchlist);

module.exports = router;
