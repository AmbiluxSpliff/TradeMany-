import { useEffect, useMemo, useState } from "react";

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DOW = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function fmt(v, digits = 0) {
  return v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits });
}

function dateKey(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// Journal is AUTOMATIC: trades stream in from the accounts connected on the
// Connections tab (synced server-side every minute). Nothing is logged by hand.
export default function Journal() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [trades, setTrades] = useState([]);
  const [sync, setSync] = useState(null);
  const [account, setAccount] = useState("all");
  const [selectedDay, setSelectedDay] = useState(null); // "YYYY-MM-DD"
  const [syncing, setSyncing] = useState(false);

  async function load() {
    try {
      const res = await fetch("/api/journal/trades");
      const data = await res.json();
      setTrades(data.trades || []);
      setSync(data.sync || null);
    } catch {
      /* backend down */
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

  async function syncNow() {
    setSyncing(true);
    try {
      const res = await fetch("/api/journal/sync", { method: "POST" });
      const data = await res.json();
      setTrades(data.trades || []);
      setSync(data.sync || null);
    } catch { /* ignore */ }
    setSyncing(false);
  }

  const accounts = useMemo(
    () => [...new Set(trades.map((t) => t.account).filter(Boolean))].sort(),
    [trades]
  );
  const shown = useMemo(
    () => (account === "all" ? trades : trades.filter((t) => t.account === account)),
    [trades, account]
  );

  // ---- Aggregations ----
  const byDay = useMemo(() => {
    const map = new Map();
    for (const t of shown) {
      if (!map.has(t.date)) map.set(t.date, { pnl: 0, count: 0, wins: 0 });
      const d = map.get(t.date);
      d.pnl += t.pnl;
      d.count += 1;
      if (t.pnl > 0) d.wins += 1;
    }
    return map;
  }, [shown]);

  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const monthTrades = useMemo(() => shown.filter((t) => t.date.startsWith(monthPrefix)), [shown, monthPrefix]);

  const stats = useMemo(() => {
    const wins = monthTrades.filter((t) => t.pnl > 0);
    const losses = monthTrades.filter((t) => t.pnl < 0);
    const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
    return {
      total: monthTrades.reduce((s, t) => s + t.pnl, 0),
      count: monthTrades.length,
      wins: wins.length,
      losses: losses.length,
      winRate: monthTrades.length ? (wins.length / monthTrades.length) * 100 : 0,
      avgWin: wins.length ? grossWin / wins.length : 0,
      avgLoss: losses.length ? grossLoss / losses.length : 0,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
    };
  }, [monthTrades]);

  // ---- Calendar grid ----
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  function prevMonth() {
    if (month === 0) { setYear(year - 1); setMonth(11); } else setMonth(month - 1);
    setSelectedDay(null);
  }
  function nextMonth() {
    if (month === 11) { setYear(year + 1); setMonth(0); } else setMonth(month + 1);
    setSelectedDay(null);
  }

  const dayTrades = selectedDay
    ? shown.filter((t) => t.date === selectedDay).sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")))
    : [];

  const lastSyncTxt = sync?.lastSync ? new Date(sync.lastSync).toLocaleTimeString() : "never";

  return (
    <main className="journal">
      {/* Sync banner */}
      <div className="journal-sync mono">
        <span className={`jsync-dot ${sync?.lastSync ? "on" : ""}`} />
        <span>
          Auto-journal — trades sync from your connected accounts
          {accounts.length > 0 && ` (${accounts.length} account${accounts.length === 1 ? "" : "s"} seen)`}
          {" · last sync "}{lastSyncTxt}
        </span>
        {sync?.sources && (
          <span className="jsync-src dim">
            ProjectX: {sync.sources.projectx} · Tradovate: {sync.sources.tradovate}
          </span>
        )}
        {sync?.lastError && <span className="jsync-src neg">sync error: {sync.lastError}</span>}
        <button className="jsync-btn" onClick={syncNow} disabled={syncing}>
          {syncing ? "Syncing…" : "Sync now"}
        </button>
      </div>

      {/* Stats bar */}
      <div className="stat-bar">
        <div className="stat">
          <span className="stat-label">Net PnL</span>
          <span className={`stat-value mono ${stats.total >= 0 ? "pos" : "neg"}`}>{fmt(stats.total)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Win rate</span>
          <span className="stat-value mono neon">{stats.winRate.toFixed(1)}%</span>
        </div>
        <div className="stat">
          <span className="stat-label">Trades</span>
          <span className="stat-value mono">{stats.count}</span>
        </div>
        <div className="stat">
          <span className="stat-label">W / L</span>
          <span className="stat-value mono"><span className="pos">{stats.wins}</span> / <span className="neg">{stats.losses}</span></span>
        </div>
        <div className="stat">
          <span className="stat-label">Avg win</span>
          <span className="stat-value mono pos">{fmt(stats.avgWin)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Avg loss</span>
          <span className="stat-value mono neg">{fmt(stats.avgLoss)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Profit factor</span>
          <span className="stat-value mono">{stats.profitFactor === Infinity ? "∞" : stats.profitFactor.toFixed(2)}</span>
        </div>
      </div>

      {/* Account filter */}
      <div className="journal-filter">
        <label className="mono" htmlFor="acct-filter">Account</label>
        <select id="acct-filter" value={account} onChange={(e) => { setAccount(e.target.value); setSelectedDay(null); }}>
          <option value="all">All accounts</option>
          {accounts.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      <div className="journal-grid">
        {/* Calendar */}
        <section className="calendar-panel">
          <div className="cal-head">
            <button className="cal-nav" onClick={prevMonth} aria-label="Previous month">‹</button>
            <h2 className="cal-title">{MONTHS[month]} {year}</h2>
            <button className="cal-nav" onClick={nextMonth} aria-label="Next month">›</button>
          </div>
          <div className="cal-dow">
            {DOW.map((d) => <span key={d}>{d}</span>)}
          </div>
          <div className="cal-grid">
            {cells.map((d, i) => {
              if (d === null) return <div key={`e${i}`} className="cal-cell empty" />;
              const key = dateKey(year, month, d);
              const day = byDay.get(key);
              const cls = day ? (day.pnl > 0 ? "win" : day.pnl < 0 ? "loss" : "flat") : "";
              return (
                <button
                  key={key}
                  className={`cal-cell ${cls} ${selectedDay === key ? "selected" : ""}`}
                  onClick={() => setSelectedDay(selectedDay === key ? null : key)}
                >
                  <span className="cal-date">{d}</span>
                  {day && (
                    <>
                      <span className="cal-pnl mono">{day.pnl >= 0 ? "+" : ""}{Math.round(day.pnl)}</span>
                      <span className="cal-count mono">{day.count}t</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Day detail (read-only — trades come from the brokers) */}
        <section className="day-panel">
          <h2 className="section-title">{selectedDay ? `Trades — ${selectedDay}` : "Pick a day"}</h2>

          {selectedDay && dayTrades.length > 0 && (
            <div className="trade-list">
              {dayTrades.map((t) => (
                <div key={t.id} className="trade-row">
                  {t.at && <span className="trade-time mono">{new Date(t.at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" })}</span>}
                  <span className={`side-tag ${t.side}`}>{t.side === "long" ? "▲ LONG" : "▼ SHORT"}</span>
                  <span className="trade-sym mono">{t.symbol}</span>
                  {t.qty != null && <span className="trade-qty mono">{t.qty}x</span>}
                  {t.account && <span className="trade-acct mono">{t.account}</span>}
                  <span className={`trade-pnl mono ${t.pnl >= 0 ? "pos" : "neg"}`}>{t.pnl >= 0 ? "+" : ""}{fmt(t.pnl, 2)}</span>
                </div>
              ))}
            </div>
          )}
          {selectedDay && dayTrades.length === 0 && <p className="empty">No trades on this day.</p>}
          {!selectedDay && (
            <p className="empty">
              Click a calendar day to see its trades. Every fill on your connected accounts lands
              here automatically — connect brokers on the Connections tab and trade; the journal
              writes itself.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
