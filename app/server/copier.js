// TradeMany copier engine
// Position-sync model: every tick, each follower's position is driven toward
// (leader position × multiplier). Self-healing: missed fills correct next tick.
//
// SAFETY MODEL:
// - The copier ALWAYS starts OFF, even if it was on before a restart.
// - Nothing places an order unless armed=true AND the group is enabled.
// - Locked accounts (risk breach or manual) are never traded except to flatten.
// - v1 copies between accounts on the SAME platform as the group's leader.
//
// Trading groups: each group is { id, name, enabled, leader, followers[] } and
// syncs independently. Old single leader/followers configs migrate to one group.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import * as tradovate from "./connectors/tradovate.js";
import * as projectx from "./connectors/projectx.js";

const PLATFORMS = { tradovate, projectx };
const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "data");
const FILE = join(DATA_DIR, "copier.json");
const TICK_MS = 2000;

function loadConfig() {
  try {
    if (!existsSync(FILE)) return {};
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

const saved = loadConfig();

function migrateGroups(cfg) {
  if (Array.isArray(cfg.groups)) return cfg.groups;
  if (cfg.leader || (cfg.followers || []).length) {
    return [{
      id: randomUUID(),
      name: "Group 1",
      enabled: false,
      leader: cfg.leader || null,
      followers: cfg.followers || [],
    }];
  }
  return [];
}

// Broker API budgets shown on the rate meters (requests per window)
const LIMITS = {
  tradovate: { minute: 60, hour: 1500, day: 5000 },
  projectx: { minute: 200, hour: 6000, day: 20000 },
};

const mkUsage = () => ({ minute: { n: 0, at: 0 }, hour: { n: 0, at: 0 }, day: { n: 0, at: 0 } });
const USAGE_WINDOWS = { minute: 60_000, hour: 3_600_000, day: 86_400_000 };

const state = {
  armed: false, // NEVER persisted as true - always starts off
  groups: migrateGroups(saved),           // [{ id, name, enabled, leader, followers }]
  risk: saved.risk || {},                 // { "platform:accountId": { maxLoss, profitTarget } }
  locked: saved.locked || {},             // { key: { reason, at } }
  baselines: {},                          // { key: session start balance }
  pnl: { accounts: [], total: 0, at: null },
  usage: { tradovate: mkUsage(), projectx: mkUsage() }, // broker API calls per window
  exec: {},                               // { "platform:accountId": orders placed this session }
  activity: [],                           // ring buffer of recent actions
  lastError: null,
  ticking: false,
};

function bumpUsage(platform) {
  const u = state.usage[platform];
  if (!u) return;
  const now = Date.now();
  for (const [k, win] of Object.entries(USAGE_WINDOWS)) {
    if (now - u[k].at > win) { u[k].n = 0; u[k].at = now; }
    u[k].n++;
  }
}

function persist() {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(
    FILE,
    JSON.stringify({ groups: state.groups, risk: state.risk, locked: state.locked }, null, 2)
  );
}

function log(msg) {
  state.activity.unshift({ at: new Date().toISOString(), msg });
  if (state.activity.length > 60) state.activity.pop();
}

const key = (platform, accountId) => `${platform}:${accountId}`;

// ---- Public API ----

export function getState() {
  return {
    armed: state.armed,
    groups: state.groups,
    risk: state.risk,
    locked: state.locked,
    activity: state.activity.slice(0, 30),
    lastError: state.lastError,
    pnl: state.pnl,
    usage: state.usage,
    limits: LIMITS,
    exec: state.exec,
  };
}

function cleanFollowers(followers) {
  return (followers || []).map((f) => ({
    platform: f.platform,
    accountId: f.accountId,
    name: f.name,
    enabled: Boolean(f.enabled),
    // fractional multipliers allowed (0.5 = half size); order qty rounds per tick
    multiplier: Math.max(0.1, Math.round((Number(f.multiplier) || 1) * 10) / 10),
  }));
}

export function addGroup({ name, leader, followers }) {
  const group = {
    id: randomUUID(),
    name: String(name || `Group ${state.groups.length + 1}`).slice(0, 40),
    enabled: false, // new groups never start live
    leader: leader || null,
    followers: cleanFollowers(followers),
  };
  state.groups.push(group);
  log(`Group created: ${group.name}`);
  persist();
  return group;
}

export function updateGroup(id, patch = {}) {
  const g = state.groups.find((x) => x.id === id);
  if (!g) throw new Error("Group not found");
  if (patch.name !== undefined) g.name = String(patch.name).slice(0, 40);
  if (patch.leader !== undefined) g.leader = patch.leader || null;
  if (patch.followers !== undefined) g.followers = cleanFollowers(patch.followers);
  if (patch.enabled !== undefined) {
    const on = Boolean(patch.enabled);
    if (on && !g.leader) throw new Error("Set a leader account before enabling the group");
    if (g.enabled !== on) log(`Group ${g.name} ${on ? "ENABLED" : "disabled"}`);
    g.enabled = on;
  }
  persist();
  return g;
}

export function deleteGroup(id) {
  const i = state.groups.findIndex((x) => x.id === id);
  if (i === -1) throw new Error("Group not found");
  const [g] = state.groups.splice(i, 1);
  log(`Group deleted: ${g.name}`);
  persist();
  return { deleted: g.id };
}

export async function flattenGroup(id) {
  const g = state.groups.find((x) => x.id === id);
  if (!g) throw new Error("Group not found");
  log(`Flatten group requested: ${g.name}`);
  const targets = [];
  if (g.leader) targets.push(g.leader);
  targets.push(...g.followers);
  const results = [];
  for (const t of targets) {
    try {
      results.push({ account: t.name, result: await PLATFORMS[t.platform].flattenAccount(t.accountId) });
    } catch (err) {
      results.push({ account: t.name, error: err.message });
    }
  }
  return results;
}

export function setArmed(armed) {
  state.armed = Boolean(armed);
  log(state.armed ? "⚡ COPIER ARMED - live orders enabled" : "Copier disarmed");
}

export function setRisk(k, { maxLoss, profitTarget }) {
  state.risk[k] = { maxLoss: Number(maxLoss) || 0, profitTarget: Number(profitTarget) || 0 };
  persist();
}

export function unlock(k) {
  delete state.locked[k];
  log(`Unlocked ${k}`);
  persist();
}

async function lockAndFlatten(platform, accountId, reason) {
  const k = key(platform, accountId);
  state.locked[k] = { reason, at: new Date().toISOString() };
  persist();
  log(`🔒 LOCKED ${k}: ${reason} - flattening`);
  try {
    await PLATFORMS[platform].flattenAccount(accountId);
  } catch (err) {
    log(`Flatten failed for ${k}: ${err.message}`);
  }
}

export async function flatten(platform, accountId) {
  if (platform && accountId) {
    log(`Flatten requested: ${key(platform, accountId)}`);
    return PLATFORMS[platform].flattenAccount(accountId);
  }
  // Flatten everything on every configured platform
  log("⚠ FLATTEN ALL requested");
  const results = {};
  for (const [name, conn] of Object.entries(PLATFORMS)) {
    if (!conn.isConfigured()) continue;
    try {
      const positions = await conn.getSignedPositions();
      const accountIds = [...new Set(positions.map((p) => p.accountId))];
      results[name] = [];
      for (const id of accountIds) {
        results[name].push(await conn.flattenAccount(id));
      }
    } catch (err) {
      results[name] = { error: err.message };
    }
  }
  return results;
}

// ---- Tick loop ----

async function syncFollowers(group) {
  const { platform, accountId } = group.leader;
  const conn = PLATFORMS[platform];
  if (!conn?.isConfigured()) return;

  bumpUsage(platform);
  const allPositions = await conn.getSignedPositions();
  const leaderPos = allPositions.filter((p) => p.accountId === accountId);

  const followers = group.followers.filter(
    (f) => f.enabled && f.platform === platform && !state.locked[key(f.platform, f.accountId)] && String(f.accountId) !== String(accountId)
  );

  for (const f of followers) {
    const followerPos = allPositions.filter((p) => p.accountId === f.accountId);
    // Union of contracts held by leader or follower
    const contracts = new Map();
    for (const p of leaderPos) contracts.set(p.contractId, { ...contracts.get(p.contractId), leader: p });
    for (const p of followerPos) contracts.set(p.contractId, { ...contracts.get(p.contractId), follower: p });

    for (const [contractId, { leader, follower }] of contracts) {
      const desired = Math.round((leader?.net || 0) * f.multiplier);
      const current = follower?.net || 0;
      const delta = desired - current;
      if (delta === 0) continue;

      const action = delta > 0 ? "Buy" : "Sell";
      const qty = Math.abs(delta);
      const symbol = leader?.symbol || follower?.symbol || contractId;
      try {
        bumpUsage(platform);
        await conn.placeMarketOrder({ accountId: f.accountId, contractId, symbol, action, qty });
        const fk = key(f.platform, f.accountId);
        state.exec[fk] = (state.exec[fk] || 0) + 1;
        log(`Copied to ${f.name}: ${action} ${qty} ${symbol} (sync ${current} → ${desired})`);
      } catch (err) {
        log(`⚠ Order failed for ${f.name}: ${err.message}`);
      }
    }
  }
}

async function updatePnlAndRisk() {
  const accounts = [];
  for (const [name, conn] of Object.entries(PLATFORMS)) {
    if (!conn.isConfigured()) continue;
    try {
      bumpUsage(name);
      const accts = await conn.getAccounts();
      for (const a of accts) {
        if (typeof a.balance !== "number") continue;
        const k = key(name, a.rawId);
        if (state.baselines[k] === undefined) state.baselines[k] = a.balance;
        const pnl = Math.round((a.balance - state.baselines[k]) * 100) / 100;
        accounts.push({
          key: k,
          platform: name,
          accountId: a.rawId,
          name: a.name,
          balance: a.balance,
          pnl,
          status: a.status,
          locked: state.locked[k] || null,
          risk: state.risk[k] || null,
        });

        // Risk enforcement (only meaningful while armed - but enforce always for safety)
        const r = state.risk[k];
        if (r && !state.locked[k]) {
          if (r.maxLoss > 0 && pnl <= -r.maxLoss) await lockAndFlatten(name, a.rawId, `Max loss hit (${pnl})`);
          else if (r.profitTarget > 0 && pnl >= r.profitTarget) await lockAndFlatten(name, a.rawId, `Profit target hit (+${pnl})`);
        }
      }
    } catch (err) {
      state.lastError = `${name}: ${err.message}`;
    }
  }
  state.pnl = {
    accounts,
    total: Math.round(accounts.reduce((s, a) => s + a.pnl, 0) * 100) / 100,
    at: new Date().toISOString(),
  };
}

async function tick() {
  if (state.ticking) return; // don't overlap slow ticks
  state.ticking = true;
  try {
    await updatePnlAndRisk();
    if (state.armed) {
      for (const g of state.groups) {
        if (!g.enabled || !g.leader) continue;
        // If a group's leader got locked, that group goes offline (others keep running)
        if (state.locked[key(g.leader.platform, g.leader.accountId)]) {
          g.enabled = false;
          log(`Leader locked - group ${g.name} disabled`);
          persist();
          continue;
        }
        await syncFollowers(g);
      }
    }
    state.lastError = null;
  } catch (err) {
    state.lastError = err.message;
  } finally {
    state.ticking = false;
  }
}

setInterval(tick, TICK_MS);
log("Copier engine loaded (disarmed)");
