/* LongTail Scout — Solana long-tail screener & risk radar.
 * Data: CoinGecko API (keyless public) + GeckoTerminal on-chain API (CoinGecko).
 * On-chain verification: Solana JSON-RPC (public mainnet endpoint).
 * No backend, no account, no tracking. Optional user API key lives in localStorage only.
 * Pure helpers are exported for Node testing (module.exports guard at the bottom).
 */
'use strict';

const CG_BASE = 'https://api.coingecko.com/api/v3';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';
/* Public Solana RPC that accepts browser requests (api.mainnet-beta.solana.com
 * returns 403 "Access forbidden" on any request carrying an Origin header,
 * i.e. from every real browser — verified 5 Dec 2026. publicnode serves
 * getAccountInfo fine; getTokenSupply is blocked there but the app already
 * treats a supply failure as non-fatal. getTokenAccountsByOwner (wallet peek)
 * is blocked on all no-key public RPCs tried — see README known limits. */
const SOL_RPC = 'https://solana.publicnode.com';
const SPL_TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const STABLE_SYMBOLS = new Set(['USDT', 'USDC', 'DAI', 'USDS', 'FDUSD', 'TUSD', 'PYUSD', 'USD1', 'USDE', 'EURC']);

const state = {
  apiKey: null, pools: [], newPools: [], coins: [], solPrice: null,
  watchlist: [], alerts: [], lastFetch: null, apiOk: null,
};

/* ---------------- pure helpers (unit-testable) ---------------- */

function fmtUsd(n) {
  if (n == null || isNaN(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return '$' + (n / 1e3).toFixed(2) + 'K';
  if (abs >= 1) return '$' + n.toFixed(2);
  if (abs >= 0.01) return '$' + n.toFixed(4);
  return '$' + n.toPrecision(3);
}
function fmtNum(n) {
  if (n == null || isNaN(n)) return '—';
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
}
function fmtPct(n) {
  if (n == null || isNaN(n)) return '—';
  const s = (Number(n) >= 0 ? '+' : '') + Number(n).toFixed(1) + '%';
  return s;
}
function fmtAge(iso) {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return 'just now';
  const h = ms / 36e5, d = h / 24;
  if (d >= 1) return d.toFixed(d < 10 ? 1 : 0) + 'd';
  if (h >= 1) return h.toFixed(1) + 'h';
  return Math.max(1, Math.round(ms / 6e4)) + 'm';
}
/** Short date/time for a pool creation timestamp, e.g. "Dec 4, 14:32". */
function fmtCreated(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Transparent heuristic risk score 0-100 from live pool data.
 *  Higher = riskier. See README / in-app explainer for the weights. */
function scoreRisk(p) {
  let s = 0; const why = [];
  const liq = parseFloat(p.liquidity ?? p.reserve_in_usd ?? 0) || 0;
  const vol = parseFloat(p.volume_h24 ?? p.volume_usd?.h24 ?? 0) || 0;
  const fdv = parseFloat(p.fdv ?? p.fdv_usd ?? 0) || 0;
  const ch24 = parseFloat(p.change_h24 ?? p.price_change_percentage?.h24 ?? 0) || 0;
  const buys = p.txns_h24?.buys ?? p.transactions?.h24?.buys ?? 0;
  const sells = p.txns_h24?.sells ?? p.transactions?.h24?.sells ?? 0;
  const traders = p.txns_h24?.traders ?? p.transactions?.h24?.unique_traders ?? 0;
  const ageH = p.created_at ? (Date.now() - new Date(p.created_at).getTime()) / 36e5 : null;

  if (liq < 10000) { s += 20; why.push('liquidity < $10K'); }
  else if (liq < 50000) { s += 10; why.push('liquidity < $50K'); }
  if (vol < 1000) { s += 15; why.push('24h volume < $1K'); }
  else if (vol < 10000) { s += 7; why.push('24h volume < $10K'); }
  if (Math.abs(ch24) > 100) { s += 12; why.push('24h move > 100%'); }
  else if (Math.abs(ch24) > 50) { s += 6; why.push('24h move > 50%'); }
  if (buys + sells > 0 && sells / (buys + sells) > 0.65) { s += 10; why.push('sell-heavy flow (>65% sells)'); }
  if (ageH != null && ageH < 24) { s += 10; why.push('pool < 24h old'); }
  else if (ageH != null && ageH < 168) { s += 4; why.push('pool < 7d old'); }
  if (fdv > 0 && liq > 0 && fdv / liq > 50) { s += 10; why.push('FDV > 50× liquidity'); }
  if (traders > 0 && traders < 50) { s += 8; why.push('fewer than 50 traders / 24h'); }
  return { score: Math.min(100, s), reasons: why };
}
function riskBand(score) {
  return score < 40 ? 'low' : score < 70 ? 'med' : 'high';
}
function riskLabel(score) {
  return score < 40 ? 'Low' : score < 70 ? 'Medium' : 'High';
}

/** Parse an SPL Token mint account (base64) -> authority status.
 *  Mint layout (82 bytes): mint_authority_option u32 LE @0, mint_authority @4..36,
 *  supply u64 @36, decimals u8 @44, is_initialized u8 @45,
 *  freeze_authority_option u32 LE @46, freeze_authority @50..82. */
function parseMintAccount(b64) {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return parseMintBytes(bytes);
  }
  const bytes = Buffer.from(b64, 'base64'); // Node test path
  return parseMintBytes(bytes);
}
function parseMintBytes(b) {
  if (b.length < 82) return { ok: false, error: 'mint account too short (' + b.length + ' bytes)' };
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const mintOpt = view.getUint32(0, true);
  const freezeOpt = view.getUint32(46, true);
  return {
    ok: true,
    mintAuthorityActive: mintOpt === 1,
    freezeAuthorityActive: freezeOpt === 1,
    decimals: b[44],
    initialized: b[45] === 1,
    supplyRaw: view.getBigUint64(36, true).toString(),
  };
}

/** Fixed-fractional position sizing. Returns null on bad input. */
function calcPosition(account, riskPct, entry, stop) {
  if (!(account > 0) || !(riskPct > 0) || !(entry > 0) || !(stop > 0) || entry === stop) return null;
  const riskUsd = account * (riskPct / 100);
  const perUnit = Math.abs(entry - stop);
  const qty = riskUsd / perUnit;
  return { riskUsd, perUnit, qty, notional: qty * entry, direction: entry > stop ? 'LONG' : 'SHORT' };
}

/* ---------------- tiny fetch queue (respects keyless ~5 calls/min) ---------------- */
const queue = [];
let queueBusy = false;
const MIN_GAP_MS = () => (state.apiKey ? 300 : 12000); // keyless: max ~5/min, stay polite

function cgHeaders() {
  const h = { Accept: 'application/json' };
  if (state.apiKey) h['x-cg-demo-api-key'] = state.apiKey;
  return h;
}
async function fetchJson(url, opts) {
  const res = await fetch(url, opts);
  if (res.status === 429) {
    const e = new Error('Rate limited (HTTP 429) by CoinGecko — keyless pool is shared. Wait a minute and retry.');
    e.code = 429; throw e;
  }
  if (!res.ok) { const e = new Error('HTTP ' + res.status + ' from ' + url); e.code = res.status; throw e; }
  return res.json();
}
function enqueue(fn) {
  return new Promise((resolve, reject) => {
    queue.push({ fn, resolve, reject });
    pumpQueue();
  });
}
async function pumpQueue() {
  if (queueBusy || !queue.length) return;
  queueBusy = true;
  while (queue.length) {
    const job = queue.shift();
    try { job.resolve(await job.fn()); }
    catch (e) { job.reject(e); }
    if (queue.length) await new Promise(r => setTimeout(r, MIN_GAP_MS()));
  }
  queueBusy = false;
}

/* ---------------- CoinGecko / GeckoTerminal / Solana RPC ---------------- */
async function fetchTrendingPools() {
  const j = await enqueue(() => fetchJson(GT_BASE + '/networks/solana/trending_pools?page=1', { headers: { Accept: 'application/json' } }));
  return (j.data || []).map(d => {
    const a = d.attributes, t = (d.relationships?.base_token?.data?.id || '').replace('solana_', '');
    return {
      poolAddress: a.address, name: a.name, mint: t,
      price: parseFloat(a.base_token_price_usd) || null,
      change_h24: parseFloat(a.price_change_percentage?.h24) || 0,
      change_h1: parseFloat(a.price_change_percentage?.h1) || 0,
      volume_h24: parseFloat(a.volume_usd?.h24) || 0,
      liquidity: parseFloat(a.reserve_in_usd) || 0,
      fdv: parseFloat(a.fdv_usd) || 0,
      created_at: a.pool_created_at,
      txns_h24: { buys: a.transactions?.h24?.buys || 0, sells: a.transactions?.h24?.sells || 0, traders: a.transactions?.h24?.unique_traders || 0 },
    };
  });
}
async function fetchNewPools() {
  const j = await enqueue(() => fetchJson(GT_BASE + '/networks/solana/new_pools?page=1', { headers: { Accept: 'application/json' } }));
  return (j.data || []).map(d => {
    const a = d.attributes, t = (d.relationships?.base_token?.data?.id || '').replace('solana_', '');
    return {
      poolAddress: a.address, name: a.name, mint: t,
      price: parseFloat(a.base_token_price_usd) || null,
      change_h24: parseFloat(a.price_change_percentage?.h24) || 0,
      change_h1: parseFloat(a.price_change_percentage?.h1) || 0,
      volume_h24: parseFloat(a.volume_usd?.h24) || 0,
      liquidity: parseFloat(a.reserve_in_usd) || 0,
      fdv: parseFloat(a.fdv_usd) || 0,
      created_at: a.pool_created_at,
      txns_h24: { buys: a.transactions?.h24?.buys || 0, sells: a.transactions?.h24?.sells || 0, traders: a.transactions?.h24?.unique_traders || 0 },
    };
  });
}
async function fetchSolanaMarkets() {
  const url = CG_BASE + '/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=50&page=1&price_change_percentage=24h';
  const j = await enqueue(() => fetchJson(url, { headers: cgHeaders() }));
  return j.map(c => ({
    id: c.id, symbol: (c.symbol || '').toUpperCase(), name: c.name, image: c.image,
    price: c.current_price, change24: c.price_change_percentage_24h,
    mcap: c.market_cap, volume: c.total_volume,
  }));
}
async function fetchSolPrice() {
  const j = await enqueue(() => fetchJson(CG_BASE + '/simple/price?ids=solana&vs_currencies=usd', { headers: cgHeaders() }));
  return j?.solana?.usd ?? null;
}
async function fetchTokenPrice(mint) {
  const j = await fetchJson(GT_BASE + '/simple/networks/solana/token_price/' + mint, { headers: { Accept: 'application/json' } });
  const v = j?.data?.attributes?.token_prices?.[mint];
  return v ? parseFloat(v) : null;
}
async function fetchChart(coinId) {
  const j = await enqueue(() => fetchJson(
    CG_BASE + '/coins/' + encodeURIComponent(coinId) + '/market_chart?vs_currency=usd&days=7',
    { headers: cgHeaders() }));
  return (j.prices || []).map(p => ({ t: p[0], price: p[1] }));
}
async function fetchTokenInfo(mint) {
  const j = await fetchJson(GT_BASE + '/networks/solana/tokens/' + mint, { headers: { Accept: 'application/json' } });
  const a = j?.data?.attributes || {};
  return {
    name: a.name, symbol: a.symbol, decimals: a.decimals,
    price: parseFloat(a.price_usd) || null, fdv: parseFloat(a.fdv_usd) || null,
    mcap: parseFloat(a.market_cap_usd) || null, volume24: a.volume_usd ? parseFloat(a.volume_usd.h24) || 0 : 0,
    image: a.image_url, coingeckoId: a.coingecko_coin_id || null,
  };
}
async function solanaRpc(method, params) {
  const res = await fetch(SOL_RPC, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error('Solana RPC HTTP ' + res.status);
  const j = await res.json();
  if (j.error) throw new Error('Solana RPC: ' + j.error.message);
  return j.result;
}
async function checkMintOnChain(mint) {
  const info = await solanaRpc('getAccountInfo', [mint, { encoding: 'base64' }]);
  if (!info || !info.value) return { exists: false };
  const owner = info.value.owner;
  const b64 = info.value.data && info.value.data[0];
  let parsed = null, note = '';
  if (owner === SPL_TOKEN_PROGRAM && b64) parsed = parseMintAccount(b64);
  else if (owner === TOKEN_2022_PROGRAM) note = 'Token-2022 mint: extensions present, authority bytes not parsed (shown as unknown).';
  else note = 'Owner program is not the SPL Token program (' + owner + ').';
  let supply = null;
  try { const s = await solanaRpc('getTokenSupply', [mint]); supply = s?.value?.uiAmountString ?? null; } catch (e) { /* ignore */ }
  return { exists: true, owner, parsed, note, supply };
}
async function fetchWalletTokens(address) {
  const r = await solanaRpc('getTokenAccountsByOwner', [address, { programId: SPL_TOKEN_PROGRAM }, { encoding: 'jsonParsed' }]);
  const accounts = r?.value || [];
  return accounts.map(a => {
    const info = a.account.data.parsed.info;
    return { mint: info.mint, amount: parseFloat(info.tokenAmount.uiAmountString || '0'), decimals: info.tokenAmount.decimals };
  }).filter(t => t.amount > 0);
}

/* ---------------- UI helpers ---------------- */
const $ = id => document.getElementById(id);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 4000);
}
function setApiStatus(ok, msg) {
  const p = $('apiStatus');
  p.textContent = '● API: ' + msg;
  p.className = 'pill ' + (ok === true ? 'pill-ok' : ok === false ? 'pill-bad' : 'pill-warn');
  state.apiOk = ok;
}
function isWatched(mint) { return state.watchlist.some(w => w.mint === mint); }
function toggleWatch(pool) {
  const i = state.watchlist.findIndex(w => w.mint === pool.mint);
  if (i >= 0) { state.watchlist.splice(i, 1); toast('Removed from watchlist'); }
  else { state.watchlist.push({ mint: pool.mint, name: pool.name, price: pool.price }); toast('Added to watchlist: ' + pool.name); }
  saveLocal(); renderWatchlist(); renderScreener();
}
function saveLocal() {
  localStorage.setItem('lts_watchlist', JSON.stringify(state.watchlist));
  localStorage.setItem('lts_alerts', JSON.stringify(state.alerts));
  localStorage.setItem('lts_apikey', state.apiKey || '');
}
function loadLocal() {
  try { state.watchlist = JSON.parse(localStorage.getItem('lts_watchlist') || '[]'); } catch (e) { state.watchlist = []; }
  try { state.alerts = JSON.parse(localStorage.getItem('lts_alerts') || '[]'); } catch (e) { state.alerts = []; }
  state.apiKey = localStorage.getItem('lts_apikey') || null;
}

function poolRow(p, withAge, compact) {
  const tr = document.createElement('tr');
  const r = scoreRisk(p);
  const sym = (p.name || '').split(' / ')[0];
  const isStable = STABLE_SYMBOLS.has(sym.toUpperCase());

  const nameTd = el('td');
  const nameBtn = el('button', 'linklike', p.name || p.mint);
  nameBtn.title = 'Mint: ' + p.mint + ' — click for detail';
  nameBtn.onclick = () => openDetail(p);
  nameTd.appendChild(nameBtn);
  const mintSmall = el('div', 'muted small', p.mint ? p.mint.slice(0, 8) + '…' + p.mint.slice(-4) : '');
  nameTd.appendChild(mintSmall);

  const priceTd = el('td', 'num', p.price != null ? fmtUsd(p.price) : '—');
  const volTd = el('td', 'num', fmtUsd(p.volume_h24));
  const liqTd = el('td', 'num', fmtUsd(p.liquidity));
  const fdvTd = el('td', 'num', fmtUsd(p.fdv));
  const riskTd = el('td');
  const badge = el('span', 'risk risk-' + riskBand(r.score), r.score + ' · ' + riskLabel(r.score));
  badge.title = r.reasons.length ? 'Why: ' + r.reasons.join('; ') : 'No risk flags from live data';
  riskTd.appendChild(badge);

  const actTd = el('td');
  const star = el('button', 'star' + (isWatched(p.mint) ? '' : ' off'), isWatched(p.mint) ? '★' : '☆');
  star.title = 'Toggle watchlist';
  star.onclick = () => toggleWatch(p);
  actTd.appendChild(star);

  if (compact) {
    // New Pools table: 8 columns (Token/Pool, Price, Created, Vol 24h, Liquidity,
    // FDV, Risk, action). "Created" shows the pool creation date/time, NOT the
    // 24h change or the relative age — the 1h/24h columns are dropped here.
    const createdTd = el('td', 'num', fmtCreated(p.created_at));
    if (p.created_at) createdTd.title = new Date(p.created_at).toLocaleString() + ' (' + fmtAge(p.created_at) + ' ago)';
    tr.append(nameTd, priceTd, createdTd, volTd, liqTd, fdvTd, riskTd, actTd);
  } else {
    // Screener table: 10 columns (adds 24h, 1h, Pool age).
    const ch24 = el('td', 'num ' + (p.change_h24 >= 0 ? 'up' : 'down'), fmtPct(p.change_h24));
    const ch1 = el('td', 'num ' + (p.change_h1 >= 0 ? 'up' : 'down'), fmtPct(p.change_h1));
    const ageTd = el('td', 'num', withAge ? fmtAge(p.created_at) : fmtAge(p.created_at));
    tr.append(nameTd, priceTd, ch24, ch1, volTd, liqTd, fdvTd, ageTd, riskTd, actTd);
  }
  if (isStable) tr.style.opacity = '0.75';
  return tr;
}

function getFilters() {
  return {
    minLiq: parseFloat($('fMinLiq').value) || 0,
    minVol: parseFloat($('fMinVol').value) || 0,
    maxFdv: parseFloat($('fMaxFdv').value) || Infinity,
    sort: $('fSort').value,
    hideStable: $('fHideStable').checked,
    hideHighRisk: $('fHideHighRisk').checked,
  };
}
function renderScreener() {
  const f = getFilters();
  let rows = state.pools.filter(p => {
    if (p.liquidity < f.minLiq || p.volume_h24 < f.minVol) return false;
    if (p.fdv > 0 && p.fdv > f.maxFdv) return false;
    if (f.hideStable && STABLE_SYMBOLS.has((p.name || '').split(' / ')[0].toUpperCase())) return false;
    if (f.hideHighRisk && scoreRisk(p).score >= 70) return false;
    return true;
  });
  const by = {
    volume_h24_desc: (a, b) => b.volume_h24 - a.volume_h24,
    change_h24_desc: (a, b) => b.change_h24 - a.change_h24,
    change_h24_asc: (a, b) => a.change_h24 - b.change_h24,
    liquidity_desc: (a, b) => b.liquidity - a.liquidity,
    risk_asc: (a, b) => scoreRisk(a).score - scoreRisk(b).score,
    risk_desc: (a, b) => scoreRisk(b).score - scoreRisk(a).score,
    age_asc: (a, b) => new Date(b.created_at) - new Date(a.created_at),
  };
  rows.sort(by[f.sort] || by.volume_h24_desc);
  const body = $('screenerBody'); body.innerHTML = '';
  if (!rows.length) {
    body.appendChild(el('tr')).appendChild(el('td', 'muted', 'No pools match these filters — loosen them (lower min liquidity/volume).'));
  } else rows.slice(0, 50).forEach(p => body.appendChild(poolRow(p, true)));
  $('statPools').textContent = fmtNum(state.pools.length);
  const avg = rows.length ? rows.reduce((s, p) => s + p.change_h24, 0) / rows.length : null;
  $('statAvg').textContent = avg == null ? '—' : fmtPct(avg);
  $('statCoins').textContent = fmtNum(state.coins.length);
  $('statSol').textContent = state.solPrice ? fmtUsd(state.solPrice) : '—';
  $('lastUpdated').textContent = state.lastFetch ? 'Updated ' + state.lastFetch.toLocaleTimeString() : '';
}
function renderNewPools() {
  const body = $('newBody'); body.innerHTML = '';
  // poolRow compact mode builds exactly the 8 cells the New Pools header has
  // (Token/Pool, Price, Created, Vol 24h, Liquidity, FDV, Risk, action).
  state.newPools.slice(0, 50).forEach(p => {
    body.appendChild(poolRow(p, true, true));
  });
}

/* ---------------- detail drawer ---------------- */
let currentDetail = null;
async function openDetail(p) {
  currentDetail = p;
  $('detail').classList.remove('hidden');
  $('detailTitle').textContent = p.name + ' — risk detail';
  const r = scoreRisk(p);
  const box = $('detailBody');
  box.innerHTML = '';
  const kv = el('div', 'kv');
  const rows = [
    ['Price (USD)', p.price != null ? fmtUsd(p.price) : '—'],
    ['24h change', fmtPct(p.change_h24)],
    ['1h change', fmtPct(p.change_h1)],
    ['Volume 24h', fmtUsd(p.volume_h24)],
    ['Liquidity', fmtUsd(p.liquidity)],
    ['FDV', fmtUsd(p.fdv)],
    ['Pool created', p.created_at ? new Date(p.created_at).toLocaleString() : '—'],
    ['Buys / sells 24h', (p.txns_h24?.buys ?? '—') + ' / ' + (p.txns_h24?.sells ?? '—')],
    ['Unique traders 24h', fmtNum(p.txns_h24?.traders)],
    ['Risk score', r.score + ' / 100 — ' + riskLabel(r.score)],
    ['Mint address', p.mint || '—'],
    ['Pool address', p.poolAddress || '—'],
  ];
  rows.forEach(([k, v]) => { const d = el('div'); d.appendChild(el('b', null, k)); d.appendChild(document.createTextNode(v)); kv.appendChild(d); });
  box.appendChild(kv);
  const why = el('p', 'muted small', r.reasons.length ? 'Risk flags: ' + r.reasons.join('; ') + '.' : 'No risk flags from live pool data.');
  box.appendChild(why);
  const links = el('p');
  links.innerHTML = 'Verify externally: '
    + '<a target="_blank" rel="noopener" href="https://www.geckoterminal.com/solana/pools/' + p.poolAddress + '">GeckoTerminal</a> · '
    + '<a target="_blank" rel="noopener" href="https://solscan.io/token/' + p.mint + '">Solscan</a> · '
    + '<a target="_blank" rel="noopener" href="https://solscan.io/account/' + p.mint + '">Mint account</a>';
  box.appendChild(links);
  const ocBtn = el('button', 'btn', 'Run on-chain mint check (Solana RPC)');
  ocBtn.onclick = () => runOnChainCheck(p.mint);
  box.appendChild(ocBtn);
  $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Chart: needs a CoinGecko coin id — resolve via token info, else skip honestly.
  $('chartMsg').textContent = 'Loading chart…';
  try {
    const info = await fetchTokenInfo(p.mint);
    if (info.coingeckoId) {
      const pts = await fetchChart(info.coingeckoId);
      drawChart(pts);
      $('chartMsg').textContent = '7-day USD price from CoinGecko (' + info.coingeckoId + '). ' + pts.length + ' points.';
    } else {
      drawChart([]);
      $('chartMsg').textContent = 'No CoinGecko coin page for this mint yet — chart unavailable (long-tail tokens often lack one). Price above is from GeckoTerminal pool data.';
    }
  } catch (e) {
    drawChart([]);
    $('chartMsg').textContent = 'Chart failed to load: ' + e.message;
  }
}
function drawChart(pts) {
  const c = $('detailChart'), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  if (!pts.length) { ctx.fillStyle = '#8b949e'; ctx.font = '14px sans-serif'; ctx.fillText('No chart data', 20, 30); return; }
  const prices = pts.map(p => p.price), min = Math.min(...prices), max = Math.max(...prices);
  const pad = 12, W = c.width - pad * 2, H = c.height - pad * 2;
  ctx.strokeStyle = '#30363d'; ctx.beginPath(); ctx.moveTo(pad, pad); ctx.lineTo(pad, pad + H); ctx.lineTo(pad + W, pad + H); ctx.stroke();
  ctx.strokeStyle = '#2f81f7'; ctx.lineWidth = 2; ctx.beginPath();
  pts.forEach((p, i) => {
    const x = pad + (i / (pts.length - 1)) * W;
    const y = pad + H - ((p.price - min) / ((max - min) || 1)) * H;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.fillStyle = '#8b949e'; ctx.font = '12px sans-serif';
  ctx.fillText(fmtUsd(max), pad + 4, pad + 12);
  ctx.fillText(fmtUsd(min), pad + 4, pad + H - 4);
}
async function runOnChainCheck(mint) {
  const box = $('onchainBox');
  box.innerHTML = '<p class="muted">Querying Solana RPC for mint ' + mint + '…</p>';
  try {
    const r = await checkMintOnChain(mint);
    box.innerHTML = '';
    if (!r.exists) { box.appendChild(el('p', null, '❌ No account found at this address on Solana mainnet. Double-check the mint address.')); return; }
    const add = (label, ok, text) => {
      const d = el('div'); d.appendChild(el('span', 'badge ' + (ok ? 'badge-ok' : 'badge-bad'), label));
      d.appendChild(document.createTextNode(' ' + text)); box.appendChild(d);
    };
    if (r.parsed && r.parsed.ok) {
      add('Mint authority', !r.parsed.mintAuthorityActive, r.parsed.mintAuthorityActive ? 'ACTIVE — new tokens can still be minted (higher risk).' : 'REVOKED — supply cannot be inflated by the creator.');
      add('Freeze authority', !r.parsed.freezeAuthorityActive, r.parsed.freezeAuthorityActive ? 'ACTIVE — creator can freeze holder accounts (higher risk).' : 'REVOKED — holders cannot be frozen.');
      box.appendChild(el('p', 'muted small', 'Decimals: ' + r.parsed.decimals + ' · On-chain supply: ' + (r.supply ?? '—') + ' · Program: ' + (r.owner === SPL_TOKEN_PROGRAM ? 'SPL Token' : r.owner)));
    } else {
      box.appendChild(el('p', 'muted small', r.note || 'Authority status could not be parsed for this mint.'));
      box.appendChild(el('p', 'muted small', 'On-chain supply: ' + (r.supply ?? '—') + ' · Program: ' + r.owner));
    }
  } catch (e) {
    box.innerHTML = '<p>On-chain check failed: ' + e.message + '</p>';
  }
}

/* ---------------- watchlist + alerts ---------------- */
function renderWatchlist() {
  $('watchCount').textContent = state.watchlist.length;
  $('statAlerts').textContent = state.alerts.filter(a => a.armed).length;
  const wl = $('watchlistList'); wl.innerHTML = '';
  if (!state.watchlist.length) wl.appendChild(el('p', 'muted', 'Nothing watched yet — use ☆ in the Screener.'));
  state.watchlist.forEach(w => {
    const row = el('div', 'watch-row');
    row.appendChild(el('b', null, w.name));
    row.appendChild(el('span', 'muted small', w.mint.slice(0, 8) + '…' + w.mint.slice(-4)));
    row.appendChild(el('span', null, w.price != null ? fmtUsd(w.price) : ''));
    const rm = el('button', 'btn btn-ghost', 'Remove');
    rm.onclick = () => { state.watchlist = state.watchlist.filter(x => x.mint !== w.mint); saveLocal(); renderWatchlist(); renderScreener(); };
    row.appendChild(rm);
    wl.appendChild(row);
  });
  const al = $('alertsList'); al.innerHTML = '';
  if (!state.alerts.length) al.appendChild(el('p', 'muted', 'No alerts yet. Add one above, or star a token in the Screener.'));
  state.alerts.forEach(a => {
    const row = el('div', 'alert-row');
    row.appendChild(el('b', null, a.label || a.mint.slice(0, 8)));
    row.appendChild(el('span', null, 'price ' + a.dir + ' ' + fmtUsd(a.target)));
    row.appendChild(el('span', 'muted small', a.armed ? '● armed · last: ' + (a.last != null ? fmtUsd(a.last) : '—') : '○ triggered'));
    const rm = el('button', 'btn btn-ghost', 'Remove');
    rm.onclick = () => { state.alerts = state.alerts.filter(x => x !== a); saveLocal(); renderWatchlist(); };
    row.appendChild(rm);
    al.appendChild(row);
  });
}
async function checkAlerts() {
  for (const a of state.alerts.filter(x => x.armed)) {
    try {
      const price = await fetchTokenPrice(a.mint);
      if (price == null) continue;
      a.last = price;
      const hit = (a.dir === 'above' && price >= a.target) || (a.dir === 'below' && price <= a.target);
      if (hit) {
        a.armed = false;
        toast('🔔 Alert: ' + (a.label || a.mint.slice(0, 8)) + ' is now ' + fmtUsd(price) + ' (' + a.dir + ' ' + fmtUsd(a.target) + ')');
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('LongTail Scout alert', { body: (a.label || a.mint) + ' hit ' + fmtUsd(price) });
        }
      }
    } catch (e) { /* keep armed, retry next cycle */ }
  }
  saveLocal(); renderWatchlist();
}

/* ---------------- wallet peek ---------------- */
async function runWalletPeek() {
  const addr = $('walletAddr').value.trim();
  const msg = $('walletMsg'), out = $('walletResult');
  out.innerHTML = '';
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) { msg.textContent = 'That does not look like a Solana address (base58, 32–44 chars).'; return; }
  msg.textContent = 'Reading token accounts from Solana RPC…';
  try {
    const tokens = await fetchWalletTokens(addr);
    if (!tokens.length) { msg.textContent = 'No SPL token accounts with a balance found for this address.'; return; }
    msg.textContent = tokens.length + ' token accounts found — pricing each via GeckoTerminal (one call per token, may take a bit on the keyless tier)…';
    const rows = [];
    for (const t of tokens.slice(0, 20)) {
      let price = null, symbol = t.mint.slice(0, 6);
      try { const info = await fetchTokenInfo(t.mint); price = info.price; symbol = info.symbol || symbol; } catch (e) { /* leave unpriced */ }
      rows.push({ ...t, price, symbol, value: price != null ? price * t.amount : null });
    }
    const total = rows.reduce((s, r) => s + (r.value || 0), 0);
    const tbl = el('table', 'data');
    tbl.innerHTML = '<thead><tr><th>Token</th><th>Balance</th><th>Price</th><th>Value (USD)</th></tr></thead>';
    const tb = document.createElement('tbody');
    rows.sort((a, b) => (b.value || 0) - (a.value || 0)).forEach(r => {
      const tr = document.createElement('tr');
      tr.append(el('td', null, r.symbol), el('td', 'num', fmtNum(r.amount)), el('td', 'num', r.price != null ? fmtUsd(r.price) : '—'), el('td', 'num', r.value != null ? fmtUsd(r.value) : '—'));
      tb.appendChild(tr);
    });
    tbl.appendChild(tb); out.appendChild(tbl);
    const tot = el('p', null, 'Estimated total (priced tokens only): ' + fmtUsd(total));
    out.appendChild(tot);
    out.appendChild(el('p', 'muted small', 'Read-only: no wallet connection, no signing. Unpriced rows are tokens GeckoTerminal has no USD price for — not necessarily worthless.'));
    msg.textContent = '';
  } catch (e) {
    msg.textContent = 'Wallet peek failed: ' + e.message;
  }
}

/* ---------------- load & init ---------------- */
async function loadAll() {
  $('screenerLoading').classList.remove('hidden');
  $('screenerError').classList.add('hidden');
  try {
    const [pools, coins, sol] = await Promise.all([fetchTrendingPools(), fetchSolanaMarkets(), fetchSolPrice()]);
    state.pools = pools; state.coins = coins; state.solPrice = sol;
    state.lastFetch = new Date();
    setApiStatus(true, 'live');
    $('screenerLoading').classList.add('hidden');
    renderScreener();
  } catch (e) {
    $('screenerLoading').classList.add('hidden');
    const err = $('screenerError');
    err.textContent = 'Could not load live data: ' + e.message + ' (Keyless CoinGecko is rate-limited to ~5 calls/min on a shared IP — wait 60s and press Refresh.)';
    err.classList.remove('hidden');
    setApiStatus(false, 'error — see note');
  }
  try { state.newPools = await fetchNewPools(); $('newLoading').classList.add('hidden'); renderNewPools(); }
  catch (e) { $('newLoading').classList.add('hidden'); const n = $('newError'); n.textContent = 'New pools failed: ' + e.message; n.classList.remove('hidden'); }
}
function switchTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.tabpage').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + name));
}
function init() {
  loadLocal();
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
  $('refreshBtn').onclick = loadAll;
  $('applyFilters').onclick = renderScreener;
  $('settingsBtn').onclick = () => $('settingsPanel').classList.toggle('hidden');
  $('saveKeyBtn').onclick = () => {
    state.apiKey = $('apiKeyInput').value.trim() || null;
    saveLocal(); updateKeyState(); toast(state.apiKey ? 'API key saved (browser only).' : 'No key entered.');
  };
  $('clearKeyBtn').onclick = () => { state.apiKey = null; $('apiKeyInput').value = ''; saveLocal(); updateKeyState(); };
  $('detailClose').onclick = () => $('detail').classList.add('hidden');
  $('addAlertBtn').onclick = () => {
    const mint = $('alertMint').value.trim(), label = $('alertLabel').value.trim();
    const target = parseFloat($('alertPrice').value);
    if (!mint || !(target > 0)) { $('alertMsg').textContent = 'Enter a mint address and a target price above 0.'; return; }
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    state.alerts.push({ mint, label: label || mint.slice(0, 8), dir: $('alertDir').value, target, armed: true, last: null });
    saveLocal(); renderWatchlist();
    $('alertMsg').textContent = 'Alert armed. It is checked every 60 seconds while this page stays open.';
    $('alertMint').value = ''; $('alertLabel').value = ''; $('alertPrice').value = '';
  };
  $('walletBtn').onclick = runWalletPeek;
  $('szCalc').onclick = () => {
    const r = calcPosition(parseFloat($('szAccount').value), parseFloat($('szRisk').value), parseFloat($('szEntry').value), parseFloat($('szStop').value));
    $('szOut').innerHTML = r
      ? '<b>' + r.direction + '</b> — risking ' + fmtUsd(r.riskUsd) + ' (' + $('szRisk').value + '% of account).<br>Buy <b>' + fmtNum(r.qty) + ' tokens</b> for ' + fmtUsd(r.notional) + ' notional.<br><span class="muted small">Risk per token: ' + fmtUsd(r.perUnit) + '. If the stop hits, you lose ~' + fmtUsd(r.riskUsd) + ' before fees/slippage.</span>'
      : 'Check the inputs: account and risk must be &gt; 0, entry and stop must differ and be &gt; 0.';
  };
  updateKeyState();
  renderWatchlist();
  loadAll();
  setInterval(loadAll, 120000);      // auto-refresh every 2 min (queue keeps us under the keyless limit)
  setInterval(checkAlerts, 60000);   // alert check every 60 s
}
function updateKeyState() {
  $('keyState').textContent = state.apiKey ? 'Key saved in this browser (hidden). Higher CoinGecko limits active.' : 'No key saved — running keyless.';
  if (state.apiKey) $('apiKeyInput').value = '••••••••';
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { fmtUsd, fmtNum, fmtPct, fmtAge, fmtCreated, scoreRisk, riskBand, riskLabel, parseMintAccount, parseMintBytes, calcPosition,
    fetchTrendingPools, fetchNewPools, fetchSolanaMarkets, fetchSolPrice, fetchTokenPrice, fetchTokenInfo, checkMintOnChain, fetchWalletTokens };
}
