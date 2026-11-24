import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, X, Search, CheckCircle2, AlertCircle } from 'lucide-react';
import { initials } from '../lib/format';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Card ----------
export const Card = ({ className, children, onClick }: { className?: string; children: ReactNode; onClick?: () => void }) => (
  <div onClick={onClick} className={cx('card', onClick && 'cursor-pointer transition hover:shadow-md', className)}>{children}</div>
);

// ---------- Button ----------
type Variant = 'primary' | 'green' | 'red' | 'orange' | 'outline' | 'ghost' | 'dark' | 'whatsapp';
const VARIANTS: Record<Variant, string> = {
  whatsapp: 'bg-[#25d366] text-white hover:bg-[#1fb857] shadow-sm shadow-[#25d366]/30',
  primary: 'bg-brand text-white hover:bg-[#2643c4] shadow-sm shadow-brand/20',
  green: 'bg-good text-white hover:bg-[#12905d] shadow-sm shadow-good/20',
  red: 'bg-bad text-white hover:bg-[#d23c33] shadow-sm shadow-bad/20',
  orange: 'bg-warn text-white hover:bg-[#de7b12] shadow-sm shadow-warn/20',
  outline: 'bg-white text-ink border border-slate-200 hover:bg-slate-50',
  ghost: 'bg-transparent text-slate-600 hover:bg-slate-100',
  dark: 'bg-ink text-white hover:bg-black',
};
export function Button({ variant = 'primary', size = 'md', icon, className, children, loading, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode; loading?: boolean }) {
  const sizes = { sm: 'h-9 px-3 text-sm rounded-xl gap-1.5', md: 'h-11 px-4 text-[15px] rounded-xl gap-2', lg: 'h-14 px-6 text-lg rounded-2xl gap-2.5' };
  return (
    <button {...rest} disabled={rest.disabled || loading}
      className={cx('inline-flex items-center justify-center font-extrabold transition active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap', sizes[size], VARIANTS[variant], className)}>
      {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : icon}
      {children}
    </button>
  );
}

export const IconButton = ({ children, onClick, title, className }: { children: ReactNode; onClick?: () => void; title?: string; className?: string }) => (
  <button title={title} aria-label={title} onClick={onClick}
    className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-ink shadow-card transition hover:bg-slate-50 active:scale-95', className)}>
    {children}
  </button>
);

// ---------- Page header ----------
export function PageHeader({ title, subtitle, back, right }: { title: ReactNode; subtitle?: ReactNode; back?: boolean | string; right?: ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="mb-5 flex items-center gap-3">
      {back && (
        <IconButton title="Back" onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))}><ChevronLeft size={22} /></IconButton>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="h1 truncate">{title}</h1>
        {subtitle && <div className="mt-0.5 truncate text-sm font-bold text-slate-500">{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

// ---------- Form ----------
export const Field = ({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) => (
  <label className={cx('block', className)}>
    <span className="label">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
  </label>
);

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
      <input className="field h-12 pl-12" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

// ---------- Segmented ----------
export function Segmented<T extends string>({ options, value, onChange, className }:
  { options: { value: T; label: ReactNode; active?: string }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cx('flex rounded-2xl bg-slate-200/60 p-1', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cx('flex-1 rounded-xl px-3 py-2 text-sm font-extrabold transition whitespace-nowrap',
            value === o.value ? o.active || 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Avatar ----------
const AV = [
  'bg-brand-soft text-brand', 'bg-warn-soft text-warn', 'bg-good-soft text-good', 'bg-bad-soft text-bad', 'bg-violet-soft text-violet',
];
export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <div className={cx('grid shrink-0 place-items-center rounded-2xl font-black', AV[h % AV.length], size === 'md' ? 'h-12 w-12 text-lg' : 'h-9 w-9 text-sm')}>
      {initials(name)}
    </div>
  );
}

// ---------- Badge / chip ----------
export const Badge = ({ children, tone = 'brand' }: { children: ReactNode; tone?: 'brand' | 'good' | 'warn' | 'bad' | 'slate' | 'violet' }) => {
  const t = { brand: 'bg-brand-soft text-brand', good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', slate: 'bg-slate-100 text-slate-600', violet: 'bg-violet-soft text-violet' };
  return <span className={cx('inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide', t[tone])}>{children}</span>;
};

export const Chip = ({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) => (
  <button type="button" onClick={onClick}
    className={cx('rounded-full border px-4 py-2 text-sm font-bold transition whitespace-nowrap', active ? 'border-ink bg-ink text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>
    {children}
  </button>
);

// ---------- Modal (bottom sheet on mobile) ----------
export function Modal({ open, onClose, title, children, footer, wide }:
  { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-[2px] md:items-center md:p-6" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()}
        className={cx('flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-page md:rounded-3xl', wide ? 'md:max-w-2xl' : 'md:max-w-lg')}>
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <h2 className="text-xl font-black">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-200/60"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4 pt-2">{children}</div>
        {footer && <div className="flex gap-3 border-t border-slate-200/70 px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Empty / loading ----------
export const Empty = ({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    {icon && <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand">{icon}</div>}
    <div className="text-lg font-black">{title}</div>
    {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Spinner = () => (
  <div className="grid min-h-[50vh] place-items-center"><span className="h-9 w-9 animate-spin rounded-full border-4 border-brand border-t-transparent" /></div>
);

// ---------- Toasts ----------
type ToastAction = { label: string; onClick: () => void };
type ToastItem = { id: number; msg: string; kind: 'ok' | 'err'; action?: ToastAction };
let push: ((t: ToastItem) => void) | null = null;
let seq = 0;
export const toast = (msg: string, kind: 'ok' | 'err' = 'ok', action?: ToastAction) => push?.({ id: ++seq, msg, kind, action });
export const errToast = (e: any) => toast(e?.message || String(e) || 'Something went wrong', 'err');

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    push = (t) => {
      setItems((s) => [...s, t]);
      setTimeout(() => setItems((s) => s.filter((x) => x.id !== t.id)), t.action ? 9000 : 3200);
    };
    return () => { push = null; };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div key={t.id} className={cx('pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-lg', t.kind === 'ok' ? 'bg-ink' : 'bg-bad')}>
          {t.kind === 'ok' ? <CheckCircle2 size={18} className="shrink-0 text-good" /> : <AlertCircle size={18} className="shrink-0" />}
          <span className="min-w-0">{t.msg}</span>
          {t.action && (
            <button className="ml-1 shrink-0 whitespace-nowrap rounded-xl bg-[#25d366] px-3 py-1.5 text-xs font-black text-white"
              onClick={() => { t.action!.onClick(); setItems((s) => s.filter((x) => x.id !== t.id)); }}>
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Small helper: run an async action with a busy flag + error toast. */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { errToast(e); } finally { setBusy(false); }
  };
  return [busy, run] as const;
}

export const Money = ({ value, className }: { value: string; className?: string }) => <span className={cx('num', className)}>{value}</span>;
