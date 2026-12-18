import { useMemo, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Plus, Package, Pencil, Trash2 } from 'lucide-react';
import { useStore } from '../lib/store';
import { csPcs, fmtDate, inr, num, todayStr } from '../lib/format';
import { isLow, stockLines, stockTotals } from '../lib/calc';
import type { Product, StockMovement } from '../lib/types';
import { Avatar, Badge, Button, Card, Chip, Empty, Field, Modal, PageHeader, SearchBox, Segmented, cx, errToast, toast, useBusy } from '../components/ui';

export default function Stock() {
  const { db } = useStore();
  const nav = useNavigate();
  const [tab, setTab] = useState<'products' | 'entries'>('products');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'company'>('all');
  const [editing, setEditing] = useState<Product | null | 'new'>(null);

  const lines = useMemo(() => stockLines(db.products, db.stock_movements), [db.products, db.stock_movements]);
  const totals = stockTotals(lines);
  const shown = lines.filter((l) => {
    const s = q.toLowerCase();
    if (s && !`${l.product.name} ${l.product.company}`.toLowerCase().includes(s)) return false;
    return filter !== 'low' || isLow(l);
  });
  const groups = filter === 'company'
    ? Object.entries(shown.reduce<Record<string, typeof shown>>((g, l) => ((g[l.product.company || 'Other'] ||= []).push(l), g), {})).sort(([a], [b]) => a.localeCompare(b))
    : [['', shown] as const];

  return (
    <div>
      <PageHeader title="Stock" right={<Button className="hidden md:inline-flex" icon={<Plus size={18} />} onClick={() => setEditing('new')}>Add product</Button>} />

      <div className="grid grid-cols-2 gap-3">
        <Button variant="green" size="lg" icon={<ArrowDown size={22} />} onClick={() => nav('/stock/in')}>Stock In</Button>
        <Button variant="red" size="lg" icon={<ArrowUp size={22} />} onClick={() => nav('/stock/out')}>Stock Out</Button>
      </div>

      <Card className="mt-4 grid grid-cols-3 divide-x divide-slate-200 py-4 text-center">
        <div><div className="text-2xl font-black num md:text-3xl">{db.products.length}</div><div className="text-sm font-bold text-slate-500">Products</div></div>
        <div><div className="text-2xl font-black num md:text-3xl">{num(totals.closeCases)}</div><div className="text-sm font-bold text-slate-500">Cases</div></div>
        <div><div className="text-2xl font-black num md:text-3xl">{num(totals.closeQty)}</div><div className="text-sm font-bold text-slate-500">Pieces</div></div>
      </Card>

      <Segmented className="mt-4 md:max-w-sm" value={tab} onChange={setTab}
        options={[{ value: 'products', label: 'Products' }, { value: 'entries', label: 'Entries' }]} />

      {tab === 'products' ? (
        <>
          <div className="mt-4"><SearchBox value={q} onChange={setQ} placeholder="Search product or company…" /></div>
          <div className="scrollbar-none mt-3 flex gap-2 overflow-x-auto">
            <Chip active={filter === 'all'} onClick={() => setFilter('all')}>All</Chip>
            <Chip active={filter === 'low'} onClick={() => setFilter('low')}>Low stock ({lines.filter(isLow).length})</Chip>
            <Chip active={filter === 'company'} onClick={() => setFilter('company')}>By company</Chip>
          </div>

          {shown.length === 0 ? (
            <Card className="mt-4"><Empty icon={<Package />} title={db.products.length ? 'No matching products' : 'No products yet'}
              text="Add your products with company name and items per case." action={<Button icon={<Plus size={18} />} onClick={() => setEditing('new')}>Add product</Button>} /></Card>
          ) : groups.map(([company, ls]) => (
            <div key={company} className="mt-4">
              {company && <div className="mb-2 px-1 text-sm font-black uppercase tracking-wide text-slate-500">{company}</div>}
              <Card className="divide-y divide-slate-100 px-5">
                {ls.map((l) => (
                  <Link key={l.product.id} to={`/stock/product/${l.product.id}`} className="flex items-center gap-4 py-4">
                    <Avatar name={l.product.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 truncate font-black">{l.product.name} {isLow(l) && <Badge tone="bad">Low</Badge>}</div>
                      <div className="truncate text-sm text-slate-500">{l.product.company} · {l.product.items_per_case} / case</div>
                    </div>
                    <div className="text-right">
                      <div className={cx('font-black num', isLow(l) ? 'text-bad' : '')}>{csPcs(l.closeCases, l.product.items_per_case)}</div>
                      <div className="text-sm text-slate-500 num">{num(l.closeQty)} pcs</div>
                    </div>
                  </Link>
                ))}
              </Card>
            </div>
          ))}
        </>
      ) : <Entries />}

      <button onClick={() => setEditing('new')} aria-label="Add product"
        className="fixed bottom-24 right-5 z-30 grid h-16 w-16 place-items-center rounded-3xl bg-brand text-white shadow-xl shadow-brand/30 md:hidden"><Plus size={30} /></button>

      {editing && <ProductForm product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Day-wise list of stock entries with edit/delete. */
function Entries() {
  const { db } = useStore();
  const [date, setDate] = useState(todayStr());
  const rows = db.stock_movements.filter((m) => m.date === date).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  return (
    <div className="mt-4">
      <Field label="Date"><input type="date" className="field md:max-w-xs" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <MovementList rows={rows} emptyText={`No stock entries on ${fmtDate(date)}`} />
    </div>
  );
}

export function MovementList({ rows, emptyText, showProduct = true }: { rows: StockMovement[]; emptyText: string; showProduct?: boolean }) {
  const { db, remove } = useStore();
  const nav = useNavigate();
  const del = async (m: StockMovement) => {
    if (!confirm('Delete this stock entry? Stock balance will be recalculated.')) return;
    try {
      await remove('stock_movements', m.id);
      if (m.ledger_entry_id && db.ledger_entries.some((e) => e.id === m.ledger_entry_id)) await remove('ledger_entries', m.ledger_entry_id);
      toast('Entry deleted');
    } catch (e) { errToast(e); }
  };
  if (!rows.length) return <Card className="mt-4"><Empty title="Nothing here" text={emptyText} /></Card>;
  return (
    <Card className="mt-4 divide-y divide-slate-100 px-5">
      {rows.map((m) => {
        const p = db.products.find((x) => x.id === m.product_id);
        const IN = m.type === 'in';
        return (
          <div key={m.id} className="flex items-center gap-3 py-4">
            <div className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', IN ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad')}>
              {IN ? <ArrowDown size={20} /> : <ArrowUp size={20} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-black">{showProduct ? p?.name ?? 'Deleted product' : IN ? 'Goods received' : 'Goods dispatched'}</div>
              <div className="truncate text-sm text-slate-500">{fmtDate(m.date)}{m.room_no ? ` · Room ${m.room_no}` : ''}{m.party ? ` · ${m.party}` : ''}</div>
            </div>
            <div className="text-right">
              <div className={cx('font-black num', IN ? 'text-good' : 'text-bad')}>{IN ? '+' : '−'} {csPcs(m.cases, m.items_per_case)}</div>
              <div className="text-xs text-slate-500 num">{num(m.quantity)} pcs{m.amount ? ` · ${inr(m.amount - (Number(m.discount) || 0))}` : ''}{Number(m.discount) ? ` (disc. ${inr(Number(m.discount))})` : ''}</div>
            </div>
            <div className="flex flex-col gap-1">
              <button title="Edit" onClick={() => nav(`/stock/${m.type}?edit=${m.id}`)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand"><Pencil size={16} /></button>
              <button title="Delete" onClick={() => del(m)} className="rounded-lg p-1.5 text-slate-400 hover:bg-bad-soft hover:text-bad"><Trash2 size={16} /></button>
            </div>
          </div>
        );
      })}
    </Card>
  );
}

export function ProductForm({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { create, patch, db } = useStore();
  const [f, setF] = useState({
    name: product?.name ?? '', company: product?.company ?? '',
    items_per_case: String(product?.items_per_case ?? ''), opening_cases: String(product?.opening_cases ?? '0'),
    low_stock_cases: String(product?.low_stock_cases ?? '10'),
  });
  const [busy, run] = useBusy();
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const companies = [...new Set(db.products.map((p) => p.company).filter(Boolean))];

  const save = () => run(async () => {
    const ipc = parseInt(f.items_per_case);
    if (!f.name.trim()) throw new Error('Enter product name');
    if (!ipc || ipc < 1) throw new Error('Items per case must be at least 1');
    const row = { name: f.name.trim(), company: f.company.trim(), items_per_case: ipc, opening_cases: Number(f.opening_cases) || 0, low_stock_cases: Number(f.low_stock_cases) || 0 };
    if (product) await patch('products', product.id, row); else await create('products', row);
    toast(product ? 'Product updated' : 'Product added');
    onClose();
  });

  return (
    <Modal open onClose={onClose} title={product ? 'Edit product' : 'Add product'}
      footer={<><Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button><Button className="flex-1" loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Product name"><input className="field" value={f.name} onChange={set('name')} placeholder="e.g. Detergent Bar" autoFocus /></Field>
        <Field label="Company name">
          <input className="field" list="companies" value={f.company} onChange={set('company')} placeholder="e.g. Rin" />
          <datalist id="companies">{companies.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Items per case"><input className="field" inputMode="numeric" value={f.items_per_case} onChange={set('items_per_case')} placeholder="50" /></Field>
          <Field label="Low stock alert (cs)"><input className="field" inputMode="numeric" value={f.low_stock_cases} onChange={set('low_stock_cases')} /></Field>
        </div>
        <Field label="Opening stock (cases)" hint="Stock already in the shop before you started using ShopBook.">
          <input className="field" inputMode="decimal" value={f.opening_cases} onChange={set('opening_cases')} />
        </Field>
      </div>
    </Modal>
  );
}
