# QC2 — LongTail Scout (RE-CHECK setelah perbaikan)

**Tanggal QC:** 5 Des 2026, ~04:05 WIB (independen — diperiksa sendiri, bukan percaya laporan fixer)
**Produk:** `~/workspace/contests/long-tail/` — HEAD `ef0f554` "Fix QC defects: align New Pools columns (8 cells, Created shows date/time) and remove false +15 authority score claim", di atas `7effa1d` (working tree clean kecuali `QC.md` untracked dari QC1; `git log` + `git show --stat HEAD` terverifikasi)
**Putusan: LOLOS** — kedua cacat QC1 terbukti hilang lewat render nyata fungsi `poolRow()` dengan data live, tidak ada regresi di tab Trending, dokumen konsisten.

---

## Bukti pemeriksaan (semua dijalankan sendiri)

### 0. Serve & syntax — LULUS
- `node --check app.js` → OK.
- Serve lokal `python3 -m http.server 8124`: `index.html` 200 (10195 B), `app.js` 200 (33163 B), `styles.css` 200 (6575 B). Server sudah dimatikan (curl sesudahnya: `000` / down).
- Skrip QC saya sendiri (bukan skrip fixer, ditulis baru di scratch lalu dihapus): `lts-qc2.js` (header + fmtCreated + grep + smoke live) dan `lts-qc2b.js` (menjalankan `poolRow()` ASLI dari `app.js` lewat `vm` + fake DOM minimal, diberi objek pool live). Catatan: `/tmp` penuh 100% (512M) saat QC, jadi scratch dipakai di `~/workspace/.qc2-scratch/` lalu dihapus.

### 1. CACAT #1 (kolom New Pools) — HILANG, terverifikasi render nyata
- Header di-parse dari `index.html`: Screener `[Token / Pool, Price (USD), 24h, 1h, Vol 24h, Liquidity, FDV, Pool age, Risk, ""]` = **10 kolom**; New Pools `[Token / Pool, Price (USD), Created, Vol 24h, Liquidity, FDV, Risk, ""]` = **8 kolom**, kolom ke-3 benar `Created`, tanpa kolom `24h`/`1h`/`Pool age` mandiri.
- `grep deleteCell app.js index.html` → **tidak ada** (exit 1). `renderNewPools()` kini memanggil `poolRow(p, true, true)`; cabang compact di `app.js` meng-`append` persis 8 sel dalam urutan header: `nameTd, priceTd, createdTd, volTd, liqTd, fdvTd, riskTd, actTd`.
- Render nyata dengan 20 pool live dari `fetchNewPools()` (pertama saat cek: `READ / SOL`, `created_at 2026-12-04T20:58:04Z`): **20/20 baris = 8 sel, sel Created = tanggal/waktu, sel Risk = badge**. Contoh baris nyata: `["CANSEM / SOL2BBispPs…pump", "$6.46e-7", "Dec 4, 20:58", "$30.44", "$514.35", "$1.29K", "59 · Medium", "☆"]`.
- Sel Created = `fmtCreated(created_at)` → `"Dec 4, 20:58"` (bukan `% 24h`, bukan umur). Tooltip sel Created: `"12/4/2026, 8:58:39 PM (4m ago)"` — timestamp lengkap + umur relatif. `fmtCreated(null)`/`fmtCreated('xx')` → `—`.
- `fmtCreated` diuji: `fmtCreated('2026-12-04T14:32:00Z')` → `"Dec 4, 14:32"`.
- Koreksi atas 2 FAIL awal di skrip saya sendiri (bukan cacat produk): (a) regex header saya `/24h|1h|Pool age/` salah kena `"Vol 24h"` — header mentah membuktikan tidak ada kolom 24h/1h/Pool age; (b) fake DOM pertama saya tidak mengagregasi `textContent` anak (di DOM asli, `textContent` td mencakup isi `<span>` badge) sehingga sel Risk terbaca kosong — setelah diperbaiki dengan getter agregasi, **9/9 PASS**.

### 2. CACAT #2 (klaim +15 authority) — HILANG, pengganti jujur
- `grep -rn "+15"` di `index.html`, `app.js`, `README.md`, `VIDEO_PLAN.md`, `SUBMISSION.md` → **tidak ada** (exit 1).
- Teks pengganti di `index.html` (~baris 175): *"Mint/freeze authority status is NOT part of this score — it is shown separately by the on-chain mint check above, as information only."* — jujur dan cocok dengan kode.
- Verifikasi kode: badan `scoreRisk()` (diiris dari `function scoreRisk` s.d. `function riskBand`) **tidak mengandung kata "authority"** sama sekali; skor hanya dari likuiditas, volume, move 24h, flow, umur, FDV, trader. `mintAuthorityActive`/`freezeAuthorityActive` hanya dipakai di `runOnChainCheck()` untuk tampilan — sesuai klaim baru.

### 3. Tidak ada regresi — LULUS
- Tab Trending (Screener): header 10 kolom; baris hasil `poolRow(p, true, false)` dengan pool live = **10 sel**. Kolom ke-3 = 24h % (`-37.0%`), ke-4 = 1h % (`+6.7%`), ke-8 = umur pool (`57d`), ke-9 = badge risiko (`0 · Low`, class `risk risk-low`). Cabang full meng-`append` persis 10 sel dalam urutan header.
- Smoke live (diulang sendiri): trending pools 20 pool (pertama `QI / SOL`, harga 0.0010947057714194772), harga SOL live **$62.3**, new pools 20 pool — semua PASS, tanpa error (6,4 dtk untuk 3 call di skrip pertama).
- Catatan rate limit: saat saya menjalankan dua skrip live beruntun terlalu cepat, GeckoTerminal mengembalikan **429** dengan pesan jujur dari `fetchJson` (*"Rate limited (HTTP 429) by CoinGecko — keyless pool is shared. Wait a minute and retry."*); setelah jeda 75 dtk, semua call berhasil lagi. Ini perilaku penanganan error yang benar (QC1 sudah mencatatnya), bukan cacat — tapi menegaskan juri sebaiknya tidak me-refresh berulang dalam 1 menit.

### 4. Dokumen — LULUS (konsisten)
- Track **Trading & Financial Markets** konsisten di README, VIDEO_PLAN, SUBMISSION. Deadline **15 Des 2026 23:59 UTC (16 Des 06:59 WIB)** benar di SUBMISSION.md. Tidak ada klaim +15 di dokumen mana pun. Tidak ada janji menang.

---

## Daftar cacat yang tersisa

**Tidak ada.** Kedua cacat QC1 hilang; tidak ditemukan cacat baru.

### Catatan minor (bukan cacat, dibawa dari QC1 — tidak menghalangi submit)
- **M1** — Load pertama keyless masih lambat (~24 dtk+, antrean 12 dtk × 3 endpoint). Pesan loading jujur.
- **M2** — `fetchTokenPrice`/`fetchTokenInfo` masih melewati antrean (potensi 429 saat alert + wallet peek bersamaan; error ditangkap dan ditampilkan jujur).
- **M3** — Parameter `withAge` di `poolRow()` masih tidak berpengaruh (kedua cabang `fmtAge` sama). Kosmetik.

---

## Kesiapan submit (sisi kualitas produk)

| Syarat | Status |
|---|---|
| Produk jalan dengan data live, kedua cacat QC1 hilang, tanpa regresi | ✅ **SIAP SUBMIT dari sisi kualitas** |
| Repo publik | ❌ **BELUM** — `git remote -v` kosong; repo masih lokal. Butuh repo publik + push |
| Video demo ≤ 3 menit | ❌ **BELUM DIREKAM** — naskah + shot list lengkap di VIDEO_PLAN.md (boleh direkam sekarang — shot New Pools sudah benar) |
| Live demo (GitHub Pages) | ❌ **BELUM** — menunggu repo publik; disarankan QC ulang dari URL publik setelah aktif |
| Klaim Analyst API key (gratis, opsional) | ❌ **BELUM** — form tutup 12 Des 23:59 UTC; TIDAK wajib (produk jalan keyless) |
| Submit di Superteam Earn | ❌ **BELUM** — sesuai perintah QC, tidak ada yang di-submit |

**Tidak ada janji kemenangan.** Yang diverifikasi hanya: produk jalan + cacat diperbaiki + submit tepat waktu masih mungkin sebelum **15 Des 2026 23:59 UTC (16 Des 06:59 WIB)**.
