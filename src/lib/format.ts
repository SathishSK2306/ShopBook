const inrFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** ₹1,23,456 (Indian digit grouping) */
export const inr = (n: number) => `₹${inrFmt.format(Math.round((n || 0) * 100) / 100)}`;
/** PDF-safe money (the built-in PDF fonts have no ₹ glyph) */
export const rs = (n: number) => `Rs. ${inrFmt.format(Math.round((n || 0) * 100) / 100)}`;
export const num = (n: number) => inrFmt.format(n || 0);

const pad = (n: number) => String(n).padStart(2, '0');
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toISO(new Date());
export const parseISO = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
export const monthOf = (s: string) => s.slice(0, 7);
export const daysInMonth = (month: string) => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const addMonths = (month: string, n: number) => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const fmtDate = (s: string) => { const d = parseISO(s); return `${pad(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
export const fmtShort = (s: string) => { const d = parseISO(s); return `${pad(d.getDate())} ${MON[d.getMonth()]}`; };
export const fmtLong = (s: string) => { const d = parseISO(s); return `${DOW[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
export const dow = (s: string) => DOW[parseISO(s).getDay()];
export const fmtMonth = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MON[mm - 1]} ${y}`; };
export const fmtMonthFull = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MONTH_FULL[mm - 1]} ${y}`; };

export type PeriodKind = 'day' | 'week' | 'month' | 'year';
export interface Period { from: string; to: string; label: string }
export function periodRange(kind: PeriodKind, anchor: string): Period {
  const d = parseISO(anchor);
  if (kind === 'day') return { from: anchor, to: anchor, label: fmtDate(anchor) };
  if (kind === 'week') {
    const offset = (d.getDay() + 6) % 7; // weeks start Monday
    const from = addDays(anchor, -offset), to = addDays(from, 6);
    return { from, to, label: `${fmtDate(from)} – ${fmtDate(to)}` };
  }
  if (kind === 'month') {
    const m = monthOf(anchor);
    return { from: `${m}-01`, to: `${m}-${pad(daysInMonth(m))}`, label: fmtMonthFull(m) };
  }
  const y = d.getFullYear();
  return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Year ${y}` };
}

export const initials = (name: string) =>
  name.trim().split(/\s+/).filter((w) => /^[a-z]/i.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

/** UUID that also works on plain-http LAN addresses (crypto.randomUUID needs a secure context). */
export const uid = (): string => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && window.isSecureContext) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
};

export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export const cleanPhone = (p: string) => p.replace(/\D/g, '');
/** wa.me needs the country code; assume India (91) for 10-digit numbers. */
export const waPhone = (p: string) => { const d = cleanPhone(p); return d.length === 10 ? `91${d}` : d; };
