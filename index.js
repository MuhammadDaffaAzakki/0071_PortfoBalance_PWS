const express = require('express');
const cors = require('cors');
require('dotenv').config();

const pool = require('./config/db');
const swaggerRoutes = require('./docs/swagger');
const authRoutes = require('./routes/authRoutes');
const walletRoutes = require('./routes/walletRoutes');
const assetRoutes = require('./routes/assetRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const rebalancingRoutes = require('./routes/rebalancingRoutes');
const watchlistRoutes = require('./routes/watchlistRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Dokumentasi Swagger dipasang sebelum middleware database
app.use('/', swaggerRoutes);

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'PortfoBalance REST API siap digunakan',
    docs: '/api-docs',
    openapi: '/openapi.json',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/wallets', walletRoutes);
app.use('/api', assetRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/rebalancing', rebalancingRoutes);
app.use('/api/watchlists', watchlistRoutes);

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
    console.log(`Swagger UI: http://localhost:${PORT}/api-docs`);
    pool.query('SELECT NOW()', (err) => {
      if (err) {
        console.error('Gagal terhubung ke database PostgreSQL:', err.message);
      } else {
        console.log('Terhubung ke database PostgreSQL (portfobalance_db)');
      }
    });
  });
}

module.exports = app;