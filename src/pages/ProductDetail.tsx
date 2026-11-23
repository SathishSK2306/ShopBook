import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { num } from '../lib/format';
import { isLow, stockLines } from '../lib/calc';
import { Badge, Button, Card, IconButton, PageHeader, errToast, toast } from '../components/ui';
import { MovementList, ProductForm } from './Stock';

export default function ProductDetail() {
  const { id } = useParams();
  const { db, remove } = useStore();
  const { isOwner } = useAuth();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const product = db.products.find((p) => p.id === id);
  const line = useMemo(() => (product ? stockLines([product], db.stock_movements)[0] : null), [product, db.stock_movements]);
  const moves = db.stock_movements.filter((m) => m.product_id === id).sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''));

  if (!product || !line) return <PageHeader back="/stock" title="Product not found" />;

  const del = async () => {
    if (moves.length) return toast('This product has stock entries. Delete those entries first.', 'err');
    if (!confirm(`Delete ${product.name}?`)) return;
    try { await remove('products', product.id); toast('Product deleted'); nav('/stock'); } catch (e) { errToast(e); }
  };

  return (
    <div>
      <PageHeader back="/stock" title={product.name} subtitle={`${product.company} · ${product.items_per_case} per case`}
        right={isOwner && (
          <div className="flex gap-2">
            <IconButton title="Edit product" onClick={() => setEdit(true)}><Pencil size={18} /></IconButton>
            <IconButton title="Delete product" onClick={del}><Trash2 size={18} className="text-bad" /></IconButton>
          </div>
        )} />

      <Card className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-sm font-bold text-slate-500">Available stock</div>
            <div className="text-4xl font-black num">{num(line.closeCases)} <span className="text-lg text-slate-500">cases</span></div>
            <div className="text-slate-500 num">{num(line.closeQty)} pieces</div>
          </div>
          {isLow(line) && <Badge tone="bad">Low stock</Badge>}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-center text-sm">
          <div><div className="font-black num">{num(line.openCases)}</div><div className="text-slate-500">Opening</div></div>
          <div><div className="font-black text-good num">+{num(line.inCases)}</div><div className="text-slate-500">Received</div></div>
          <div><div className="font-black text-bad num">−{num(line.outCases)}</div><div className="text-slate-500">Dispatched</div></div>
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="green" icon={<ArrowDown size={18} />} onClick={() => nav(`/stock/in?product=${product.id}`)}>Stock In</Button>
        <Button variant="red" icon={<ArrowUp size={18} />} onClick={() => nav(`/stock/out?product=${product.id}`)}>Stock Out</Button>
      </div>

      <h2 className="mt-6 px-1 font-black">History</h2>
      <MovementList rows={moves} showProduct={false} emptyText="No stock entries for this product yet." />

      {edit && <ProductForm product={product} onClose={() => setEdit(false)} />}
    </div>
  );
}
