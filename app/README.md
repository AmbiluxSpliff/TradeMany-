# TradeMany

One dashboard for all your funded futures accounts â€” ProjectX, Tradovate, and NinjaTrader â€” with built-in TradingView charts.

**Sections**
- **Connections** â€” link status for each platform, your funded account cards (balance, status, PnL), and NinjaTrader CSV import
- **Charts** â€” full TradingView chart with futures symbol switching

## Stack

- `server/` â€” Node.js + Express API. Holds your credentials (in `.env`, never in code), talks to each platform, and serves one normalized `/api/accounts` feed.
- `client/` â€” React + Vite frontend, black/purple-neon theme.

## Setup

Requires Node.js 18+.

```bash
# 1. Backend
cd server
cp .env.example .env    # then edit .env with your real credentials
npm install
npm run dev             # runs on http://localhost:3001

# 2. Frontend (new terminal)
cd client
npm install
npm run dev             # runs on http://localhost:5173
```

Open http://localhost:5173. With no credentials configured you'll see demo data.

## Platform notes

**ProjectX** â€” uses the Gateway API (`/api/Auth/loginKey` + `/api/Account/search`). Set your firm's base URL in `.env` â€” it differs per firm (TopstepX: `https://api.topstepx.com`). Heads-up: ProjectX is ending third-party firm support in Feb 2026; if your firm isn't Topstep, confirm your API access before relying on it.

**Tradovate** â€” uses the REST API. You need API access enabled on your Tradovate account (app id, cid, secret from the Tradovate API settings). Use the demo base URL for sim accounts, live for funded.

**NinjaTrader** â€” desktop software, no cloud API. Two options:
1. Export a CSV (Control Center â†’ Account Performance) and use the **Import CSV** button on the Connections page.
2. Write a small NinjaScript addon that POSTs `{ "accounts": [{ "name", "balance", "realizedPnL" }] }` to `http://localhost:3001/api/ninjatrader/push` on a timer.

**TradingView** â€” charts use TradingView's free Advanced Chart embed. TradingView has no public login API for third-party sites, so saved personal layouts can't sync in; sign in at tradingview.com in the same browser for your full toolset there.

## Security

- `.env` is gitignored. **Never commit real credentials.**
- The backend never sends your keys to the browser â€” the frontend only sees normalized account data.
- If you deploy this publicly, add authentication in front of the API first.

## Put it on GitHub (one-time, ~2 min)

```bash
cd trademany
git init
git add .
git commit -m "TradeMany initial build"
# create an empty repo named trademany on github.com, then:
git remote add origin https://github.com/YOUR_USERNAME/trademany.git
git branch -M main
git push -u origin main
```

On any other desktop: `git clone https://github.com/YOUR_USERNAME/trademany.git`, copy `.env.example` to `.env`, add credentials, `npm install` in both folders.

## Roadmap ideas

- Persist NinjaTrader data in SQLite instead of memory
- Drawdown/daily-loss tracking with per-firm rule configs
- Auth layer (login) so it can be deployed publicly
- Trade history + PnL calendar per account

## Copy Trader

The **Copy Trader** tab manages all accounts across firms with a live session-PnL tracker, and mirrors a leader account's trades onto follower accounts.

- **Leader â†’ followers**: pick any connected account as leader; toggle followers (same platform in v1) with per-account size multipliers. The engine syncs follower positions to `leader Ã— multiplier` every 2 seconds â€” self-healing, so missed fills correct on the next tick.
- **Copier On/Off**: the copier never places an order while off, and it always restarts off. The slider lights green when copying is live, red when it's off.
- **Risk lockouts**: set a profit target and/or max loss per account. When session PnL breaches either, the account is flattened and locked out of copying until you unlock it. If the *leader* gets locked, the whole copier disarms.
- **Flatten**: per-account Flatten buttons, plus FLATTEN ALL (double-press to confirm) that closes every open position on every connected platform.
- Session PnL = balance now vs. session start. True unrealized open PnL needs market-data subscriptions (roadmap, along with WebSocket fills for sub-second copying and cross-platform symbol mapping).

**âš  Before going live**: test on sim/demo accounts first â€” always. And check each prop firm's copy-trading and automation policy; several firms restrict copiers or semi-automation, and violations can void payouts. This tool gives you the mechanism; rules compliance is on you.
