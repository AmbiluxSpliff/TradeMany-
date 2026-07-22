import { useState } from "react";

const PLATFORM_FORMS = {
  projectx: {
    label: "ProjectX",
    fields: [
      { key: "baseUrl", label: "Gateway URL", placeholder: "https://api.topstepx.com" },
      { key: "username", label: "Username", placeholder: "your ProjectX username" },
      { key: "apiKey", label: "API key", placeholder: "from your firm's dashboard", secret: true },
    ],
  },
  tradovate: { label: "Tradovate", fields: null }, // custom OAuth panel below
  ninjatrader: { label: "NinjaTrader", fields: null },
  rithmic: { label: "Rithmic", fields: null },
};

export default function AddConnectionModal({ onClose, onSaved }) {
  const [platform, setPlatform] = useState(null);
  const [form, setForm] = useState({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [tvLegacy, setTvLegacy] = useState(false);

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, ...form }),
      });
      const data = await res.json();
      if (!res.ok) { setMsg(data.error); return; }
      onSaved();
      onClose();
    } catch {
      setMsg("Couldn't reach the backend");
    } finally {
      setBusy(false);
    }
  }

  // Save the OAuth client config, then hand the browser to Tradovate's login
  // page. Tradovate sends it back to /api/oauth/tradovate/callback with a
  // single-use code that the server exchanges for the access token.
  async function saveAndConnectTradovate() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: "tradovate", mode: "oauth", ...form }),
      });
      const data = await res.json();
      if (!res.ok) { setMsg(data.error); setBusy(false); return; }
      window.location.href = "/api/oauth/tradovate/start";
    } catch {
      setMsg("Couldn't reach the backend");
      setBusy(false);
    }
  }

  const def = platform ? PLATFORM_FORMS[platform] : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal conn-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{def ? `Connect ${def.label}` : "Add a connection"}</h3>
          <button className="sidebar-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {!platform && (
          <div className="platform-pick">
            {Object.entries(PLATFORM_FORMS).map(([key, p]) => (
              <button key={key} className="pick-btn" onClick={() => { setPlatform(key); setForm(key === "tradovate" ? { baseUrl: "https://demo.tradovateapi.com" } : {}); }}>
                {p.label}
              </button>
            ))}
          </div>
        )}

        {platform === "ninjatrader" && (
          <div className="modal-info">
            <p>NinjaTrader is desktop software without a cloud API, so there are no credentials to enter. Two ways to feed it in:</p>
            <p>1. Export <b>Account Performance</b> as CSV from the Control Center and use the <b>Import CSV</b> button on the Connections page.</p>
            <p>2. Run a NinjaScript addon that pushes snapshots to <code>/api/ninjatrader/push</code> (see README).</p>
          </div>
        )}

        {platform === "tradovate" && (
          <div className="modal-form">
            <div className="modal-info">
              <p><b>Sign in on Tradovate's own site</b> — TradeMany never sees your password. You'll be sent to trader.tradovate.com to log in and authorize; Tradovate hands back a token and returns you here.</p>
              <p>This needs an OAuth app registered in YOUR Tradovate account (one-time, self-serve): in the Tradovate web trader open <b>Application Settings → API Access → OAuth Registration</b>, complete the API self-attestation if asked, set App Title to anything (e.g. TradeMany) and Redirect URI to EXACTLY <code>http://localhost:5273/api/oauth/tradovate/callback</code>, then press Generate. The secret is shown ONCE — copy both values here. Your email/username/password will NOT work as Client ID/Secret (that causes the "wrong client id" page).</p>
            </div>
            <label>
              Environment
              <select value={form.baseUrl || "https://demo.tradovateapi.com"} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}>
                <option value="https://demo.tradovateapi.com">Demo / Sim</option>
                <option value="https://live.tradovateapi.com">Live / Funded</option>
              </select>
            </label>
            <label>
              OAuth Client ID
              <input placeholder="from Tradovate" value={form.clientId || ""} onChange={(e) => setForm({ ...form, clientId: e.target.value })} />
            </label>
            <label>
              OAuth Client Secret
              <input type="password" placeholder="from Tradovate" value={form.clientSecret || ""} onChange={(e) => setForm({ ...form, clientSecret: e.target.value })} />
            </label>
            <button className="submit-btn" disabled={busy || !form.clientId || !form.clientSecret} onClick={saveAndConnectTradovate}>
              Connect with Tradovate ↗
            </button>

            <button className="mode-switch" onClick={() => setTvLegacy(!tvLegacy)}>
              {tvLegacy ? "Hide" : "Have a personal API-Access cid/secret instead? (legacy)"}
            </button>
            {tvLegacy && (
              <>
                <label>Username<input value={form.username || ""} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
                <label>Password<input type="password" value={form.password || ""} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
                <label>App ID<input placeholder="from Tradovate API settings" value={form.appId || ""} onChange={(e) => setForm({ ...form, appId: e.target.value })} /></label>
                <label>CID<input value={form.cid || ""} onChange={(e) => setForm({ ...form, cid: e.target.value })} /></label>
                <label>API secret<input type="password" value={form.secret || ""} onChange={(e) => setForm({ ...form, secret: e.target.value })} /></label>
                <p className="modal-note">Legacy flow sends username+password to Tradovate's accesstokenrequest with Time-Penalty retry. If Tradovate demands a captcha, use the OAuth button above.</p>
                <button className="submit-btn" disabled={busy} onClick={save}>Save legacy credentials</button>
              </>
            )}
            <p className="modal-note">Stored only in <code>server/data/connections.json</code> on your machine — gitignored, never sent anywhere except Tradovate's own API.</p>
            {msg && <div className="welcome-msg">{msg}</div>}
          </div>
        )}

        {platform === "rithmic" && (
          <div className="modal-info">
            <p>Rithmic doesn't offer a REST API — it uses <b>R|API</b>, a native protocol that needs a dedicated bridge application running on your machine.</p>
            <p>The slot is reserved in TradeMany; the R|API bridge is on the roadmap. If your accounts are Rithmic-based (Apex, most rithmic prop firms), CSV import works today as a stopgap.</p>
          </div>
        )}

        {def?.fields && (
          <div className="modal-form">
            {def.fields.map((f) =>
              f.type === "select" ? (
                <label key={f.key}>
                  {f.label}
                  <select value={form[f.key] || ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                    {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
              ) : (
                <label key={f.key}>
                  {f.label}
                  <input
                    type={f.secret ? "password" : "text"}
                    placeholder={f.placeholder || ""}
                    value={form[f.key] || ""}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  />
                </label>
              )
            )}
            <p className="modal-note">Stored only in <code>server/data/connections.json</code> on your machine — gitignored, never sent anywhere except the platform's own API.</p>
            <button className="submit-btn" disabled={busy} onClick={save}>Save connection</button>
            {msg && <div className="welcome-msg">{msg}</div>}
          </div>
        )}

        {platform && (
          <button className="mode-switch" onClick={() => { setPlatform(null); setMsg(""); }}>
            ← Choose a different platform
          </button>
        )}
      </div>
    </div>
  );
}
