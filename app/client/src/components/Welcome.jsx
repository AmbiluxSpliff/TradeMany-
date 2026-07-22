import { useState } from "react";

export default function Welcome({ hasUsers, onAuthed }) {
  const [mode, setMode] = useState(hasUsers ? "login" : "register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) { setMsg(data.error); return; }
      onAuthed(data.user);
    } catch {
      setMsg("Can't reach the backend — is the server running?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="welcome-brand">
          Trade<span className="brand-neon">Many</span>
        </div>
        <p className="welcome-tag">All your funded accounts. One desk.</p>

        <form className="welcome-form" onSubmit={submit}>
          <input
            type="text"
            placeholder="Email or username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            required
          />
          <input
            type="password"
            placeholder="Password (8+ characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
          />
          <button className="welcome-submit" type="submit" disabled={busy}>
            {mode === "login" ? "Sign in to TradeMany" : "Create TradeMany account"}
          </button>
          {msg && <div className="welcome-msg">{msg}</div>}
        </form>

        <button
          className="mode-switch"
          type="button"
          onClick={() => { setMode(mode === "login" ? "register" : "login"); setMsg(""); }}
        >
          {mode === "login" ? "First time here? Create an account" : "Already set up? Sign in"}
        </button>

        <div className="welcome-divider"><span>and</span></div>

        <a
          className="tv-signin"
          href="https://www.tradingview.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Sign in to TradingView ↗
        </a>
        <p className="tv-hint">
          Opens tradingview.com — signing in there in this browser unlocks your full TradingView toolset alongside the embedded charts.
        </p>
      </div>
    </div>
  );
}
