// Minimal inline SVG icons for the nav tabs
const base = { width: 17, height: 17, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };

export const IconChart = () => (
  <svg {...base}>
    <path d="M7 4v4M7 8h-2v7h4v-7h-2zM7 15v3" />
    <path d="M15 6v3M15 9h-2v6h4v-6h-2zM15 15v4" />
  </svg>
);

export const IconPlug = () => (
  <svg {...base}>
    <path d="M9 2v6M15 2v6" />
    <path d="M6 8h12v3a6 6 0 0 1-6 6 6 6 0 0 1-6-6V8z" />
    <path d="M12 17v5" />
  </svg>
);

export const IconJournal = () => (
  <svg {...base}>
    <rect x="4" y="4" width="16" height="17" rx="2" />
    <path d="M8 2v4M16 2v4M4 9h16" />
    <path d="M9 14l2 2 4-4" />
  </svg>
);

export const IconNews = () => (
  <svg {...base}>
    <rect x="3" y="5" width="15" height="15" rx="2" />
    <path d="M18 9h2a1 1 0 0 1 1 1v8a2 2 0 0 1-2 2H5" />
    <path d="M7 9h7M7 13h7M7 17h4" />
  </svg>
);

export const IconCalendarDot = () => (
  <svg {...base}>
    <rect x="3" y="4" width="18" height="17" rx="2" />
    <path d="M8 2v4M16 2v4M3 9h18" />
    <circle cx="12" cy="15" r="2" fill="currentColor" stroke="none" />
  </svg>
);

export const IconCopy = () => (
  <svg {...base}>
    <rect x="3" y="3" width="12" height="12" rx="2" />
    <path d="M9 15v4a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-4" />
  </svg>
);
