// Auto-journal sync: pulls executed trades from connected broker accounts and
// files them into the journal automatically. Nobody logs trades by hand — the
// account connection IS the journal feed.
//
// v1 sources: ProjectX (Trade/search carries realized PnL per closing fill).
// Tradovate has no simple REST fill-history in our connector yet — its trades
// appear once that endpoint lands.

import * as projectx from "./connectors/projectx.js";
import * as journal from "./journal-store.js";

const SYNC_MS = 60_000;
const LOOKBACK_DAYS = 30;

const state = {
  lastSync: null,
  lastError: null,
  totalImported: 0,
  syncing: false,
  sources: { projectx: "idle", tradovate: "unsupported (no fill-history API yet)" },
};

// Trading-day key in New York time, so the calendar matches the session
const nyDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric", month: "2-digit", day: "2-digit",
});

export async function sync() {
  if (state.syncing) return state;
  state.syncing = true;
  try {
    if (!projectx.isConfigured()) {
      state.sources.projectx = "not connected";
      return state;
    }
    const start = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();
    const accounts = await projectx.getAccounts();
    let added = 0;
    for (const a of accounts) {
      try {
        const fills = await projectx.searchTrades(a.rawId, start);
        const closed = fills
          .filter((t) => typeof t.pnl === "number") // closing half-turns only
          .map((t) => ({
            ...t,
            account: a.name,
            date: nyDay.format(new Date(t.at)),
            pnl: Math.round((t.pnl - (t.fees || 0)) * 100) / 100, // net of fees
          }));
        added += journal.upsertAuto(closed);
      } catch (err) {
        state.sources.projectx = `error: ${err.message}`;
      }
    }
    state.totalImported += added;
    state.sources.projectx = `ok (${accounts.length} account${accounts.length === 1 ? "" : "s"})`;
    state.lastSync = new Date().toISOString();
    state.lastError = null;
  } catch (err) {
    state.lastError = err.message;
    state.sources.projectx = `error: ${err.message}`;
  } finally {
    state.syncing = false;
  }
  return state;
}

export function status() {
  const { syncing, ...rest } = state;
  return rest;
}

setInterval(sync, SYNC_MS);
sync();
