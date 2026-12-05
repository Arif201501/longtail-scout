# QC — LongTail Scout (kontes Long Tail CoinGecko×Solana)

**Tanggal QC:** 5 Des 2026, ~03:55 WIB (independen — diperiksa sendiri, bukan percaya laporan builder)
**Produk:** `~/workspace/contests/long-tail/` — commit `7effa1d` (working tree clean, `git log` terverifikasi)
**Putusan: LOLOS DENGAN CATATAN** — produk inti jalan dengan data live, tapi ada 2 cacat yang WAJIB diperbaiki sebelum submit (cacat #1 dan #2 di bawah). Bukan GAGAL karena screener utama, data live, dan cek on-chain semuanya terbukti jalan.

---

## Bukti pemeriksaan

### 1. Serve & syntax — LULUS
- `node --check app.js` → OK (Node v24.22.1).
- Serve lokal `python3 -m http.server 8123`: `index.html` 200 (10167 B), `app.js` 200 (32142 B), `styles.css` 200 (6575 B). Server dimatikan lagi setelah QC.
- Cek DOM ID: semua **54 ID** yang dipakai `app.js` (grep `$(...)`) ada di `index.html` — 0 hilang. (ID di HTML yang tidak dipakai app.js hanya `screenerTable`, `statsBar`, dan `tab-*` — dipakai CSS/HTML saja, bukan cacat.)

### 2. Data live — LULUS (diulang sendiri, bukan dari laporan builder)
Skrip QC: `/tmp/lts-qc-live.js` (di luar repo), memakai fungsi `app.js` yang di-`require` langsung. Total 32,1 dtk, **tanpa 429 / timeout / error**:

| Tes | Hasil |
|---|---|
| Trending pools (GeckoTerminal) | PASS — 20 pool, pertama `QI / SOL` harga $0.0010802090284229289 |
| Harga SOL (CoinGecko) | PASS — $61.61 |
| Solana ecosystem markets | PASS — 50 koin, teratas USDT |
| USDC mint on-chain (Solana RPC) | PASS — decimals 6, supply 8066157006.078393, **mint authority ACTIVE + freeze authority ACTIVE** (benar: Circle memegang keduanya), owner `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` |
| Harga USDC (GeckoTerminal) | PASS — $1.0025746939060802 |
| New pools (GeckoTerminal) | PASS — 20 pool, pertama `CRY-PTOGRAPHY / ZEC` |
| Mint parser sintetis (82 byte) | PASS — mint aktif / freeze revoked / decimals 6 ter-parse benar |
| Position sizer 1% × $1.000, $0.10→$0.08 | PASS secara nilai (qty 499.9999999999999 karena floating-point, tampil dibulatkan jadi 500 oleh `fmtNum` — bukan cacat) |
| Sizer input buruk | PASS — return `null` |

### 3. Tidak ada data palsu — LULUS
- `grep -i "mock|fake|sampleData|hardcod"` di `app.js`/`index.html`/`README.md`: hanya klaim "no mock data" di README — tidak ada data palsu di kode. Semua angka datang dari API live.
- Penanganan 429 jujur di kode: `fetchJson` melempar error 429 dengan pesan jelas, `loadAll` menampilkan pesan error + saran tunggu 60 dtk, tidak ada fallback data palsu. (Tidak sempat memicu 429 saat QC — rate limit tidak kena karena antrean 12 dtk.)

### 4. Logika skor risiko — LULUS (dengan catatan cacat #2)
- Fixture berisiko (likuiditas $500, vol $100, +250%, sell-heavy, pool 2 jam, FDV 1000× likuiditas, 5 trader): **85/High**, 7 alasan benar.
- Fixture aman (likuiditas $5 jt, vol $2 jt, +3%, pool 200 hari, ribuan trader): **0/Low**, tanpa alasan.
- Data live: 0 dari 20 trending pool berisiko High (pool pertama `QI / SOL` skor 0/Low) — masuk akal untuk trending pool yang sudah mapan, bukan bukti skor rusak.

### 5. Dokumen — LULUS (konsisten)
- README, VIDEO_PLAN, SUBMISSION: track **Trading & Financial Markets** konsisten di ketiganya; deadline **15 Des 2026 23:59 UTC = 16 Des 06:59 WIB** tercantum benar di SUBMISSION.md; syarat submit (repo publik + video ≤ 3 menit) tercantum benar; prize note tanpa janji menang.
- `.gitignore` ada (`.DS_Store`, `node_modules/`, `*.log`).

---

## Daftar cacat

### CACAT #1 — WAJIB PERBAIKI: kolom tab "New pools" tidak sejajar (bukti kode)
`renderNewPools()` di `app.js` memakai `poolRow()` (10 sel: nama, harga, 24h, **1h**, vol, likuiditas, FDV, umur, risiko, ☆) lalu `tr.deleteCell(3)` — menyisakan **9 sel**. Tapi `<thead>` tab New pools di `index.html` hanya punya **8 kolom**: Token/Pool, Price, **Created**, Vol 24h, Liquidity, FDV, Risk, (☆).
Akibatnya di tab New pools:
- kolom "Created" menampilkan **persentase 24h**, bukan umur pool;
- kolom "Risk" menampilkan **umur pool**, bukan badge risiko;
- badge risiko + tombol ☆ terdorong ke kolom ke-9 tanpa header.
Juri yang membuka tab ini melihat tabel yang salah kolom. Perbaikan: buat baris khusus New pools (atau hapus sel 24h juga + sel umur dipindah ke posisi "Created").

### CACAT #2 — WAJIB PERBAIKI: penjelasan skor di aplikasi menyesatkan
`index.html` (~baris 175, "How the risk score works") menulis: *"Mint/freeze authority still active adds +15 each when the Solana mint account can be parsed (SPL Token program)."*
**Tidak benar di kode:** `scoreRisk()` di `app.js` tidak pernah membaca authority mint — `grep` membuktikan `mintAuthorityActive`/`freezeAuthorityActive` hanya dipakai untuk tampilan di `runOnChainCheck()`, bukan di skor. Skor murni dari data pool (likuiditas, volume, move, flow, umur, FDV, trader). README tidak mengklaim +15 ini — hanya teks di aplikasi yang salah. Perbaikan: hapus kalimat +15 dari `index.html`, ATAU benar-benar masukkan authority ke `scoreRisk()` (butuh RPC call per pool — mahal; opsi hapus kalimat lebih realistis).

### Catatan minor (bukan cacat, boleh diperbaiki kalau sempat)
- **M1 — Load pertama keyless lambat (~24 dtk+):** `loadAll()` memanggil 3 endpoint lewat antrean 12 dtk (trending + markets + SOL price) secara berurutan. Pesan loading tampil jujur, jadi bukan cacat — tapi juri pertama buka akan menunggu. Pertimbangkan: tampilkan screener segera setelah trending pool tiba, markets/SOL menyusul.
- **M2 — `fetchTokenPrice`/`fetchTokenInfo` melewati antrean** (dipanggil langsung, bukan `enqueue`). Saat alert + wallet peek jalan bersamaan bisa kena 429 — tapi error ditangkap dan ditampilkan jujur, jadi bukan cacat.
- **M3 — Kode mati kecil:** parameter `withAge` di `poolRow()` tidak berpengaruh (kedua cabang `fmtAge` sama). Kosmetik.

---

## Kesiapan submit vs aturan kontes

| Syarat | Status |
|---|---|
| Proyek baru (dibangun 4–5 Des 2026 untuk kontes ini) | ✅ klaim konsisten di README + commit tunggal `7effa1d` |
| Track Trading & Financial Markets | ✅ cocok — screener + risk + sizer + alert memang alat trading |
| CoinGecko API sebagai inti | ✅ terbukti — tanpa API, app tidak punya data sama sekali |
| Penggunaan Solana | ✅ terbukti — cek mint + wallet via Solana RPC on-chain |
| Repo publik | ❌ **BELUM** — `git remote -v` kosong; repo masih lokal. Butuh bos buat repo publik `longtail-scout` + push |
| Video demo ≤ 3 menit | ❌ **BELUM DIREKAM** — naskah + shot list lengkap di VIDEO_PLAN.md |
| Live demo (GitHub Pages) | ❌ **BELUM** — menunggu repo publik |
| Klaim Analyst API key (gratis, opsional) | ❌ **BELUM** — form tutup 12 Des 23:59 UTC; butuh email/nama bos; TIDAK wajib (produk jalan keyless) |
| Submit di Superteam Earn | ❌ **BELUM** — sesuai perintah QC, tidak ada yang di-submit |

---

## Yang harus diperbaiki sebelum submit (urut prioritas)
1. **Perbaiki kolom tab New pools** (cacat #1) — uji lagi dengan render nyata.
2. **Hapus/benarkan klaim +15 authority** di `index.html` (cacat #2).
3. Buat repo publik + push + aktifkan GitHub Pages, lalu QC ulang dari URL publik (screener load, detail + on-chain check jalan).
4. Rekam video ≤ 3:00 sesuai VIDEO_PLAN.md (jangan rekam sebelum cacat #1 diperbaiki — shot screener/new pools akan memperlihatkan tabel salah kolom).
5. (Opsional, sebelum 12 Des) Klaim Analyst key gratis kalau bos mau.
6. Submit di Superteam Earn sebelum **15 Des 2026 23:59 UTC (16 Des 06:59 WIB)**.

**Tidak ada janji kemenangan.** Yang dijanjikan hanya: produk jalan + submit tepat waktu.
