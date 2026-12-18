import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, AlertTriangle } from 'lucide-react';
import { useStore } from '../lib/store';
import { csPcs, inr, num, piecesToCases, qtyLine, todayStr } from '../lib/format';
import { isFactory, isLow, roomKey, stockLines } from '../lib/calc';
import type { MoveType, StockMovement } from '../lib/types';
import { Badge, Button, Card, Field, PageHeader, cx, toast, useBusy } from '../components/ui';

export default function StockEntry({ type }: { type: MoveType }) {
  const { db, create, patch, remove, notify } = useStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const editId = params.get('edit');
  const existing = editId ? db.stock_movements.find((m) => m.id === editId) : undefined;
  const IN = type === 'in';
  // The account transaction this stock entry created (Purchase for Stock In, Dispatch for Stock Out).
  const linkedTx = existing?.ledger_entry_id ? db.ledger_entries.find((e) => e.id === existing.ledger_entry_id) : undefined;
  const str = (v: unknown) => (Number(v) ? String(v) : '');

  const [f, setF] = useState({
    date: existing?.date ?? todayStr(),
    product_id: existing?.product_id ?? params.get('product') ?? '',
    // Enter by the case, or by the piece (e.g. "fund party" customers who buy loose pieces).
    unit: (existing && existing.items_per_case > 0 && Number(existing.quantity) % existing.items_per_case !== 0 ? 'piece' : 'case') as 'case' | 'piece',
    cases: existing ? String(existing.cases) : '',
    pieces: existing ? String(existing.quantity) : '',
    items_per_case: existing ? String(existing.items_per_case) : '',
    amount: existing?.amount ? String(existing.amount) : '',
    rate: '', // rate per piece; when filled, the total amount is calculated from it
    party: existing?.party ?? '',
    notes: existing?.notes ?? '',
    room_no: existing?.room_no ?? '',
    customer_id: existing?.customer_id ?? '',
    toLedger: existing ? !!existing.ledger_entry_id : true,
    // Charges on the account transaction, same as Accounts → Dispatch / Purchase.
    gst: str(linkedTx?.gst), packing: str(linkedTx?.packing), commission: str(linkedTx?.commission), discount: str(linkedTx ? linkedTx.discount : existing?.discount),
  });
  const set = (k: keyof typeof f, v: any) => setF((s) => ({ ...s, [k]: v }));
  const [busy, run] = useBusy();

  const product = db.products.find((p) => p.id === f.product_id);
  // Brand = the company name entered when the product was added.
  const brandOf = (company: string) => company.trim() || 'Other';
  const brands = useMemo(() => [...new Set(db.products.map((p) => brandOf(p.company)))].sort((a, b) => a.localeCompare(b)), [db.products]);
  const [brand, setBrand] = useState(() => (product ? brandOf(product.company) : ''));
  const brandProducts = db.products.filter((p) => !brand || brandOf(p.company) === brand).sort((a, b) => a.name.localeCompare(b.name));
  const ipc = Number(f.items_per_case || product?.items_per_case || 0);
  const byPiece = f.unit === 'piece';
  const qty = byPiece ? Math.round(Number(f.pieces) || 0) : (Number(f.cases) || 0) * ipc;
  const cases = byPiece ? piecesToCases(qty, ipc) : Number(f.cases) || 0;
  // Total = pieces × rate per piece (rounded to paise), or the total typed in directly.
  const rate = Number(f.rate) > 0 ? Number(f.rate) : 0;
  const total = rate > 0 ? Math.round(qty * rate * 100) / 100 : Number(f.amount) || 0;

  // Opening = current stock without this entry (so editing shows the right numbers)
  const opening = useMemo(() => {
    if (!product) return null;
    const moves = db.stock_movements.filter((m) => m.id !== editId);
    return stockLines([product], moves)[0];
  }, [product, db.stock_movements, editId]);
  const closing = opening ? opening.closeCases + (IN ? cases : -cases) : 0;
  const customer = db.customers.find((c) => c.id === f.customer_id);
  // Factories first on Stock In (they are the suppliers), customers first on Stock Out.
  const accounts = [...db.customers].sort((a, b) => Number(isFactory(b) === IN) - Number(isFactory(a) === IN) || a.name.localeCompare(b.name));
  const money = (v: string) => (Number(v) > 0 ? Number(v) : 0);
  const gst = money(f.gst), packing = money(f.packing), commission = money(f.commission), discount = money(f.discount);
  // Charges (GST, packing, commission) go on the account entry; discount always applies.
  const showCharges = !!customer && f.toLedger;
  const net = (showCharges ? total + gst + packing - commission : total) - discount;
  // Rooms already used, offered as suggestions in the Room No box (still typed freely).
  const rooms = useMemo(() => [...new Set(db.stock_movements.map((m) => roomKey(m.room_no || '')).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [db.stock_movements]);

  if (editId && !existing) return <div><PageHeader back="/stock" title="Entry not found" /></div>;

  const save = () => run(async () => {
    if (!product) throw new Error('Select a product');
    if (ipc <= 0) throw new Error('Enter items per case');
    if (cases <= 0) throw new Error(byPiece ? 'Enter number of pieces' : 'Enter number of cases');
    const amount = total;
    const party = customer ? customer.name : f.party.trim();
    const row: Partial<StockMovement> = {
      date: f.date, product_id: product.id, type, cases, items_per_case: ipc, quantity: qty, amount,
      party, notes: f.notes.trim(), customer_id: customer ? customer.id : null,
    };
    // Room No is sent only when filled (or being cleared), so entries keep working before the new column exists.
    const room = f.room_no.trim();
    if (room || existing?.room_no) row.room_no = room;

    // Stock In / Out with an account and an amount → ONE transaction in that account, entered here only:
    //   Stock In  → "Purchase" (goods bought, e.g. from a factory)
    //   Stock Out → "Dispatch" (goods sold to a customer)
    // It is linked to this stock entry, so the stock is never counted twice.
    let ledgerId = existing?.ledger_entry_id ?? null;
    const wantLedger = !!customer && f.toLedger && amount > 0;
    const goodsLine = `${product.name} × ${qtyLine(cases, ipc)}`;
    const hadCharges = !!(linkedTx && (Number(linkedTx.gst) || Number(linkedTx.packing) || Number(linkedTx.commission) || Number(linkedTx.discount)));
    const ledgerRow = {
      customer_id: customer?.id, date: f.date, type: IN ? ('purchase' as const) : ('dispatch' as const), amount, mode: '',
      reference: room ? `Room ${room}` : f.notes.trim(), description: goodsLine,
      // Charges are sent only when used, so plain entries keep working on an older database.
      ...(gst || packing || commission || hadCharges ? { gst, packing, commission } : {}),
      ...(discount || Number(linkedTx?.discount) ? { discount } : {}),
    };
    if (wantLedger) {
      if (ledgerId && db.ledger_entries.some((e) => e.id === ledgerId)) await patch('ledger_entries', ledgerId, ledgerRow);
      else ledgerId = (await create('ledger_entries', ledgerRow)).id;
    } else if (ledgerId) {
      if (db.ledger_entries.some((e) => e.id === ledgerId)) await remove('ledger_entries', ledgerId);
      ledgerId = null;
    }
    row.ledger_entry_id = ledgerId;
    // Discount: on the account entry when there is one, otherwise kept on the stock entry (walk-in sale).
    // Sent only when used, so entries keep working before the new column exists.
    const moveDiscount = wantLedger ? 0 : discount;
    if (moveDiscount || Number(existing?.discount)) row.discount = moveDiscount;

    if (existing) await patch('stock_movements', existing.id, row);
    else {
      await create('stock_movements', row);
      const label = `${product.name} (${brandOf(product.company)})`;
      // One fixed line per entry (shown on the Notifications screen).
      if (IN) notify('stock_in', `New stock received: ${label} – ${csPcs(cases, ipc)}${party ? ` from ${party}` : ''}${wantLedger ? ` worth ${inr(net)}` : ''}.`);
      else if (!wantLedger) notify('goods_dispatched', `Goods dispatched: ${label} – ${csPcs(cases, ipc)}${party ? ` to ${party}` : ''}${amount ? ` for ${inr(net)}` : ''}.`);
      else notify('goods_dispatched', `Goods worth ${inr(net)} have been dispatched to ${party}: ${label} – ${csPcs(cases, ipc)}.`);
      if (opening && !IN && closing <= (product.low_stock_cases || 0) && !isLow(opening))
        notify('low_stock', `Low stock alert: ${label} has only ${csPcs(closing, product.items_per_case)} left.`);
    }
    toast(existing ? 'Entry updated' : IN ? 'Stock received saved' : 'Dispatch saved');
    nav(-1);
  });

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back title={IN ? 'Stock Inward' : 'Stock Outward'}
        right={<Badge tone={IN ? 'good' : 'bad'}>{IN ? 'Goods in' : 'Goods out'}</Badge>} />

      <div className="space-y-4">
        <Field label={IN ? 'Date of arrival' : 'Date of dispatch'}>
          <input type="date" className="field h-14" value={f.date} max={todayStr()} onChange={(e) => set('date', e.target.value)} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand">
            <select className="field h-14" value={brand} onChange={(e) => {
              const b = e.target.value;
              setBrand(b);
              // Clear the product if it does not belong to the chosen brand.
              if (product && b && brandOf(product.company) !== b) setF((s) => ({ ...s, product_id: '', items_per_case: '' }));
            }}>
              <option value="">All brands</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Product">
            <select className="field h-14" value={f.product_id} onChange={(e) => {
              const p = db.products.find((x) => x.id === e.target.value);
              if (p) setBrand(brandOf(p.company));
              setF((s) => ({ ...s, product_id: e.target.value, items_per_case: p ? String(p.items_per_case) : '' }));
            }}>
              <option value="">{brand ? `Select ${brand} product…` : 'Select product…'}</option>
              {brandProducts.map((p) => (
                <option key={p.id} value={p.id}>{brand ? p.name : `${p.name} — ${brandOf(p.company)}`}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* Sold / bought by the case or by the piece (piece rate), like the Brand dropdown. */}
        <div className="grid grid-cols-2 gap-3">
          <Field label={IN ? 'Bought by' : 'Sold by'}>
            <select className="field h-14 font-bold" value={f.unit} onChange={(e) => {
              const u = e.target.value as 'case' | 'piece';
              setF((s) => ({
                ...s, unit: u,
                // Carry the quantity across when switching.
                ...(u === 'piece' ? { pieces: qty ? String(qty) : s.pieces } : { cases: cases && Number.isInteger(cases) ? String(cases) : s.cases }),
              }));
            }}>
              <option value="case">Case</option>
              <option value="piece">Piece (piece rate)</option>
            </select>
          </Field>
          {byPiece ? (
            <Field label={IN ? 'No. of pieces' : 'Pieces sold'}>
              <input className="field h-14" inputMode="numeric" value={f.pieces} onChange={(e) => set('pieces', e.target.value)} placeholder="0" />
            </Field>
          ) : (
            <Field label={IN ? 'No. of cases' : 'Cases dispatched'}>
              <input className="field h-14" inputMode="decimal" value={f.cases} onChange={(e) => set('cases', e.target.value)} placeholder="0" />
            </Field>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Items / case">
            <input className="field h-14" inputMode="numeric" value={f.items_per_case} onChange={(e) => set('items_per_case', e.target.value)} placeholder={product ? String(product.items_per_case) : '0'} />
          </Field>
          <Field label="Total quantity (auto)">
            <div className="flex h-14 flex-col justify-center rounded-xl border border-brand/20 bg-brand-soft px-4 leading-tight text-brand num">
              <b className="text-lg font-black">{num(qty)} pcs</b>
              <span className="text-xs font-bold">{byPiece ? (ipc > 0 && qty >= ipc ? `= ${csPcs(cases, ipc)}` : 'loose pieces') : `${num(cases)} cs × ${num(ipc)}`}</span>
            </div>
          </Field>
        </div>

        <Field label={IN ? 'Purchased from (factory / account)' : 'Customer'}>
          <select className="field h-14" value={f.customer_id} onChange={(e) => set('customer_id', e.target.value)}>
            <option value="">{IN ? 'Other / not in accounts' : 'Walk-in / not in accounts'}</option>
            {accounts.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.category})</option>
            ))}
          </select>
        </Field>
        {!customer && (
          <Field label={IN ? 'Received from (details)' : 'Customer / order details'}>
            <input className="field h-14" value={f.party} onChange={(e) => set('party', e.target.value)} placeholder={IN ? 'Name, bill no…' : 'Name, order no…'} />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={byPiece ? 'Piece rate (₹ per piece)' : 'Rate per piece'}>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg">₹</span>
              <input className="field h-14 pl-9" inputMode="decimal" value={f.rate} onChange={(e) => set('rate', e.target.value)} placeholder="0" />
            </div>
          </Field>
          <Field label={IN ? 'Purchase amount' : 'Goods value'}>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg">₹</span>
              {/* With a rate the total is automatic; typing a total instead clears the rate. */}
              <input className={cx('field h-14 pl-9', rate > 0 && 'bg-brand-soft font-black text-brand')} inputMode="decimal"
                value={rate > 0 ? (qty ? String(total) : '') : f.amount} onChange={(e) => setF((s) => ({ ...s, amount: e.target.value, rate: '' }))} placeholder="0" />
            </div>
          </Field>
          <Field label="Discount">
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg">₹</span>
              <input className="field h-14 pl-9" inputMode="decimal" value={f.discount} onChange={(e) => set('discount', e.target.value)} placeholder="0" />
            </div>
          </Field>
          <Field label={IN ? 'Total purchase' : 'Total sold for'}>
            <div className="flex h-14 items-center rounded-xl border border-brand/20 bg-brand-soft px-4 text-xl font-black text-brand num">{inr(net)}</div>
          </Field>
        </div>
        {total > 0 && qty > 0 && (
          <div className="-mt-1 rounded-xl bg-white px-4 py-3 text-sm shadow-card num">
            {rate > 0
              ? <><b>{num(qty)} pcs × {inr(rate)}</b> = <b>{inr(total)}</b></>
              : <><b>{inr(total / qty)}</b> per piece · <b>{inr(total / cases)}</b> per case</>}
            {discount > 0 && <> − discount <b className="text-good">{inr(discount)}</b></>}
            {showCharges && (gst || packing || commission) ? <span className="text-slate-500"> (with charges below)</span> : null}
            {' '}= <b className="text-brand">{inr(net)}</b>
          </div>
        )}

        {customer && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-white p-4 shadow-card">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand" checked={f.toLedger} onChange={(e) => set('toLedger', e.target.checked)} />
            <span><b>Add to {customer.name}'s account as {IN ? 'a Purchase' : 'a Dispatch'}</b><br />
              <span className="text-sm text-slate-500">
                Saved in Accounts automatically. Do not enter it again there{IN ? ' (that would count the stock twice)' : ''}.
              </span></span>
          </label>
        )}

        {showCharges && (
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow-card">
            <div className="text-xs font-black uppercase tracking-wide text-slate-500">Charges (optional)</div>
            <div className="grid grid-cols-3 gap-3">
              {([['gst', 'GST (₹)'], ['packing', 'Packing (₹)'], ['commission', 'Commission (₹)']] as const).map(([k, label]) => (
                <Field key={k} label={label}>
                  <input className="field" inputMode="decimal" value={f[k]} onChange={(e) => set(k, e.target.value)} placeholder="₹0" />
                </Field>
              ))}
            </div>
            {total > 0 && (
              <div className="space-y-1 border-t border-slate-100 pt-3 text-sm num">
                <div className="flex justify-between"><span className="text-slate-500">{IN ? 'Purchase amount' : 'Goods value'}</span><b>{inr(total)}</b></div>
                {gst > 0 && <div className="flex justify-between"><span className="text-slate-500">GST</span><b>+ {inr(gst)}</b></div>}
                {packing > 0 && <div className="flex justify-between"><span className="text-slate-500">Packing</span><b>+ {inr(packing)}</b></div>}
                {commission > 0 && <div className="flex justify-between"><span className="text-slate-500">Commission</span><b className="text-good">− {inr(commission)}</b></div>}
                {discount > 0 && <div className="flex justify-between"><span className="text-slate-500">Discount</span><b className="text-good">− {inr(discount)}</b></div>}
                <div className="flex justify-between border-t border-slate-100 pt-1.5 text-base">
                  <span className="font-black">{IN ? 'Net purchase' : 'Net dispatch'} to {customer!.name}</span><b className="text-brand">{inr(net)}</b>
                </div>
              </div>
            )}
          </div>
        )}

        <Field label="Room No"><input className="field h-14" list="room-list" value={f.room_no} onChange={(e) => set('room_no', e.target.value)} placeholder="Enter room no" />
          <datalist id="room-list">{rooms.map((r) => <option key={r} value={r} />)}</datalist></Field>

        {opening && (
          <Card className="border-2 border-dashed border-brand/25 bg-brand-soft/50 p-5 shadow-none">
            <div className="text-sm font-black uppercase tracking-wide text-brand">Stock after this entry</div>
            <div className="mt-3 flex items-center justify-between text-center">
              <div><div className="text-xl font-black num">{csPcs(opening.closeCases, product!.items_per_case)}</div><div className="text-sm text-slate-500">Opening</div></div>
              <div className={cx('text-xl font-black', IN ? 'text-good' : 'text-bad')}>{IN ? '+' : '−'}</div>
              <div><div className={cx('text-xl font-black num', IN ? 'text-good' : 'text-bad')}>{csPcs(cases, ipc)}</div><div className="text-sm text-slate-500">{IN ? 'Received' : 'Dispatched'}</div></div>
              <div className="text-xl font-black">=</div>
              <div><div className="text-xl font-black text-brand num">{csPcs(closing, product!.items_per_case)}</div><div className="text-sm text-slate-500">Closing</div></div>
            </div>
            {!IN && closing < 0 && (
              <div className="mt-3 flex items-center gap-2 text-sm font-bold text-bad"><AlertTriangle size={16} /> Dispatch is more than available stock.</div>
            )}
          </Card>
        )}

        <Button size="lg" variant={IN ? 'primary' : 'red'} className="w-full" icon={<Check size={22} />} loading={busy} onClick={save}>
          {existing ? 'Update Entry' : 'Save Entry'}
        </Button>
      </div>
    </div>
  );
}
