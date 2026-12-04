# Demo video plan — LongTail Scout (≤ 3 minutes)

**Format:** screen recording with voiceover (Indonesian or English — pick one; English
reaches the judges better, Indonesian is fine too). 1080p, show the real app hitting
the real APIs — no slides-only video. Target length: **2:30–2:50**.

## Script (with timings)

| Time | Visual | Voiceover (EN draft) |
|---|---|---|
| 0:00–0:15 | App open, screener loading live trending Solana pools | "LongTail Scout — a screener for Solana's long tail. Every token here is live data from the CoinGecko API and GeckoTerminal — no mock data, no account, no wallet needed." |
| 0:15–0:45 | Apply filters: min liquidity $10K, min volume $5K, sort by 24h change; scroll rows | "Filter by liquidity, volume and FDV, sort by volume, change or risk. These are the trending Solana pools right now." |
| 0:45–1:20 | Click a token → detail drawer; point at risk score + reasons; run "on-chain mint check"; show mint/freeze authority result | "Every token gets a risk score from live data — thin liquidity, sell-heavy flow, young pool — with the reasons shown. Then one click verifies the mint on Solana itself: mint authority, freeze authority, supply, straight from the RPC." |
| 1:20–1:45 | Star a token; add a price alert; show Watchlist tab | "Star tokens to watch them, and arm price alerts — checked every minute, stored only in your browser." |
| 1:45–2:10 | Wallet peek: paste an address, show priced balances | "Paste any Solana address for a read-only peek at its tokens, priced live. Nothing is signed, nothing connects." |
| 2:10–2:30 | Position sizer: 1% risk, entry/stop → size; close on stats bar + footer attribution | "And a position sizer so a trade is sized by risk, not by feeling. Built for the Long Tail hackathon, Trading & Financial Markets track — CoinGecko data at its core, Solana on-chain verification underneath." |

## Shot list (record in this order)

1. Fresh load of the app (show the API status pill turning "live").
2. Screener with filters applied — at least one full scroll of real rows.
3. Detail drawer of a mid-risk token + on-chain check result (use a token whose
   mint parses cleanly; USDC is a good authority demo: mint+freeze ACTIVE, held by Circle).
4. Watchlist star + alert creation (use a real mint from the screener).
5. Wallet peek with a known address (any public address with SPL tokens).
6. Position sizer calculation.
7. Final frame: repo URL on screen.

## Recording notes

- Record with a clean browser window; zoom 100–125% so table text is readable.
- If the keyless API hits 429 mid-recording, wait 60 s and re-record that shot —
  do NOT fake it with staged data.
- Keep the voiceover under 3:00 total; if over, cut the wallet-peek segment first.
- Export 1080p MP4, upload unlisted to YouTube (link goes in the Superteam Earn form).

## Status

- [ ] Script recorded / voiced
- [ ] Video edited ≤ 3:00
- [ ] Uploaded (unlisted) + link in SUBMISSION.md
