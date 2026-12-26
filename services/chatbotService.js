const pool = require('../config/db');
const jwt = require('jsonwebtoken');

function extractOptionalUser(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    try {
        const token = authHeader.slice(7).trim();
        return jwt.verify(token, process.env.JWT_SECRET);
    } catch {
        return null;
    }
}

async function getUserPortfolioSnapshot(userId) {
    const [walletsRes, holdingsRes, watchlistsRes, txRes] = await Promise.all([
        pool.query(
            'SELECT wallet_name, cash_balance_idr FROM wallets WHERE user_id = $1 ORDER BY wallet_id ASC',
            [userId]
        ),
        pool.query(
            'SELECT COUNT(*)::int AS total_holdings FROM portfolio_holdings WHERE user_id = $1 AND total_units > 0',
            [userId]
        ),
        pool.query(
            'SELECT COUNT(*)::int AS total_watchlist FROM watchlists WHERE user_id = $1',
            [userId]
        ),
        pool.query(
            'SELECT COUNT(*)::int AS total_transactions FROM transactions WHERE user_id = $1',
            [userId]
        ),
    ]);

    const totalCash = walletsRes.rows.reduce(
        (sum, w) => sum + Number(w.cash_balance_idr || 0),
        0
    );

    return {
        wallets: walletsRes.rows,
        totalCash,
        totalHoldings: holdingsRes.rows[0]?.total_holdings || 0,
        totalWatchlist: watchlistsRes.rows[0]?.total_watchlist || 0,
        totalTransactions: txRes.rows[0]?.total_transactions || 0,
    };
}

function formatRupiah(num) {
    return 'Rp' + Number(num || 0).toLocaleString('id-ID');
}

function buildRuleBasedReply(message, user, snapshot) {
    const q = message.toLowerCase();

    if (/(halo|hai|hi|hello|selamat|pagi|siang|sore|malam)/.test(q)) {
        const name = user ? ` ${user.email}` : '';
        return `Halo${name}! Saya **PortfoBalance Assistant**. Kamu bisa tanya seputar **saldo & dompet**, **master aset**, **transaksi**, **rebalancing & kurs USD/IDR**, **watchlist**, atau **keamanan JWT**.`;
    }

    if (/(saldo|kas|uang|dompet|wallet)/.test(q)) {
        if (user && snapshot) {
            if (snapshot.wallets.length === 0) {
                return 'Saat ini kamu belum memiliki dompet sekuritas. Kamu bisa membuatnya lewat endpoint `POST /api/wallets`.';
            }
            const list = snapshot.wallets
                .map((w) => `- ${w.wallet_name}: ${formatRupiah(w.cash_balance_idr)}`)
                .join('\n');
            return `Ringkasan dompet sekuritas kamu (${snapshot.wallets.length} dompet):\n${list}\nTotal kas tercatat: **${formatRupiah(snapshot.totalCash)}**.`;
        }
        return 'Fitur **Dompet Sekuritas** tersedia di `/api/wallets` (CRUDS lengkap). Jika ingin saya membacakan saldo kas langsung dari database Supabase-mu, masukkan **Bearer Token** login pada panel Token di atas.';
    }

    if (/(ringkasan|portofolio|portfolio|holding|summary|status)/.test(q)) {
        if (user && snapshot) {
            return `Ringkasan PortfoBalance kamu:\n- Dompet sekuritas: **${snapshot.wallets.length}**\n- Total kas IDR: **${formatRupiah(snapshot.totalCash)}**\n- Posisi aset (holdings): **${snapshot.totalHoldings}**\n- Riwayat transaksi: **${snapshot.totalTransactions}**\n- Daftar pantau (watchlist): **${snapshot.totalWatchlist}**`;
        }
        return 'Untuk melihat ringkasan pribadi langsung dari Supabase, masukkan **Bearer Token** hasil login (`POST /api/auth/login`) di kolom Token.';
    }

    if (/(rebalanc|alokasi|target|kurs|usd|idr)/.test(q)) {
        return 'Fitur **Rebalancing & Kurs** ada di `/api/rebalancing`:\n- `GET /api/rebalancing/exchange-rate`: kurs USD → IDR terbaru (Frankfurter API + fallback)\n- `GET/PUT /api/rebalancing/targets`: atur target alokasi (total tepat **100%**)\n- `GET /api/rebalancing/summary`: rekomendasi **BELI / JUAL / TAHAN** dengan toleransi drift.';
    }

    if (/(watchlist|pantau)/.test(q)) {
        if (user && snapshot) {
            return `Kamu saat ini memantau **${snapshot.totalWatchlist} aset** di Watchlist. Kelola lewat ` / api / watchlists` (duplikat aset ditolak otomatis dengan HTTP **409 Conflict**).`;
        }
        return 'Fitur **Watchlist** tersedia di `/api/watchlists` untuk memantau target harga beli aset pilihanmu lengkap dengan pencarian dan proteksi duplikat (HTTP 409).';
    }

    if (/(aset|asset|saham|etf|kategori|category)/.test(q)) {
        return 'Katalog instrumen dibagi menjadi:\n- **Kategori Aset** (`/api/asset-categories`) — baca: ADMIN/INVESTOR, kelola: khusus **ADMIN**\n- **Master Aset** (`/api/master-assets`) — mendukung CRUDS, ticker unik case-insensitive, dan mata uang IDR/USD.';
    }

    if (/(transaksi|transaction|beli|jual|dividen|buy|sell)/.test(q)) {
        return 'Fitur **Transaksi** (`/api/transactions`) mendukung `BUY`, `SELL`, `DIVIDEND`, `DEPOSIT`, dan `WITHDRAW` dengan perhitungan saldo/unit otomatis serta *rollback* jika saldo atau unit tidak cukup.';
    }

    if (/(login|register|token|jwt|auth|keamanan|rbac|role|swagger|docs)/.test(q)) {
        return 'Sistem keamanan PortfoBalance menggunakan:\n- **JWT Access Token & Refresh Token** (`/api/auth/register`, `/login`, `/refresh`, `/logout`, `/me`)\n- **Bcrypt** hashing password (hash tidak pernah dikirim di response)\n- **RBAC** (`ADMIN` & `INVESTOR`) dan **login rate limiter** (lockout setelah 5 kali gagal)\n- Dokumentasi lengkap dapat dicoba di **`/api-docs`**.';
    }

    if (/(bantuan|help|fitur|bisa apa)/.test(q)) {
        return 'Saya bisa membantu menjelaskan atau mengecek:\n- Saldo & daftar dompet sekuritas\n- Ringkasan portofolio pribadi (jika pakai Bearer Token)\n- Rebalancing, target alokasi 100%, & kurs USD/IDR\n- Watchlist, Master Aset, Transaksi\n- Keamanan JWT, RBAC, & panduan `/api-docs`';
    }

    return 'Maaf, saya belum mengenali pertanyaan itu. Coba tanyakan seputar: **ringkasan portofolio**, **saldo dompet**, **rebalancing & kurs USD/IDR**, **watchlist**, **master aset**, **transaksi**, atau **keamanan JWT**.';
}

async function generateReply(message, req) {
    const user = extractOptionalUser(req);
    let snapshot = null;

    if (user && user.user_id) {
        try {
            snapshot = await getUserPortfolioSnapshot(user.user_id);
        } catch {
            snapshot = null;
        }
    }

    // Opsional: jika GEMINI_API_KEY diisi di .env / Vercel, gunakan Gemini LLM terlebih dahulu
    if (process.env.GEMINI_API_KEY) {
        try {
            const contextInfo = snapshot
                ? `Data pengguna: ${snapshot.wallets.length} dompet, total kas ${formatRupiah(snapshot.totalCash)}, ${snapshot.totalHoldings} holdings, ${snapshot.totalTransactions} transaksi, ${snapshot.totalWatchlist} watchlist.`
                : 'Pengguna belum menyertakan token login (mode informasi umum).';

            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [
                            {
                                role: 'user',
                                parts: [
                                    {
                                        text: `Kamu adalah PortfoBalance Assistant untuk REST API manajemen portofolio investasi. Jawab singkat, jelas, dan profesional dalam bahasa Indonesia. ${contextInfo}\n\nPertanyaan: ${message}`,
                                    },
                                ],
                            },
                        ],
                    }),
                }
            );

            if (response.ok) {
                const result = await response.json();
                const aiText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
                if (aiText) {
                    return {
                        reply: aiText.trim(),
                        source: 'gemini',
                        authenticated: Boolean(user),
                    };
                }
            }
        } catch {
            // Fallback otomatis ke rule-based jika jaringan/API bermasalah
        }
    }

    return {
        reply: buildRuleBasedReply(message, user, snapshot),
        source: 'rule-based',
        authenticated: Boolean(user),
    };
}

module.exports = { generateReply };