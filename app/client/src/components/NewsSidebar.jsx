import { useEffect, useState } from "react";
import { impactColor } from "../newsUtils.js";

export default function NewsSidebar({ open, onClose }) {
  const [events, setEvents] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    fetch("/api/news")
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setErr(d.error);
        else { setErr(""); setEvents(d.events || []); }
      })
      .catch(() => setErr("Couldn't load the calendar"));
  }, [open]);

  const now = new Date();
  const todays = events
    .filter((e) => {
      const d = new Date(e.date);
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date));

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} />}
      <aside className={`news-sidebar ${open ? "open" : ""}`}>
        <div className="sidebar-head">
          <h2>Today's calendar</h2>
          <button className="sidebar-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="folder-legend mono">
          <span><i className="dot red" /> High</span>
          <span><i className="dot orange" /> Medium</span>
          <span><i className="dot green" /> Low</span>
        </div>
        {err && <p className="sidebar-err">{err}</p>}
        {!err && todays.length === 0 && <p className="sidebar-empty">No scheduled events today.</p>}
        <div className="sidebar-events">
          {todays.map((e, i) => (
            <div className="side-event" key={i}>
              <i className={`dot ${impactColor(e.impact)}`} />
              <div className="side-event-body">
                <div className="side-event-title">{e.title}</div>
                <div className="side-event-meta mono">
                  {e.country} · {new Date(e.date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  {e.forecast ? ` · fcst ${e.forecast}` : ""}
                </div>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}
