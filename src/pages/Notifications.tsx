import { useEffect, useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowUp, Bell, CalendarCheck, FileText, Package, Settings, Wallet } from 'lucide-react';
import { useStore } from '../lib/store';
import { fmtDate, inr, num, todayStr, toISO } from '../lib/format';
import { stockLines, stockTotals } from '../lib/calc';
import { EVENT_LABEL } from '../lib/notify';
import type { OutboxItem } from '../lib/types';
import { Button, Card, Empty, IconButton, PageHeader, cx, errToast, toast } from '../components/ui';

const ICON: Record<string, { icon: ReactNode; tone: string }> = {
  payment_received: { icon: <ArrowDown size={18} />, tone: 'bg-good-soft text-good' },
  goods_dispatched: { icon: <ArrowUp size={18} />, tone: 'bg-bad-soft text-bad' },
  stock_in: { icon: <Package size={18} />, tone: 'bg-brand-soft text-brand' },
  low_stock: { icon: <AlertTriangle size={18} />, tone: 'bg-warn-soft text-warn' },
  attendance_saved: { icon: <CalendarCheck size={18} />, tone: 'bg-warn-soft text-warn' },
  salary_paid: { icon: <Wallet size={18} />, tone: 'bg-violet-soft text-violet' },
  daily_summary: { icon: <FileText size={18} />, tone: 'bg-slate-100 text-slate-600' },
};

const dayOf = (n: OutboxItem) => (n.created_at ? toISO(new Date(n.created_at)) : todayStr());
const timeOf = (n: OutboxItem) => (n.created_at ? new Date(n.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');

export default function Notifications() {
  const { db, notify, notifyCfg, unread, markNotificationsSeen } = useStore();
  const nav = useNavigate();
  const today = todayStr();

  // Opening this screen marks everything as seen (clears the red badge). Remember which ones were new.
  const newIds = useMemo(() => {
    const seen = new Set<string>();
    const sorted = [...db.notification_outbox].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
    sorted.slice(0, unread).forEach((n) => seen.add(n.id));
    return seen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { markNotificationsSeen(); }, [markNotificationsSeen, db.notification_outbox.length]);

  const groups = useMemo(() => {
    const list = [...db.notification_outbox].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
    const g: { day: string; items: OutboxItem[] }[] = [];
    for (const n of list) {
      const d = dayOf(n);
      if (g[g.length - 1]?.day !== d) g.push({ day: d, items: [] });
      g[g.length - 1].items.push(n);
    }
    return g;
  }, [db.notification_outbox]);

  const addSummary = async () => {
    if (!notifyCfg.events.daily_summary) { toast('Daily summary is turned off in Settings → Notifications', 'err'); return; }
    const pays = db.ledger_entries.filter((e) => e.type === 'payment' && e.date === today);
    const t = stockTotals(stockLines(db.products, db.stock_movements, today, today));
    try {
      await notify('daily_summary', `Today's summary (${fmtDate(today)}): ${inr(pays.reduce((a, e) => a + Number(e.amount), 0))} received, ${num(t.outCases)} cases dispatched, ${num(t.inCases)} cases received.`);
      toast("Today's summary added");
    } catch (e) { errToast(e); }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifications" subtitle="Updates from every entry in ShopBook"
        right={<IconButton title="Notification settings" onClick={() => nav('/settings#notifications')}><Settings size={20} /></IconButton>} />

      <div className="mb-4 flex justify-end">
        <Button variant="outline" className="w-full sm:w-auto" icon={<FileText size={18} />} onClick={addSummary}>Add today's summary</Button>
      </div>

      {!groups.length ? (
        <Card><Empty icon={<Bell />} title="No notifications yet"
          text="Payments, dispatches, stock entries, attendance and salary updates will appear here." /></Card>
      ) : groups.map((g) => (
        <div key={g.day} className="mb-4">
          <div className="mb-2 px-1 text-sm font-black text-slate-500">{g.day === today ? 'Today' : fmtDate(g.day)}</div>
          <Card className="divide-y divide-slate-100 px-3 sm:px-5">
            {g.items.map((n) => {
              const ic = ICON[n.event] ?? ICON.daily_summary;
              return (
                <div key={n.id} className="flex items-start gap-3 py-3.5">
                  <div className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', ic.tone)}>{ic.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-bold leading-snug">{n.message}</div>
                    <div className="mt-1 text-xs text-slate-500">{EVENT_LABEL[n.event] ?? n.event} · {timeOf(n)}</div>
                  </div>
                  {newIds.has(n.id) && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" title="New" />}
                </div>
              );
            })}
          </Card>
        </div>
      ))}
    </div>
  );
}
