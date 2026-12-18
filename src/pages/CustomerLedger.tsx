import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, FileText, MoreHorizontal, Package, Pencil, Trash2, MessageCircle, Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { addMonths, csPcs, fmtDate, fmtShort, fmtMonth, inr, monthOf, num, periodRange, piecesToCases, qtyLine, rs, todayStr } from '../lib/format';
import {
  balText, customerBalance, DEFAULT_TEXTS, entryEffect, entryNote, entryParts, entryTitle, isFactory, ledgerWithBalance, roomKey,
  splitEntry, splitText, type EntrySplit,
} from '../lib/calc';
import { customerStatementPdf, savePdf, sharePdfWhatsApp, type GoodsRow } from '../lib/pdf';
import { CATEGORY_LABEL, type Customer, type LedgerEntry, type LedgerType, type StockMovement } from '../lib/types';
import { Button, Card, Empty, Field, IconButton, Modal, PageHeader, Segmented, cx, errToast, toast, useBusy } from '../components/ui';
import { CustomerForm } from './Accounts';

/** How an entry met the balance before it (adjusted / advance). Null when there is nothing to explain. */
function splitOf(e: LedgerEntry, balanceAfter: number): EntrySplit | null {
  const eff = entryEffect(e);
  const before = balanceAfter - eff;
  if (e.type === 'payment') return splitEntry('payment', entryParts(e).paid, before);
  return eff > 0 ? splitEntry('dispatch', eff, before) : null;
}

/** "Goods ₹25,000 · GST ₹4,500 · Packing ₹500 · Commission −₹1,000 · Discount −₹500" — only when there are charges. */
function chargesText(e: LedgerEntry, money: (n: number) => string) {
  const p = entryParts(e);
  if (e.type === 'payment' || (!p.gst && !p.packing && !p.commission && !p.discount)) return '';
  return [`Goods ${money(p.goods)}`, p.gst && `GST ${money(p.gst)}`, p.packing && `Packing ${money(p.packing)}`,
    p.commission && `Commission −${money(p.commission)}`, p.discount && `Discount −${money(p.discount)}`]
    .filter(Boolean).join(' · ');
}

/**
 * Purchases saved from Stock In before the database update were stored as "dispatch".
 * They are linked to a Stock IN entry, so they are still shown (and edited) as purchases.
 */
function kindOf(e: LedgerEntry, moves: StockMovement[]): LedgerType {
  if (e.type !== 'dispatch') return e.type;
  return moves.some((m) => m.ledger_entry_id === e.id && m.type === 'in') ? 'purchase' : 'dispatch';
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

  // Factory = supplier: the shop buys from it (Purchase) and pays it (Payment made).
  const factory = isFactory(c);
  const titleOf = (e: LedgerEntry) => entryTitle({ ...e, type: kindOf(e, db.stock_movements) }, factory);
  const purchased = led.rows.reduce((a, { entry: e }) => a + (kindOf(e, db.stock_movements) === 'purchase' ? entryParts(e).goods : 0), 0);
  const sent = tot.goods - purchased;

  // Goods that came in from / went out to this account (Stock In / Out entries linked to it).
  const goods: GoodsRow[] = db.stock_movements
    .filter((m) => m.customer_id === c.id && (!range || (m.date >= range.from && m.date <= range.to)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || ''))
    .map((m) => {
      const p = db.products.find((x) => x.id === m.product_id);
      return { date: m.date, type: m.type, brand: p?.company.trim() || '', product: p?.name ?? 'Deleted product', cases: m.cases, qty: m.quantity, room: m.room_no || '', value: m.amount || 0, perCase: m.items_per_case };
    });
  const goodsTotal = (t: 'in' | 'out') => goods.filter((g) => g.type === t).reduce((a, g) => ({ cases: a.cases + g.cases, qty: a.qty + g.qty }), { cases: 0, qty: 0 });
  const gIn = goodsTotal('in'), gOut = goodsTotal('out');

  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthOf(todayStr()), -i));
  const advance = led.closing < 0 ? -led.closing : 0;
  const payLabel = factory ? 'Payment made' : 'Payment received';
  const closingLabel = led.closing < 0 ? (factory ? 'Advance paid to factory' : 'Advance / excess payment')
    : led.closing > 0 ? (factory ? 'Pending to pay' : 'Pending balance') : 'Balance';

  const buildPdf = () => customerStatementPdf({
    shop,
    title: factory ? 'Factory Account Statement' : 'Customer Account Statement',
    customer: { name: c.name, phone: c.phone, address: c.address, category: CATEGORY_LABEL[c.category] },
    period: range ? `Statement for ${range.label}` : `Full statement up to ${fmtDate(todayStr())}`,
    opening: led.opening, goods: tot.goods, gst: tot.gst, packing: tot.packing, commission: tot.commission, discount: tot.discount,
    received: tot.received, closing: led.closing, paidLabel: factory ? 'Amount paid to factory' : 'Amount paid',
    rows: led.rows.map(({ entry: e, balance }) => {
      const p = entryParts(e);
      const split = splitOf(e, balance);
      return {
        date: e.date,
        description: [`${titleOf(e)}${e.type === 'payment' && e.mode ? ` (${e.mode})` : ''}`, e.reference, entryNote(e), split ? splitText(split, rs) : '']
          .filter(Boolean).join(' · '),
        goods: p.goods, gst: p.gst, packing: p.packing, commission: p.commission, discount: p.discount, paid: p.paid,
        balance,
      };
    }),
    goodsRows: goods,
  });
  const fileName = `${c.name.replace(/[^a-z0-9]+/gi, '_')}_statement${range ? '_' + period : ''}.pdf`;

  const share = async () => {
    try {
      const last = led.closing < 0 ? `*${closingLabel}: ${inr(advance)}*` : `*${closingLabel}: ${inr(led.closing)}*`;
      const lines = [
        `Dear ${c.name},`, `Your account statement from ${shop.name}.`,
        `Previous balance: ${balText(led.opening, inr)}`,
        `${factory ? 'Goods purchased' : 'Goods'}: ${inr(tot.goods)}`,
        tot.gst ? `GST: ${inr(tot.gst)}` : '',
        tot.packing ? `Packing: ${inr(tot.packing)}` : '',
        tot.commission ? `Commission: ${inr(tot.commission)}` : '',
        tot.discount ? `Discount: ${inr(tot.discount)}` : '',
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
      // Stock entries keep their history; only the link to this account is cleared.
      for (const m of db.stock_movements.filter((m) => m.customer_id === c.id))
        await patch('stock_movements', m.id, { customer_id: null, ledger_entry_id: null });
      for (const e of db.ledger_entries.filter((e) => e.customer_id === c.id)) await remove('ledger_entries', e.id);
      await remove('customers', c.id);
      toast('Account deleted');
      nav('/accounts');
    } catch (e) { errToast(e); }
  };

  const Line = ({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) => (
    <div className="flex justify-between gap-3"><span className="text-slate-500">{label}</span>
      <span className={cx('font-black num', tone === 'good' && 'text-good', tone === 'bad' && 'text-bad')}>{value}</span></div>
  );

  // Factory accounts: Purchase + Payment made. Customers: Dispatch + Payment received.
  const mainType: LedgerType = factory ? 'purchase' : 'dispatch';

  return (
    <div className="pb-20 md:pb-0">
      <PageHeader back="/accounts" title={c.name} subtitle={<span className="uppercase">{CATEGORY_LABEL[c.category]}{c.phone ? ` · +91 ${c.phone}` : ''}</span>}
        right={(
          <div className="relative">
            <IconButton title="More" onClick={() => setMenu(!menu)}><MoreHorizontal size={22} /></IconButton>
            {menu && (
              <div className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-2xl bg-white shadow-xl" onMouseLeave={() => setMenu(false)}>
                <button className="flex w-full items-center gap-2 px-4 py-3 text-left font-bold hover:bg-slate-50" onClick={() => { setMenu(false); setEditCustomer(true); }}><Pencil size={16} /> Edit account</button>
                <button className="flex w-full items-center gap-2 px-4 py-3 text-left font-bold text-bad hover:bg-bad-soft" onClick={() => { setMenu(false); delCustomer(); }}><Trash2 size={16} /> Delete account</button>
              </div>
            )}
          </div>
        )} />

      <Card className="p-5">
        <div className="space-y-2.5 text-[15px]">
          <Line label={led.opening < 0 ? 'Opening advance' : 'Opening balance'} value={inr(Math.abs(led.opening))} tone={led.opening < 0 ? 'good' : undefined} />
          {(factory || purchased > 0) && <Line label="Goods purchased" value={`+ ${inr(purchased)}`} />}
          {(!factory || sent > 0) && <Line label="Goods sent" value={`+ ${inr(sent)}`} />}
          {tot.gst > 0 && <Line label="GST" value={`+ ${inr(tot.gst)}`} />}
          {tot.packing > 0 && <Line label="Packing charge" value={`+ ${inr(tot.packing)}`} />}
          {tot.commission > 0 && <Line label="Commission" value={`− ${inr(tot.commission)}`} tone="good" />}
          {tot.discount > 0 && <Line label="Discount" value={`− ${inr(tot.discount)}`} tone="good" />}
          <Line label={payLabel} value={`− ${inr(tot.received)}`} tone="good" />
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="font-bold text-slate-500">{closingLabel}</div>
          <div className={cx('text-3xl font-black num md:text-4xl', led.closing > 0 ? 'text-bad' : 'text-good')}>{inr(Math.abs(led.closing))}</div>
        </div>
        {advance > 0 && (
          <p className="mt-3 rounded-xl bg-good-soft px-3 py-2 text-sm font-bold text-good">
            {factory
              ? `You have paid ${inr(advance)} extra to ${c.name}. It will be adjusted automatically against the next purchase.`
              : `${c.name} has ${inr(advance)} credit. It will be adjusted automatically against the next goods sent.`}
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
        <Card className="mt-3"><Empty title="No transactions"
          text={factory ? 'Stock In entries for this factory appear here automatically. You can also add a purchase or payment below.' : 'Add a dispatch or payment using the buttons below.'} /></Card>
      ) : (
        <Card className="mt-3 divide-y divide-slate-100 px-4 sm:px-5">
          {[...led.rows].reverse().map(({ entry: e, balance }) => {
            const kind = kindOf(e, db.stock_movements);
            const pay = kind === 'payment';
            const s = splitOf(e, balance);
            const split = s ? splitText(s, inr) : '';
            const charges = chargesText(e, inr);
            const eff = entryEffect(e);
            const note = entryNote(e);
            return (
              <div key={e.id} onClick={() => setEntry({ type: kind, row: e })} className="flex cursor-pointer items-center gap-3 py-4">
                <div className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl',
                  pay ? 'bg-good-soft text-good' : kind === 'purchase' ? 'bg-brand-soft text-brand' : 'bg-bad-soft text-bad')}>
                  {pay ? <ArrowDown size={20} /> : kind === 'purchase' ? <Package size={20} /> : <ArrowUp size={20} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-black">{titleOf(e)}</div>
                  <div className="truncate text-sm text-slate-500">{fmtShort(e.date)}{pay && e.mode ? ` · ${e.mode}` : ''}{e.reference ? ` · ${e.reference}` : ''}</div>
                  {note && <div className="truncate text-xs text-slate-400">{note}</div>}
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
              <span className="text-good">In {num(gIn.qty)} pcs</span> · <span className="text-bad">Out {num(gOut.qty)} pcs</span>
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
                    <div className={cx('font-black num', inward ? 'text-good' : 'text-bad')}>{inward ? '+' : '−'} {csPcs(g.cases, g.perCase || 1)}</div>
                    <div className="text-sm text-slate-500 num">{num(g.qty)} pcs{g.value ? ` · ${inr(g.value)}` : ''}{g.value && g.qty ? ` (${inr(g.value / g.qty)}/pc)` : ''}</div>
                  </div>
                </div>
              );
            })}
          </Card>
        </>
      )}

      <div className="fixed inset-x-0 bottom-[68px] z-30 grid grid-cols-2 gap-3 bg-gradient-to-t from-page via-page to-transparent px-4 pb-3 pt-6 md:static md:mt-5 md:bg-none md:p-0">
        <Button variant="green" size="lg" icon={<Plus size={20} />} onClick={() => setEntry({ type: 'payment' })}>{factory ? 'Pay' : 'Payment'}</Button>
        <Button size="lg" icon={<Plus size={20} />} onClick={() => setEntry({ type: mainType })}>{factory ? 'Purchase' : 'Dispatch'}</Button>
      </div>

      {entry && <EntryForm customer={c} type={entry.type} row={entry.row} onClose={() => setEntry(null)} />}
      {editCustomer && <CustomerForm customer={c} onClose={() => setEditCustomer(false)} />}
    </div>
  );
}

const money0 = (v: string) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

const TYPE_TEXT: Record<LedgerType, { title: string; date: string; amount: string; saved: string }> = {
  dispatch: { title: 'Add dispatch', date: 'Dispatch date', amount: 'Goods value', saved: 'Dispatch saved' },
  purchase: { title: 'Add purchase', date: 'Purchase date', amount: 'Purchase amount', saved: 'Purchase saved' },
  payment: { title: 'Add payment', date: 'Payment date', amount: 'Amount', saved: 'Payment saved' },
};

function EntryForm({ customer, type, row, onClose }: { customer: Customer; type: LedgerType; row?: LedgerEntry; onClose: () => void }) {
  const { db, create, patch, remove, notify } = useStore();
  const factory = isFactory(customer);
  const [t, setT] = useState<LedgerType>(type);
  const str = (v: unknown) => (Number(v) ? String(v) : '');
  const [f, setF] = useState({
    date: row?.date ?? todayStr(), amount: row ? String(row.amount) : '', mode: row?.mode || 'Cash',
    reference: row?.reference ?? '', description: row?.description ?? '',
    gst: str(row?.gst), packing: str(row?.packing), commission: str(row?.commission), discount: str(row?.discount),
  });
  const [busy, run] = useBusy();
  const pay = t === 'payment';
  const buy = t === 'purchase';
  // The stock entry linked to this transaction (Stock IN for a purchase, Stock OUT for a dispatch).
  const linked = row ? db.stock_movements.find((m) => m.ledger_entry_id === row.id) : undefined;

  // Optional goods on a dispatch / purchase: saved as the linked stock entry, so the statement shows the goods
  // and the stock goes down (dispatch) or up (purchase). Entered once, here OR on the Stock page, never both.
  const brandOf = (company: string) => company.trim() || 'Other';
  const [g, setG] = useState({
    product_id: linked?.product_id ?? '',
    // Goods entered by the case or by the piece (loose pieces, e.g. "fund party" customers).
    unit: (linked && linked.items_per_case > 0 && Number(linked.quantity) % linked.items_per_case !== 0 ? 'piece' : 'case') as 'case' | 'piece',
    cases: linked ? String(linked.cases) : '',
    pieces: linked ? String(linked.quantity) : '',
    room_no: linked?.room_no ?? '',
    rate: '', // rate per piece → goods value is calculated
  });
  const product = db.products.find((p) => p.id === g.product_id);
  const [brand, setBrand] = useState(() => (product ? brandOf(product.company) : ''));
  const brands = [...new Set(db.products.map((p) => brandOf(p.company)))].sort((a, b) => a.localeCompare(b));
  const brandProducts = db.products.filter((p) => !brand || brandOf(p.company) === brand).sort((a, b) => a.name.localeCompare(b.name));
  const rooms = [...new Set(db.stock_movements.map((m) => roomKey(m.room_no || '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const ipc = linked && linked.product_id === g.product_id ? linked.items_per_case : product?.items_per_case || 0;
  const byPiece = g.unit === 'piece';
  const pieces = byPiece ? Math.round(money0(g.pieces)) : money0(g.cases) * ipc;
  const cases = byPiece ? piecesToCases(pieces, ipc) : money0(g.cases);
  const goodsLine = product && cases ? `${product.name} × ${qtyLine(cases, ipc)}` : '';

  // Goods value = pieces × rate per piece when a rate is entered, otherwise the amount typed.
  const rate = !pay && product && pieces ? money0(g.rate) : 0;
  const goods = rate ? Math.round(pieces * rate * 100) / 100 : money0(f.amount);
  const gst = pay ? 0 : money0(f.gst), packing = pay ? 0 : money0(f.packing);
  const commission = pay ? 0 : money0(f.commission), discount = pay ? 0 : money0(f.discount);
  const net = pay ? goods : goods + gst + packing - commission - discount;

  // Live preview: balance up to this date (without the entry being edited), then how this entry is applied.
  const before = customerBalance(customer, db.ledger_entries.filter((e) => e.id !== row?.id), undefined, f.date).closing;
  const split: EntrySplit = pay ? splitEntry('payment', net, before)
    : net >= 0 ? splitEntry('dispatch', net, before)
      : { before, after: before + net, adjusted: 0, advance: 0, fromAdvance: 0, due: 0 };
  const payLabel = factory ? 'Payment made' : 'Payment received';

  const save = () => run(async () => {
    if (!goods) throw new Error(pay ? 'Enter amount' : `Enter ${TYPE_TEXT[t].amount.toLowerCase()}`);
    if (!pay && product && !cases) throw new Error(byPiece ? 'Enter number of pieces' : 'Enter number of cases');
    if (!pay && cases && !product) throw new Error('Select a product');
    // The goods line (e.g. "Digital bomb × 2 cs (100 pcs)") becomes the description unless the owner typed their own.
    const typed = f.description.trim();
    const autoText = !typed || DEFAULT_TEXTS.includes(typed) || / × [\d,]+ (cs|pcs)\b.*$/.test(typed);
    const title = entryTitle({ type: t } as LedgerEntry, factory);
    const base = {
      customer_id: customer.id, date: f.date, type: t, amount: goods, mode: pay ? f.mode : '',
      reference: f.reference.trim(),
      description: pay ? (autoText ? title : typed) : (autoText && goodsLine) || (autoText ? title : typed),
    };
    // Charges are saved on dispatches / purchases only (cleared when changed to a payment).
    // They are sent only when used, so plain entries keep working on an older database.
    const hadCharges = !!(row && (Number(row.gst) || Number(row.packing) || Number(row.commission)));
    const hadDiscount = !!(row && Number(row.discount));
    const data = {
      ...base,
      ...(gst || packing || commission || hadCharges ? { gst, packing, commission } : {}),
      ...(discount || hadDiscount ? { discount } : {}),
    };
    let ledgerId = row?.id;
    if (row) await patch('ledger_entries', row.id, data);
    else {
      ledgerId = (await create('ledger_entries', data)).id;
      if (pay) notify('payment_received', factory ? `Payment of ${inr(goods)} made to ${customer.name}.` : `Amount ${inr(goods)} has been received from ${customer.name}.`);
      else if (buy) notify('stock_in', `Goods worth ${inr(net)} purchased from ${customer.name}${goodsLine ? `: ${goodsLine}` : ''}.`);
      else notify('goods_dispatched', `Goods worth ${inr(net)} have been dispatched to ${customer.name}${goodsLine ? `: ${goodsLine}` : ''}.`);
    }

    // Goods → linked stock entry: Stock IN for a purchase, Stock OUT for a dispatch.
    if (!pay && product && cases) {
      const room = g.room_no.trim();
      const move: Partial<StockMovement> = {
        date: f.date, product_id: product.id, type: buy ? 'in' : 'out', cases, items_per_case: ipc, quantity: pieces, amount: goods,
        party: customer.name, customer_id: customer.id, ledger_entry_id: ledgerId,
      };
      // Room No is sent only when filled (or being cleared), like on the Stock pages.
      if (room || linked?.room_no) move.room_no = room;
      if (linked) await patch('stock_movements', linked.id, move);
      else await create('stock_movements', { ...move, notes: '' });
    } else if (linked && (pay || !product)) {
      // Changed to a payment, or goods removed: the stock entry is no longer part of this transaction.
      if (pay) await patch('stock_movements', linked.id, { ledger_entry_id: null });
      else await remove('stock_movements', linked.id);
    }
    toast(row ? 'Entry updated' : TYPE_TEXT[t].saved);
    onClose();
  });
  const del = () => run(async () => {
    if (!row || !confirm('Delete this transaction? The balance will be recalculated.')) return;
    if (linked) await patch('stock_movements', linked.id, { ledger_entry_id: null });
    await remove('ledger_entries', row.id);
    toast('Transaction deleted');
    onClose();
  });

  const Row = ({ label, value, tone }: { label: string; value: string; tone?: 'good' }) => (
    <div className="flex justify-between gap-3"><span className="text-slate-500">{label}</span><b className={cx('num', tone === 'good' && 'text-good')}>{value}</b></div>
  );
  const moneyInput = (k: 'gst' | 'packing' | 'commission' | 'discount', label: string) => (
    <Field label={label}>
      <input className="field" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder="₹0" />
    </Field>
  );
  // Factories: Purchase first. Customers: Dispatch first. All three stay available.
  const typeOptions: { value: LedgerType; label: string }[] = factory
    ? [{ value: 'purchase', label: 'Purchase' }, { value: 'payment', label: 'Payment' }, { value: 'dispatch', label: 'Dispatch' }]
    : [{ value: 'dispatch', label: 'Dispatch' }, { value: 'payment', label: 'Payment' }, { value: 'purchase', label: 'Purchase' }];

  return (
    <Modal open onClose={onClose} title={row ? 'Edit transaction' : TYPE_TEXT[t].title}
      footer={<>
        {row && <Button variant="outline" className="text-bad" icon={<Trash2 size={18} />} onClick={del} disabled={busy}>Delete</Button>}
        <Button variant={pay ? 'green' : 'primary'} className="flex-1" loading={busy} onClick={save}>Save</Button>
      </>}>
      <div className="space-y-4">
        <Segmented value={t} onChange={setT} options={typeOptions} />
        <div className="rounded-xl bg-white p-3 text-sm font-bold text-slate-600 shadow-card">{customer.name}</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={TYPE_TEXT[t].date}><input type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label={pay ? (factory ? 'Amount paid' : 'Amount received') : TYPE_TEXT[t].amount}>
            <input className={cx('field text-lg font-black', rate > 0 && 'bg-brand-soft text-brand')} inputMode="decimal" value={rate ? String(goods) : f.amount}
              onChange={(e) => { setF({ ...f, amount: e.target.value }); if (rate) setG({ ...g, rate: '' }); }} placeholder="₹0" autoFocus={!row} />
          </Field>
        </div>
        {!pay && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {moneyInput('gst', 'GST (₹)')}
            {moneyInput('packing', 'Packing (₹)')}
            {moneyInput('commission', 'Commission (₹)')}
            {moneyInput('discount', 'Discount (₹)')}
          </div>
        )}
        {!pay && (
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow-card">
            <div>
              <div className="text-xs font-black uppercase tracking-wide text-slate-500">{buy ? 'Goods received (optional)' : 'Goods sent (optional)'}</div>
              <p className="text-xs text-slate-400">
                {buy ? 'Shown in the statement and ADDED to stock. Do not enter it again in Stock In.' : 'Shown in the statement and taken out of stock. Do not enter it again in Stock Out.'}
              </p>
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
              <Field label={buy ? 'Bought by' : 'Sold by'}>
                <select className="field font-bold" value={g.unit} onChange={(e) => {
                  const u = e.target.value as 'case' | 'piece';
                  // Carry the quantity across when switching.
                  setG({ ...g, unit: u, ...(u === 'piece' ? { pieces: pieces ? String(pieces) : g.pieces } : { cases: cases && Number.isInteger(cases) ? String(cases) : g.cases }) });
                }}>
                  <option value="case">Case</option>
                  <option value="piece">Piece (piece rate)</option>
                </select>
              </Field>
              {byPiece ? (
                <Field label="Pieces">
                  <input className="field" inputMode="numeric" value={g.pieces} onChange={(e) => setG({ ...g, pieces: e.target.value })} placeholder="0" />
                </Field>
              ) : (
                <Field label="Cases">
                  <input className="field" inputMode="decimal" value={g.cases} onChange={(e) => setG({ ...g, cases: e.target.value })} placeholder="0" />
                </Field>
              )}
              <Field label="Room No">
                <input className="field" list="dispatch-rooms" value={g.room_no} onChange={(e) => setG({ ...g, room_no: e.target.value })} placeholder="Room no" />
                <datalist id="dispatch-rooms">{rooms.map((r) => <option key={r} value={r} />)}</datalist>
              </Field>
              <Field label={byPiece ? 'Piece rate (₹)' : 'Rate per piece (₹)'}>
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
                <Row label={payLabel} value={inr(goods)} />
                <Row label="Adjusted against balance" value={inr(split.adjusted)} />
                <Row label="Advance / excess payment" value={inr(split.advance)} tone={split.advance > 0 ? 'good' : undefined} />
              </>
            ) : (
              <>
                <Row label={TYPE_TEXT[t].amount} value={`+ ${inr(goods)}`} />
                {gst > 0 && <Row label="GST" value={`+ ${inr(gst)}`} />}
                {packing > 0 && <Row label="Packing charge" value={`+ ${inr(packing)}`} />}
                {commission > 0 && <Row label="Commission" value={`− ${inr(commission)}`} tone="good" />}
                {discount > 0 && <Row label="Discount" value={`− ${inr(discount)}`} tone="good" />}
                {(gst > 0 || packing > 0 || commission > 0 || discount > 0) && <Row label="Net added to account" value={`${net < 0 ? '− ' : ''}${inr(Math.abs(net))}`} />}
                {split.fromAdvance > 0 && <Row label="Taken from advance" value={inr(split.fromAdvance)} tone="good" />}
              </>
            )}
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5">
            <span className="font-black">{split.after < 0 ? 'New advance' : split.after > 0 ? (factory ? 'New amount to pay' : 'New pending balance') : 'Fully settled'}</span>
            <span className={cx('text-lg font-black num', split.after > 0 ? 'text-bad' : 'text-good')}>{inr(Math.abs(split.after))}</span>
          </div>
        </div>
        <Field label={pay ? 'Reference (UTR / cheque no.)' : buy ? 'Bill no.' : 'Invoice no.'}><input className="field" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder={pay ? '' : buy ? 'Factory bill #' : 'Inv #1182'} /></Field>
        <Field label="Description"><input className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Optional note" /></Field>
        {linked && <p className="text-xs text-slate-500">This transaction is linked to a Stock {linked.type === 'in' ? 'In' : 'Out'} entry. Deleting the transaction keeps the stock entry.</p>}
      </div>
    </Modal>
  );
}
