import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, Check, CheckCheck, FileText, Pencil, Plus, Trash2, Undo2, Users } from 'lucide-react';
import { useStore } from '../lib/store';
import { addDays, addMonths, dow, fmtDate, fmtMonth, fmtMonthFull, inr, monthOf, parseISO, todayStr } from '../lib/format';
import { salaryFor } from '../lib/calc';
import { payslipPdf, savePdf } from '../lib/pdf';
import type { AttStatus, Employee, PayType } from '../lib/types';
import { Avatar, Badge, Button, Card, Empty, Field, Modal, PageHeader, Segmented, cx, errToast, toast, useBusy } from '../components/ui';

type Tab = 'attendance' | 'salary' | 'employees';

export default function Staff() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'attendance';
  return (
    <div>
      <PageHeader title={tab === 'salary' ? 'Salary' : tab === 'employees' ? 'Employees' : 'Attendance'} />
      <Segmented className="mb-4 md:max-w-md" value={tab} onChange={(t) => setParams({ tab: t })}
        options={[{ value: 'attendance', label: 'Attendance' }, { value: 'salary', label: 'Salary' }, { value: 'employees', label: 'Employees' }]} />
      {tab === 'attendance' ? <AttendanceTab /> : tab === 'salary' ? <SalaryTab /> : <EmployeesTab />}
    </div>
  );
}

// ---------------- Attendance ----------------
const STATUS: { value: AttStatus; label: string; active: string }[] = [
  { value: 'full', label: 'Full', active: 'bg-good text-white shadow-sm' },
  { value: 'half', label: 'Half', active: 'bg-warn text-white shadow-sm' },
  { value: 'leave', label: 'Leave', active: 'bg-bad text-white shadow-sm' },
];

function AttendanceTab() {
  const { db, upsert, notify } = useStore();
  const today = todayStr();
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState<Record<string, AttStatus>>({});
  const [busy, run] = useBusy();
  const emps = db.employees.filter((e) => e.active).sort((a, b) => a.name.localeCompare(b.name));

  const saved = useMemo(() => {
    const m: Record<string, AttStatus> = {};
    db.attendance.filter((a) => a.date === date).forEach((a) => (m[a.employee_id] = a.status));
    return m;
  }, [db.attendance, date]);
  useEffect(() => setDraft(saved), [saved]);

  const strip = Array.from({ length: 5 }, (_, i) => addDays(date, i - 3));
  const count = (s: AttStatus) => emps.filter((e) => draft[e.id] === s).length;
  const marked = emps.filter((e) => draft[e.id]).length;
  const dirty = emps.some((e) => draft[e.id] !== saved[e.id]);

  const save = () => run(async () => {
    const rows = emps.filter((e) => draft[e.id]).map((e) => ({ employee_id: e.id, date, status: draft[e.id] }));
    if (!rows.length) throw new Error('Mark attendance first');
    await upsert('attendance', rows, ['employee_id', 'date']);
    notify('attendance_saved', `Attendance saved for ${fmtDate(date)}: ${count('full')} full day, ${count('half')} half day, ${count('leave')} leave.`);
    toast(`Attendance saved for ${fmtDate(date)}`);
  });

  if (!emps.length) return <Card><Empty icon={<Users />} title="No employees yet" text="Add employees in the Employees tab first." /></Card>;

  return (
    <div className="pb-24 md:pb-0">
      <div className="flex items-center gap-2">
        <div className="grid flex-1 grid-cols-5 gap-2">
          {strip.map((d) => {
            const future = d > today;
            return (
              <button key={d} disabled={future} onClick={() => setDate(d)}
                className={cx('rounded-2xl py-2.5 text-center transition', d === date ? 'bg-warn text-white shadow-md shadow-warn/30' : 'bg-white shadow-card', future && 'opacity-40')}>
                <div className={cx('text-sm font-bold', d === date ? 'text-white/90' : 'text-slate-500')}>{dow(d)}</div>
                <div className="text-lg font-black">{parseISO(d).getDate()}</div>
              </button>
            );
          })}
        </div>
        <label className="relative grid h-14 w-12 shrink-0 cursor-pointer place-items-center rounded-2xl bg-white shadow-card" title="Pick date">
          <Calendar size={20} />
          <input type="date" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-3">
        {[{ s: 'full' as const, l: 'Full Day', c: 'text-good' }, { s: 'half' as const, l: 'Half Day', c: 'text-warn' }, { s: 'leave' as const, l: 'Leave', c: 'text-bad' }].map((x) => (
          <Card key={x.s} className="py-4 text-center"><div className={cx('text-3xl font-black', x.c)}>{count(x.s)}</div><div className="text-sm font-bold text-slate-500">{x.l}</div></Card>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 px-1">
        <div className="min-w-0 text-[13px] font-bold text-slate-500 sm:text-sm">
          <span className="whitespace-nowrap">{fmtDate(date)}</span> · <span className="whitespace-nowrap">{marked}/{emps.length} marked</span>
          {Object.keys(saved).length > 0 && !dirty && <span className="whitespace-nowrap text-good"> · saved</span>}
        </div>
        <button className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-brand-soft px-3 py-1.5 text-[13px] font-black text-brand sm:text-sm"
          onClick={() => setDraft(Object.fromEntries(emps.map((e) => [e.id, draft[e.id] || 'full'])))}>
          <CheckCheck size={16} /> Rest Full
        </button>
      </div>

      <Card className="mt-2 divide-y divide-slate-100 px-3 sm:px-4 md:px-5">
        {emps.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 py-3 sm:flex-nowrap sm:py-3.5">
            <Avatar name={e.name} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-black">{e.name}</div>
              <div className="truncate text-[13px] text-slate-500 sm:text-sm">{e.pay_type === 'monthly' ? `Monthly · ${inr(e.salary)}` : `Daily · ${inr(e.salary)}/day`}</div>
            </div>
            <Segmented className="w-full sm:w-64" value={draft[e.id] ?? ('' as AttStatus)} onChange={(v) => setDraft({ ...draft, [e.id]: v })}
              options={STATUS.map((s) => ({ value: s.value, label: s.label, active: s.active }))} />
          </div>
        ))}
      </Card>

      <div className="fixed inset-x-0 bottom-[68px] z-30 bg-gradient-to-t from-page via-page to-transparent px-4 pb-3 pt-6 md:static md:mt-5 md:bg-none md:p-0">
        <Button variant="orange" size="lg" className="w-full" icon={<Check size={22} />} loading={busy} onClick={save} disabled={!marked}>
          Save Attendance ({marked})
        </Button>
      </div>
    </div>
  );
}

// ---------------- Salary ----------------
function SalaryTab() {
  const { db, create, remove, notify, shop } = useStore();
  const [month, setMonth] = useState(monthOf(todayStr()));
  const [busy, run] = useBusy();
  const emps = db.employees.filter((e) => e.active || db.attendance.some((a) => a.employee_id === e.id && a.date.startsWith(month)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const rows = emps.map((e) => ({ e, calc: salaryFor(e, db.attendance, month), paid: db.salary_payments.find((p) => p.employee_id === e.id && p.month === month) }));
  const total = rows.reduce((a, r) => a + r.calc.payable, 0);
  const paidCount = rows.filter((r) => r.paid).length;
  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthOf(todayStr()), -i));

  const markPaid = (r: (typeof rows)[number]) => run(async () => {
    if (!confirm(`Mark ${inr(r.calc.payable)} as paid to ${r.e.name} for ${fmtMonth(month)}?`)) return;
    await create('salary_payments', { employee_id: r.e.id, month, amount: r.calc.payable, paid_on: todayStr(), notes: '' });
    notify('salary_paid', `Salary ${inr(r.calc.payable)} has been paid to ${r.e.name} for ${fmtMonth(month)}.`);
    toast('Marked as paid');
  });
  const undo = (id: string) => run(async () => { if (confirm('Undo this salary payment?')) { await remove('salary_payments', id); toast('Payment removed'); } });

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <select className="w-full rounded-full border border-slate-200 bg-white px-4 py-2 font-bold sm:w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
          {months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
        </select>
      </div>
      <div className="rounded-2xl bg-gradient-to-br from-[#ea7a1c] to-[#f39b3b] p-5 text-white shadow-card sm:p-6">
        <div className="text-xs font-extrabold uppercase tracking-wide text-white/85 sm:text-sm">Total payable — {fmtMonthFull(month)}</div>
        <div className="mt-1 text-3xl font-black num sm:text-4xl">{inr(total)}</div>
        <div className="mt-2 text-sm text-white/90">{rows.length} employees · {paidCount} paid · {rows.length - paidCount} pending</div>
      </div>

      {!rows.length && <Card className="mt-4"><Empty title="No employees" /></Card>}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {rows.map((r) => (
          <Card key={r.e.id} className="p-4 sm:p-5">
            <div className="flex items-center gap-3 sm:gap-4">
              <Avatar name={r.e.name} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-black">{r.e.name}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
                  <Badge tone={r.e.pay_type === 'monthly' ? 'brand' : 'warn'}>{r.e.pay_type}</Badge>
                  <span className="whitespace-nowrap num">{inr(r.e.salary)}{r.e.pay_type === 'monthly' ? ' / month' : ' / day'}</span>
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-bold sm:gap-2 sm:text-sm">
              <span className="rounded-full bg-good-soft px-2.5 py-1 text-good sm:px-3">Full {r.calc.full}</span>
              <span className="rounded-full bg-warn-soft px-2.5 py-1 text-warn sm:px-3">Half {r.calc.half}</span>
              <span className="rounded-full bg-bad-soft px-2.5 py-1 text-bad sm:px-3">Leave {r.calc.leave}</span>
              {r.calc.unmarked > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-500 sm:px-3">Not marked {r.calc.unmarked}</span>}
            </div>
            <div className="mt-4 space-y-2 border-b border-slate-100 pb-4 text-sm sm:text-[15px]">
              {r.calc.lines.map((l) => (
                <div key={l.label} className="flex justify-between gap-3">
                  <span className="min-w-0 text-slate-500">{l.label}</span>
                  <span className={cx('shrink-0 font-black num', l.kind === 'minus' && 'text-bad', l.kind === 'zero' && 'text-slate-400')}>{l.kind === 'minus' ? '− ' : ''}{inr(l.amount)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <span className="font-black">Payable</span>
              <span className="text-xl font-black num sm:text-2xl">{inr(r.calc.payable)}</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-3">
              <Button variant="outline" className="min-w-0 px-2 text-sm sm:px-4 sm:text-[15px]" icon={<FileText size={18} className="shrink-0 text-bad" />}
                onClick={() => savePdf(payslipPdf(shop, r.e, fmtMonthFull(month), r.calc, r.paid), `Payslip_${r.e.name.replace(/\s+/g, '_')}_${month}.pdf`)}>Payslip</Button>
              {r.paid ? (
                <div className="flex min-w-0 items-center justify-center gap-1.5 rounded-xl bg-good-soft px-2 text-sm font-black text-good">
                  <Check size={16} className="shrink-0" /> <span className="truncate">Paid {fmtDate(r.paid.paid_on).slice(0, 6)}</span>
                  <button title="Undo payment" aria-label="Undo payment" onClick={() => undo(r.paid!.id)} className="ml-0.5 shrink-0 rounded-lg p-1 text-slate-400 hover:text-bad"><Undo2 size={15} /></button>
                </div>
              ) : (
                <Button variant="orange" className="min-w-0 px-2 text-sm sm:px-4 sm:text-[15px]" loading={busy} onClick={() => markPaid(r)}>Mark as Paid</Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------------- Employees ----------------
function EmployeesTab() {
  const { db, remove } = useStore();
  const [edit, setEdit] = useState<Employee | 'new' | null>(null);
  const list = [...db.employees].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const del = async (e: Employee) => {
    const n = db.attendance.filter((a) => a.employee_id === e.id).length;
    if (!confirm(`Delete ${e.name}${n ? ` and ${n} attendance records` : ''}? Tip: mark as inactive instead to keep history.`)) return;
    try {
      for (const a of db.attendance.filter((a) => a.employee_id === e.id)) await remove('attendance', a.id);
      for (const p of db.salary_payments.filter((p) => p.employee_id === e.id)) await remove('salary_payments', p.id);
      await remove('employees', e.id);
      toast('Employee deleted');
    } catch (err) { errToast(err); }
  };
  return (
    <div>
      <div className="mb-4 flex justify-end"><Button className="w-full sm:w-auto" icon={<Plus size={18} />} onClick={() => setEdit('new')}>Add employee</Button></div>
      {!list.length ? <Card><Empty icon={<Users />} title="No employees yet" /></Card> : (
        <Card className="divide-y divide-slate-100 px-3 sm:px-5">
          {list.map((e) => (
            <div key={e.id} className={cx('flex items-center gap-3 py-3.5 sm:gap-4 sm:py-4', !e.active && 'opacity-50')}>
              <Avatar name={e.name} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-black">{e.name}</span>
                  {!e.active && <Badge tone="slate">Inactive</Badge>}
                </div>
                <div className="truncate text-[13px] text-slate-500 sm:text-sm">{e.phone || 'No mobile'}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="whitespace-nowrap font-black num">{inr(e.salary)}<span className="text-sm font-bold text-slate-500">{e.pay_type === 'daily' ? '/day' : '/month'}</span></span>
                  <Badge tone={e.pay_type === 'monthly' ? 'brand' : 'warn'}>{e.pay_type}</Badge>
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <button title="Edit" aria-label={`Edit ${e.name}`} onClick={() => setEdit(e)} className="grid h-10 w-10 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-brand"><Pencil size={18} /></button>
                <button title="Delete" aria-label={`Delete ${e.name}`} onClick={() => del(e)} className="grid h-10 w-10 place-items-center rounded-xl text-slate-400 hover:bg-bad-soft hover:text-bad"><Trash2 size={18} /></button>
              </div>
            </div>
          ))}
        </Card>
      )}
      {edit && <EmployeeForm emp={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function EmployeeForm({ emp, onClose }: { emp: Employee | null; onClose: () => void }) {
  const { create, patch } = useStore();
  const [f, setF] = useState({ name: emp?.name ?? '', phone: emp?.phone ?? '', pay_type: emp?.pay_type ?? ('monthly' as PayType), salary: emp ? String(emp.salary) : '', active: emp?.active ?? true });
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('Enter employee name');
    const salary = Number(f.salary);
    if (!salary || salary <= 0) throw new Error(f.pay_type === 'monthly' ? 'Enter monthly salary' : 'Enter daily wage');
    const row = { name: f.name.trim(), phone: f.phone.trim(), pay_type: f.pay_type, salary, active: f.active };
    if (emp) await patch('employees', emp.id, row); else await create('employees', { ...row, joined_on: todayStr() });
    toast(emp ? 'Employee updated' : 'Employee added');
    onClose();
  });
  return (
    <Modal open onClose={onClose} title={emp ? 'Edit employee' : 'Add employee'}
      footer={<><Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button><Button className="flex-1" loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Name"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Mobile"><input className="field" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Salary type">
          <Segmented value={f.pay_type} onChange={(v) => setF({ ...f, pay_type: v })} options={[{ value: 'monthly', label: 'Monthly salary' }, { value: 'daily', label: 'Daily wage' }]} />
        </Field>
        <Field label={f.pay_type === 'monthly' ? 'Monthly salary (₹)' : 'Wage per full day (₹)'}
          hint={f.pay_type === 'monthly' ? 'Leave = 1 day salary deducted, half day = ½ day deducted (day salary = monthly ÷ days in month).' : 'Half day = ½ wage. Leave days are not paid.'}>
          <input className="field" inputMode="decimal" value={f.salary} onChange={(e) => setF({ ...f, salary: e.target.value })} />
        </Field>
        <label className="flex items-center gap-3 font-bold"><input type="checkbox" className="h-5 w-5 accent-brand" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (shows in daily attendance)</label>
      </div>
    </Modal>
  );
}
