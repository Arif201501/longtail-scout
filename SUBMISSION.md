# Superteam Earn submission — DRAFT (not submitted)

**Hackathon:** Long Tail: CoinGecko API Hackathon on Solana
**Deadline:** 15 Dec 2026 23:59 UTC (16 Dec 2026 06:59 WIB) · **Results:** 22 Dec 2026
**Track:** Trading & Financial Markets
**Project name:** LongTail Scout — Solana Long-Tail Screener & Risk Radar

## Fields to fill on Superteam Earn

| Field | Draft value |
|---|---|
| Project name | LongTail Scout |
| Track | Trading & Financial Markets |
| Public GitHub repo | ✅ https://github.com/Arif201501/longtail-scout (publik, dibuat + push 5 Des 14:5x WIB, commit f04daa9) |
| Demo video (≤ 3 min) | ✅ File jadi 5 Des 08:24 WIB: `video/longtail-scout-demo.mp4` (48,4 dtk, 1280×800, H.264+AAC, 2,4 MB, md5 d814d02e1bf006f07e46c442d509cd1d) — rekaman browser nyata dari URL publik + narasi EN (Gemini TTS Fenrir, 3 chunk, pop dibersihkan, peak <0,95); loading dipercepat 4× (ditulis di video); wallet peek dipotong (aturan cut VIDEO_PLAN). ⏳ Upload unlisted ke YouTube BUTUH BOS (login YouTube di PC) — link-nya masuk form Superteam Earn. |
| RPC fix 5 Des | ✅ `api.mainnet-beta.solana.com` 403 di semua browser (Origin header) → pindah ke `solana.publicnode.com`; mint check terverifikasi jalan dari browser nyata. Wallet peek tetap terbatas (semua RPC publik tanpa key memblokir `getTokenAccountsByOwner` dari browser) — dicatat jujur di README, dipotong dari video (aturan cut VIDEO_PLAN). |
| Role of the CoinGecko API | Core data layer: trending/new Solana pools (GeckoTerminal), Solana ecosystem markets, token prices, 7-day charts. Without it the app has no data at all. Keyless public API; optional user key raises limits. |
| How the project uses Solana | Solana-network SPL tokens only; mint accounts read + parsed via public Solana JSON-RPC (mint/freeze authority, supply); wallet token accounts read via RPC and priced live. Read-only — no signing. |
| Team / X handles | Arif Gunawan — X @AAstina16 (konfirmasi bos: ini handle yang dipakai untuk submit) |
| Live demo link | ✅ https://arif201501.github.io/longtail-scout/ (GitHub Pages, terverifikasi HTTP 200, 5 Des 14:5x WIB) |

## Analyst API key (free, optional but recommended)

- Claim form closes **12 Dec 2026 23:59 UTC** — Analyst plan free until 31 Dec (500k calls, 500 RPM, onchain megafilter, WebSocket).
- ⏳ BUTUH BOS — form klaim butuh email/nama bos; saya tidak bisa isi atas nama bos tanpa konfirmasi. Klaim ini TIDAK wajib: produk jalan penuh tanpa key (keyless). Kalau bos mau, beri tahu email yang dipakai dan saya siapkan isiannya / panduannya.

## Pre-submit checklist (koordinator/QC)

- [x] Repo publik dibuat + kode di-push (5 Des, gh CLI, akun Arif201501)
- [x] Live demo (GitHub Pages) jalan dari URL publik (HTTP 200 terverifikasi)
- [x] Video demo direkam 48,4 dtk (≤ 3:00) + file di repo (`video/longtail-scout-demo.mp4`)
- [x] QC independen: buka app dari URL publik di browser nyata, screener load live, detail + on-chain check jalan (mint check diperbaiki 5 Des — ganti RPC, lihat README)
- [ ] Video di-upload unlisted ke YouTube (butuh bos) + link diisi
- [ ] Form Superteam Earn diisi + submit (butuh login bos)
- [ ] Submit di Superteam Earn sebelum 15 Des 23:59 UTC

## Prize note (no promise)

Per-track: 1st $3,000 USDC + 1-yr API Lite plan, 2nd $2,000, 3rd $1,250, 4th–5th API Analyst plan (no cash). 25 winners across 5 tracks. No guarantee of winning — the promise is only: working product + on-time submission.
