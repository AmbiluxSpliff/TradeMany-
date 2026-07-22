// TradeMany auth - users persisted to server/data/users.json
// Passwords hashed with Node's built-in scrypt (no extra dependencies).
// Sessions are in-memory tokens; restarting the server logs everyone out.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from "crypto";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "data");
const FILE = join(DATA_DIR, "users.json");

function load() {
  try {
    if (!existsSync(FILE)) return [];
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return [];
  }
}

function save(users) {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify(users, null, 2));
}

let users = load();
const sessions = new Map(); // token -> { userId, expires }

const SESSION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const candidate = scryptSync(password, salt, 64);
  return timingSafeEqual(candidate, Buffer.from(hash, "hex"));
}

export function register(email, password) {
  email = String(email || "").trim().toLowerCase();
  if (!email || email.length < 3) throw new Error("Enter an email or username");
  if (!password || password.length < 6) throw new Error("Password must be at least 6 characters");
  if (users.find((u) => u.email === email)) throw new Error("Account already exists — sign in instead");

  const user = { id: randomUUID(), email, passwordHash: hashPassword(password), createdAt: new Date().toISOString() };
  users.push(user);
  save(users);
  return createSession(user);
}

export function login(email, password) {
  email = String(email || "").trim().toLowerCase();
  const user = users.find((u) => u.email === email);
  if (!user || !verifyPassword(String(password || ""), user.passwordHash)) {
    throw new Error("Invalid email or password");
  }
  return createSession(user);
}

function createSession(user) {
  const token = randomBytes(32).toString("hex");
  sessions.set(token, { userId: user.id, expires: Date.now() + SESSION_MS });
  return { token, user: { id: user.id, email: user.email } };
}

export function logout(token) {
  sessions.delete(token);
}

export function getUser(token) {
  const s = sessions.get(token);
  if (!s || Date.now() > s.expires) {
    if (s) sessions.delete(token);
    return null;
  }
  const user = users.find((u) => u.id === s.userId);
  return user ? { id: user.id, email: user.email } : null;
}

export function hasUsers() {
  return users.length > 0;
}
