/** All automatic calculations live here: stock balances, customer balances and salary. */
import { daysInMonth } from './format';
import type { Attendance, Customer, Employee, LedgerEntry, Product, SalaryAdvance, StockMovement } from './types';

// ---------- Stock: Opening + Received − Dispatched = Closing ----------
export interface StockLine {
  product: Product;
  openCases: number; openQty: number;
  inCases: number; inQty: number; inAmount: number;
  outCases: number; outQty: number; outAmount: number;
  closeCases: number; closeQty: number;
}

/** Product-wise stock for a date range. Without `from`, opening = product's opening stock. Without `to`, includes everything. */
export function stockLines(products: Product[], moves: StockMovement[], from?: string, to?: string): StockLine[] {
  const map = new Map<string, StockLine>();
  for (const p of products) {
    const oc = Number(p.opening_cases) || 0;
    map.set(p.id, {
      product: p, openCases: oc, openQty: oc * p.items_per_case,
      inCases: 0, inQty: 0, inAmount: 0, outCases: 0, outQty: 0, outAmount: 0, closeCases: 0, closeQty: 0,
    });
  }
  for (const m of moves) {
    const l = map.get(m.product_id);
    if (!l) continue;
    if (to && m.date > to) continue;
    const sign = m.type === 'in' ? 1 : -1;
    if (from && m.date < from) { l.openCases += sign * m.cases; l.openQty += sign * m.quantity; continue; }
    const value = (Number(m.amount) || 0) - (Number(m.discount) || 0); // after a walk-in discount
    if (m.type === 'in') { l.inCases += m.cases; l.inQty += m.quantity; l.inAmount += value; }
    else { l.outCases += m.cases; l.outQty += m.quantity; l.outAmount += value; }
  }
  for (const l of map.values()) {
    l.closeCases = l.openCases + l.inCases - l.outCases;
    l.closeQty = l.openQty + l.inQty - l.outQty;
  }
  return [...map.values()].sort((a, b) => a.product.name.localeCompare(b.product.name));
}

export function stockTotals(lines: StockLine[]) {
  return lines.reduce(
    (t, l) => ({
      openCases: t.openCases + l.openCases, openQty: t.openQty + l.openQty,
      inCases: t.inCases + l.inCases, inQty: t.inQty + l.inQty, inAmount: t.inAmount + l.inAmount,
      outCases: t.outCases + l.outCases, outQty: t.outQty + l.outQty, outAmount: t.outAmount + l.outAmount,
      closeCases: t.closeCases + l.closeCases, closeQty: t.closeQty + l.closeQty,
    }),
    { openCases: 0, openQty: 0, inCases: 0, inQty: 0, inAmount: 0, outCases: 0, outQty: 0, outAmount: 0, closeCases: 0, closeQty: 0 },
  );
}

export const isLow = (l: StockLine) => l.closeCases <= (Number(l.product.low_stock_cases) || 0);

// ---------- Accounts ----------
// One balance per account: what is pending between the shop and that party.
//  - Customer (Local / North): Dispatch adds (they owe us), Payment received reduces.
//  - Factory / supplier: Purchase adds (we owe them), Payment made reduces.
// Balance = Opening + Goods + GST + Packing − Commission − Discount − Payments.

/** Factories are suppliers: the shop buys from them (Purchase) and pays them. */
export const isFactory = (c: Pick<Customer, 'category'>) => c.category === 'factory';

/** The parts of one ledger entry. Old entries without charges count as 0. */
export function entryParts(e: LedgerEntry) {
  const n = (v: unknown) => Number(v) || 0;
  if (e.type === 'payment') return { goods: 0, gst: 0, packing: 0, commission: 0, discount: 0, paid: n(e.amount) };
  return { goods: n(e.amount), gst: n(e.gst), packing: n(e.packing), commission: n(e.commission), discount: n(e.discount), paid: 0 };
}
/** What an entry adds (goods + GST + packing). */
export const entryDebit = (e: LedgerEntry) => { const p = entryParts(e); return p.goods + p.gst + p.packing; };
/** What an entry takes off (payment, or commission + discount on a dispatch / purchase). */
export const entryCredit = (e: LedgerEntry) => { const p = entryParts(e); return p.paid + p.commission + p.discount; };
/** Net value of a dispatch / purchase: goods + GST + packing − commission − discount. */
export const entryNet = (e: LedgerEntry) => entryDebit(e) - entryCredit(e);
/** How much the entry changes the customer's balance (+ owes more, − owes less). */
export const entryEffect = (e: LedgerEntry) => entryDebit(e) - entryCredit(e);

export interface Balance {
  opening: number;
  /** Total debit: goods + GST + packing. */
  dispatched: number;
  goods: number; gst: number; packing: number;
  /** Part of goods that came from purchases (factory). */
  purchased: number;
  commission: number; discount: number;
  /** Payments received. */
  received: number;
  closing: number;
  lastPaid: string | null;
}

export function customerBalance(c: Customer, entries: LedgerEntry[], from?: string, to?: string): Balance {
  let opening = Number(c.opening_balance) || 0;
  const t = { goods: 0, purchased: 0, gst: 0, packing: 0, commission: 0, discount: 0, received: 0 };
  let lastPaid: string | null = null;
  for (const e of entries) {
    if (e.customer_id !== c.id) continue;
    if (to && e.date > to) continue;
    if (e.type === 'payment' && (!lastPaid || e.date > lastPaid)) lastPaid = e.date;
    if (from && e.date < from) { opening += entryEffect(e); continue; }
    const p = entryParts(e);
    t.goods += p.goods; t.gst += p.gst; t.packing += p.packing; t.commission += p.commission; t.discount += p.discount; t.received += p.paid;
    if (e.type === 'purchase') t.purchased += p.goods;
  }
  const dispatched = t.goods + t.gst + t.packing;
  return { opening, dispatched, ...t, closing: opening + dispatched - t.commission - t.discount - t.received, lastPaid };
}

/** Ledger rows in date order with a running balance. */
export function ledgerWithBalance(c: Customer, entries: LedgerEntry[], from?: string, to?: string) {
  const mine = entries
    .filter((e) => e.customer_id === c.id)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  let bal = Number(c.opening_balance) || 0;
  const rows: { entry: LedgerEntry; balance: number }[] = [];
  let opening = bal;
  for (const e of mine) {
    if (to && e.date > to) break;
    bal += entryEffect(e);
    if (from && e.date < from) { opening = bal; continue; }
    rows.push({ entry: e, balance: bal });
  }
  return { opening, rows, closing: bal };
}

/**
 * How one entry is applied to the balance it meets.
 * Balance > 0 = customer owes us (due). Balance < 0 = customer has paid extra (advance).
 *  - Payment: first clears the due amount, the rest is kept as advance.
 *    e.g. due ₹1,75,000, paid ₹5,00,000 → adjusted ₹1,75,000, advance ₹3,25,000.
 *  - Dispatch: first uses up any advance, the rest becomes due.
 */
export interface EntrySplit { before: number; after: number; adjusted: number; advance: number; fromAdvance: number; due: number }
export function splitEntry(type: LedgerEntry['type'], amount: number, before: number): EntrySplit {
  if (type === 'payment') {
    const adjusted = Math.min(Math.max(before, 0), amount);
    return { before, after: before - amount, adjusted, advance: amount - adjusted, fromAdvance: 0, due: 0 };
  }
  const fromAdvance = Math.min(Math.max(-before, 0), amount);
  return { before, after: before + amount, adjusted: 0, advance: 0, fromAdvance, due: amount - fromAdvance };
}

type Money = (n: number) => string;

/** One-line explanation of a split, e.g. "Adjusted ₹1,75,000 against balance · Advance ₹3,25,000". Empty when nothing special happened. */
export function splitText(s: EntrySplit, money: Money) {
  if (s.adjusted > 0 && s.advance > 0) return `Adjusted ${money(s.adjusted)} against balance · Advance ${money(s.advance)}`;
  if (s.advance > 0) return `Kept as advance ${money(s.advance)}`;
  if (s.fromAdvance > 0 && s.due > 0) return `${money(s.fromAdvance)} taken from advance · ${money(s.due)} due`;
  if (s.fromAdvance > 0) return `Taken from advance ${money(s.fromAdvance)}`;
  return '';
}

/** Money with the advance shown as such instead of a minus sign. */
export const balText = (b: number, money: Money) => (b < 0 ? `${money(-b)} (advance)` : money(b));

/** Balance in words: positive = due, negative = advance. */
export const balanceKind = (b: number) => (b > 0 ? 'Due' : b < 0 ? 'Advance' : 'Settled');

/** Outstanding (sum of dues) and advances held (sum of credits), kept apart so one does not hide the other. */
export function splitTotals(balances: number[]) {
  return balances.reduce((t, b) => (b > 0 ? { ...t, due: t.due + b } : { ...t, advance: t.advance - b }), { due: 0, advance: 0 });
}

// ---------- Salary ----------
export interface SalaryCalc {
  full: number; half: number; leave: number; unmarked: number; days: number;
  rate: number; // per-day rate
  lines: { label: string; amount: number; kind: 'base' | 'minus' | 'plus' | 'zero' }[];
  payable: number;
}

/**
 * Monthly: salary − (leave × day rate) − (half × day rate / 2), where day rate = salary ÷ days in month.
 * Daily:   (full × wage) + (half × wage / 2). Leave days are not counted.
 */
export function salaryFor(emp: Employee, attendance: Attendance[], month: string): SalaryCalc {
  const rows = attendance.filter((a) => a.employee_id === emp.id && a.date.startsWith(month));
  const full = rows.filter((a) => a.status === 'full').length;
  const half = rows.filter((a) => a.status === 'half').length;
  const leave = rows.filter((a) => a.status === 'leave').length;
  const days = daysInMonth(month);
  const unmarked = Math.max(0, days - full - half - leave);
  const salary = Number(emp.salary) || 0;
  const r2 = (n: number) => Math.round(n * 100) / 100;

  if (emp.pay_type === 'monthly') {
    const rate = salary / days;
    const leaveDed = r2(leave * rate);
    const halfDed = r2(half * (rate / 2));
    return {
      full, half, leave, unmarked, days, rate,
      lines: [
        { label: 'Fixed salary', amount: salary, kind: 'base' },
        { label: `Leave ${leave} × ${fmt(rate)}`, amount: leaveDed, kind: 'minus' },
        { label: `Half day ${half} × ${fmt(rate / 2)}`, amount: halfDed, kind: 'minus' },
      ],
      payable: Math.round(salary - leaveDed - halfDed),
    };
  }
  const fullAmt = full * salary, halfAmt = r2(half * (salary / 2));
  return {
    full, half, leave, unmarked, days, rate: salary,
    lines: [
      { label: `Full day ${full} × ${fmt(salary)}`, amount: fullAmt, kind: 'plus' },
      { label: `Half day ${half} × ${fmt(salary / 2)}`, amount: halfAmt, kind: 'plus' },
      { label: `Leave ${leave} (not counted)`, amount: 0, kind: 'zero' },
    ],
    payable: Math.round(fullAmt + halfAmt),
  };
}
const fmt = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Math.round(n * 100) / 100)}`;

// ---------- Warehouse rooms ----------
export interface RoomItem { product: Product; cases: number; qty: number }
export interface RoomStock { room: string; cases: number; qty: number; items: RoomItem[]; lastDate: string }

/** "a-12 ", "A-12" and "Room No A-12" are the same room. */
export const roomKey = (r: string) => r.trim().replace(/^room\s*(no\.?)?\s*[:#-]?\s*/i, '').replace(/\s+/g, ' ').toUpperCase();

/**
 * Cases in each room, from the Room No typed on Stock In (+) and Stock Out (−) entries.
 * `unassigned` is stock with no room: opening stock and entries saved without a Room No.
 */
export function roomStock(products: Product[], moves: StockMovement[]) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const rooms = new Map<string, { lastDate: string; items: Map<string, RoomItem> }>();
  for (const m of moves) {
    const key = roomKey(m.room_no || '');
    const p = byId.get(m.product_id);
    if (!key || !p) continue;
    const r = rooms.get(key) ?? { lastDate: '', items: new Map() };
    rooms.set(key, r);
    if (m.date > r.lastDate) r.lastDate = m.date;
    const it = r.items.get(p.id) ?? { product: p, cases: 0, qty: 0 };
    r.items.set(p.id, it);
    const sign = m.type === 'in' ? 1 : -1;
    it.cases += sign * m.cases;
    it.qty += sign * m.quantity;
  }
  const list: RoomStock[] = [...rooms].map(([room, r]) => {
    const items = [...r.items.values()].filter((i) => i.cases !== 0).sort((a, b) => b.cases - a.cases || a.product.name.localeCompare(b.product.name));
    return { room, lastDate: r.lastDate, items, cases: items.reduce((a, i) => a + i.cases, 0), qty: items.reduce((a, i) => a + i.qty, 0) };
  }).sort((a, b) => Number(a.cases <= 0) - Number(b.cases <= 0) || a.room.localeCompare(b.room, undefined, { numeric: true })); // empty rooms last

  // Whatever the Stock page shows that is not in any room.
  const inRooms = new Map<string, number>();
  for (const r of list) for (const i of r.items) inRooms.set(i.product.id, (inRooms.get(i.product.id) || 0) + i.cases);
  const unassigned: RoomItem[] = stockLines(products, moves)
    .map((l) => { const cases = l.closeCases - (inRooms.get(l.product.id) || 0); return { product: l.product, cases, qty: cases * l.product.items_per_case }; })
    .filter((i) => i.cases !== 0);
  return { rooms: list, unassigned };
}

// ---------- Transaction titles ----------
/** "Goods purchased" / "Goods dispatched" / "Payment made" (factory) / "Payment received". */
export function entryTitle(e: LedgerEntry, factory: boolean) {
  if (e.type === 'payment') return factory ? 'Payment made' : 'Payment received';
  return e.type === 'purchase' ? 'Goods purchased' : 'Goods dispatched';
}
/** Descriptions that only repeat the title are not shown twice. */
export const DEFAULT_TEXTS = ['Goods dispatched', 'Goods purchased', 'Payment received', 'Payment made', 'Goods received (Inward)'];
export const entryNote = (e: LedgerEntry) => (DEFAULT_TEXTS.includes(e.description) ? '' : e.description.replace(/^Goods received \(Inward\): /, ''));

// ---------- Employee advances ----------
/** Advance given − amount taken back = still to recover. */
export function advanceBalance(employeeId: string, list: SalaryAdvance[]) {
  let given = 0, deducted = 0;
  for (const a of list) {
    if (a.employee_id !== employeeId) continue;
    if (a.type === 'given') given += Number(a.amount) || 0; else deducted += Number(a.amount) || 0;
  }
  return { given, deducted, pending: given - deducted };
}
