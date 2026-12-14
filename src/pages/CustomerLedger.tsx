import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, FileText, MoreHorizontal, Package, Pencil, Trash2, MessageCircle, Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { addMonths, fmtDate, fmtShort, fmtMonth, inr, monthOf, num, periodRange, rs, todayStr } from '../lib/format';
import { balText, customerBalance, entryEffect, entryParts, INWARD_LABEL, inwardEntryIds, ledgerWithBalance, roomKey, splitEntry, splitText, type EntrySplit } from '../lib/calc';
import { customerStatementPdf, savePdf, sharePdfWhatsApp, type GoodsRow } from '../lib/pdf';
import { CATEGORY_LABEL, type LedgerEntry, type LedgerType, type StockMovement } from '../lib/types';
import { Button, Card, Empty, Field, IconButton, Modal, PageHeader, Segmented, cx, errToast, toast, useBusy } from '../components/ui';
import { CustomerForm } from './Accounts';

/** How an entry met the balance before it (adjusted / advance). Null when there is nothing to explain. */
function splitOf(e: LedgerEntry, balanceAfter: number): EntrySplit | null {
  const eff = entryEffect(e);
  const before = balanceAfter - eff;
  if (e.type === 'payment') return splitEntry('payment', entryParts(e).paid, before);
  return eff > 0 ? splitEntry('dispatch', eff, before) : null;
}

/** "Goods ₹25,000 · GST ₹4,500 · Packing ₹500 · Commission −₹1,000" — only when the dispatch has charges. */
function chargesText(e: LedgerEntry, money: (n: number) => string) {
  const p = entryParts(e);
  if (e.type !== 'dispatch' || (!p.gst && !p.packing && !p.commission)) return '';
  return [`Goods ${money(p.goods)}`, p.gst && `GST ${money(p.gst)}`, p.packing && `Packing ${money(p.packing)}`, p.commission && `Commission −${money(p.commission)}`]
    .filter(Boolean).join(' · ');
}

export default function CustomerLedger() {
  const { id } = useParams();
  const { db, remove, patch, shop } = useStore();
  const nav = useNavigate();
  const [period, setPeriod] = useState('all'); // 'all' or YYYY-MM
  const [entry, setEntry] = useState<{ type: LedgerType; row?: LedgerEntry } | null>(null);
  const [menu, setMenu] = useState(false);
  const [editCustomer, setEditCustomer] = useState(false);
  const c = db.customers.find((x) => x.id === id);

  const range = period === 'all' ? null : periodRange('month', `${period}-01`);
  const led = useMemo(() => (c ? ledgerWithBalance(c, db.ledger_entries, range?.from, range?.to) : null), [c, db.ledger_entries, range?.from, range?.to]);
  const tot = useMemo(() => (c ? customerBalance(c, db.ledger_entries, range?.from, range?.to) : null), [c, db.ledger_entries, range?.from, range?.to]);
  if (!c || !led || !tot) return <PageHeader back="/accounts" title="Customer not found" />;

  // Transactions created from Stock In (purchases): shown as "Goods received (Inward)".
  const inward = inwardEntryIds(db.stock_movements);
  const titleOf = (e: LedgerEntry) => (e.type === 'payment' ? 'Payment received' : inward.has(e.id) ? INWARD_LABEL : 'Goods dispatched');
  const noteOf = (e: LedgerEntry) => (['Goods dispatched', 'Payment received'].includes(e.description) ? '' : e.description.replace(`${INWARD_LABEL}: `, ''));

  // Goods that came in from / went out to this customer (Stock Inward / Outward entries linked to them).
  const goods: GoodsRow[] = db.stock_movements
    .filter((m) => m.customer_id === c.id && (!range || (m.date >= range.from && m.date <= range.to)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || ''))
    .map((m) => {
      const p = db.products.find((x) => x.id === m.product_id);
      return { date: m.date, type: m.type, brand: p?.company.trim() || '', product: p?.name ?? 'Deleted product', cases: m.cases, qty: m.quantity, room: m.room_no || '', value: m.amount || 0 };
    });
  const goodsTotal = (t: 'in' | 'out') => goods.filter((g) => g.type === t).reduce((a, g) => ({ cases: a.cases + g.cases, qty: a.qty + g.qty }), { cases: 0, qty: 0 });
  const gIn = goodsTotal('in'), gOut = goodsTotal('out');

  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthOf(todayStr()), -i));
  const advance = led.closing < 0 ? -led.closing : 0;

  const buildPdf = () => customerStatementPdf({
    shop,
    customer: { name: c.name, phone: c.phone, address: c.address, category: CATEGORY_LABEL[c.category] },
    period: range ? `Statement for ${range.label}` : `Full statement up to ${fmtDate(todayStr())}`,
    opening: led.opening, goods: tot.goods, gst: tot.gst, packing: tot.packing, commission: tot.commission, received: tot.received, closing: led.closing,
    rows: led.rows.map(({ entry: e, balance }) => {
      const p = entryParts(e);
      const split = splitOf(e, balance);
      return {
        date: e.date,
        description: [e.type === 'dispatch' ? titleOf(e) : `Payment received${e.mode ? ` (${e.mode})` : ''}`, e.reference,
          noteOf(e), split ? splitText(split, rs) : '']
          .filter(Boolean).join(' · '),
        goods: p.goods, gst: p.gst, packing: p.packing, commission: p.commission, paid: p.paid,
        balance,
      };
    }),
    goodsRows: goods,
  });
  const fileName = `${c.name.replace(/[^a-z0-9]+/gi, '_')}_statement${range ? '_' + period : ''}.pdf`;

  const share = async () => {
    try {
      const last = led.closing < 0 ? `*Advance / excess payment: ${inr(advance)}*` : `*Pending balance: ${inr(led.closing)}*`;
      const lines = [
        `Dear ${c.name},`, `Your account statement from ${shop.name}.`,
        `Previous balance: ${balText(led.opening, inr)}`,
        `Goods: ${inr(tot.goods)}`,
        tot.gst ? `GST: ${inr(tot.gst)}` : '',
        tot.packing ? `Packing: ${inr(tot.packing)}` : '',
        tot.commission ? `Commission (credit): ${inr(tot.commission)}` : '',
        `Paid: ${inr(tot.received)}`, last, 'Please verify. Thank you!',
      ].filter(Boolean);
      const r = await sharePdfWhatsApp(buildPdf(), fileName, c.phone, lines.join('\n'));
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

  const Line = ({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) => (
    <div className="flex justify-between gap-3"><span className="text-slate-500">{label}</span>
      <span className={cx('font-black num', tone === 'good' && 'text-good', tone === 'bad' && 'text-bad')}>{value}</span></div>
  );

  return (
    <div className="pb-20 md:pb-0">
      <PageHeader back="/accounts" title={c.name} subtitle={<span className="uppercase">{CATEGORY_LABEL[c.category]}{c.phone ? ` · +91 ${c.phone}` : ''}</span>}
        right={(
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
        <div className="space-y-2.5 text-[15px]">
          <Line label={led.opening < 0 ? 'Opening advance' : 'Opening balance'} value={inr(Math.abs(led.opening))} tone={led.opening < 0 ? 'good' : undefined} />
          <Line label="Goods sent" value={inr(tot.goods)} />
          {tot.gst > 0 && <Line label="GST" value={`+ ${inr(tot.gst)}`} />}
          {tot.packing > 0 && <Line label="Packing charge" value={`+ ${inr(tot.packing)}`} />}
          {tot.commission > 0 && <Line label="Commission (credit)" value={`− ${inr(tot.commission)}`} tone="good" />}
          <Line label="Payment received" value={`− ${inr(tot.received)}`} tone="good" />
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="font-bold text-slate-500">{led.closing < 0 ? 'Advance / excess payment' : led.closing > 0 ? 'Pending balance' : 'Balance'}</div>
          <div className={cx('text-3xl font-black num md:text-4xl', led.closing > 0 ? 'text-bad' : 'text-good')}>{inr(Math.abs(led.closing))}</div>
        </div>
        {advance > 0 && (
          <p className="mt-3 rounded-xl bg-good-soft px-3 py-2 text-sm font-bold text-good">
            {c.name} has {inr(advance)} credit. It will be adjusted automatically against the next goods sent.
          </p>
        )}
      </Card>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="outline" size="lg" className="px-3 text-base sm:px-6 sm:text-lg" icon={<FileText className="shrink-0 text-bad" size={20} />} onClick={() => savePdf(buildPdf(), fileName)}>Download PDF</Button>
        <Button size="lg" variant="whatsapp" className="px-3 text-base sm:px-6 sm:text-lg" icon={<MessageCircle className="shrink-0" size={20} />} onClick={share}>WhatsApp</Button>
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
        <Card className="mt-3 divide-y divide-slate-100 px-4 sm:px-5">
          {[...led.rows].reverse().map(({ entry: e, balance }) => {
            const pay = e.type === 'payment';
            const s = splitOf(e, balance);
            const split = s ? splitText(s, inr) : '';
            const charges = chargesText(e, inr);
            const eff = entryEffect(e);
            return (
              <div key={e.id} onClick={() => setEntry({ type: e.type, row: e })}
                className={'flex cursor-pointer items-center gap-3 py-4'}>
                <div className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', pay ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad')}>
                  {pay ? <ArrowDown size={20} /> : <ArrowUp size={20} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-black">{titleOf(e)}</div>
                  <div className="truncate text-sm text-slate-500">{fmtShort(e.date)}{pay && e.mode ? ` · ${e.mode}` : ''}{e.reference ? ` · ${e.reference}` : ''}</div>
                  {noteOf(e) && <div className="truncate text-xs text-slate-400">{noteOf(e)}</div>}
                  {charges && <div className="mt-0.5 text-xs font-bold text-slate-500">{charges}</div>}
                  {split && <div className="mt-0.5 text-xs font-bold text-good">{split}</div>}
                </div>
                <div className="shrink-0 text-right">
                  <div className={cx('font-black num', eff > 0 ? 'text-bad' : 'text-good')}>{eff > 0 ? '+' : '−'} {inr(Math.abs(eff))}</div>
                  <div className={cx('text-sm num', balance < 0 ? 'font-bold text-good' : 'text-slate-500')}>{balance < 0 ? 'Adv' : 'Bal'} {inr(Math.abs(balance))}</div>
                </div>
                <Pencil size={15} className="hidden shrink-0 text-slate-300 sm:block" />
              </div>
            );
          })}
        </Card>
      )}

      {goods.length > 0 && (
        <>
          <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="font-black">Goods inward / outward</h2>
            <span className="text-sm font-bold text-slate-500">
              <span className="text-good">In {num(gIn.cases)} cs</span> · <span className="text-bad">Out {num(gOut.cases)} cs</span>
            </span>
          </div>
          <Card className="mt-3 divide-y divide-slate-100 px-4 sm:px-5">
            {[...goods].reverse().map((g, i) => {
              const inward = g.type === 'in';
              return (
                <div key={i} className="flex items-center gap-3 py-3">
                  <div className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-2xl', inward ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad')}>
                    <Package size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-black leading-snug">{g.product}{g.brand ? <span className="font-bold text-slate-400"> · {g.brand}</span> : null}</div>
                    <div className="text-sm text-slate-500">{inward ? 'Inward' : 'Outward'} · {fmtShort(g.date)}{g.room ? ` · Room ${g.room}` : ''}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className={cx('font-black num', inward ? 'text-good' : 'text-bad')}>{inward ? '+' : '−'} {num(g.cases)} cs</div>
                    <div className="text-sm text-slate-500 num">{num(g.qty)} pcs{g.value ? ` · ${inr(g.value)}` : ''}{g.value && g.qty ? ` (${inr(g.value / g.qty)}/pc)` : ''}</div>
                  </div>
                </div>
              );
            })}
          </Card>
        </>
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

const money0 = (v: string) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

function EntryForm({ customerId, customerName, type, row, onClose }: { customerId: string; customerName: string; type: LedgerType; row?: LedgerEntry; onClose: () => void }) {
  const { db, create, patch, remove, notify } = useStore();
  const [t, setT] = useState<LedgerType>(row?.type ?? type);
  const str = (v: unknown) => (Number(v) ? String(v) : '');
  const [f, setF] = useState({
    date: row?.date ?? todayStr(), amount: row ? String(row.amount) : '', mode: row?.mode || 'Cash',
    reference: row?.reference ?? '', description: row?.description ?? '',
    gst: str(row?.gst), packing: str(row?.packing), commission: str(row?.commission),
  });
  const [busy, run] = useBusy();
  const pay = t === 'payment';
  const linkedAny = row ? db.stock_movements.find((m) => m.ledger_entry_id === row.id) : undefined;
  // From Stock In: the goods came IN, so the "goods sent" box is hidden and the stock entry is left alone.
  const inwardLink = linkedAny?.type === 'in' ? linkedAny : undefined;
  const linked = inwardLink ? undefined : linkedAny;

  // Optional goods details on a dispatch: saved as a Stock Out entry linked to this transaction,
  // so the statement shows which goods went out and the stock goes down.
  const brandOf = (company: string) => company.trim() || 'Other';
  const [g, setG] = useState({
    product_id: linked?.product_id ?? '',
    cases: linked ? String(linked.cases) : '',
    room_no: linked?.room_no ?? '',
    rate: '', // rate per piece → goods value is calculated
  });
  const product = db.products.find((p) => p.id === g.product_id);
  const [brand, setBrand] = useState(() => (product ? brandOf(product.company) : ''));
  const brands = [...new Set(db.products.map((p) => brandOf(p.company)))].sort((a, b) => a.localeCompare(b));
  const brandProducts = db.products.filter((p) => !brand || brandOf(p.company) === brand).sort((a, b) => a.name.localeCompare(b.name));
  const rooms = [...new Set(db.stock_movements.map((m) => roomKey(m.room_no || '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const cases = money0(g.cases);
  const ipc = linked && linked.product_id === g.product_id ? linked.items_per_case : product?.items_per_case || 0;
  const goodsLine = product && cases ? `${product.name} × ${num(cases)} cs (${num(cases * ipc)} pcs)` : '';

  // Dispatch: Goods + GST + Packing are added (debit); Commission is deducted (credit).
  // Goods value = pieces × rate per piece when a rate is entered (dispatch with goods), otherwise the amount typed.
  const pieces = cases * ipc;
  const rate = !pay && product && pieces ? money0(g.rate) : 0;
  const goods = rate ? Math.round(pieces * rate * 100) / 100 : money0(f.amount);
  const gst = pay ? 0 : money0(f.gst), packing = pay ? 0 : money0(f.packing), commission = pay ? 0 : money0(f.commission);
  const net = pay ? goods : goods + gst + packing - commission;

  // Live preview: balance up to this date (without the entry being edited), then how this entry is applied.
  const customer = db.customers.find((x) => x.id === customerId);
  const before = customer ? customerBalance(customer, db.ledger_entries.filter((e) => e.id !== row?.id), undefined, f.date).closing : 0;
  const split: EntrySplit = pay ? splitEntry('payment', net, before)
    : net >= 0 ? splitEntry('dispatch', net, before)
      : { before, after: before + net, adjusted: 0, advance: 0, fromAdvance: 0, due: 0 };

  const save = () => run(async () => {
    if (!goods) throw new Error(pay ? 'Enter amount' : 'Enter goods value');
    if (!pay && product && !cases) throw new Error('Enter number of cases');
    if (!pay && cases && !product) throw new Error('Select a product');
    // The goods line (e.g. "Digital bomb × 2 cs (100 pcs)") becomes the description unless the owner typed their own.
    const typed = f.description.trim();
    const autoText = !typed || typed === 'Goods dispatched' || / × .* cs \(.* pcs\)$/.test(typed);
    const base = {
      customer_id: customerId, date: f.date, type: t, amount: goods, mode: pay ? f.mode : '',
      reference: f.reference.trim(),
      description: pay ? typed || 'Payment received' : (autoText && goodsLine) || typed || 'Goods dispatched',
    };
    // Charges are saved on dispatches only (and cleared if a dispatch is changed to a payment).
    // They are sent only when used, so plain entries keep working even before the new columns exist.
    const hadCharges = !!(row && (Number(row.gst) || Number(row.packing) || Number(row.commission)));
    const data = pay ? (hadCharges ? { ...base, gst: 0, packing: 0, commission: 0 } : base)
      : (gst || packing || commission || hadCharges ? { ...base, gst, packing, commission } : base);
    let ledgerId = row?.id;
    if (row) await patch('ledger_entries', row.id, data);
    else {
      ledgerId = (await create('ledger_entries', data)).id;
      notify(pay ? 'payment_received' : 'goods_dispatched',
        pay ? `Amount ${inr(goods)} has been received from ${customerName}.`
          : `Goods worth ${inr(goods + gst + packing)} have been dispatched to ${customerName}${goodsLine ? `: ${goodsLine}` : ''}.`);
    }

    // Goods details → linked Stock Out entry (created, updated, or removed when the product is cleared).
    if (!pay && product && cases) {
      const room = g.room_no.trim();
      const move: Partial<StockMovement> = {
        date: f.date, product_id: product.id, type: 'out', cases, items_per_case: ipc, quantity: cases * ipc, amount: goods,
        party: customerName, customer_id: customerId, ledger_entry_id: ledgerId,
      };
      // Room No is sent only when filled (or being cleared), like on the Stock Out page.
      if (room || linked?.room_no) move.room_no = room;
      if (linked) await patch('stock_movements', linked.id, move);
      else await create('stock_movements', { ...move, notes: '' });
    } else if (!pay && linked && !product) {
      await remove('stock_movements', linked.id);
    }
    toast(row ? 'Entry updated' : pay ? 'Payment saved' : 'Dispatch saved');
    onClose();
  });
  const del = () => run(async () => {
    if (!row || !confirm('Delete this transaction? The balance will be recalculated.')) return;
    if (linkedAny) await patch('stock_movements', linkedAny.id, { ledger_entry_id: null });
    await remove('ledger_entries', row.id);
    toast('Transaction deleted');
    onClose();
  });

  const Row = ({ label, value, tone }: { label: string; value: string; tone?: 'good' }) => (
    <div className="flex justify-between gap-3"><span className="text-slate-500">{label}</span><b className={cx('num', tone === 'good' && 'text-good')}>{value}</b></div>
  );
  const moneyInput = (k: 'gst' | 'packing' | 'commission', label: string) => (
    <Field label={label}>
      <input className="field" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder="₹0" />
    </Field>
  );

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
            <input className={cx('field text-lg font-black', rate > 0 && 'bg-brand-soft text-brand')} inputMode="decimal" value={rate ? String(goods) : f.amount}
              onChange={(e) => { setF({ ...f, amount: e.target.value }); if (rate) setG({ ...g, rate: '' }); }} placeholder="₹0" autoFocus={!row} />
          </Field>
        </div>
        {!pay && (
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {moneyInput('gst', 'GST (₹)')}
            {moneyInput('packing', 'Packing (₹)')}
            {moneyInput('commission', 'Commission (₹)')}
          </div>
        )}
        {!pay && !inwardLink && (
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow-card">
            <div>
              <div className="text-xs font-black uppercase tracking-wide text-slate-500">Goods sent (optional)</div>
              <p className="text-xs text-slate-400">Shown in the statement and taken out of stock.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Brand">
                <select className="field" value={brand} onChange={(e) => {
                  const b = e.target.value;
                  setBrand(b);
                  if (product && b && brandOf(product.company) !== b) setG({ ...g, product_id: '' });
                }}>
                  <option value="">All brands</option>
                  {brands.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </Field>
              <Field label="Product">
                <select className="field" value={g.product_id} onChange={(e) => {
                  const p = db.products.find((x) => x.id === e.target.value);
                  if (p) setBrand(brandOf(p.company));
                  setG({ ...g, product_id: e.target.value });
                }}>
                  <option value="">{linked ? 'None (remove goods)' : 'Select product…'}</option>
                  {brandProducts.map((p) => <option key={p.id} value={p.id}>{brand ? p.name : `${p.name} — ${brandOf(p.company)}`}</option>)}
                </select>
              </Field>
              <Field label="Cases">
                <input className="field" inputMode="decimal" value={g.cases} onChange={(e) => setG({ ...g, cases: e.target.value })} placeholder="0" />
              </Field>
              <Field label="Room No">
                <input className="field" list="dispatch-rooms" value={g.room_no} onChange={(e) => setG({ ...g, room_no: e.target.value })} placeholder="Room no" />
                <datalist id="dispatch-rooms">{rooms.map((r) => <option key={r} value={r} />)}</datalist>
              </Field>
              <Field label="Rate per piece (₹)">
                <input className="field" inputMode="decimal" value={g.rate} onChange={(e) => setG({ ...g, rate: e.target.value })} placeholder="₹0" />
              </Field>
            </div>
            {goodsLine && (
              <div className="text-sm font-bold text-brand num">
                {goodsLine}
                {rate > 0 ? <> · {num(pieces)} × {inr(rate)} = {inr(goods)}</> : goods > 0 && pieces > 0 ? <span className="text-slate-500"> · {inr(goods / pieces)} per piece</span> : null}
              </div>
            )}
          </div>
        )}
        {pay && (
          <Field label="Payment mode">
            <Segmented value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={['Cash', 'UPI', 'Bank', 'Cheque'].map((m) => ({ value: m, label: m }))} />
          </Field>
        )}
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-4 text-sm">
          <div className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Automatic calculation</div>
          <div className="space-y-1.5">
            <Row label={before < 0 ? 'Previous advance' : 'Previous balance'} value={inr(Math.abs(before))} tone={before < 0 ? 'good' : undefined} />
            {pay ? (
              <>
                <Row label="Payment received" value={inr(goods)} />
                <Row label="Adjusted against balance" value={inr(split.adjusted)} />
                <Row label="Advance / excess payment" value={inr(split.advance)} tone={split.advance > 0 ? 'good' : undefined} />
              </>
            ) : (
              <>
                <Row label="Goods value" value={`+ ${inr(goods)}`} />
                {gst > 0 && <Row label="GST" value={`+ ${inr(gst)}`} />}
                {packing > 0 && <Row label="Packing charge" value={`+ ${inr(packing)}`} />}
                {commission > 0 && <Row label="Commission (credit)" value={`− ${inr(commission)}`} tone="good" />}
                {(gst > 0 || packing > 0 || commission > 0) && <Row label="Net added to account" value={`${net < 0 ? '− ' : ''}${inr(Math.abs(net))}`} />}
                {split.fromAdvance > 0 && <Row label="Taken from advance" value={inr(split.fromAdvance)} tone="good" />}
              </>
            )}
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5">
            <span className="font-black">{split.after < 0 ? 'New advance' : split.after > 0 ? 'New pending balance' : 'Fully settled'}</span>
            <span className={cx('text-lg font-black num', split.after > 0 ? 'text-bad' : 'text-good')}>{inr(Math.abs(split.after))}</span>
          </div>
        </div>
        <Field label={pay ? 'Reference (UTR / cheque no.)' : 'Invoice no.'}><input className="field" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder={pay ? '' : 'Inv #1182'} /></Field>
        <Field label="Description"><input className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Optional note" /></Field>
        {linked && <p className="text-xs text-slate-500">This entry is linked to a Stock Out entry. Deleting the transaction keeps the stock entry.</p>}
        {inwardLink && <p className="text-xs text-slate-500">This purchase was entered from Stock In. Change the goods there; deleting the transaction keeps the stock entry.</p>}
      </div>
    </Modal>
  );
}
