import { useState, type FormEvent } from 'react';
import { BookOpen, Lock, User, Package, Wallet, Users } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { DEMO } from '../lib/supabase';
import { Button } from '../components/ui';

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try { await login(username, password, remember); }
    catch (err: any) { setError(err.message || 'Login failed'); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#2f4fd8] to-[#151f6e] md:flex-row">
      <div className="flex flex-1 flex-col justify-center px-7 pb-10 pt-16 text-white md:px-16">
        <div className="mb-8 grid h-20 w-20 place-items-center rounded-3xl border border-white/20 bg-white/15"><BookOpen size={38} /></div>
        <h1 className="text-5xl font-black tracking-tight md:text-6xl">ShopBook</h1>
        <p className="mt-4 max-w-md text-lg text-white/80">Your shop's digital notebook.<br />Stock, accounts &amp; staff in one place.</p>
        <div className="mt-10 hidden gap-3 md:flex">
          {[{ i: Package, t: 'Stock' }, { i: Wallet, t: 'Accounts' }, { i: Users, t: 'Attendance & Salary' }].map(({ i: I, t }) => (
            <div key={t} className="flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-3 font-bold"><I size={18} /> {t}</div>
          ))}
        </div>
      </div>

      <div className="flex justify-center px-5 pb-8 md:flex-1 md:items-center md:pb-0">
        <form onSubmit={submit} className="w-full max-w-md rounded-[28px] bg-white p-7 text-ink shadow-2xl">
          <h2 className="text-3xl font-black">Welcome back 👋</h2>
          <label className="mt-6 block">
            <span className="label">Mobile / Username</span>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={20} />
              <input className="field h-14 pl-12" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="98765 43210" required />
            </div>
          </label>
          <label className="mt-5 block">
            <span className="label">Password</span>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={20} />
              <input className="field h-14 pl-12 pr-16" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShow(!show)} className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500">{show ? 'Hide' : 'Show'}</button>
            </div>
          </label>
          <label className="mt-5 flex cursor-pointer items-center gap-3 font-extrabold">
            <input type="checkbox" className="h-5 w-5 accent-brand" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me
          </label>
          {error && <div className="mt-4 rounded-xl bg-bad-soft px-4 py-3 text-sm font-bold text-bad">{error}</div>}
          <Button type="submit" size="lg" className="mt-6 w-full" loading={busy}>Login securely</Button>
          {DEMO ? (
            <div className="mt-5 rounded-xl bg-page px-4 py-3 text-sm text-slate-600">
              <b>Demo logins</b> — Owner: <code>owner / owner123</code> · Staff: <code>staff / staff123</code>
            </div>
          ) : (
            <p className="mt-5 text-center text-sm text-slate-500">Forgot password? Ask the shop owner to reset it.</p>
          )}
          <p className="mt-4 text-center text-xs font-bold text-slate-400">🔒 Role-based access · Owner / Staff</p>
        </form>
      </div>
    </div>
  );
}
