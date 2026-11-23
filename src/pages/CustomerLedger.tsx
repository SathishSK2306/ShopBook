import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, FileText, MoreHorizontal, Pencil, Trash2, MessageCircle, Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { addMonths, fmtDate, fmtShort, fmtMonth, inr, monthOf, periodRange, todayStr } from '../lib/format';
import { ledgerWithBalance } from '../lib/calc';
import { customerStatementPdf, savePdf, sharePdfWhatsApp } from '../lib/pdf';
import { CATEGORY_LABEL, type LedgerEntry, type LedgerType } from '../lib/types';
import { Button, Card, Empty, Field, IconButton, Modal, PageHeader, Segmented, cx, errToast, toast, useBusy } from '../components/ui';
import { CustomerForm } from './Accounts';

export default function CustomerLedger() {
  const { id } = useParams();
  const { db, remove, patch, shop } = useStore();
  const { isOwner } = useAuth();
  const nav = useNavigate();
  const [period, setPeriod] = useState('all'); // 'all' or YYYY-MM
  const [entry, setEntry] = useState<{ type: LedgerType; row?: LedgerEntry } | null>(null);
  const [menu, setMenu] = useState(false);
  const [editCustomer, setEditCustomer] = useState(false);
  const c = db.customers.find((x) => x.id === id);

  const range = period === 'all' ? null : periodRange('month', `${period}-01`);
  const led = useMemo(() => (c ? ledgerWithBalance(c, db.ledger_entries, range?.from, range?.to) : null), [c, db.ledger_entries, range?.from, range?.to]);
  if (!c || !led) return <PageHeader back="/accounts" title="Customer not found" />;

  const dispatched = led.rows.filter((r) => r.entry.type === 'dispatch').reduce((a, r) => a + Number(r.entry.amount), 0);
  const received = led.rows.filter((r) => r.entry.type === 'payment').reduce((a, r) => a + Number(r.entry.amount), 0);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthOf(todayStr()), -i));

  const buildPdf = () => customerStatementPdf({
    shop,
    customer: { name: c.name, phone: c.phone, address: c.address, category: CATEGORY_LABEL[c.category] },
    period: range ? `Statement for ${range.label}` : `Full statement up to ${fmtDate(todayStr())}`,
    opening: led.opening, dispatched, received, closing: led.closing,
    rows: led.rows.map(({ entry: e, balance }) => ({
      date: e.date,
      description: [e.type === 'dispatch' ? 'Goods dispatched' : `Payment received${e.mode ? ` (${e.mode})` : ''}`, e.reference, e.description !== 'Goods dispatched' && e.description !== 'Payment received' ? e.description : '']
        .filter(Boolean).join(' · '),
      debit: e.type === 'dispatch' ? Number(e.amount) : 0,
      credit: e.type === 'payment' ? Number(e.amount) : 0,
      balance,
    })),
  });
  const fileName = `${c.name.replace(/[^a-z0-9]+/gi, '_')}_statement${range ? '_' + period : ''}.pdf`;

  const share = async () => {
    try {
      const msg = `Dear ${c.name},\nYour account statement from ${shop.name}.\nPrevious balance: ${inr(led.opening)}\nGoods: ${inr(dispatched)}\nPaid: ${inr(received)}\n*Pending balance: ${inr(led.closing)}*\nPlease verify. Thank you!`;
      const r = await sharePdfWhatsApp(buildPdf(), fileName, c.phone, msg);
      if (r === 'downloaded') toast('PDF downloaded — attach it in the WhatsApp chat');
    } catch (e) { errToast(e); }
  };

  const delCustomer = async () => {
    const n = db.ledger_entries.filter((e) => e.customer_id === c.id).length;
    if (!confirm(`Delete ${c.name}${n ? ` and all ${n} transactions` : ''}? This cannot be undone.`)) return;
    try {
      // Stock entries keep their history; only the link to this customer is cleared.
      for (const m of db.stock_movements.filter((m) => m.customer_id === c.id))
        await patch('stock_movements', m.id, { customer_id: null, ledger_entry_id: null });
      for (const e of db.ledger_entries.filter((e) => e.customer_id === c.id)) await remove('ledger_entries', e.id);
      await remove('customers', c.id);
      toast('Customer deleted');
      nav('/accounts');
    } catch (e) { errToast(e); }
  };

  return (
    <div className="pb-20 md:pb-0">
      <PageHeader back="/accounts" title={c.name} subtitle={<span className="uppercase">{CATEGORY_LABEL[c.category]}{c.phone ? ` · +91 ${c.phone}` : ''}</span>}
        right={isOwner && (
          <div className="relative">
            <IconButton title="More" onClick={() => setMenu(!menu)}><MoreHorizontal size={22} /></IconButton>
            {menu && (
              <div className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-2xl bg-white shadow-xl" onMouseLeave={() => setMenu(false)}>
                <button className="flex w-full items-center gap-2 px-4 py-3 text-left font-bold hover:bg-slate-50" onClick={() => { setMenu(false); setEditCustomer(true); }}><Pencil size={16} /> Edit customer</button>
                <button className="flex w-full items-center gap-2 px-4 py-3 text-left font-bold text-bad hover:bg-bad-soft" onClick={() => { setMenu(false); delCustomer(); }}><Trash2 size={16} /> Delete customer</button>
              </div>
            )}
          </div>
        )} />

      <Card className="p-5">
        <div className="grid grid-cols-3 gap-3">
          <div><div className="text-sm font-bold text-slate-500">{range ? 'Opening Bal.' : 'Opening Bal.'}</div><div className="font-black num">{inr(led.opening)}</div></div>
          <div><div className="text-sm font-bold text-slate-500">Goods Sent</div><div className="font-black num">{inr(dispatched)}</div></div>
          <div className="text-right"><div className="text-sm font-bold text-slate-500">Paid</div><div className="font-black text-good num">{inr(received)}</div></div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
          <div className="font-bold text-slate-500">{led.closing < 0 ? 'Advance paid' : 'Pending Balance'}</div>
          <div className={cx('text-3xl font-black num md:text-4xl', led.closing > 0 ? 'text-bad' : 'text-good')}>{inr(Math.abs(led.closing))}</div>
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="outline" size="lg" icon={<FileText className="text-bad" size={20} />} onClick={() => savePdf(buildPdf(), fileName)}>Download PDF</Button>
        <Button size="lg" variant="whatsapp" icon={<MessageCircle size={20} />} onClick={share}>WhatsApp</Button>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <h2 className="font-black">Transactions</h2>
        <select className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="all">All time</option>
          {months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
        </select>
      </div>

      {led.rows.length === 0 ? (
        <Card className="mt-3"><Empty title="No transactions" text="Add a dispatch or payment using the buttons below." /></Card>
      ) : (
        <Card className="mt-3 divide-y divide-slate-100 px-5">
          {[...led.rows].reverse().map(({ entry: e, balance }) => {
            const pay = e.type === 'payment';
            return (
              <div key={e.id} onClick={isOwner ? () => setEntry({ type: e.type, row: e }) : undefined}
                className={cx('flex items-center gap-3 py-4', isOwner && 'cursor-pointer')}>
                <div className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', pay ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad')}>
                  {pay ? <ArrowDown size={20} /> : <ArrowUp size={20} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-black">{pay ? 'Payment received' : 'Goods dispatched'}</div>
                  <div className="truncate text-sm text-slate-500">{fmtShort(e.date)}{pay && e.mode ? ` · ${e.mode}` : ''}{e.reference ? ` · ${e.reference}` : ''}</div>
                  {e.description && e.description !== 'Payment received' && e.description !== 'Goods dispatched' && <div className="truncate text-xs text-slate-400">{e.description}</div>}
                </div>
                <div className="text-right">
                  <div className={cx('font-black num', pay ? 'text-good' : 'text-bad')}>{pay ? '−' : '+'} {inr(Number(e.amount))}</div>
                  <div className="text-sm text-slate-500 num">Bal {inr(balance)}</div>
                </div>
                {isOwner && <Pencil size={15} className="hidden shrink-0 text-slate-300 sm:block" />}
              </div>
            );
          })}
        </Card>
      )}

      <div className="fixed inset-x-0 bottom-[68px] z-30 grid grid-cols-2 gap-3 bg-gradient-to-t from-page via-page to-transparent px-4 pb-3 pt-6 md:static md:mt-5 md:bg-none md:p-0">
        <Button variant="green" size="lg" icon={<Plus size={20} />} onClick={() => setEntry({ type: 'payment' })}>Payment</Button>
        <Button size="lg" icon={<Plus size={20} />} onClick={() => setEntry({ type: 'dispatch' })}>Dispatch</Button>
      </div>

      {entry && <EntryForm customerId={c.id} customerName={c.name} type={entry.type} row={entry.row} onClose={() => setEntry(null)} />}
      {editCustomer && <CustomerForm customer={c} onClose={() => setEditCustomer(false)} />}
    </div>
  );
}

function EntryForm({ customerId, customerName, type, row, onClose }: { customerId: string; customerName: string; type: LedgerType; row?: LedgerEntry; onClose: () => void }) {
  const { db, create, patch, remove, notify } = useStore();
  const [t, setT] = useState<LedgerType>(row?.type ?? type);
  const [f, setF] = useState({
    date: row?.date ?? todayStr(), amount: row ? String(row.amount) : '', mode: row?.mode || 'Cash',
    reference: row?.reference ?? '', description: row?.description ?? '',
  });
  const [busy, run] = useBusy();
  const pay = t === 'payment';
  const linked = row && db.stock_movements.find((m) => m.ledger_entry_id === row.id);

  const save = () => run(async () => {
    const amount = Number(f.amount);
    if (!amount || amount <= 0) throw new Error('Enter amount');
    const data = {
      customer_id: customerId, date: f.date, type: t, amount, mode: pay ? f.mode : '',
      reference: f.reference.trim(), description: f.description.trim() || (pay ? 'Payment received' : 'Goods dispatched'),
    };
    if (row) await patch('ledger_entries', row.id, data);
    else {
      await create('ledger_entries', data);
      notify(pay ? 'payment_received' : 'goods_dispatched',
        `${pay ? 'Payment received' : 'Goods dispatched'}: ${inr(amount)} ${pay ? 'from' : 'to'} ${customerName}${pay ? ` (${f.mode})` : ''}.`);
    }
    toast(row ? 'Entry updated' : pay ? 'Payment saved' : 'Dispatch saved');
    onClose();
  });
  const del = () => run(async () => {
    if (!row || !confirm('Delete this transaction? The balance will be recalculated.')) return;
    if (linked) await patch('stock_movements', linked.id, { ledger_entry_id: null });
    await remove('ledger_entries', row.id);
    toast('Transaction deleted');
    onClose();
  });

  return (
    <Modal open onClose={onClose} title={row ? 'Edit transaction' : pay ? 'Add payment' : 'Add dispatch'}
      footer={<>
        {row && <Button variant="outline" className="text-bad" icon={<Trash2 size={18} />} onClick={del} disabled={busy}>Delete</Button>}
        <Button variant={pay ? 'green' : 'primary'} className="flex-1" loading={busy} onClick={save}>Save</Button>
      </>}>
      <div className="space-y-4">
        {row && <Segmented value={t} onChange={setT} options={[{ value: 'payment', label: 'Payment' }, { value: 'dispatch', label: 'Dispatch' }]} />}
        <div className="rounded-xl bg-white p-3 text-sm font-bold text-slate-600 shadow-card">{customerName}</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={pay ? 'Payment date' : 'Dispatch date'}><input type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label={pay ? 'Amount received' : 'Goods value'}>
            <input className="field text-lg font-black" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="₹0" autoFocus={!row} />
          </Field>
        </div>
        {pay && (
          <Field label="Payment mode">
            <Segmented value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={['Cash', 'UPI', 'Bank', 'Cheque'].map((m) => ({ value: m, label: m }))} />
          </Field>
        )}
        <Field label={pay ? 'Reference (UTR / cheque no.)' : 'Invoice no.'}><input className="field" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder={pay ? '' : 'Inv #1182'} /></Field>
        <Field label="Description"><input className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Optional note" /></Field>
        {linked && <p className="text-xs text-slate-500">This entry was created from a stock dispatch. Deleting it keeps the stock entry.</p>}
      </div>
    </Modal>
  );
}
