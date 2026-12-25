const jwt = require('jsonwebtoken');

const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      status: 'error',
      message: 'Akses ditolak. Token autentikasi tidak ditemukan.'
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(403).json({
      status: 'error',
      message: 'Token tidak valid atau sudah kedaluwarsa.'
    });
  }
};

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({
      status: 'error',
      message: 'Akses ditolak. Fitur ini hanya dapat diakses oleh Administrator.'
    });
  }
  next();
};

const requireInvestor = (req, res, next) => {
  if (!req.user || req.user.role !== 'INVESTOR') {
    return res.status(403).json({
      status: 'error',
      message: 'Akses ditolak. Fitur ini hanya dapat diakses oleh Investor.'
    });
  }
  next();
};

module.exports = { verifyToken, requireAdmin, requireInvestor };