import { useEffect, useMemo, useState } from "react";
import AccountCard from "./components/AccountCard.jsx";
import TradingViewChart from "./components/TradingViewChart.jsx";
import Journal from "./components/Journal.jsx";
import Welcome from "./components/Welcome.jsx";
import News from "./components/News.jsx";
import NewsSidebar from "./components/NewsSidebar.jsx";
import AddConnectionModal from "./components/AddConnectionModal.jsx";
import PositionsBar from "./components/PositionsBar.jsx";
import CopyTrader from "./components/CopyTrader.jsx";
import { IconChart, IconPlug, IconJournal, IconNews, IconCopy } from "./components/Icons.jsx";

const REFRESH_MS = 30_000;

const PLATFORMS = [
  { key: "projectx", label: "ProjectX", blurb: "Gateway API — connected with username + API key" },
  { key: "tradovate", label: "Tradovate", blurb: "REST API — connected with account credentials" },
  { key: "ninjatrader", label: "NinjaTrader", blurb: "No cloud API — CSV import or NinjaScript push" },
  { key: "rithmic", label: "Rithmic", blurb: "R|API bridge — on the roadmap; CSV works today" },
];

const DEMO_ACCOUNTS = [
  { platform: "projectx", id: "demo-1", name: "50K Combine (demo)", balance: 51240, status: "active" },
  { platform: "tradovate", id: "demo-2", name: "Funded 100K (demo)", balance: 101870, realizedPnL: 640, status: "active" },
  { platform: "ninjatrader", id: "demo-3", name: "Apex PA (demo)", balance: 25310, realizedPnL: -120, status: "imported" },
];

const TABS = [
  { key: "charts", label: "Charts", Icon: IconChart },
  { key: "connections", label: "Connections", Icon: IconPlug },
  { key: "copy", label: "Copy Trader", Icon: IconCopy },
  { key: "journal", label: "Journal", Icon: IconJournal },
  { key: "news", label: "News", Icon: IconNews },
];

export default function App() {
  const [view, setView] = useState("charts");
  const [accounts, setAccounts] = useState([]);
  const [errors, setErrors] = useState({});
  const [connStatus, setConnStatus] = useState({});
  const [fetchedAt, setFetchedAt] = useState(null);
  const [symbol, setSymbol] = useState("CME_MINI:NQ1!");
  const [demoMode, setDemoMode] = useState(false);
  const [csvMsg, setCsvMsg] = useState("");
  const [authState, setAuthState] = useState("loading");
  const [user, setUser] = useState(null);
  const [hasUsers, setHasUsers] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [oauthMsg, setOauthMsg] = useState(null); // { ok, text } after Tradovate redirect

  // Result of the Tradovate OAuth round-trip (?tradovate=connected|error&msg=…)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tv = params.get("tradovate");
    if (!tv) return;
    setOauthMsg(
      tv === "connected"
        ? { ok: true, text: "Tradovate connected — accounts will appear within a few seconds." }
        : { ok: false, text: `Tradovate connection failed: ${params.get("msg") || "unknown error"}` }
    );
    setView("connections");
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  async function load() {
    try {
      const [accRes, statusRes] = await Promise.all([
        fetch("/api/accounts").then((r) => r.json()),
        fetch("/api/status").then((r) => r.json()),
      ]);
      setAccounts(accRes.accounts || []);
      setErrors(accRes.errors || {});
      setFetchedAt(accRes.fetchedAt);
      setConnStatus(statusRes);
      setDemoMode((accRes.accounts || []).length === 0);
    } catch {
      setDemoMode(true);
    }
  }

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        setHasUsers(Boolean(data.hasUsers));
        if (data.user) { setUser(data.user); setAuthState("in"); }
        else setAuthState("out");
      })
      .catch(() => setAuthState("out"));
  }, []);

  useEffect(() => {
    if (authState !== "in") return;
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [authState]);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setAuthState("out");
  }

  async function uploadCsv(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/ninjatrader/csv", { method: "POST", body: form });
      const data = await res.json();
      setCsvMsg(res.ok ? `Imported ${data.imported} account(s)` : data.error);
      if (res.ok) load();
    } catch {
      setCsvMsg("Upload failed — is the backend running?");
    }
    e.target.value = "";
  }

  const shown = demoMode ? DEMO_ACCOUNTS : accounts;

  const totals = useMemo(() => {
    const withBal = shown.filter((a) => typeof a.balance === "number");
    return {
      count: shown.length,
      equity: withBal.reduce((s, a) => s + a.balance, 0),
      active: shown.filter((a) => a.status === "active").length,
    };
  }, [shown]);

  if (authState === "loading") {
    return <div className="auth-loading mono">TradeMany…</div>;
  }

  if (authState === "out") {
    return <Welcome hasUsers={hasUsers} onAuthed={(u) => { setUser(u); setAuthState("in"); }} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          Trade<span className="brand-neon">Many</span>
        </div>
        <nav className="nav">
          {TABS.map(({ key, label, Icon }) => (
            <button
              key={key}
              className={`nav-btn ${view === key ? "on" : ""}`}
              onClick={() => setView(key)}
              title={label}
            >
              <Icon />
              <span className="nav-label">{label}</span>
            </button>
          ))}
        </nav>
        <div className="user-chip mono">
          <span className="user-email">{user?.email}</span>
          <button className="signout-btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {oauthMsg && (
        <div className="banner" style={oauthMsg.ok ? { color: "#34d399" } : { color: "#f87171" }}>
          {oauthMsg.text}
          <button className="sidebar-close" style={{ float: "right" }} onClick={() => setOauthMsg(null)} aria-label="Dismiss">×</button>
        </div>
      )}
      {demoMode && view === "connections" && (
        <div className="banner">
          Demo data — press <b>+</b> below to connect a platform and see your real accounts.
        </div>
      )}

      {view === "charts" && (
        <main className="charts">
          <div className="chart-toolbar">
            <label htmlFor="symbol" className="mono">Quick</label>
            <select id="symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
              <option value="CME_MINI:NQ1!">NQ — Nasdaq 100</option>
              <option value="CME_MINI:ES1!">ES — S&P 500</option>
              <option value="CBOT_MINI:YM1!">YM — Dow</option>
              <option value="CME_MINI:RTY1!">RTY — Russell 2000</option>
              <option value="NYMEX:CL1!">CL — Crude Oil</option>
              <option value="COMEX:GC1!">GC — Gold</option>
              <option value="OANDA:EURUSD">EURUSD</option>
              <option value="BITSTAMP:BTCUSD">BTCUSD</option>
            </select>
            <span className="tv-note mono">or search any symbol inside the chart ↓</span>
          </div>
          <PositionsBar />
          <TradingViewChart symbol={symbol} />
        </main>
      )}

      {view === "connections" && (
        <main className="connections">
          <section className="platforms">
            <div className="section-head">
              <h2 className="section-title">Platform connections</h2>
              <button className="add-btn" onClick={() => setAddOpen(true)} title="Add connection">+</button>
            </div>
            <div className="platform-grid">
              {PLATFORMS.map((p) => (
                <div key={p.key} className={`platform-card ${connStatus[p.key] ? "linked" : ""}`}>
                  <div className="platform-card-top">
                    <span className="platform-name">{p.label}</span>
                    <span className={`link-dot ${connStatus[p.key] ? "on" : ""}`} />
                  </div>
                  <p className="platform-blurb">{p.blurb}</p>
                  <div className="platform-state mono">
                    {connStatus[p.key] ? "LINKED" : "NOT LINKED"}
                  </div>
                  {p.key === "ninjatrader" && (
                    <label className="csv-btn">
                      Import CSV
                      <input type="file" accept=".csv" onChange={uploadCsv} hidden />
                    </label>
                  )}
                  {errors[p.key] && <div className="platform-error">{errors[p.key]}</div>}
                </div>
              ))}
            </div>
            {csvMsg && <div className="csv-msg mono">{csvMsg}</div>}
          </section>
        </main>
      )}

      {view === "journal" && <Journal />}
      {view === "news" && <News />}
      {view === "copy" && <CopyTrader />}

      <button
        className={`sidebar-handle ${sidebarOpen ? "open" : ""}`}
        onClick={() => setSidebarOpen(!sidebarOpen)}
        title="Today's calendar"
        aria-label="Toggle today's calendar"
      >
        {sidebarOpen ? "‹" : "›"}
      </button>
      <NewsSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      {addOpen && <AddConnectionModal onClose={() => setAddOpen(false)} onSaved={load} />}
    </div>
  );
}
