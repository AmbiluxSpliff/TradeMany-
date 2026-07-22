// Tradovate REST API connector
// Docs: https://api.tradovate.com
// Config comes from the UI (connections-store) or .env as fallback.
//
// AUTH — two modes:
//  1. OAuth (preferred): the user clicks "Connect with Tradovate", logs in on
//     trader.tradovate.com, and we exchange the returned code for a bearer
//     token at live.tradovateapi.com/auth/oauthtoken. TradeMany never sees the
//     password. Tokens (~80 min) are renewed via /v1/auth/renewaccesstoken.
//  2. Legacy password flow (accesstokenrequest) for users with a personal
//     API-Access cid/secret — includes Time Penalty (p-ticket/p-time) retry.

import * as store from "../connections-store.js";

const OAUTH_AUTHORIZE_URL = "https://trader.tradovate.com/oauth";
const OAUTH_TOKEN_URL = "https://live.tradovateapi.com/auth/oauthtoken";
const TOKEN_LIFETIME_MS = 80 * 60_000; // Tradovate tokens live ~80 minutes
const RENEW_MARGIN_MS = 10 * 60_000;   // renew when <10 min left

let cachedToken = null;
let tokenExpiry = 0;
const contractCache = new Map(); // contractId -> name

store.onChange(() => { cachedToken = null; tokenExpiry = 0; });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cfg() {
  const c = store.get("tradovate") || {};
  return {
    base: c.baseUrl || process.env.TRADOVATE_BASE_URL || "https://demo.tradovateapi.com",
    // OAuth
    clientId: c.clientId || process.env.TRADOVATE_CLIENT_ID,
    clientSecret: c.clientSecret || process.env.TRADOVATE_CLIENT_SECRET,
    redirectUri: c.redirectUri || process.env.TRADOVATE_REDIRECT_URI || "http://localhost:5273/api/oauth/tradovate/callback",
    accessToken: c.accessToken || null,
    tokenExpiresAt: c.tokenExpiresAt || 0,
    // Legacy password flow
    username: c.username || process.env.TRADOVATE_USERNAME,
    password: c.password || process.env.TRADOVATE_PASSWORD,
    appId: c.appId || process.env.TRADOVATE_APP_ID,
    appVersion: c.appVersion || process.env.TRADOVATE_APP_VERSION || "1.0",
    cid: c.cid || process.env.TRADOVATE_CID,
    sec: c.secret || process.env.TRADOVATE_SECRET,
  };
}

export function isConfigured() {
  const c = cfg();
  if (c.accessToken) return true;
  const placeholder = (v) => !v || String(v).startsWith("your_");
  return Boolean(c.base && !placeholder(c.username) && !placeholder(c.password));
}

// ---- OAuth flow ----

export function oauthStatus() {
  const c = cfg();
  return {
    hasClient: Boolean(c.clientId && c.clientSecret),
    connected: Boolean(c.accessToken),
    tokenExpiresAt: c.tokenExpiresAt || null,
    redirectUri: c.redirectUri,
    env: c.base,
  };
}

export function buildAuthUrl(state) {
  const c = cfg();
  if (!c.clientId || !c.clientSecret) {
    throw new Error("Save your Tradovate OAuth Client ID and Secret first (Connections → Tradovate)");
  }
  const u = new URL(OAUTH_AUTHORIZE_URL);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", c.clientId);
  u.searchParams.set("redirect_uri", c.redirectUri);
  u.searchParams.set("state", state);
  return u.toString();
}

// Exchange the single-use authorization code for an access token and persist it.
export async function exchangeCode(code) {
  const c = cfg();
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: c.redirectUri,
      client_id: c.clientId,
      client_secret: c.clientSecret,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Tradovate token exchange failed: ${data.error_description || data.error || `HTTP ${res.status}`}`);
  }
  const tokenExpiresAt = Date.now() + (Number(data.expires_in) ? Number(data.expires_in) * 1000 : TOKEN_LIFETIME_MS);
  const existing = store.get("tradovate") || {};
  store.set("tradovate", { ...existing, mode: "oauth", accessToken: data.access_token, tokenExpiresAt });
  return { tokenExpiresAt };
}

export function disconnectOAuth() {
  const existing = store.get("tradovate") || {};
  delete existing.accessToken;
  delete existing.tokenExpiresAt;
  store.set("tradovate", existing);
}

async function renewToken(c) {
  try {
    const res = await fetch(`${c.base}/v1/auth/renewaccesstoken`, {
      headers: { Authorization: `Bearer ${c.accessToken}` },
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data.accessToken) return false;
    const tokenExpiresAt = data.expirationTime ? new Date(data.expirationTime).getTime() : Date.now() + TOKEN_LIFETIME_MS;
    const existing = store.get("tradovate") || {};
    store.set("tradovate", { ...existing, accessToken: data.accessToken, tokenExpiresAt });
    cachedToken = data.accessToken; // set AFTER store.set (onChange clears the cache)
    tokenExpiry = tokenExpiresAt - 5 * 60_000;
    return true;
  } catch {
    return false;
  }
}

// ---- Legacy password flow with Time Penalty handling ----
// Tradovate may answer with { p-ticket, p-time, p-captcha } instead of a token:
// wait p-time seconds, retry WITH the p-ticket. If p-captcha is set, a program
// cannot proceed — the user must use the OAuth browser login.
async function passwordToken(c, pTicket = null, attempt = 0) {
  const body = {
    name: c.username,
    password: c.password,
    appId: c.appId,
    appVersion: c.appVersion,
    cid: Number(c.cid),
    sec: c.sec,
  };
  if (pTicket) body["p-ticket"] = pTicket;

  const res = await fetch(`${c.base}/v1/auth/accesstokenrequest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Tradovate auth failed: ${res.status}`);
  const data = await res.json();

  if (data["p-ticket"]) {
    if (data["p-captcha"]) {
      throw new Error("Tradovate requires a captcha for this login — use Connect with Tradovate (OAuth) instead");
    }
    if (attempt >= 2) {
      throw new Error(`Tradovate time penalty persists (waited ${data["p-time"]}s twice) — try again later`);
    }
    await sleep(Math.min(Number(data["p-time"]) || 5, 60) * 1000);
    return passwordToken(c, data["p-ticket"], attempt + 1);
  }

  if (!data.accessToken) {
    throw new Error(`Tradovate auth rejected: ${data.errorText || "unknown"}`);
  }
  cachedToken = data.accessToken;
  const expiresAt = data.expirationTime ? new Date(data.expirationTime).getTime() : Date.now() + TOKEN_LIFETIME_MS;
  tokenExpiry = expiresAt - 5 * 60_000;
  return cachedToken;
}

async function getToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;
  const c = cfg();

  if (c.accessToken) {
    // OAuth token on file: use it while fresh, renew when close to expiry
    if (Date.now() < (c.tokenExpiresAt || 0) - RENEW_MARGIN_MS) {
      cachedToken = c.accessToken;
      tokenExpiry = c.tokenExpiresAt - 5 * 60_000;
      return cachedToken;
    }
    if (await renewToken(c)) return cachedToken;
    throw new Error("Tradovate session expired — reconnect via Connections → Tradovate");
  }

  return passwordToken(c);
}

async function authedGet(path) {
  const token = await getToken();
  const res = await fetch(`${cfg().base}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Tradovate GET ${path} failed: ${res.status}`);
  return res.json();
}

export async function getAccounts() {
  const [accounts, balances] = await Promise.all([
    authedGet("/v1/account/list"),
    authedGet("/v1/cashBalance/list"),
  ]);

  const balanceByAccount = new Map();
  for (const b of balances) balanceByAccount.set(b.accountId, b);

  return accounts.map((a) => {
    const bal = balanceByAccount.get(a.id) || {};
    return {
      platform: "tradovate",
      id: `tv-${a.id}`,
      rawId: a.id,
      name: a.name,
      balance: bal.amount ?? null,
      realizedPnL: bal.realizedPnL ?? null,
      status: a.active ? "active" : "inactive",
      raw: { account: a, cashBalance: bal },
    };
  });
}

async function contractName(id) {
  if (contractCache.has(id)) return contractCache.get(id);
  try {
    const c = await authedGet(`/v1/contract/item?id=${id}`);
    contractCache.set(id, c.name || String(id));
  } catch {
    contractCache.set(id, String(id));
  }
  return contractCache.get(id);
}

export async function getPositions() {
  const [positions, accounts] = await Promise.all([
    authedGet("/v1/position/list"),
    authedGet("/v1/account/list"),
  ]);
  const acctName = new Map(accounts.map((a) => [a.id, a.name]));

  const open = positions.filter((p) => p.netPos !== 0);
  return Promise.all(
    open.map(async (p) => ({
      platform: "tradovate",
      account: acctName.get(p.accountId) || String(p.accountId),
      symbol: await contractName(p.contractId),
      side: p.netPos > 0 ? "long" : "short",
      qty: Math.abs(p.netPos),
      avgPrice: p.netPrice ?? null,
    }))
  );
}

// ---- Order execution (used by the copier) ----

async function authedPost(path, body) {
  const token = await getToken();
  const res = await fetch(`${cfg().base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Tradovate POST ${path} failed: ${res.status} ${await res.text().then(t => t.slice(0, 120))}`);
  return res.json();
}

// Signed net positions per account: [{accountId, symbol, contractId, net}]
export async function getSignedPositions() {
  const positions = await authedGet("/v1/position/list");
  const open = positions.filter((p) => p.netPos !== 0);
  return Promise.all(
    open.map(async (p) => ({
      accountId: p.accountId,
      contractId: p.contractId,
      symbol: await contractName(p.contractId),
      net: p.netPos,
    }))
  );
}

export async function placeMarketOrder({ accountId, symbol, action, qty }) {
  // action: "Buy" | "Sell"
  return authedPost("/v1/order/placeorder", {
    accountId,
    action,
    symbol,
    orderQty: qty,
    orderType: "Market",
    isAutomated: true,
  });
}

export async function closePosition(accountId, contractId) {
  return authedPost("/v1/order/liquidateposition", { accountId, contractId, admin: false });
}

export async function flattenAccount(accountId) {
  const positions = await getSignedPositions();
  const mine = positions.filter((p) => p.accountId === accountId);
  const results = [];
  for (const p of mine) {
    results.push(await closePosition(accountId, p.contractId));
  }
  return { closed: mine.length, results };
}
