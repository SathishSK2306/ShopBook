import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, AlertTriangle, DoorOpen, Package } from 'lucide-react';
import { useStore } from '../lib/store';
import { csPcs, fmtShort, num } from '../lib/format';
import { roomStock, type RoomItem } from '../lib/calc';
import { Button, Card, Empty, PageHeader, SearchBox, cx } from '../components/ui';

/** Rooms and how many cases of each product are in them (from the Room No on stock entries). */
export default function Warehouse() {
  const { db } = useStore();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const { rooms, unassigned } = useMemo(() => roomStock(db.products, db.stock_movements), [db.products, db.stock_movements]);

  const s = q.trim().toLowerCase();
  const match = (i: RoomItem) => `${i.product.name} ${i.product.company}`.toLowerCase().includes(s);
  // Search by room no or product: a room is shown when its number or any product in it matches.
  const shown = rooms
    .map((r) => (!s || r.room.toLowerCase().includes(s) ? r : { ...r, items: r.items.filter(match) }))
    .filter((r) => !s || r.room.toLowerCase().includes(s) || r.items.length);
  const filled = rooms.filter((r) => r.cases > 0);
  const totalCases = filled.reduce((a, r) => a + r.cases, 0);
  const looseCases = unassigned.reduce((a, i) => a + i.cases, 0);
  const looseShown = unassigned.filter((i) => !s || match(i));

  return (
    <div>
      <PageHeader title="Warehouse" subtitle="Cases available in each room" />

      <div className="grid grid-cols-2 gap-3">
        <Button variant="green" size="lg" className="px-3 sm:px-6" icon={<ArrowDown size={22} />} onClick={() => nav('/stock/in')}>Stock In</Button>
        <Button variant="red" size="lg" className="px-3 sm:px-6" icon={<ArrowUp size={22} />} onClick={() => nav('/stock/out')}>Stock Out</Button>
      </div>

      <Card className="mt-4 grid grid-cols-3 divide-x divide-slate-200 py-4 text-center">
        <div><div className="text-2xl font-black num md:text-3xl">{filled.length}</div><div className="text-sm font-bold text-slate-500">Rooms in use</div></div>
        <div><div className="text-2xl font-black text-brand num md:text-3xl">{num(totalCases)}</div><div className="text-sm font-bold text-slate-500">Cases in rooms</div></div>
        <div><div className="text-2xl font-black num md:text-3xl">{num(looseCases)}</div><div className="text-sm font-bold text-slate-500">No room</div></div>
      </Card>

      {rooms.length > 0 && <div className="mt-4"><SearchBox value={q} onChange={setQ} placeholder="Search room no or product" /></div>}

      {rooms.length === 0 ? (
        <Card className="mt-4">
          <Empty icon={<DoorOpen size={28} />} title="No rooms yet"
            text="Type a Room No when you save a Stock In entry. The room and its cases will appear here." />
        </Card>
      ) : shown.length === 0 && looseShown.length === 0 ? (
        <Card className="mt-4"><Empty title="Nothing found" text={`No room or product matches "${q}".`} /></Card>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => (
            <Card key={r.room} className={cx('p-4 sm:p-5', r.cases <= 0 && 'opacity-70')}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', r.cases > 0 ? 'bg-brand-soft text-brand' : 'bg-slate-100 text-slate-400')}>
                    <DoorOpen size={20} />
                  </div>
                  <div className="min-w-0">
                    <div className="break-words text-lg font-black leading-tight">Room {r.room}</div>
                    <div className="text-xs font-bold text-slate-400">Last entry {fmtShort(r.lastDate)}</div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className={cx('text-2xl font-black num', r.cases > 0 ? 'text-brand' : r.cases < 0 ? 'text-bad' : 'text-slate-400')}>{num(r.cases)}</div>
                  <div className="text-xs font-bold text-slate-500">{r.cases > 0 ? 'cases' : r.cases < 0 ? 'cases (check)' : 'Empty'}</div>
                </div>
              </div>
              {r.items.length > 0 && (
                <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                  {r.items.map((i) => <ItemRow key={i.product.id} i={i} onClick={() => nav(`/stock/product/${i.product.id}`)} />)}
                </div>
              )}
              {r.items.some((i) => i.cases < 0) && (
                <p className="mt-2 flex items-start gap-1.5 text-xs font-bold text-bad">
                  <AlertTriangle size={14} className="mt-px shrink-0" /> More cases went out of this room than came in. Check the Room No on the entries.
                </p>
              )}
            </Card>
          ))}

          {looseShown.length > 0 && (
            <Card className="border-2 border-dashed border-slate-200 p-4 shadow-none sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-500"><Package size={20} /></div>
                  <div className="min-w-0">
                    <div className="text-lg font-black leading-tight">No room</div>
                    <div className="text-xs font-bold text-slate-400">Opening stock or entries without Room No</div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-2xl font-black num">{num(looseCases)}</div>
                  <div className="text-xs font-bold text-slate-500">cases</div>
                </div>
              </div>
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                {looseShown.map((i) => <ItemRow key={i.product.id} i={i} onClick={() => nav(`/stock/product/${i.product.id}`)} />)}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function ItemRow({ i, onClick }: { i: RoomItem; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 py-2.5 text-left">
      <div className="min-w-0 flex-1">
        <div className="break-words font-bold leading-snug">{i.product.name}</div>
        {i.product.company && <div className="text-xs font-bold text-slate-400">{i.product.company}</div>}
      </div>
      <div className="shrink-0 text-right">
        <div className={cx('font-black num', i.cases < 0 && 'text-bad')}>{csPcs(i.cases, i.product.items_per_case)}</div>
        <div className="text-xs text-slate-500 num">{num(i.qty)} pcs</div>
      </div>
    </button>
  );
}
