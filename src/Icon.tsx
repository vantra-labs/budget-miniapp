import type { ReactNode } from 'react';
const paths: Record<string, ReactNode> = {
  home: <path d="m3 10 9-7 9 7v10h-6v-7H9v7H3Z"/>, history: <path d="M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l3 2"/>,
  plan: <><rect x="4" y="5" width="16" height="16" rx="4"/><path d="M8 3v4m8-4v4M4 11h16m-11 4h2m3 0h1m-6 3h2"/></>,
  plus: <path d="M12 5v14M5 12h14"/>, close: <path d="m6 6 12 12M6 18 18 6"/>, check: <path d="m5 12 4 4L19 6"/>,
  food: <path d="M3 9h18l-2 11H5ZM7 9l4-6m6 6-4-6M9 13v3m6-3v3"/>,
  coffee: <path d="M4 9h12v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4ZM16 10h2a3 3 0 0 1 0 6h-2M7 3v3m6-3v3"/>,
  road: <><rect x="5" y="3" width="14" height="17" rx="4"/><path d="M5 12h14M8 20v2m8-2v2M8 16h1m6 0h1M9 7h6"/></>,
  saving: <><path d="M5 10c1-4 5-5 9-4l4-2v5l3 3v4h-3l-2 4h-3v-3h-3v3H7l-2-4H3v-5ZM8 3h5"/><circle cx="16" cy="11" r=".6"/></>,
  work: <><rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V4h8v3M3 12c5 3 13 3 18 0m-9 0v4"/></>,
  other: <><rect x="4" y="4" width="6" height="6" rx="2"/><rect x="14" y="4" width="6" height="6" rx="2"/><rect x="4" y="14" width="6" height="6" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/></>,
  health: <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/>, phone: <><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/></>,
  bag: <><rect x="4" y="7" width="16" height="14" rx="3"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></>, play: <><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4Z"/></>,
  repeat: <path d="m17 2 4 4-4 4M21 6H7a4 4 0 0 0-4 4m4 12-4-4 4-4M3 18h14a4 4 0 0 0 4-4"/>, book: <path d="M12 5C8 2 3 4 3 4v16s5-2 9 1c4-3 9-1 9-1V4s-5-2-9 1Zm0 0v16"/>,
  gift: <><rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13m0-13C3 8 5 0 9 4l3 4c9 0 7-8 3-4Z"/></>,
  card: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/></>, lock: <><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/></>,
  income: <path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>, withdrawal: <path d="M12 17V3m-5 5 5-5 5 5M4 17v4h16v-4"/>,
};
export function Icon({ name }: { name: string }) { return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name] ?? paths.other}</svg>; }
