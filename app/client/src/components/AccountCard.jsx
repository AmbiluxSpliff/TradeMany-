const PLATFORM_LABELS = {
  projectx: "ProjectX",
  tradovate: "Tradovate",
  ninjatrader: "NinjaTrader",
};

const STATUS_CLASS = {
  active: "status-active",
  locked: "status-locked",
  inactive: "status-locked",
  imported: "status-imported",
};

function fmtMoney(v) {
  if (v === null || v === undefined) return "—";
  return v.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export default function AccountCard({ account, onSelect, selected }) {
  const pnl = account.realizedPnL;
  return (
    <button
      className={`account-card ${selected ? "selected" : ""}`}
      onClick={() => onSelect?.(account)}
    >
      <div className="card-top">
        <span className={`platform-badge platform-${account.platform}`}>
          {PLATFORM_LABELS[account.platform] || account.platform}
        </span>
        <span className={`status-pill ${STATUS_CLASS[account.status] || ""}`}>
          {account.status}
        </span>
      </div>
      <div className="account-name">{account.name}</div>
      <div className="account-balance mono">{fmtMoney(account.balance)}</div>
      {pnl !== null && pnl !== undefined && (
        <div className={`account-pnl mono ${pnl >= 0 ? "pos" : "neg"}`}>
          {pnl >= 0 ? "+" : ""}
          {fmtMoney(pnl)} realized
        </div>
      )}
    </button>
  );
}
