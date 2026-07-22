// ProjectX Gateway API connector
// Docs: https://gateway.docs.projectx.com
// Config comes from the UI (connections-store) or .env as fallback.

import * as store from "../connections-store.js";

let cachedToken = null;
let tokenExpiry = 0;

store.onChange(() => { cachedToken = null; tokenExpiry = 0; });

function cfg() {
  const c = store.get("projectx") || {};
  return {
    base: c.baseUrl || process.env.PROJECTX_BASE_URL,
    username: c.username || process.env.PROJECTX_USERNAME,
    apiKey: c.apiKey || process.env.PROJECTX_API_KEY,
  };
}

export function isConfigured() {
  const c = cfg();
  return Boolean(c.base && c.username && c.apiKey);
}

async function getToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;
  const c = cfg();

  const res = await fetch(`${c.base}/api/Auth/loginKey`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userName: c.username, apiKey: c.apiKey }),
  });

  if (!res.ok) throw new Error(`ProjectX auth failed: ${res.status}`);
  const data = await res.json();
  if (!data.success || !data.token) {
    throw new Error(`ProjectX auth rejected: ${data.errorMessage || "unknown"}`);
  }

  cachedToken = data.token;
  tokenExpiry = Date.now() + 1000 * 60 * 60 * 12;
  return cachedToken;
}

async function post(path, body) {
  const token = await getToken();
  const res = await fetch(`${cfg().base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ProjectX ${path} failed: ${res.status}`);
  return res.json();
}

export async function getAccounts() {
  const data = await post("/api/Account/search", { onlyActiveAccounts: false });
  return (data.accounts || []).map((a) => ({
    platform: "projectx",
    id: `px-${a.id}`,
    rawId: a.id,
    name: a.name,
    balance: a.balance,
    canTrade: a.canTrade,
    status: a.canTrade ? "active" : "locked",
    raw: a,
  }));
}

// contractId looks like "CON.F.US.ENQ.Z25" -> "ENQ Z25"
function readableContract(contractId) {
  const parts = String(contractId || "").split(".");
  return parts.length >= 5 ? `${parts[3]} ${parts[4]}` : contractId;
}

export async function getPositions() {
  const accounts = await getAccounts();
  const active = accounts.filter((a) => a.canTrade);
  const all = [];

  await Promise.all(
    active.map(async (acct) => {
      try {
        const data = await post("/api/Position/searchOpen", { accountId: acct.rawId });
        for (const p of data.positions || []) {
          all.push({
            platform: "projectx",
            account: acct.name,
            symbol: readableContract(p.contractId),
            side: p.type === 1 ? "long" : "short",
            qty: p.size,
            avgPrice: p.averagePrice,
          });
        }
      } catch {
        /* account without position access - skip */
      }
    })
  );

  return all;
}

// ---- Order execution (used by the copier) ----

// Signed net positions per account: [{accountId, symbol, contractId, net}]
export async function getSignedPositions() {
  const accounts = await getAccounts();
  const active = accounts.filter((a) => a.canTrade);
  const all = [];
  await Promise.all(
    active.map(async (acct) => {
      try {
        const data = await post("/api/Position/searchOpen", { accountId: acct.rawId });
        for (const p of data.positions || []) {
          all.push({
            accountId: acct.rawId,
            contractId: p.contractId,
            symbol: readableContract(p.contractId),
            net: p.type === 1 ? p.size : -p.size, // 1 = long, 2 = short
          });
        }
      } catch { /* skip */ }
    })
  );
  return all;
}

export async function placeMarketOrder({ accountId, contractId, action, qty }) {
  // ProjectX: type 2 = Market, side 0 = Buy(Bid), 1 = Sell(Ask)
  return post("/api/Order/place", {
    accountId,
    contractId,
    type: 2,
    side: action === "Buy" ? 0 : 1,
    size: qty,
  });
}

export async function closePosition(accountId, contractId) {
  return post("/api/Position/closeContract", { accountId, contractId });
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

// ---- Executed trades (used by the auto-journal) ----
// Gateway: POST /api/Trade/search returns half-turn fills; records with a
// profitAndLoss value are position-closing fills carrying realized PnL.
export async function searchTrades(accountId, startTimestamp) {
  const data = await post("/api/Trade/search", { accountId, startTimestamp });
  return (data.trades || [])
    .filter((t) => !t.voided)
    .map((t) => ({
      brokerId: `px-${t.id}`,
      platform: "projectx",
      accountId,
      at: t.creationTimestamp,
      symbol: readableContract(t.contractId),
      // side 0=Buy 1=Sell is the CLOSING fill; the position it closed is the opposite
      side: t.side === 1 ? "long" : "short",
      qty: t.size,
      price: t.price,
      pnl: t.profitAndLoss, // null on opening half-turns
      fees: t.fees ?? 0,
    }));
}

// ---- Historical / recent bars (used by paper trading) ----
// ProjectX Gateway: POST /api/History/retrieveBars
// unit: 1=Second, 2=Minute, 3=Hour, 4=Day; unitNumber = size of unit
export async function retrieveBars({ contractId, minutes = 5, lookbackBars = 60, live = false }) {
  const end = new Date();
  const start = new Date(end.getTime() - lookbackBars * minutes * 60000);
  const data = await post("/api/History/retrieveBars", {
    contractId,
    live,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    unit: 2,
    unitNumber: minutes,
    limit: lookbackBars,
    includePartialBar: false, // CLOSED bars only - matches the runtime's no-repaint rule
  });
  return (data.bars || []).map((b) => ({
    time: b.t, open: b.o, high: b.h, low: b.l, close: b.c,
  })).reverse(); // API returns newest first
}
