const express = require('express');
const router = express.Router();
const rebalancingController = require('../controllers/rebalancingController');
const { verifyToken, requireInvestor } = require('../middleware/authMiddleware');

router.use(verifyToken, requireInvestor);

router.get('/exchange-rate', rebalancingController.getExchangeRate);
router.get('/targets', rebalancingController.getTargets);
router.put('/targets', rebalancingController.updateTargets);
router.get('/summary', rebalancingController.getSummary);

module.exports = router;
