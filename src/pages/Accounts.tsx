import { useMemo, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Wallet } from 'lucide-react';
import { useStore } from '../lib/store';
import { fmtShort, inr, monthOf, todayStr } from '../lib/format';
import { customerBalance, splitTotals } from '../lib/calc';
import { CATEGORY_LABEL, type Category, type Customer } from '../lib/types';
import { Avatar, Button, Card, Empty, Field, Modal, PageHeader, SearchBox, Segmented, cx, toast, useBusy } from '../components/ui';

const CATS: Category[] = ['local', 'north', 'factory'];
const TAB_KEY = 'shopbook-accounts-tab';

export default function Accounts() {
  const { db } = useStore();
  const [cat, setCat] = useState<Category>(() => (sessionStorage.getItem(TAB_KEY) as Category) || 'local');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const changeCat = (c: Category) => { setCat(c); sessionStorage.setItem(TAB_KEY, c); };

  const list = useMemo(() => db.customers.map((c) => ({ c, b: customerBalance(c, db.ledger_entries) })), [db.customers, db.ledger_entries]);
  const inCat = list.filter((x) => x.c.category === cat);
  const { due: outstanding, advance: advanceHeld } = splitTotals(inCat.map((x) => x.b.closing));
  const month = monthOf(todayStr());
  const ids = new Set(inCat.map((x) => x.c.id));
  const receivedMonth = db.ledger_entries.filter((e) => e.type === 'payment' && ids.has(e.customer_id) && e.date.startsWith(month)).reduce((a, e) => a + Number(e.amount), 0);

  const factory = cat === 'factory';
  const s = q.trim().toLowerCase();
  const shown = (s ? list.filter((x) => `${x.c.name} ${x.c.phone}`.toLowerCase().includes(s)) : inCat)
    .sort((a, b) => b.b.closing - a.b.closing);

  return (
    <div>
      <PageHeader title="Accounts" right={<Button className="hidden md:inline-flex" variant="green" icon={<Plus size={18} />} onClick={() => setAdding(true)}>{cat === 'factory' ? 'Add factory' : 'Add customer'}</Button>} />

      <Segmented value={cat} onChange={changeCat}
        options={CATS.map((c) => ({ value: c, label: `${CATEGORY_LABEL[c]} · ${list.filter((x) => x.c.category === c).length}` }))} />

      {/* Factories are suppliers: their balance is what the shop has to pay them. */}
      <div className={cx('mt-4 rounded-2xl bg-gradient-to-br p-6 text-white shadow-card', factory ? 'from-[#2f4fd8] to-[#1f3bb3]' : 'from-[#16a36a] to-[#0f8455]')}>
        <div className="text-sm font-extrabold uppercase tracking-wide text-white/80">{factory ? 'Factory — total to pay' : `${CATEGORY_LABEL[cat]} — total outstanding`}</div>
        <div className="mt-1 text-4xl font-black num">{inr(outstanding)}</div>
        <div className="mt-2 text-sm text-white/90">{factory ? 'Paid this month' : 'Received this month'} <b>{inr(receivedMonth)}</b>{advanceHeld > 0 && <> · {factory ? 'Advance paid' : 'Advance held'} <b>{inr(advanceHeld)}</b></>}</div>
        {factory && <div className="mt-2 text-xs text-white/80">Stock In entries for a factory are added here automatically as purchases.</div>}
      </div>

      <div className="mt-4"><SearchBox value={q} onChange={setQ} placeholder="Search customer name / phone (all categories)…" /></div>

      {shown.length === 0 ? (
        <Card className="mt-4"><Empty icon={<Wallet />} title={s ? 'No customer found' : `No ${CATEGORY_LABEL[cat]} customers yet`}
          action={<Button variant="green" icon={<Plus size={18} />} onClick={() => setAdding(true)}>Add customer</Button>} /></Card>
      ) : (
        <Card className="mt-4 divide-y divide-slate-100 px-5">
          {shown.map(({ c, b }) => (
            <Link key={c.id} to={`/accounts/${c.id}`} className="flex items-center gap-4 py-4">
              <Avatar name={c.name} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-black">{c.name}</div>
                <div className="truncate text-sm text-slate-500">
                  {s && <span className="font-bold">{CATEGORY_LABEL[c.category]} · </span>}
                  {b.lastPaid ? `Last paid ${fmtShort(b.lastPaid)}` : 'No payments yet'}
                </div>
              </div>
              <div className="text-right">
                <div className={cx('font-black num', b.closing > 0 ? 'text-bad' : 'text-good')}>{inr(Math.abs(b.closing))}</div>
                <div className="text-sm text-slate-500">{b.closing > 0 ? (c.category === 'factory' ? 'To pay' : 'Due') : b.closing < 0 ? 'Advance' : 'Settled'}</div>
              </div>
            </Link>
          ))}
        </Card>
      )}

      <button onClick={() => setAdding(true)} aria-label="Add customer"
        className="fixed bottom-24 right-5 z-30 grid h-16 w-16 place-items-center rounded-3xl bg-good text-white shadow-xl shadow-good/30 md:hidden"><Plus size={30} /></button>

      {adding && <CustomerForm customer={null} defaultCategory={cat} onClose={() => setAdding(false)} />}
    </div>
  );
}

export function CustomerForm({ customer, defaultCategory, onClose }: { customer: Customer | null; defaultCategory?: Category; onClose: () => void }) {
  const { create, patch } = useStore();
  const [f, setF] = useState({
    name: customer?.name ?? '', category: customer?.category ?? defaultCategory ?? 'local',
    phone: customer?.phone ?? '', address: customer?.address ?? '', opening_balance: String(customer?.opening_balance ?? '0'),
  });
  const [busy, run] = useBusy();
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('Enter customer name');
    const row = { name: f.name.trim(), category: f.category as Category, phone: f.phone.trim(), address: f.address.trim(), opening_balance: Number(f.opening_balance) || 0 };
    if (customer) await patch('customers', customer.id, row); else await create('customers', row);
    toast(customer ? 'Customer updated' : 'Customer added');
    onClose();
  });
  return (
    <Modal open onClose={onClose} title={customer ? 'Edit customer' : 'Add customer'}
      footer={<><Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button><Button variant="green" className="flex-1" loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Customer / shop name"><input className="field" value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Category">
          <Segmented value={f.category} onChange={(v) => setF({ ...f, category: v })} options={CATS.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
        </Field>
        <Field label="Mobile number (for WhatsApp)"><input className="field" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="98400 12345" /></Field>
        <Field label="Address / details"><textarea className="field min-h-[80px]" value={f.address} onChange={set('address')} /></Field>
        <Field label="Previous / opening balance (₹)" hint={f.category === 'factory' ? 'Amount you already owe this factory from your old notebook.' : 'Amount the customer already owes from your old notebook.'}>
          <input className="field" inputMode="decimal" value={f.opening_balance} onChange={set('opening_balance')} />
        </Field>
      </div>
    </Modal>
  );
}
