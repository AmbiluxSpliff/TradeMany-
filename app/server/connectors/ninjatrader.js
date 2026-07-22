// NinjaTrader connector
// NinjaTrader is desktop software with no official cloud REST API.
// Two supported paths:
//   1. PUSH: a NinjaScript addon running inside NinjaTrader POSTs account
//      snapshots to POST /api/ninjatrader/push (see README for the addon).
//   2. CSV: export Account Performance / Trades from NinjaTrader and upload
//      the CSV through the dashboard.
// Data received either way is held in memory here (swap for a DB later).

const state = {
  accounts: new Map(), // name -> normalized account
  lastUpdate: null,
};

export function isConfigured() {
  return state.accounts.size > 0;
}

export function pushSnapshot(payload) {
  // Expected payload: { accounts: [{ name, balance, realizedPnL, status }] }
  if (!payload || !Array.isArray(payload.accounts)) {
    throw new Error("Invalid payload: expected { accounts: [...] }");
  }
  for (const a of payload.accounts) {
    if (!a.name) continue;
    state.accounts.set(a.name, {
      platform: "ninjatrader",
      id: `nt-${a.name}`,
      name: a.name,
      balance: a.balance ?? null,
      realizedPnL: a.realizedPnL ?? null,
      status: a.status || "active",
      raw: a,
    });
  }
  state.lastUpdate = new Date().toISOString();
  return { stored: payload.accounts.length, lastUpdate: state.lastUpdate };
}

export function importCsv(csvText) {
  // Minimal parser for NinjaTrader "Account Performance" style exports.
  // Expects a header row; matches columns loosely by name.
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error("CSV appears empty");

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idx = (needle) => headers.findIndex((h) => h.includes(needle));
  const nameIdx = idx("account");
  const balIdx = idx("balance") !== -1 ? idx("balance") : idx("net");
  const pnlIdx = idx("pnl") !== -1 ? idx("pnl") : idx("profit");

  if (nameIdx === -1) throw new Error("Could not find an 'Account' column in CSV");

  let count = 0;
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    const name = (cols[nameIdx] || "").trim();
    if (!name) continue;
    const parseNum = (v) => {
      const n = parseFloat(String(v || "").replace(/[$,()]/g, ""));
      return Number.isFinite(n) ? n : null;
    };
    state.accounts.set(name, {
      platform: "ninjatrader",
      id: `nt-${name}`,
      name,
      balance: balIdx !== -1 ? parseNum(cols[balIdx]) : null,
      realizedPnL: pnlIdx !== -1 ? parseNum(cols[pnlIdx]) : null,
      status: "imported",
      raw: { line: lines[i] },
    });
    count++;
  }
  state.lastUpdate = new Date().toISOString();
  return { imported: count, lastUpdate: state.lastUpdate };
}

export async function getAccounts() {
  return Array.from(state.accounts.values());
}
