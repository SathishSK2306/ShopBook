import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Bell, CloudUpload, FileText, Package, Settings, Users, Wallet, AlertTriangle } from 'lucide-react';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { addDays, csPcs, fmtDate, fmtLong, greeting, inr, num, todayStr } from '../lib/format';
import { customerBalance, isLow, splitTotals, stockLines, stockTotals } from '../lib/calc';
import { Card, IconButton, cx } from '../components/ui';

export default function Dashboard() {
  const { db, setting, unread: pendingNotif } = useStore();
  const { user } = useAuth();
  const nav = useNavigate();
  const today = todayStr();

  const s = useMemo(() => {
    const current = stockLines(db.products, db.stock_movements);
    const todayLines = stockTotals(stockLines(db.products, db.stock_movements, today, today));
    const totals = stockTotals(current);
    const low = current.filter(isLow);
    // 14-day trend of closing cases
    const trend = Array.from({ length: 14 }, (_, i) => stockTotals(stockLines(db.products, db.stock_movements, undefined, addDays(today, i - 13))).closeCases);

    const byCat = { local: 0, north: 0, factory: 0 } as Record<string, number>;
    const balances = db.customers.map((c) => ({ c, b: customerBalance(c, db.ledger_entries).closing }));
    for (const { c, b } of balances) if (b > 0) byCat[c.category] += b; // dues only; advances listed separately
    // Outstanding = what customers owe the shop. Factory balances are what the shop owes, so they are kept apart.
    const { due: outstanding, advance: advanceHeld } = splitTotals(balances.filter((x) => x.c.category !== 'factory').map((x) => x.b));
    const payToday = db.ledger_entries.filter((e) => e.type === 'payment' && e.date === today);

    const activeEmp = db.employees.filter((e) => e.active);
    const att = db.attendance.filter((a) => a.date === today && activeEmp.some((e) => e.id === a.employee_id));
    const full = att.filter((a) => a.status === 'full').length, half = att.filter((a) => a.status === 'half').length, leave = att.filter((a) => a.status === 'leave').length;
    return { todayLines, totals, low, trend, byCat, outstanding, advanceHeld, payToday, activeEmp, full, half, leave };
  }, [db, today]);

  const backup = setting('backup');

  return (
    <div>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-slate-500">{fmtLong(today)}</div>
          <h1 className="h1">{greeting()}, {user?.name}</h1>
        </div>
        <div className="flex gap-2">
          <IconButton title="Notifications" onClick={() => nav('/notifications')}>
            <span className="relative"><Bell size={20} />{pendingNotif > 0 && <span className="absolute -right-2.5 -top-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1 text-[10px] font-black text-white">{pendingNotif > 99 ? '99+' : pendingNotif}</span>}</span>
          </IconButton>
          <IconButton title="Settings" onClick={() => nav('/settings')} className="md:hidden"><Settings size={20} /></IconButton>
        </div>
      </div>

      {/* Module tiles */}
      <div className="grid grid-cols-3 gap-3 md:gap-4">
        {[
          { to: '/stock', t: 'Stock', d: `${db.products.length} products`, i: Package, c: 'from-[#3b6fe0] to-[#4f86f0]' },
          { to: '/accounts', t: 'Accounts', d: `${db.customers.length} customers`, i: Wallet, c: 'from-[#16a36a] to-[#29bf80]' },
          { to: '/staff', t: 'Staff', d: `${s.activeEmp.length} employees`, i: Users, c: 'from-[#ea7a1c] to-[#f39b3b]' },
        ].map((m) => (
          <Link key={m.to} to={m.to} className={cx('rounded-2xl bg-gradient-to-br p-4 text-white shadow-card transition hover:-translate-y-0.5 md:p-5', m.c)}>
            <m.i size={26} />
            <div className="mt-4 font-black md:text-lg">{m.t}</div>
            <div className="text-xs text-white/85 md:text-sm">{m.d}</div>
          </Link>
        ))}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-600"><ArrowDown size={18} className="text-good" /> Today Received</div>
          <div className="mt-2 text-3xl font-black num">{num(s.todayLines.inCases)} <span className="text-base text-slate-500">cases</span></div>
          <div className="text-sm text-slate-500">{num(s.todayLines.inQty)} pcs</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-600"><ArrowUp size={18} className="text-bad" /> Today Dispatched</div>
          <div className="mt-2 text-3xl font-black num">{num(s.todayLines.outCases)} <span className="text-base text-slate-500">cases</span></div>
          <div className="text-sm text-slate-500">{num(s.todayLines.outQty)} pcs</div>
        </Card>
        <Link to="/stock" className="relative overflow-hidden rounded-2xl bg-ink p-5 text-white shadow-card md:col-span-2">
          <div className="text-sm font-extrabold uppercase tracking-wide text-white/60">Available stock</div>
          <div className="mt-1 text-3xl font-black num md:text-4xl">{num(s.totals.closeCases)} cases</div>
          <div className="text-sm text-white/70">{num(s.totals.closeQty)} total pieces</div>
          <Sparkline values={s.trend} />
        </Link>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5" onClick={() => nav('/accounts')}>
          <div className="text-sm font-bold text-slate-600">Total Outstanding</div>
          <div className="mt-1 text-2xl font-black text-bad num">{inr(s.outstanding)}</div>
          <div className="mt-1 text-xs text-slate-500">Local {inr(s.byCat.local)} · North {inr(s.byCat.north)}</div>
          {s.byCat.factory > 0 && <div className="mt-1 text-xs font-bold text-brand">To pay factories {inr(s.byCat.factory)}</div>}
          {s.advanceHeld > 0 && <div className="mt-1 text-xs font-bold text-good">Advance held {inr(s.advanceHeld)}</div>}
        </Card>
        <Card className="p-5" onClick={() => nav('/reports?tab=transactions')}>
          <div className="text-sm font-bold text-slate-600">Payments Today</div>
          <div className="mt-1 text-2xl font-black text-good num">{inr(s.payToday.reduce((a, e) => a + Number(e.amount), 0))}</div>
          <div className="mt-1 text-xs text-slate-500">from {new Set(s.payToday.map((e) => e.customer_id)).size} customers</div>
        </Card>
        <Card className="p-5 md:col-span-2" onClick={() => nav('/staff')}>
          <div className="flex items-center justify-between">
            <div className="font-black">Attendance Today</div>
            <div className="font-black text-brand">{s.full + s.half} / {s.activeEmp.length} present</div>
          </div>
          <div className="mt-3 flex h-3 gap-1 overflow-hidden rounded-full bg-slate-100">
            {s.activeEmp.length > 0 && (
              <>
                <div className="bg-good" style={{ width: `${(s.full / s.activeEmp.length) * 100}%` }} />
                <div className="bg-warn" style={{ width: `${(s.half / s.activeEmp.length) * 100}%` }} />
                <div className="bg-bad" style={{ width: `${(s.leave / s.activeEmp.length) * 100}%` }} />
              </>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-bold text-slate-600">
            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-good" />Full {s.full}</span>
            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-warn" />Half {s.half}</span>
            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-bad" />Leave {s.leave}</span>
            {s.activeEmp.length - s.full - s.half - s.leave > 0 && <span className="text-slate-400">Not marked {s.activeEmp.length - s.full - s.half - s.leave}</span>}
          </div>
        </Card>
      </div>

      {s.low.length > 0 && (
        <Card className="mt-4 p-5">
          <div className="mb-3 flex items-center gap-2 font-black text-bad"><AlertTriangle size={18} /> Low stock ({s.low.length})</div>
          <div className="flex flex-wrap gap-2">
            {s.low.map((l) => (
              <Link key={l.product.id} to={`/stock/product/${l.product.id}`} className="rounded-xl bg-bad-soft px-3 py-2 text-sm font-bold text-bad">
                {l.product.name} · {csPcs(l.closeCases, l.product.items_per_case)}
              </Link>
            ))}
          </div>
        </Card>
      )}

      <div className="mt-4 grid grid-cols-2 gap-4">
        <Card className="flex items-center gap-3 p-4" onClick={() => nav('/reports')}>
          <FileText className="text-brand" size={22} /><span className="font-black">Reports &amp; PDF</span>
        </Card>
        <Card className="flex items-center gap-3 p-4" onClick={() => nav('/settings#backup')}>
          <CloudUpload className="text-brand" size={22} />
          <span className="font-black">Backup · <span className={backup?.last_at ? 'text-good' : 'text-warn'}>{backup?.last_at ? fmtDate(backup.last_at.slice(0, 10)) : 'Not yet'}</span></span>
        </Card>
      </div>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 180},${56 - ((v - min) / range) * 50}`).join(' ');
  return (
    <svg viewBox="-4 0 188 60" className="absolute bottom-5 right-5 hidden h-16 w-48 sm:block" aria-hidden>
      <polyline points={pts} fill="none" stroke="#7b96ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
