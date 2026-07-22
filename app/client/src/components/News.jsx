import { useEffect, useMemo, useState } from "react";
import { impactColor, explainEvent } from "../newsUtils.js";

export default function News() {
  const [events, setEvents] = useState([]);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all"); // all | red | orange | green
  const [openIdx, setOpenIdx] = useState(null);

  useEffect(() => {
    fetch("/api/news")
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setErr(d.error);
        else setEvents(d.events || []);
      })
      .catch(() => setErr("Couldn't load the calendar — is the backend running?"));
  }, []);

  const byDay = useMemo(() => {
    const filtered = events.filter((e) => filter === "all" || impactColor(e.impact) === filter);
    const map = new Map();
    for (const e of filtered) {
      const d = new Date(e.date);
      const key = d.toDateString();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    }
    for (const list of map.values()) list.sort((a, b) => new Date(a.date) - new Date(b.date));
    return [...map.entries()].sort((a, b) => new Date(a[0]) - new Date(b[0]));
  }, [events, filter]);

  const todayKey = new Date().toDateString();

  return (
    <main className="news-page">
      <div className="news-head">
        <h2 className="section-title" style={{ margin: 0 }}>This week's economic calendar</h2>
        <div className="impact-filters">
          {[
            ["all", "All"],
            ["red", "Red"],
            ["orange", "Orange"],
            ["green", "Green"],
          ].map(([key, label]) => (
            <button
              key={key}
              className={`impact-filter ${key} ${filter === key ? "on" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {err && <p className="sidebar-err">{err}</p>}

      {byDay.map(([day, list]) => (
        <section key={day} className="news-day">
          <h3 className={`news-day-title ${day === todayKey ? "today" : ""}`}>
            {day === todayKey ? "Today — " : ""}
            {new Date(day).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}
          </h3>
          <div className="news-list">
            {list.map((e, i) => {
              const idx = `${day}-${i}`;
              const open = openIdx === idx;
              return (
                <div key={idx} className={`news-event ${open ? "open" : ""}`}>
                  <button className="news-event-row" onClick={() => setOpenIdx(open ? null : idx)}>
                    <i className={`dot ${impactColor(e.impact)}`} />
                    <span className="news-time mono">
                      {new Date(e.date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    </span>
                    <span className="news-cur mono">{e.country}</span>
                    <span className="news-title">{e.title}</span>
                    <span className="news-caret">{open ? "▾" : "▸"}</span>
                  </button>
                  {open && (
                    <div className="news-detail">
                      <div className="news-figures mono">
                        {e.forecast && <span>Forecast: <b>{e.forecast}</b></span>}
                        {e.previous && <span>Previous: <b>{e.previous}</b></span>}
                        <span>Impact: <b className={impactColor(e.impact)}>{e.impact}</b></span>
                      </div>
                      <p className="news-explain">{explainEvent(e.title, e.impact)}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <p className="news-source mono">Source: ForexFactory weekly feed · refreshed every 15 min</p>
    </main>
  );
}
