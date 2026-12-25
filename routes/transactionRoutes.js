const express = require('express');
const router = express.Router();
const transactionController = require('../controllers/transactionController');
const { verifyToken, requireInvestor } = require('../middleware/authMiddleware');

router.use(verifyToken, requireInvestor);

router.get('/', transactionController.getTransactions);
router.get('/holdings', transactionController.getHoldings);
router.get('/:id', transactionController.getTransactionById);
router.post('/', transactionController.createTransaction);
router.put('/:id', transactionController.updateTransaction);
router.delete('/:id', transactionController.deleteTransaction);

module.exports = router;