// Connection credentials added via the UI - persisted to server/data/connections.json
// Falls back to .env values when a platform isn't configured here.
// This file is gitignored; credentials never leave your machine.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "data");
const FILE = join(DATA_DIR, "connections.json");

const PLATFORMS = ["projectx", "tradovate", "ninjatrader", "rithmic"];

function load() {
  try {
    if (!existsSync(FILE)) return {};
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

let conns = load();
const listeners = [];

function save() {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify(conns, null, 2));
  listeners.forEach((fn) => fn());
}

export function onChange(fn) {
  listeners.push(fn);
}

export function get(platform) {
  return conns[platform] || null;
}

export function set(platform, config) {
  if (!PLATFORMS.includes(platform)) throw new Error(`Unknown platform: ${platform}`);
  conns[platform] = { ...config, addedAt: new Date().toISOString() };
  save();
}

export function remove(platform) {
  delete conns[platform];
  save();
}

// Safe summary for the frontend - no secrets
export function summary() {
  const out = {};
  for (const p of PLATFORMS) {
    const c = conns[p];
    out[p] = c
      ? {
          source: "ui",
          username: c.username || null,
          baseUrl: c.baseUrl || null,
          hasClient: Boolean(c.clientId && c.clientSecret),
          oauth: Boolean(c.accessToken),
          tokenExpiresAt: c.tokenExpiresAt || null,
        }
      : null;
  }
  return out;
}
