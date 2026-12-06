# LongTail Scout — Solana Long-Tail Screener & Risk Radar

**Track:** Trading & Financial Markets — Long Tail: CoinGecko API Hackathon on Solana (Superteam Earn)
**Built:** 4–5 Dec 2026, from scratch for this hackathon (new project, no prior code).
**Status:** Working product. No submission made yet — submission is the coordinator's call after QC.

## What it is

A zero-install web app that helps Solana traders screen the long tail — the thousands of
small tokens beyond the top-100 — with live data, a transparent risk score, and price alerts.
No account, no wallet connection, no server, no cost.

## Screenshots

Stills from the demo video (`video/longtail-scout-demo.mp4`) — the real app on live data.

![Screener — trending Solana pools with live prices, volume, liquidity and risk badges](screenshots/screener.jpg)
*Screener — trending Solana pools, filters applied, sorted by 24h change.*

![Token detail drawer — risk score with live stats and on-chain mint check](screenshots/detail-drawer.jpg)
*Token detail drawer — risk score 22/100 (Low) with live stats, plus the on-chain mint check via Solana RPC.*

![Position sizer — fixed-fractional sizing from account size and risk percent](screenshots/position-sizer.jpg)
*Position sizer — 1% risk on a $1,000 account sizes a 102,041-token LONG.*

## Features (all live, no mock data)

1. **Screener** — trending Solana pools from GeckoTerminal (CoinGecko on-chain data):
   price, 1h/24h change, 24h volume, liquidity, FDV, pool age. Filter by min liquidity,
   min volume, max FDV; sort by volume / change / liquidity / risk / age; hide stables
   and high-risk tokens.
2. **Risk score 0–100** — transparent heuristic from live data only (thin liquidity,
   low volume, extreme 24h move, sell-heavy flow, young pool, FDV ≫ liquidity, few
   traders). Each score lists its reasons. 0–39 Low · 40–69 Medium · 70–100 High.
   Labelled as a heuristic screen, not financial advice.
3. **New pools** — freshest Solana pools, the raw long tail, with the same risk scoring.
4. **Token detail** — 7-day price chart from CoinGecko (`/coins/{id}/market_chart`),
   top-pool links to GeckoTerminal / Solscan.
5. **On-chain mint check (Solana)** — reads the mint account via the public Solana
   JSON-RPC and parses the SPL Token mint layout: mint authority active/revoked,
   freeze authority active/revoked, decimals, on-chain supply. Token-2022 mints are
   reported honestly as "not parsed".
6. **Watchlist + price alerts** — star tokens; arm above/below alerts (browser
   notifications + in-app toast). Stored in localStorage only, checked every 60 s
   while the page is open.
7. **Wallet peek (read-only)** — paste any Solana address; token accounts are read
   from Solana RPC and priced via GeckoTerminal. No connection, no signing.
8. **Position sizer** — fixed-fractional sizing calculator (account, risk %, entry, stop).
9. **Optional API key** — works fully keyless on CoinGecko's free public API. A free
   Demo key or hackathon Analyst key can be pasted in-app (localStorage only, sent
   only to api.coingecko.com) to raise limits.

## Role of the CoinGecko API (core to the product)

| Data | Endpoint | Used for |
|---|---|---|
| Solana ecosystem markets | `GET /coins/markets?category=solana-ecosystem` | SOL price, ecosystem context, stats bar |
| Trending Solana pools | GeckoTerminal `GET /networks/solana/trending_pools` | Screener rows |
| Newest Solana pools | GeckoTerminal `GET /networks/solana/new_pools` | New-pools tab |
| Token info & price | GeckoTerminal `GET /networks/solana/tokens/{mint}`, `/simple/networks/solana/token_price/{mint}` | Detail, alerts, wallet pricing |
| 7-day chart | `GET /coins/{id}/market_chart?days=7` | Detail chart |

Without CoinGecko data the app has no prices, no pools, no screener — the API is the
product's data core, not a garnish. GeckoTerminal is CoinGecko's on-chain (DEX) API.

## How the project uses Solana

- **Solana on-chain data (primary):** mint accounts are read and parsed via the public
  Solana JSON-RPC (`getAccountInfo`, `getTokenSupply`, `getTokenAccountsByOwner`) —
  mint/freeze authority status and holder balances come from chain, not from CoinGecko.
  RPC endpoint is `https://solana.publicnode.com` — `api.mainnet-beta.solana.com`
  returns HTTP 403 "Access forbidden" on any request carrying an `Origin` header,
  i.e. from every real browser (verified 5 Dec 2026), so it cannot serve a web app.
- **Known limitation — Wallet peek:** no no-key public RPC tested
  (mainnet-beta, publicnode, GenesysGo, Metaplex, Ankr free, dRPC free) serves
  `getTokenAccountsByOwner` to browser requests — publicnode answers 403
  "Request blocked", the others fail CORS/unreachable. The tab reports the RPC
  error honestly instead of showing fake balances; it works from non-browser
  clients and with any keyed RPC endpoint. Mint check (`getAccountInfo`) works
  in browsers via publicnode; `getTokenSupply` is blocked there too but the app
  already treats a supply failure as non-fatal (shows "—").
- **Solana assets:** every screened token is a Solana (SPL) token; pool data is
  Solana-network only.
- No wallet connection or signing is required (deliberate: read-only tool, zero cost,
  zero risk to the user). A wallet-connect / swap action is a possible post-hackathon
  extension, not part of this entry.

## Run it

```bash
# any static server, e.g.:
python3 -m http.server 8000
# open http://localhost:8000
```

Or deploy as-is to GitHub Pages (no build step, no dependencies, no secrets).
Double-clicking `index.html` also works (fetches go to api.coingecko.com /
api.geckoterminal.com / solana.publicnode.com).

## Rate limits (honest note)

Keyless CoinGecko is ~5 calls/min on a shared IP pool. The app queues requests
(12 s apart keyless, 300 ms with a key), caches, auto-refreshes only every 2 min,
and shows a clear message + retry path on HTTP 429 instead of fake data.

## Verification (4 Dec 2026, this VM)

- `node --check app.js` — OK.
- Pure-function tests (`/tmp/lts-test.js`, kept out of repo): formatting, risk score
  (risky fixture 85/High, safe fixture 0/Low), SPL mint parser on a synthetic 82-byte
  account, position sizer (1% of $1,000, $0.10→$0.08 ⇒ 500 tokens / $50) — all pass.
- Live smoke test (`/tmp/lts-live.js`): 20 trending pools fetched, SOL price read,
  USDC mint parsed on-chain (decimals 6, supply matches RPC, mint+freeze authorities
  correctly reported ACTIVE — Circle holds them), GeckoTerminal USDC price $1.0026 — pass.
- Local HTTP serve: index/app.js/styles.css all 200; all 54 DOM ids referenced by
  `app.js` exist in `index.html`.

## Verification (5 Dec 2026 — public URL, real browser)

- GitHub Pages live at https://arif201501.github.io/longtail-scout/ (HTTP 200).
- Real Chromium (Playwright) against the public URL: 12 screener rows render with
  live data, API pill "live", SOL price, filters + sort apply, detail drawer opens
  with risk score + reasons, star → watchlist count 1, alert arms, position sizer
  computes (1% of $1,000 ⇒ buy 99,010 tokens in the recorded run).
- **Bug found + fixed in this pass:** on-chain mint check and wallet peek failed in
  every browser with "Solana RPC HTTP 403" — `api.mainnet-beta.solana.com` rejects
  requests carrying an `Origin` header. RPC switched to `solana.publicnode.com`;
  mint check verified working from a real browser (USDC parses: decimals 6,
  mint+freeze ACTIVE; SPL trending token parses). Wallet peek remains limited by
  public RPCs (see "Known limitation" above) and is cut from the demo video.

## Tech

Vanilla HTML/CSS/JS, zero dependencies, zero build step. No keys, no backend, no
tracking, no analytics.

## Files

- `index.html` — UI (screener, new pools, watchlist/alerts, wallet peek, sizer, detail)
- `styles.css` — dark theme, responsive
- `app.js` — data layer (CoinGecko/GeckoTerminal/Solana RPC), risk engine, UI
- `screenshots/` — stills from the demo video (screener, detail drawer, position sizer)
- `video/longtail-scout-demo.mp4` — demo video (48 s, real-browser recording + EN narration)
- `.env.example` — documented optional credential; the app is keyless and stores no key
- `VIDEO_PLAN.md` — demo video script (≤ 3 min)
- `SUBMISSION.md` — Superteam Earn submission fields (draft, not submitted)

## Attribution

Market & on-chain pool data: CoinGecko API / GeckoTerminal.
On-chain verification: Solana JSON-RPC. Not financial advice.
