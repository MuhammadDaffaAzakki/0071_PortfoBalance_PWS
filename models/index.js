const { DataTypes } = require('sequelize');
const sequelize = require('../config/sequelize');

const User = sequelize.define(
    'User',
    {
        user_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        full_name: { type: DataTypes.STRING(100), allowNull: false },
        email: { type: DataTypes.STRING(100), allowNull: false, unique: true },
        password_hash: { type: DataTypes.TEXT, allowNull: false },
        role: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'INVESTOR' },
        created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    {
        tableName: 'users',
        timestamps: false,
        defaultScope: { attributes: { exclude: ['password_hash'] } },
        scopes: { withPassword: { attributes: {} } },
    }
);

const AssetCategory = sequelize.define(
    'AssetCategory',
    {
        category_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        category_name: { type: DataTypes.STRING(50), allowNull: false, unique: true },
        description: { type: DataTypes.TEXT },
    },
    { tableName: 'asset_categories', timestamps: false }
);

const MasterAsset = sequelize.define(
    'MasterAsset',
    {
        asset_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        category_id: { type: DataTypes.INTEGER, allowNull: false },
        ticker_symbol: { type: DataTypes.STRING(20), allowNull: false, unique: true },
        asset_name: { type: DataTypes.STRING(100), allowNull: false },
        currency: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'IDR' },
        current_price: { type: DataTypes.DECIMAL(18, 2), allowNull: false, defaultValue: 0 },
        updated_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'master_assets', timestamps: false }
);

const Wallet = sequelize.define(
    'Wallet',
    {
        wallet_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        user_id: { type: DataTypes.INTEGER, allowNull: false },
        wallet_name: { type: DataTypes.STRING(100), allowNull: false },
        platform_type: { type: DataTypes.STRING(50), allowNull: false },
        cash_balance_idr: { type: DataTypes.DECIMAL(18, 2), allowNull: false, defaultValue: 0 },
        created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'wallets', timestamps: false }
);

const PortfolioHolding = sequelize.define(
    'PortfolioHolding',
    {
        holding_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        user_id: { type: DataTypes.INTEGER, allowNull: false },
        wallet_id: { type: DataTypes.INTEGER, allowNull: false },
        asset_id: { type: DataTypes.INTEGER, allowNull: false },
        total_units: { type: DataTypes.DECIMAL(18, 6), allowNull: false, defaultValue: 0 },
        average_buy_price: { type: DataTypes.DECIMAL(18, 2), allowNull: false, defaultValue: 0 },
        updated_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'portfolio_holdings', timestamps: false }
);

const Transaction = sequelize.define(
    'Transaction',
    {
        transaction_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        user_id: { type: DataTypes.INTEGER, allowNull: false },
        wallet_id: { type: DataTypes.INTEGER, allowNull: false },
        asset_id: { type: DataTypes.INTEGER },
        transaction_type: { type: DataTypes.STRING(20), allowNull: false },
        units: { type: DataTypes.DECIMAL(18, 6), allowNull: false, defaultValue: 0 },
        price_per_unit: { type: DataTypes.DECIMAL(18, 2), allowNull: false, defaultValue: 0 },
        total_amount_idr: { type: DataTypes.DECIMAL(18, 2), allowNull: false },
        transaction_date: { type: DataTypes.DATEONLY, defaultValue: DataTypes.NOW },
        notes: { type: DataTypes.TEXT },
        created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'transactions', timestamps: false }
);

const AllocationTarget = sequelize.define(
    'AllocationTarget',
    {
        target_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        user_id: { type: DataTypes.INTEGER, allowNull: false },
        category_id: { type: DataTypes.INTEGER, allowNull: false },
        target_percentage: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
        updated_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'allocation_targets', timestamps: false }
);

const Watchlist = sequelize.define(
    'Watchlist',
    {
        watchlist_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        user_id: { type: DataTypes.INTEGER, allowNull: false },
        asset_id: { type: DataTypes.INTEGER, allowNull: false },
        target_buy_price: { type: DataTypes.DECIMAL(18, 2) },
        notes: { type: DataTypes.TEXT },
        created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'watchlists', timestamps: false }
);

// Associations
AssetCategory.hasMany(MasterAsset, { foreignKey: 'category_id' });
MasterAsset.belongsTo(AssetCategory, { foreignKey: 'category_id' });

User.hasMany(Wallet, { foreignKey: 'user_id' });
Wallet.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(PortfolioHolding, { foreignKey: 'user_id' });
PortfolioHolding.belongsTo(User, { foreignKey: 'user_id' });
Wallet.hasMany(PortfolioHolding, { foreignKey: 'wallet_id' });
PortfolioHolding.belongsTo(Wallet, { foreignKey: 'wallet_id' });
MasterAsset.hasMany(PortfolioHolding, { foreignKey: 'asset_id' });
PortfolioHolding.belongsTo(MasterAsset, { foreignKey: 'asset_id' });

User.hasMany(Transaction, { foreignKey: 'user_id' });
Transaction.belongsTo(User, { foreignKey: 'user_id' });
Wallet.hasMany(Transaction, { foreignKey: 'wallet_id' });
Transaction.belongsTo(Wallet, { foreignKey: 'wallet_id' });
MasterAsset.hasMany(Transaction, { foreignKey: 'asset_id' });
Transaction.belongsTo(MasterAsset, { foreignKey: 'asset_id' });

User.hasMany(AllocationTarget, { foreignKey: 'user_id' });
AllocationTarget.belongsTo(User, { foreignKey: 'user_id' });
AssetCategory.hasMany(AllocationTarget, { foreignKey: 'category_id' });
AllocationTarget.belongsTo(AssetCategory, { foreignKey: 'category_id' });

User.hasMany(Watchlist, { foreignKey: 'user_id' });
Watchlist.belongsTo(User, { foreignKey: 'user_id' });
MasterAsset.hasMany(Watchlist, { foreignKey: 'asset_id' });
Watchlist.belongsTo(MasterAsset, { foreignKey: 'asset_id' });

module.exports = {
    sequelize,
    User,
    AssetCategory,
    MasterAsset,
    Wallet,
    PortfolioHolding,
    Transaction,
    AllocationTarget,
    Watchlist,
};