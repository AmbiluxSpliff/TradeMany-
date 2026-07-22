import { useEffect, useState } from "react";

export default function PositionsBar() {
  const [positions, setPositions] = useState([]);
  const [fetched, setFetched] = useState(false);

  async function load() {
    try {
      const res = await fetch("/api/positions");
      const data = await res.json();
      setPositions(data.positions || []);
      setFetched(true);
    } catch {
      /* backend down - leave as is */
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, []);

  if (!fetched || positions.length === 0) {
    return (
      <div className="positions-bar empty mono">
        No open positions across connected accounts
      </div>
    );
  }

  return (
    <div className="positions-bar">
      <span className="positions-label mono">OPEN</span>
      {positions.map((p, i) => (
        <div key={i} className={`position-chip ${p.side}`}>
          <span className="pos-side mono">{p.side === "long" ? "▲" : "▼"}</span>
          <span className="pos-sym mono">{p.symbol}</span>
          <span className="pos-qty mono">{p.qty}x</span>
          {p.avgPrice != null && <span className="pos-avg mono">@ {p.avgPrice}</span>}
          <span className="pos-acct">{p.account}</span>
        </div>
      ))}
    </div>
  );
}
