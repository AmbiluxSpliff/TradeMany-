// Trade journal store - persists to server/data/trades.json
// Simple JSON file storage; swap for SQLite later if the journal grows large.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "data");
const FILE = join(DATA_DIR, "trades.json");

function load() {
  try {
    if (!existsSync(FILE)) return [];
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return [];
  }
}

function save(trades) {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify(trades, null, 2));
}

let trades = load();

export function getTrades() {
  return trades;
}

// Insert broker-synced trades, skipping ones we already have (dedupe on brokerId).
// Returns how many were new.
export function upsertAuto(list) {
  const have = new Set(trades.map((t) => t.brokerId).filter(Boolean));
  let added = 0;
  for (const t of list) {
    if (!t.brokerId || have.has(t.brokerId)) continue;
    have.add(t.brokerId);
    trades.push({ id: randomUUID(), auto: true, createdAt: new Date().toISOString(), ...t });
    added++;
  }
  if (added) save(trades);
  return added;
}

export function addTrade(input) {
  const { date, symbol, side, pnl } = input || {};
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("date must be YYYY-MM-DD");
  if (!symbol) throw new Error("symbol is required");
  if (side !== "long" && side !== "short") throw new Error("side must be 'long' or 'short'");
  const pnlNum = Number(pnl);
  if (!Number.isFinite(pnlNum)) throw new Error("pnl must be a number");

  const trade = {
    id: randomUUID(),
    date,
    symbol: String(symbol).toUpperCase().slice(0, 20),
    side,
    qty: Number(input.qty) || null,
    entry: Number(input.entry) || null,
    exit: Number(input.exit) || null,
    pnl: pnlNum,
    notes: String(input.notes || "").slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  trades.push(trade);
  save(trades);
  return trade;
}

export function deleteTrade(id) {
  const before = trades.length;
  trades = trades.filter((t) => t.id !== id);
  if (trades.length === before) throw new Error("Trade not found");
  save(trades);
  return { deleted: id };
}
