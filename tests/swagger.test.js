const assert = require('assert');
const http = require('http');
const app = require('../index');

function request(server, method, path, body = null) {
    return new Promise((resolve, reject) => {
        const port = server.address().port;
        const payload = body ? JSON.stringify(body) : null;
        const req = http.request(
            {
                hostname: '127.0.0.1',
                port,
                path,
                method,
                headers: payload
                    ? {
                        'Content-Type': 'application/json',
                        'Content-Length': Buffer.byteLength(payload),
                    }
                    : {},
            },
            (res) => {
                let data = '';
                res.on('data', (chunk) => (data += chunk));
                res.on('end', () => resolve({ status: res.statusCode, body: data }));
            }
        );
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

async function runTests() {
    const server = app.listen(0);
    try {
        // 1. Cek Swagger UI (/api-docs)
        const docsRes = await request(server, 'GET', '/api-docs');
        assert.strictEqual(docsRes.status, 200, 'GET /api-docs harus HTTP 200');
        assert.ok(docsRes.body.includes('swagger-ui'), 'Halaman harus memuat Swagger UI');

        // 2. Cek OpenAPI JSON (/openapi.json)
        const specRes = await request(server, 'GET', '/openapi.json');
        assert.strictEqual(specRes.status, 200, 'GET /openapi.json harus HTTP 200');
        const spec = JSON.parse(specRes.body);
        assert.strictEqual(spec.openapi, '3.0.3', 'Versi OpenAPI harus 3.0.3');

        const opCount = Object.values(spec.paths || {}).reduce(
            (sum, item) => sum + Object.keys(item).length,
            0
        );
        assert.ok(opCount >= 30, `Jumlah operasi terlalu sedikit: ${opCount}`);

        // 3. Cek proteksi JWT tanpa token (401)
        const walletsRes = await request(server, 'GET', '/api/wallets');
        assert.strictEqual(walletsRes.status, 401, 'GET /api/wallets tanpa token harus 401');

        // 4. Cek validasi login kosong (401 sesuai audit SRS)
        const loginRes = await request(server, 'POST', '/api/auth/login', {});
        assert.strictEqual(loginRes.status, 401, 'POST /api/auth/login kosong harus 401');

        console.log(`Semua smoke test LULUS (${opCount} operasi OpenAPI terverifikasi).`);
    } finally {
        server.close();
    }
}

runTests().catch((err) => {
    console.error('Smoke test GAGAL:', err.message);
    process.exit(1);
});