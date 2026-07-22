import { useEffect, useMemo, useRef, useState } from "react";

const fmt = (v) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const PLATFORM_LABELS = { projectx: "ProjectX", tradovate: "Tradovate", ninjatrader: "NinjaTrader" };

// ---- Small bits ----------------------------------------------------------

function Meter({ label, used, limit }) {
  const pct = Math.min(100, (used / limit) * 100);
  return (
    <div className="tc-meter">
      <span className="tc-bolt">⚡</span>
      <span className="tc-meter-label">{label}</span>
      <span className="tc-meter-val mono">
        <b>{used}</b><span className="tc-dim">/{limit.toLocaleString()}</span>
      </span>
      <span className="tc-meter-bar"><span style={{ width: `${pct}%` }} /></span>
    </div>
  );
}

function BrokerChip({ platform }) {
  return (
    <span className={`tc-broker ${platform}`}>
      <span className="tc-broker-ico">{platform === "tradovate" ? "◮" : platform === "projectx" ? "✦" : "▣"}</span>
      {PLATFORM_LABELS[platform] || platform}
    </span>
  );
}

function Pnl({ v, dashWhenNull = true }) {
  if (typeof v !== "number") return <span className="tc-dim mono">{dashWhenNull ? "—" : ""}</span>;
  return (
    <span className={`mono ${v > 0 ? "tc-pos" : v < 0 ? "tc-neg" : "tc-dim"}`}>
      {v >= 0 ? "" : "-"}${Math.abs(v).toFixed(2)}
    </span>
  );
}

// ---- Modals --------------------------------------------------------------

function HelpModal({ onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal tc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Copy trading — please read</h3>
          <button className="sidebar-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="tc-help mono">
          <p><b>Groups.</b> A trading group is one leader account mirrored onto follower accounts. Every 2 seconds each follower is synced to <b>leader × multiplier</b> — self-healing, so a missed fill corrects on the next tick.</p>
          <p><b>Going live.</b> A group copies only while the group is <b className="tc-pos">Enabled</b> AND the master Live P&L switch is Active. Everything always restarts disabled.</p>
          <p><b>Risk lockouts.</b> Per-account profit target / max loss (set in Edit) flatten and lock the account when session PnL breaches them. A locked leader takes its whole group offline.</p>
          <p><b>Flatten.</b> Row Flatten closes one account. Group Flatten closes the leader and every follower. FLATTEN ALL (top bar) closes everything on every connected platform.</p>
          <p className="tc-warn-txt">⚠ Test on sim/demo accounts first, and check your prop firm's copy-trading policy — violations can void payouts.</p>
        </div>
      </div>
    </div>
  );
}

function PnlModal({ group, accounts, onClose }) {
  const members = [group.leader, ...group.followers].filter(Boolean);
  const rows = members.map((m) => ({
    name: m.name,
    acct: accounts.find((a) => a.platform === m.platform && String(a.accountId) === String(m.accountId)),
  }));
  const total = rows.reduce((s, r) => s + (r.acct?.pnl || 0), 0);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal tc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>P&L — {group.name}</h3>
          <button className="sidebar-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="tc-pnl-list mono">
          {rows.map((r) => (
            <div key={r.name} className="tc-pnl-row">
              <span>{r.name}</span>
              <Pnl v={r.acct?.pnl} />
            </div>
          ))}
          <div className="tc-pnl-row total">
            <span>Total (session)</span>
            <Pnl v={total} />
          </div>
          <p className="tc-dim" style={{ fontSize: 11, marginTop: 8 }}>
            Session PnL = balance now vs. session start. Unrealized P&L needs a market-data subscription.
          </p>
        </div>
      </div>
    </div>
  );
}

function GroupModal({ group, accounts, risk, onClose, onSave }) {
  const [name, setName] = useState(group?.name || "");
  const [leaderKey, setLeaderKey] = useState(
    group?.leader ? `${group.leader.platform}:${group.leader.accountId}` : ""
  );
  const [followers, setFollowers] = useState(() => {
    const map = {};
    for (const f of group?.followers || []) {
      map[`${f.platform}:${f.accountId}`] = { enabled: f.enabled, multiplier: f.multiplier };
    }
    return map;
  });
  const [riskDraft, setRiskDraft] = useState({});

  const leader = accounts.find((a) => a.key === leaderKey) || null;
  const candidates = leader ? accounts.filter((a) => a.platform === leader.platform && a.key !== leader.key) : [];

  function toggle(k) {
    setFollowers((f) => ({ ...f, [k]: { enabled: !f[k]?.enabled, multiplier: f[k]?.multiplier || 1 } }));
  }

  function save() {
    const followerList = candidates
      .filter((a) => followers[a.key]?.enabled !== undefined)
      .map((a) => ({
        platform: a.platform,
        accountId: a.accountId,
        name: a.name,
        enabled: Boolean(followers[a.key]?.enabled),
        multiplier: Number(followers[a.key]?.multiplier) || 1,
      }));
    onSave(
      { name: name || "New group", leader: leader ? { platform: leader.platform, accountId: leader.accountId, name: leader.name } : null, followers: followerList },
      riskDraft
    );
  }

  const riskFor = (k) => riskDraft[k] || { maxLoss: risk[k]?.maxLoss || "", profitTarget: risk[k]?.profitTarget || "" };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal group-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{group ? "Edit trading group" : "New trading group"}</h3>
          <button className="sidebar-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-form">
          <label>
            Group name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. NQ scalps" />
          </label>
          <label>
            Leader account (trades here get copied)
            <select value={leaderKey} onChange={(e) => setLeaderKey(e.target.value)}>
              <option value="">— pick leader —</option>
              {accounts.map((a) => (
                <option key={a.key} value={a.key}>{PLATFORM_LABELS[a.platform]} · {a.name}</option>
              ))}
            </select>
          </label>
          {leader && (
            <>
              <p className="modal-note">
                Followers must be on {PLATFORM_LABELS[leader.platform]} (same-platform copying in v1).
                Multiplier can be fractional (0.5 = half size). Target / max loss lock the account
                out of copying when session PnL breaches them.
              </p>
              <div className="modal-followers">
                {candidates.map((a) => {
                  const f = followers[a.key];
                  const r = riskFor(a.key);
                  return (
                    <div key={a.key} className={`modal-follower ${f?.enabled ? "on" : ""}`}>
                      <label className="jk-check" style={{ margin: 0, flex: 1 }}>
                        <input type="checkbox" checked={Boolean(f?.enabled)} onChange={() => toggle(a.key)} />
                        {a.name}
                      </label>
                      {f?.enabled && (
                        <span className="modal-follower-inputs mono">
                          <label>× <input type="number" min="0.1" step="0.1" value={f.multiplier}
                            onChange={(e) => setFollowers((x) => ({ ...x, [a.key]: { ...x[a.key], multiplier: e.target.value } }))} /></label>
                          <label>tgt <input type="number" placeholder="0" value={r.profitTarget}
                            onChange={(e) => setRiskDraft((x) => ({ ...x, [a.key]: { ...r, profitTarget: e.target.value } }))} /></label>
                          <label>loss <input type="number" placeholder="0" value={r.maxLoss}
                            onChange={(e) => setRiskDraft((x) => ({ ...x, [a.key]: { ...r, maxLoss: e.target.value } }))} /></label>
                        </span>
                      )}
                    </div>
                  );
                })}
                {candidates.length === 0 && <p className="empty">No other {PLATFORM_LABELS[leader.platform]} accounts to follow.</p>}
              </div>
            </>
          )}
          <button className="submit-btn" onClick={save}>{group ? "Save group" : "Create group"}</button>
        </div>
      </div>
    </div>
  );
}

// ---- Group card ----------------------------------------------------------

const LEADER_COLS = ["ACCOUNT", "BROKER", "BALANCE", "POSITIONS", "DAILY P&L", "UNREAL P&L", "DIST DD", "EXEC/LIMIT", "QTY/MULT", "ACTION"];
const FOLLOWER_SORTS = { ACCOUNT: "name", BROKER: "platform", BALANCE: "balance", POSITIONS: null, "DAILY P&L": "pnl" };

function GroupCard({ group, accounts, positions, risk, locked, exec, expandSignal, onAction }) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState("positions");
  const [confirmDel, setConfirmDel] = useState(false);
  const [sort, setSort] = useState({ col: null, dir: 1 });
  const delTimer = useRef(null);

  useEffect(() => {
    if (expandSignal.n > 0) setOpen(expandSignal.open);
  }, [expandSignal]);

  const acctFor = (t) => accounts.find((a) => a.platform === t.platform && String(a.accountId) === String(t.accountId));
  const posFor = (t) => positions.filter((p) => p.account === t.name || String(p.accountId ?? "") === String(t.accountId));

  const members = [group.leader, ...group.followers].filter(Boolean);
  const memberAccts = members.map(acctFor).filter(Boolean);
  const capital = memberAccts.reduce((s, a) => s + (a.balance || 0), 0);
  const dailyPnl = memberAccts.reduce((s, a) => s + (a.pnl || 0), 0);

  const sortedFollowers = useMemo(() => {
    if (!sort.col) return group.followers;
    const field = FOLLOWER_SORTS[sort.col];
    if (!field) return group.followers;
    return [...group.followers].sort((x, y) => {
      const ax = field === "balance" || field === "pnl" ? acctFor(x)?.[field] ?? -Infinity : x[field] ?? "";
      const ay = field === "balance" || field === "pnl" ? acctFor(y)?.[field] ?? -Infinity : y[field] ?? "";
      return (ax < ay ? -1 : ax > ay ? 1 : 0) * sort.dir;
    });
  }, [group.followers, sort, accounts]);

  function del() {
    if (!confirmDel) {
      setConfirmDel(true);
      clearTimeout(delTimer.current);
      delTimer.current = setTimeout(() => setConfirmDel(false), 4000);
      return;
    }
    setConfirmDel(false);
    onAction("delete", group);
  }

  function cells(t, isLeader) {
    const a = acctFor(t);
    const pos = posFor(t);
    const k = `${t.platform}:${t.accountId}`;
    const lock = locked[k];
    const r = risk[k];
    const distDd = r?.maxLoss > 0 && a ? Math.max(0, Math.round(r.maxLoss + Math.min(0, a.pnl))) : null;
    const execN = exec[k] || 0;
    return (
      <>
        <span className="tc-acct">
          <span className={`tc-dot ${a ? "on" : ""}`} />
          <span className="tc-acct-name mono">{t.name}</span>
          <button className="tc-ico-btn" title="Account P&L" onClick={() => onAction("pnl", group)}>↗</button>
          {isLeader && <button className="tc-ico-btn" title="Remove leader" onClick={() => onAction("clear-leader", group)}>✕</button>}
        </span>
        <span><BrokerChip platform={t.platform} /></span>
        <span className="tc-money mono">{a ? fmt(a.balance) : "—"}</span>
        <span className="tc-positions mono">
          {pos.length ? pos.map((p, i) => (
            <span key={i} className={`pos-mini ${p.side}`}>{p.side === "long" ? "▲" : "▼"}{p.qty} {p.symbol}</span>
          )) : "-"}
        </span>
        <span><Pnl v={a?.pnl} /></span>
        <span className="tc-purple mono" title="Needs market-data subscription">$0.00</span>
        <span className="tc-purple mono">{distDd != null ? distDd.toLocaleString() : "Unknown"}</span>
        <span className="tc-purple mono">{execN}/∞</span>
        <span className="tc-mult mono">
          {isLeader ? (a?.raw?.canTrade === false ? "—" : "1") : t.multiplier}
          {!isLeader && <span className="tc-badge">STANDARD</span>}
        </span>
        {!isLeader && (
          <span>
            {lock ? (
              <button className="tc-btn red sm" title={lock.reason} onClick={() => onAction("unlock", group, k)}>LOCKED</button>
            ) : (
              <label className={`mini-switch ${t.enabled ? "on" : "off"}`} title={t.enabled ? "Replication on" : "Replication off"}>
                <input type="checkbox" checked={Boolean(t.enabled)} onChange={() => onAction("toggle-follower", group, t)} />
                <span className="mini-track"><span className="mini-thumb" /></span>
              </label>
            )}
          </span>
        )}
        <span>
          <button className="tc-btn green sm" onClick={() => onAction("flatten-account", group, t)}>Flatten</button>
        </span>
      </>
    );
  }

  return (
    <section className={`tc-group ${group.enabled ? "live" : ""}`}>
      <div className="tc-group-bar">
        <button className="tc-chev" onClick={() => setOpen(!open)} aria-label="Toggle group">{open ? "▾" : "▸"}</button>
        <span className="tc-chip name">≡ {group.name}</span>
        {group.leader && <span className="tc-chip crown mono">♛ {group.leader.name}</span>}
        <span className="tc-chip count mono">👥 {group.followers.length}</span>
        <span className="tc-group-btns">
          <button className={`tc-btn ${group.enabled ? "red" : "green"}`} onClick={() => onAction("toggle-group", group)}>
            ⊘ {group.enabled ? "Disable" : "Enable"}
          </button>
          <button className="tc-btn pink" onClick={() => onAction("edit", group)}>✎ Edit</button>
          <button className="tc-btn red" onClick={del}>🗑 {confirmDel ? "Sure?" : "Delete"}</button>
          <button className="tc-btn green" onClick={() => onAction("flatten-group", group)}>⚡ Flatten</button>
          <button className="tc-btn purple" onClick={() => onAction("pnl", group)}>P&L</button>
        </span>
      </div>

      {open && (
        <div className="tc-group-body">
          <div className="tc-tabs">
            <button className={tab === "positions" ? "on" : ""} onClick={() => setTab("positions")}>Positions</button>
            <button className={tab === "orders" ? "on" : ""} onClick={() => setTab("orders")}>Orders</button>
          </div>

          {tab === "positions" && (
            <div className="tc-table-wrap">
              {/* Leader */}
              <div className="tc-table leader">
                <div className="tc-tr head">
                  {LEADER_COLS.map((c, i) => (
                    <span key={c}>{i === 0 && <span className="tc-crown">♛</span>} {c}</span>
                  ))}
                </div>
                {group.leader
                  ? <div className="tc-tr leader-row">{cells(group.leader, true)}</div>
                  : <p className="empty" style={{ padding: "6px 12px" }}>No leader set — Edit to pick one.</p>}
              </div>

              {/* Followers */}
              <div className="tc-table followers">
                <div className="tc-tr head follower-head">
                  {["ACCOUNT", "BROKER", "BALANCE", "POSITIONS", "DAILY P&L", "UNREAL P&L", "DIST DD", "EXEC/LIMIT", "QTY/MULT", "REPLICATION", "ACT"].map((c) => {
                    const sortable = FOLLOWER_SORTS[c] !== undefined && FOLLOWER_SORTS[c] !== null;
                    return (
                      <span key={c}>
                        {sortable ? (
                          <button
                            className="tc-sort"
                            onClick={() => setSort((s) => ({ col: c, dir: s.col === c ? -s.dir : 1 }))}
                          >
                            {c} <span className="tc-caret">{sort.col === c ? (sort.dir === 1 ? "▲" : "▼") : "⇅"}</span>
                          </button>
                        ) : c}
                      </span>
                    );
                  })}
                </div>
                {sortedFollowers.map((f) => (
                  <div key={`${f.platform}:${f.accountId}`} className={`tc-tr ${locked[`${f.platform}:${f.accountId}`] ? "locked" : ""}`}>
                    {cells(f, false)}
                  </div>
                ))}
                {group.followers.length === 0 && <p className="empty" style={{ padding: "6px 12px" }}>No followers yet — Edit to add accounts.</p>}
              </div>
            </div>
          )}

          {tab === "orders" && (
            <div className="activity mono" style={{ padding: "4px 2px" }}>
              {(group.activityView || []).length ? group.activityView.map((a, i) => (
                <div key={i} className="activity-row">
                  <span className="activity-time">{new Date(a.at).toLocaleTimeString()}</span> {a.msg}
                </div>
              )) : <p className="empty">No copier activity yet.</p>}
            </div>
          )}

          <div className="tc-foot mono">
            <span>Follower Accounts: <b className="tc-money">{group.followers.length}</b></span>
            <span>Capital: <b className="tc-money">{fmt(capital)}</b></span>
            <span className="foot-right">Unrealized P&L: <span className="tc-dim">$0.00 —</span></span>
            <span>Daily P&L: <Pnl v={dailyPnl} /> {dailyPnl > 0 ? <span className="tc-pos">↗</span> : null}</span>
          </div>
        </div>
      )}
    </section>
  );
}

// ---- Page ----------------------------------------------------------------

export default function CopyTrader() {
  const [cop, setCop] = useState(null);
  const [positions, setPositions] = useState([]);
  const [modal, setModal] = useState(null);       // {group} | null  (add/edit)
  const [helpOpen, setHelpOpen] = useState(false);
  const [pnlGroup, setPnlGroup] = useState(null);
  const [stripOpen, setStripOpen] = useState(true);
  const [expandSignal, setExpandSignal] = useState({ open: true, n: 0 });
  const [confirmFlatten, setConfirmFlatten] = useState(false);
  const [msg, setMsg] = useState("");
  const confirmTimer = useRef(null);

  async function load() {
    try {
      const res = await fetch("/api/copier");
      setCop(await res.json());
    } catch { /* backend down */ }
  }
  async function loadPositions() {
    try {
      const res = await fetch("/api/positions");
      const data = await res.json();
      setPositions(data.positions || []);
    } catch { /* ignore */ }
  }

  useEffect(() => {
    load(); loadPositions();
    const t = setInterval(load, 3000);
    const p = setInterval(loadPositions, 10000);
    return () => { clearInterval(t); clearInterval(p); };
  }, []);

  async function post(path, body, method = "POST") {
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok && data.armed !== undefined) setCop(data);
    else if (!res.ok) setMsg(data.error || "Request failed");
    else load();
    return data;
  }

  const accounts = cop?.pnl?.accounts || [];

  async function onAction(action, group, extra) {
    if (action === "toggle-group") await post(`/api/copier/groups/${group.id}`, { enabled: !group.enabled });
    else if (action === "edit") setModal({ group });
    else if (action === "delete") await post(`/api/copier/groups/${group.id}`, undefined, "DELETE");
    else if (action === "flatten-group") { await post(`/api/copier/groups/${group.id}/flatten`, {}); setMsg(`Flatten sent: ${group.name}`); }
    else if (action === "flatten-account") { await post("/api/trading/flatten", { platform: extra.platform, accountId: extra.accountId }); setMsg(`Flatten sent: ${extra.name}`); }
    else if (action === "unlock") await post("/api/copier/unlock", { key: extra });
    else if (action === "pnl") setPnlGroup(group);
    else if (action === "clear-leader") await post(`/api/copier/groups/${group.id}`, { leader: null, enabled: false });
    else if (action === "toggle-follower") {
      const followers = group.followers.map((f) =>
        f.platform === extra.platform && String(f.accountId) === String(extra.accountId) ? { ...f, enabled: !f.enabled } : f
      );
      await post(`/api/copier/groups/${group.id}`, { followers });
    }
  }

  async function saveGroup(payload, riskDraft) {
    const editing = modal?.group;
    if (editing) await post(`/api/copier/groups/${editing.id}`, payload);
    else await post("/api/copier/groups", payload);
    for (const [k, r] of Object.entries(riskDraft)) {
      await post("/api/copier/risk", { key: k, maxLoss: r.maxLoss ?? 0, profitTarget: r.profitTarget ?? 0 });
    }
    setModal(null);
  }

  async function toggleLive() {
    if (!cop.armed && !(cop.groups || []).some((g) => g.enabled)) {
      setMsg("Enable at least one trading group first");
      return;
    }
    await post("/api/copier/arm", { armed: !cop.armed });
  }

  async function flattenAll() {
    if (!confirmFlatten) {
      setConfirmFlatten(true);
      clearTimeout(confirmTimer.current);
      confirmTimer.current = setTimeout(() => setConfirmFlatten(false), 4000);
      return;
    }
    setConfirmFlatten(false);
    setMsg("Flattening everything…");
    await post("/api/trading/flatten", {});
    setMsg("Flatten-all sent");
  }

  if (!cop) return <main className="copy tc"><p className="empty">Connecting to copier engine…</p></main>;

  const groups = (cop.groups || []).map((g) => ({ ...g, activityView: cop.activity || [] }));
  const usage = cop.usage || {};
  const limits = cop.limits || {};

  return (
    <main className="copy tc">
      {/* ---- Top strip: live switch + broker API meters ---- */}
      {stripOpen && (
        <div className="tc-strip">
          <div className="tc-live-card">
            <span className="tc-live-label">LIVE P&L</span>
            <span className={`tc-live-state ${cop.armed ? "on" : "off"}`}>{cop.armed ? "Active" : "Off"}</span>
            <button className={`tc-btn sm ${cop.armed ? "red" : "green"}`} onClick={toggleLive}>
              ⊘ {cop.armed ? "Disable" : "Enable"}
            </button>
          </div>
          {["tradovate", "projectx"].map((pf) => (
            <div className="tc-rate-card" key={pf}>
              <div className="tc-rate-head"><BrokerChip platform={pf} /></div>
              <Meter label="PER MINUTE" used={usage[pf]?.minute?.n || 0} limit={limits[pf]?.minute || 60} />
              <Meter label="HOURLY" used={usage[pf]?.hour?.n || 0} limit={limits[pf]?.hour || 1500} />
              <Meter label="DAILY" used={usage[pf]?.day?.n || 0} limit={limits[pf]?.day || 5000} />
            </div>
          ))}
          <button className="tc-ico-btn tc-strip-close" title="Hide" onClick={() => setStripOpen(false)}>✕</button>
          <button className="tc-help-ico" title="Help" onClick={() => setHelpOpen(true)}>?</button>
          <button className={`flatten-all tc-flatten ${confirmFlatten ? "confirm" : ""}`} onClick={flattenAll}>
            {confirmFlatten ? "TAP AGAIN TO CONFIRM" : "FLATTEN ALL"}
          </button>
        </div>
      )}
      {msg && <div className="csv-msg mono">{msg}</div>}
      {cop.lastError && <div className="banner error-inline mono">engine: {cop.lastError}</div>}

      {/* ---- Groups panel ---- */}
      <div className="tc-panel">
        <div className="tc-panel-head">
          <span className="tc-panel-title">⧉ COPY TRADING GROUPS</span>
          <button className="tc-help-pill" onClick={() => setHelpOpen(true)}>ⓘ HELP - PLEASE READ</button>
          <span className="tc-panel-btns">
            <button className="tc-add-btn" onClick={() => setModal({ group: null })}>Add Trading Group</button>
            <button className="tc-sq yellow" title="Copier settings" onClick={() => setHelpOpen(true)}>⚙</button>
            <button
              className="tc-sq green"
              title="Expand / collapse all"
              onClick={() => setExpandSignal((s) => ({ open: !s.open, n: s.n + 1 }))}
            >⇱</button>
          </span>
        </div>

        {groups.map((g) => (
          <GroupCard
            key={g.id}
            group={g}
            accounts={accounts}
            positions={positions}
            risk={cop.risk || {}}
            locked={cop.locked || {}}
            exec={cop.exec || {}}
            expandSignal={expandSignal}
            onAction={onAction}
          />
        ))}
        {groups.length === 0 && (
          <p className="empty" style={{ padding: 18 }}>
            No trading groups yet. A group is one leader account mirrored onto follower accounts —
            press <b>Add Trading Group</b> to build your first one.
          </p>
        )}
      </div>

      {modal && (
        <GroupModal group={modal.group} accounts={accounts} risk={cop.risk || {}}
          onClose={() => setModal(null)} onSave={saveGroup} />
      )}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
      {pnlGroup && <PnlModal group={pnlGroup} accounts={accounts} onClose={() => setPnlGroup(null)} />}
    </main>
  );
}
