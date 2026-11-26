import { NavLink, Outlet } from 'react-router-dom';
import { Home, Package, Wallet, Users, BarChart3, Settings, LogOut, Bell, Warehouse } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useStore } from '../lib/store';
import { DEMO } from '../lib/supabase';
import { Button, Spinner, cx } from './ui';

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/stock', label: 'Stock', icon: Package },
  { to: '/warehouse', label: 'Warehouse', icon: Warehouse },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/staff', label: 'Staff', icon: Users },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
];
const ACTIVE: Record<string, string> = { '/': 'text-brand', '/stock': 'text-brand', '/warehouse': 'text-brand', '/accounts': 'text-brand', '/staff': 'text-warn', '/reports': 'text-brand' };

export default function Layout() {
  const { user, logout } = useAuth();
  const { loading, error, reload, shop, unread } = useStore();

  return (
    <div className="min-h-screen md:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200/70 bg-white px-4 py-6 md:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <img src="/logo.png" alt="" className="h-12 w-12 shrink-0" />
          <div className="min-w-0">
            <div className="text-xl font-black leading-tight">Shop<span className="text-brand">Book</span></div>
            <div className="truncate text-xs font-bold text-slate-500">{shop.name}</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {[...NAV, { to: '/notifications', label: 'Notifications', icon: Bell }, { to: '/settings', label: 'Settings', icon: Settings }].map((n) => (
            <NavLink key={n.to} to={n.to} end={(n as any).end}
              className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-2.5 font-extrabold transition',
                isActive ? 'bg-brand-soft text-brand' : 'text-slate-500 hover:bg-slate-50 hover:text-ink')}>
              <n.icon size={20} /> {n.label}
              {n.to === '/notifications' && unread > 0 && <span className="ml-auto rounded-full bg-bad px-2 py-0.5 text-xs font-black text-white">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="rounded-2xl bg-page p-3">
          <div className="text-sm font-black">{user?.name}</div>
          <div className="text-xs font-bold text-slate-500">Owner · {user?.login}</div>
          <button onClick={logout} className="mt-2 flex items-center gap-1.5 text-sm font-bold text-bad"><LogOut size={16} /> Logout</button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 pb-28 md:pb-10">
        {DEMO && (
          <div className="bg-warn-soft px-4 py-2 text-center text-xs font-bold text-warn md:text-sm">
            Demo mode: data is saved in this browser only. Add your Supabase keys in <code>.env.local</code> to go live.
          </div>
        )}
        <div className="mx-auto w-full max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
          {error ? (
            <div className="card p-6 text-center">
              <div className="font-black text-bad">Could not load data</div>
              <p className="mt-1 text-sm text-slate-500">{error}</p>
              <Button className="mt-4" onClick={reload}>Try again</Button>
            </div>
          ) : loading ? <Spinner /> : <Outlet />}
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-slate-200/70 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}
            className={({ isActive }) => cx('flex min-w-0 flex-col items-center gap-1 py-2.5 text-[10px] font-bold sm:text-[11px]', isActive ? ACTIVE[n.to] : 'text-slate-400')}>
            <n.icon size={22} /> {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
