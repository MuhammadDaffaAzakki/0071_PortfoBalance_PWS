const walletRepository = require('../repositories/walletRepository');
const { parseScaled, formatScaled, parsePositiveInt } = require('../utils/decimal');

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const parseBalance = (value, message) => {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return '0.00';
  }
  const scaled = parseScaled(value, 2);
  if (scaled === null || scaled < 0n) {
    throw createHttpError(400, message);
  }
  return formatScaled(scaled, 2);
};

const listWallets = async (userId, searchQuery, currency) => {
  return await walletRepository.findAllByUser(userId, searchQuery, currency);
};

const getWalletDetail = async (userId, walletId) => {
  const parsedId = parsePositiveInt(walletId);
  if (!parsedId) {
    throw createHttpError(400, 'ID dompet tidak valid.');
  }
  const wallet = await walletRepository.findByIdAndUser(parsedId, userId);
  if (!wallet) {
    throw createHttpError(404, 'Dompet tidak ditemukan.');
  }
  return wallet;
};

const createNewWallet = async (userId, payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createHttpError(400, 'Payload dompet tidak valid.');
  }
  const { currency, balance, notes } = payload;
  const walletName = payload.wallet_name ?? payload.name;
  const platformName = payload.platform_name ?? payload.platform;

  if (typeof walletName !== 'string' || walletName.trim() === '') {
    throw createHttpError(400, 'Nama dompet wajib diisi.');
  }
  if (walletName.trim().length > 100) {
    throw createHttpError(400, 'Nama dompet maksimal 100 karakter.');
  }
  if (typeof platformName !== 'string' || platformName.trim() === '') {
    throw createHttpError(400, 'Nama platform sekuritas wajib diisi.');
  }
  if (platformName.trim().length > 100) {
    throw createHttpError(400, 'Nama platform sekuritas maksimal 100 karakter.');
  }

  const selectedCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : 'IDR';
  if (selectedCurrency !== 'IDR' && selectedCurrency !== 'USD') {
    throw createHttpError(400, 'Mata uang hanya boleh IDR atau USD.');
  }

  const initialBalance = parseBalance(balance, 'Saldo kas awal harus berupa angka tidak negatif dengan maksimal 2 desimal.');
  const cleanName = walletName.trim();

  const duplicate = await walletRepository.findByNameAndUser(userId, cleanName);
  if (duplicate) {
    throw createHttpError(409, 'Nama dompet sudah digunakan');
  }

  try {
    return await walletRepository.create({
      userId,
      walletName: cleanName,
      platformName: platformName.trim(),
      currency: selectedCurrency,
      balance: initialBalance,
      notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null
    });
  } catch (error) {
    if (error.code === '23505') {
      throw createHttpError(409, 'Nama dompet sudah digunakan');
    }
    throw error;
  }
};

const updateExistingWallet = async (userId, walletId, payload) => {
  const parsedId = parsePositiveInt(walletId);
  if (!parsedId) {
    throw createHttpError(400, 'ID dompet tidak valid.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createHttpError(400, 'Payload dompet tidak valid.');
  }
  const { currency, balance, notes } = payload;
  const walletName = payload.wallet_name ?? payload.name;
  const platformName = payload.platform_name ?? payload.platform;

  if (typeof walletName !== 'string' || walletName.trim() === '' ||
      typeof platformName !== 'string' || platformName.trim() === '') {
    throw createHttpError(400, 'Nama dompet dan nama platform sekuritas wajib diisi.');
  }
  if (walletName.trim().length > 100) {
    throw createHttpError(400, 'Nama dompet maksimal 100 karakter.');
  }
  if (platformName.trim().length > 100) {
    throw createHttpError(400, 'Nama platform sekuritas maksimal 100 karakter.');
  }

  const parsedBalance = parseBalance(balance, 'Saldo kas harus berupa angka tidak negatif dengan maksimal 2 desimal.');

  const existingWallet = await walletRepository.findByIdAndUser(parsedId, userId);
  if (!existingWallet) {
    throw createHttpError(404, 'Dompet tidak ditemukan.');
  }

  const nextCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : existingWallet.currency;
  if (nextCurrency !== 'IDR' && nextCurrency !== 'USD') {
    throw createHttpError(400, 'Mata uang hanya boleh IDR atau USD.');
  }

  const cleanName = walletName.trim();
  const duplicate = await walletRepository.findByNameAndUser(userId, cleanName, parsedId);
  if (duplicate) {
    throw createHttpError(409, 'Nama dompet sudah digunakan');
  }

  try {
    const updated = await walletRepository.update(parsedId, userId, {
      walletName: cleanName,
      platformName: platformName.trim(),
      currency: nextCurrency,
      balance: parsedBalance,
      notes: notes !== undefined ? (typeof notes === 'string' && notes.trim() ? notes.trim() : null) : existingWallet.notes
    });
    if (!updated) {
      throw createHttpError(404, 'Dompet tidak ditemukan.');
    }
    return updated;
  } catch (error) {
    if (error.code === '23505') {
      throw createHttpError(409, 'Nama dompet sudah digunakan');
    }
    throw error;
  }
};

const removeWallet = async (userId, walletId) => {
  const parsedId = parsePositiveInt(walletId);
  if (!parsedId) {
    throw createHttpError(400, 'ID dompet tidak valid.');
  }
  const existingWallet = await walletRepository.findByIdAndUser(parsedId, userId);
  if (!existingWallet) {
    throw createHttpError(404, 'Dompet tidak ditemukan.');
  }

  try {
    const deleted = await walletRepository.deleteByIdAndUser(parsedId, userId);
    if (!deleted) {
      throw createHttpError(404, 'Dompet tidak ditemukan.');
    }
  } catch (error) {
    if (error.code === '23503') {
      throw createHttpError(409, 'Dompet tidak dapat dihapus karena masih memiliki riwayat transaksi.');
    }
    throw error;
  }
};

module.exports = {
  listWallets,
  getWalletDetail,
  createNewWallet,
  updateExistingWallet,
  removeWallet
};