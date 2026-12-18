import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown } from 'lucide-react';
import { useStore } from '../lib/store';
import { csPcs, fmtDate, inr, monthOf, num, periodRange, rs, todayStr, type PeriodKind } from '../lib/format';
import { customerBalance, entryNote, entryParts, salaryFor, splitTotals, stockLines, stockTotals } from '../lib/calc';
import { reportPdf, savePdf } from '../lib/pdf';
import { CATEGORY_LABEL, type Category, type DB } from '../lib/types';
import { Button, Card, Chip, Field, PageHeader, Segmented, cx } from '../components/ui';

type Tab = 'stock' | 'accounts' | 'transactions' | 'attendance';
type Money = (n: number) => string;
interface Report {
  title: string;
  head: string[];
  body: string[][];
  foot?: string[];
  summary: { label: string; value: string; tone?: 'good' | 'bad' }[];
  right: number[];
  landscape?: boolean;
}

export default function Reports() {
  const { db, shop } = useStore();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'stock';
  const [kind, setKind] = useState<PeriodKind>(tab === 'attendance' ? 'month' : 'day');
  const [anchor, setAnchor] = useState(todayStr());
  const [cat, setCat] = useState<Category | 'all'>('all');
  const [onlyDue, setOnlyDue] = useState(false);
  const [customer, setCustomer] = useState('');

  const effKind: PeriodKind = tab === 'attendance' ? 'month' : kind;
  const period = periodRange(effKind, anchor);

  const build = (money: Money): Report => {
    if (tab === 'stock') return stockReport(db, period.from, period.to);
    if (tab === 'accounts') return accountsReport(db, period.from, period.to, cat, onlyDue, money);
    if (tab === 'transactions') return txReport(db, period.from, period.to, cat, customer, money);
    return attendanceReport(db, monthOf(anchor), money);
  };
  const report = useMemo(() => build(inr), [db, tab, period.from, period.to, cat, onlyDue, customer, anchor]); // eslint-disable-line

  const download = () => {
    const r = build(rs);
    const tone = (t?: 'good' | 'bad'): [number, number, number] | undefined => (t === 'good' ? [22, 163, 106] : t === 'bad' ? [229, 72, 63] : undefined);
    savePdf(reportPdf({
      shop, title: r.title, subtitle: `Period: ${period.label}`, head: r.head, body: r.body, foot: r.foot,
      summary: r.summary.map((s) => ({ label: s.label, value: s.value, color: tone(s.tone) })), rightAlign: r.right, landscape: r.landscape,
    }), `${r.title.replace(/[^a-z0-9]+/gi, '_')}_${period.from}.pdf`);
  };

  return (
    <div>
      <PageHeader title="Reports" right={<Button icon={<FileDown size={18} />} onClick={download}>PDF</Button>} />

      <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4">
        {([['stock', 'Stock'], ['accounts', 'Accounts / Outstanding'], ['transactions', 'Transactions'], ['attendance', 'Attendance & Salary']] as const).map(([v, l]) => (
          <Chip key={v} active={tab === v} onClick={() => setParams({ tab: v })}>{l}</Chip>
        ))}
      </div>

      <Card className="mt-4 grid gap-4 p-4 md:grid-cols-[1fr_auto] md:items-end">
        {tab !== 'attendance' ? (
          <Field label="Period">
            <Segmented value={kind} onChange={setKind}
              options={[{ value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }, { value: 'year', label: 'Yearly' }]} />
          </Field>
        ) : <div className="text-sm font-bold text-slate-500">Monthly attendance &amp; salary</div>}
        <Field label={effKind === 'month' ? 'Month' : effKind === 'year' ? 'Year (any date)' : 'Date'}>
          {effKind === 'month'
            ? <input type="month" className="field" value={monthOf(anchor)} onChange={(e) => e.target.value && setAnchor(`${e.target.value}-01`)} />
            : <input type="date" className="field" value={anchor} onChange={(e) => e.target.value && setAnchor(e.target.value)} />}
        </Field>
        {(tab === 'accounts' || tab === 'transactions') && (
          <div className="flex flex-wrap items-center gap-2 md:col-span-2">
            {(['all', 'local', 'north', 'factory'] as const).map((c) => (
              <Chip key={c} active={cat === c} onClick={() => { setCat(c); setCustomer(''); }}>{c === 'all' ? 'All categories' : CATEGORY_LABEL[c]}</Chip>
            ))}
            {tab === 'accounts' && <label className="ml-2 flex items-center gap-2 text-sm font-bold"><input type="checkbox" className="h-4 w-4 accent-brand" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} /> Only outstanding</label>}
            {tab === 'transactions' && (
              <select className="field h-10 py-0 md:ml-auto md:w-64" value={customer} onChange={(e) => setCustomer(e.target.value)}>
                <option value="">All customers</option>
                {db.customers.filter((c) => cat === 'all' || c.category === cat).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </div>
        )}
      </Card>

      <div className="mt-4">
        <div className="mb-3 px-1"><div className="text-lg font-black">{report.title}</div><div className="text-sm font-bold text-slate-500">{period.label}</div></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {report.summary.map((s) => (
            <Card key={s.label} className="p-4">
              <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500">{s.label}</div>
              <div className={cx('mt-1 text-xl font-black num', s.tone === 'good' && 'text-good', s.tone === 'bad' && 'text-bad')}>{s.value}</div>
            </Card>
          ))}
        </div>

        <Card className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-500">
                {report.head.map((h, i) => <th key={h} className={cx('px-4 py-3 font-extrabold', report.right.includes(i) && 'text-right')}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {report.body.length === 0 && <tr><td colSpan={report.head.length} className="px-4 py-10 text-center text-slate-500">No records for this period</td></tr>}
              {report.body.map((row, ri) => (
                <tr key={ri} className="border-b border-slate-50 hover:bg-slate-50/60">
                  {row.map((cell, i) => <td key={i} className={cx('px-4 py-3 num', i === 0 && 'font-bold', report.right.includes(i) && 'text-right')}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
            {report.foot && report.body.length > 0 && (
              <tfoot>
                <tr className="bg-brand-soft font-black">
                  {report.foot.map((cell, i) => <td key={i} className={cx('px-4 py-3 num', report.right.includes(i) && 'text-right')}>{cell}</td>)}
                </tr>
              </tfoot>
            )}
          </table>
        </Card>
      </div>
    </div>
  );
}

// ---------------- report builders ----------------
function stockReport(db: DB, from: string, to: string): Report {
  const lines = stockLines(db.products, db.stock_movements, from, to);
  const t = stockTotals(lines);
  // Per product: "2 cs + 5 pcs / 29" (loose pieces shown); totals across products in cases.
  const cq = (c: number, q: number, perCase?: number) => `${perCase ? csPcs(c, perCase) : `${num(c)} cs`} / ${num(q)}`;
  return {
    title: 'Stock Report',
    head: ['Product', 'Company', 'Opening', 'Received', 'Dispatched', 'Closing'],
    body: lines.map((l) => { const k = l.product.items_per_case; return [l.product.name, l.product.company, cq(l.openCases, l.openQty, k), cq(l.inCases, l.inQty, k), cq(l.outCases, l.outQty, k), cq(l.closeCases, l.closeQty, k)]; }),
    foot: ['Total', '', cq(t.openCases, t.openQty), cq(t.inCases, t.inQty), cq(t.outCases, t.outQty), cq(t.closeCases, t.closeQty)],
    summary: [
      { label: 'Opening (cs)', value: num(t.openCases) },
      { label: 'Received (cs)', value: num(t.inCases), tone: 'good' },
      { label: 'Dispatched (cs)', value: num(t.outCases), tone: 'bad' },
      { label: 'Closing (cs)', value: num(t.closeCases) },
    ],
    right: [2, 3, 4, 5],
    landscape: true,
  };
}

function accountsReport(db: DB, from: string, to: string, cat: Category | 'all', onlyDue: boolean, money: Money): Report {
  const rows = db.customers
    .filter((c) => cat === 'all' || c.category === cat)
    .map((c) => ({ c, b: customerBalance(c, db.ledger_entries, from, to) }))
    .filter((r) => !onlyDue || r.b.closing > 0)
    .sort((a, b) => a.c.category.localeCompare(b.c.category) || b.b.closing - a.b.closing);
  const sum = (k: 'opening' | 'goods' | 'gst' | 'packing' | 'commission' | 'discount' | 'dispatched' | 'received' | 'closing') => rows.reduce((a, r) => a + r.b[k], 0);
  const totals = splitTotals(rows.map((r) => r.b.closing));
  const adv = (n: number) => (n < 0 ? `${money(-n)} Adv` : money(n));
  return {
    title: `${cat === 'all' ? 'All' : CATEGORY_LABEL[cat]} Accounts — Outstanding Report`,
    head: ['Account', 'Category', 'Phone', 'Opening', 'Goods', 'GST', 'Packing', 'Commission', 'Discount', 'Paid', 'Closing'],
    body: rows.map(({ c, b }) => [c.name, CATEGORY_LABEL[c.category], c.phone, adv(b.opening), money(b.goods), money(b.gst), money(b.packing), money(b.commission), money(b.discount), money(b.received), adv(b.closing)]),
    foot: [`Total (${rows.length})`, '', '', adv(sum('opening')), money(sum('goods')), money(sum('gst')), money(sum('packing')), money(sum('commission')), money(sum('discount')), money(sum('received')), adv(sum('closing'))],
    summary: [
      { label: 'Opening balance', value: money(sum('opening')) },
      { label: 'Goods + GST + Packing', value: money(sum('dispatched')), tone: 'bad' },
      { label: 'Commission + Discount + Paid', value: money(sum('commission') + sum('discount') + sum('received')), tone: 'good' },
      { label: 'Outstanding (due)', value: money(totals.due), tone: 'bad' },
      ...(totals.advance > 0 ? [{ label: 'Advance held', value: money(totals.advance), tone: 'good' as const }] : []),
    ],
    right: [3, 4, 5, 6, 7, 8, 9, 10],
    landscape: true,
  };
}

function txReport(db: DB, from: string, to: string, cat: Category | 'all', customerId: string, money: Money): Report {
  const cmap = new Map(db.customers.map((c) => [c.id, c]));
  const rows = db.ledger_entries
    .filter((e) => e.date >= from && e.date <= to)
    .filter((e) => { const c = cmap.get(e.customer_id); return !!c && (cat === 'all' || c.category === cat) && (!customerId || c.id === customerId); })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  const t = rows.reduce((acc, e) => {
    const p = entryParts(e);
    return { goods: acc.goods + p.goods, gst: acc.gst + p.gst, packing: acc.packing + p.packing, commission: acc.commission + p.commission, discount: acc.discount + p.discount, paid: acc.paid + p.paid };
  }, { goods: 0, gst: 0, packing: 0, commission: 0, discount: 0, paid: 0 });
  const cell = (n: number) => (n ? money(n) : '');
  const debit = t.goods + t.gst + t.packing, credit = t.commission + t.discount + t.paid;
  const typeName = { dispatch: 'Dispatch', purchase: 'Purchase', payment: 'Payment' } as const;
  return {
    title: customerId ? `Transactions — ${cmap.get(customerId)?.name}` : 'Transaction Report',
    head: ['Date', 'Account', 'Category', 'Type', 'Details', 'Goods', 'GST', 'Packing', 'Commission', 'Discount', 'Paid'],
    body: rows.map((e) => {
      const c = cmap.get(e.customer_id)!;
      const p = entryParts(e);
      return [fmtDate(e.date), c.name, CATEGORY_LABEL[c.category], typeName[e.type] ?? e.type,
        [e.mode, e.reference, entryNote(e)].filter(Boolean).join(' · '),
        cell(p.goods), cell(p.gst), cell(p.packing), cell(p.commission), cell(p.discount), cell(p.paid)];
    }),
    foot: [`${rows.length} entries`, '', '', '', '', money(t.goods), money(t.gst), money(t.packing), money(t.commission), money(t.discount), money(t.paid)],
    summary: [
      { label: 'Entries', value: String(rows.length) },
      { label: 'Goods + GST + Packing', value: money(debit), tone: 'bad' },
      { label: 'Commission + Discount + Paid', value: money(credit), tone: 'good' },
      { label: 'Net change', value: money(debit - credit) },
    ],
    right: [5, 6, 7, 8, 9, 10],
    landscape: true,
  };
}

function attendanceReport(db: DB, month: string, money: Money): Report {
  const emps = db.employees.filter((e) => e.active || db.attendance.some((a) => a.employee_id === e.id && a.date.startsWith(month)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const rows = emps.map((e) => {
    const s = salaryFor(e, db.attendance, month);
    const paid = db.salary_payments.find((p) => p.employee_id === e.id && p.month === month);
    return { e, s, paid };
  });
  const total = rows.reduce((a, r) => a + r.s.payable, 0);
  const paidAmt = rows.reduce((a, r) => a + (r.paid ? Number(r.paid.amount) : 0), 0);
  const sum = (k: 'full' | 'half' | 'leave') => rows.reduce((a, r) => a + r.s[k], 0);
  return {
    title: 'Attendance & Salary Report',
    head: ['Employee', 'Type', 'Rate', 'Full', 'Half', 'Leave', 'Payable', 'Paid'],
    body: rows.map(({ e, s, paid }) => [e.name, e.pay_type === 'monthly' ? 'Monthly' : 'Daily', money(e.salary), String(s.full), String(s.half), String(s.leave), money(s.payable),
      paid ? `${money(paid.amount)} on ${fmtDate(paid.paid_on)}` : 'Pending']),
    foot: ['Total', '', '', String(sum('full')), String(sum('half')), String(sum('leave')), money(total), money(paidAmt)],
    summary: [
      { label: 'Full days', value: String(sum('full')), tone: 'good' },
      { label: 'Half days', value: String(sum('half')) },
      { label: 'Leave days', value: String(sum('leave')), tone: 'bad' },
      { label: 'Total payable', value: money(total) },
    ],
    right: [2, 3, 4, 5, 6, 7],
    landscape: true,
  };
}
