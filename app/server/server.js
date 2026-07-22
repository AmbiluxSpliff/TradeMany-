import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import * as projectx from "./connectors/projectx.js";
import * as tradovate from "./connectors/tradovate.js";
import * as ninjatrader from "./connectors/ninjatrader.js";
import * as journal from "./journal-store.js";
import * as journalSync from "./journal-sync.js";
import * as auth from "./auth-store.js";
import * as connStore from "./connections-store.js";
import * as copier from "./copier.js";

// ---- Auth helpers ----
const COOKIE = "tm_session";

function getToken(req) {
  const c = req.headers.cookie || "";
  const m = c.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

function setSessionCookie(res, token) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax`
  );
}

function requireAuth(req, res, next) {
  const user = auth.getUser(getToken(req));
  if (!user) return res.status(401).json({ error: "Not signed in" });
  req.user = user;
  next();
}

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));
app.use(express.json());

const connectors = { projectx, tradovate, ninjatrader };

// ---- Auth ----
app.post("/api/auth/register", (req, res) => {
  try {
    const { token, user } = auth.register(req.body.email, req.body.password);
    setSessionCookie(res, token);
    res.status(201).json({ user });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/auth/login", (req, res) => {
  try {
    const { token, user } = auth.login(req.body.email, req.body.password);
    setSessionCookie(res, token);
    res.json({ user });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

app.post("/api/auth/logout", (req, res) => {
  auth.logout(getToken(req));
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  const user = auth.getUser(getToken(req));
  res.json({ user, hasUsers: auth.hasUsers() });
});

// ---- Health & config status (never leaks secrets) ----
app.get("/api/status", requireAuth, (req, res) => {
  res.json({
    projectx: projectx.isConfigured(),
    tradovate: tradovate.isConfigured(),
    ninjatrader: ninjatrader.isConfigured(),
  });
});

// ---- Unified accounts endpoint ----
app.get("/api/accounts", requireAuth, async (req, res) => {
  const results = [];
  const errors = {};

  await Promise.all(
    Object.entries(connectors).map(async ([name, conn]) => {
      if (!conn.isConfigured()) return;
      try {
        const accounts = await conn.getAccounts();
        results.push(...accounts);
      } catch (err) {
        errors[name] = err.message;
      }
    })
  );

  res.json({ accounts: results, errors, fetchedAt: new Date().toISOString() });
});

// ---- NinjaTrader ingestion ----
app.post("/api/ninjatrader/push", requireAuth, (req, res) => {
  try {
    res.json(ninjatrader.pushSnapshot(req.body));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/ninjatrader/csv", requireAuth, upload.single("file"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    res.json(ninjatrader.importCsv(req.file.buffer.toString("utf8")));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---- Trade journal ----

// Journal is auto-synced from connected broker accounts (see journal-sync.js).
// No manual trade entry — the account connection is the feed.
app.get("/api/journal/trades", requireAuth, (req, res) => {
  res.json({ trades: journal.getTrades(), sync: journalSync.status() });
});

app.post("/api/journal/sync", requireAuth, async (req, res) => {
  await journalSync.sync();
  res.json({ trades: journal.getTrades(), sync: journalSync.status() });
});

// ---- Tradovate OAuth ----
// /start sends the browser to Tradovate's login page; the user authorizes
// there and Tradovate redirects back to /callback with a single-use code,
// which we exchange server-side for an access token. The password never
// touches TradeMany.
const oauthStates = new Map(); // state -> issuedAt (CSRF protection)

app.get("/api/oauth/tradovate/start", requireAuth, (req, res) => {
  try {
    const state = crypto.randomUUID();
    oauthStates.set(state, Date.now());
    // prune stale states (>10 min)
    for (const [s, at] of oauthStates) if (Date.now() - at > 600_000) oauthStates.delete(s);
    res.redirect(tradovate.buildAuthUrl(state));
  } catch (err) {
    res.redirect(`/?tradovate=error&msg=${encodeURIComponent(err.message)}`);
  }
});

app.get("/api/oauth/tradovate/callback", requireAuth, async (req, res) => {
  const { code, state, error } = req.query;
  try {
    if (error) throw new Error(String(error));
    if (!state || !oauthStates.has(String(state))) throw new Error("OAuth state mismatch — start the connection from TradeMany again");
    oauthStates.delete(String(state));
    if (!code) throw new Error("Tradovate returned no authorization code");
    await tradovate.exchangeCode(String(code));
    res.redirect("/?tradovate=connected");
  } catch (err) {
    res.redirect(`/?tradovate=error&msg=${encodeURIComponent(err.message)}`);
  }
});

app.post("/api/oauth/tradovate/disconnect", requireAuth, (req, res) => {
  tradovate.disconnectOAuth();
  res.json({ ok: true });
});

app.get("/api/oauth/tradovate/status", requireAuth, (req, res) => {
  res.json(tradovate.oauthStatus());
});

// ---- Connections management ----

app.get("/api/connections", requireAuth, (req, res) => {
  res.json({ connections: connStore.summary() });
});

app.post("/api/connections", requireAuth, (req, res) => {
  try {
    const { platform, ...config } = req.body || {};
    connStore.set(platform, config);
    res.status(201).json({ connections: connStore.summary() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/connections/:platform", requireAuth, (req, res) => {
  connStore.remove(req.params.platform);
  res.json({ connections: connStore.summary() });
});

// ---- Open positions across platforms ----
app.get("/api/positions", requireAuth, async (req, res) => {
  const positions = [];
  const errors = {};
  await Promise.all(
    [["projectx", projectx], ["tradovate", tradovate]].map(async ([name, conn]) => {
      if (!conn.isConfigured() || !conn.getPositions) return;
      try {
        positions.push(...(await conn.getPositions()));
      } catch (err) {
        errors[name] = err.message;
      }
    })
  );
  res.json({ positions, errors, fetchedAt: new Date().toISOString() });
});

// ---- Economic calendar (ForexFactory weekly feed) ----
let newsCache = { data: null, at: 0 };

app.get("/api/news", requireAuth, async (req, res) => {
  try {
    if (!newsCache.data || Date.now() - newsCache.at > 15 * 60 * 1000) {
      const r = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json");
      if (!r.ok) throw new Error(`news feed ${r.status}`);
      newsCache = { data: await r.json(), at: Date.now() };
    }
    res.json({ events: newsCache.data, cachedAt: newsCache.at });
  } catch (err) {
    res.status(502).json({ error: `Couldn't load calendar: ${err.message}` });
  }
});

// ---- Copy trader ----
app.get("/api/copier", requireAuth, (req, res) => {
  res.json(copier.getState());
});

app.post("/api/copier/groups", requireAuth, (req, res) => {
  try {
    copier.addGroup(req.body || {});
    res.status(201).json(copier.getState());
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/copier/groups/:id", requireAuth, (req, res) => {
  try {
    copier.updateGroup(req.params.id, req.body || {});
    res.json(copier.getState());
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/copier/groups/:id", requireAuth, (req, res) => {
  try {
    copier.deleteGroup(req.params.id);
    res.json(copier.getState());
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post("/api/copier/groups/:id/flatten", requireAuth, async (req, res) => {
  try {
    res.json({ results: await copier.flattenGroup(req.params.id) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/copier/arm", requireAuth, (req, res) => {
  copier.setArmed(Boolean(req.body?.armed));
  res.json(copier.getState());
});

app.post("/api/copier/risk", requireAuth, (req, res) => {
  const { key, maxLoss, profitTarget } = req.body || {};
  if (!key) return res.status(400).json({ error: "key required (platform:accountId)" });
  copier.setRisk(key, { maxLoss, profitTarget });
  res.json(copier.getState());
});

app.post("/api/copier/unlock", requireAuth, (req, res) => {
  if (!req.body?.key) return res.status(400).json({ error: "key required" });
  copier.unlock(req.body.key);
  res.json(copier.getState());
});

app.post("/api/trading/flatten", requireAuth, async (req, res) => {
  try {
    const { platform, accountId } = req.body || {};
    res.json(await copier.flatten(platform, accountId));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`Prop dashboard API running on http://localhost:${port}`);
  console.log(`Configured: projectx=${projectx.isConfigured()} tradovate=${tradovate.isConfigured()}`);
});
