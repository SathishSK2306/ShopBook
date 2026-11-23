import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type { Role } from './types';

export interface AppUser { id: string; name: string; login: string; role: Role }

interface AuthCtx {
  user: AppUser | null;
  loading: boolean;
  isOwner: boolean;
  login: (username: string, password: string, remember: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

/** Demo-mode logins (only used when Supabase is not configured). */
export const DEMO_USERS: (AppUser & { password: string })[] = [
  { id: 'demo-owner', name: 'Owner', login: 'owner', password: 'owner123', role: 'owner' },
  { id: 'demo-staff', name: 'Staff', login: 'staff', password: 'staff123', role: 'staff' },
];
const SESSION_KEY = 'shopbook-session';

/** Users type a mobile number or username; Supabase Auth needs an email, so map it. */
export const toEmail = (u: string) => (u.includes('@') ? u.trim().toLowerCase() : `${u.replace(/\s+/g, '').toLowerCase()}@shopbook.local`);

async function loadProfile(id: string, email: string): Promise<AppUser> {
  const { data } = await supabase!.from('profiles').select('full_name, role').eq('id', id).maybeSingle();
  const login = email.endsWith('@shopbook.local') ? email.replace('@shopbook.local', '') : email;
  return { id, login, name: data?.full_name || login, role: (data?.role as Role) || 'staff' };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
      if (raw) try { setUser(JSON.parse(raw)); } catch { /* ignore */ }
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(async ({ data }) => {
      const s = data.session;
      if (s) setUser(await loadProfile(s.user.id, s.user.email ?? ''));
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT' || !s) setUser(null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const login = async (username: string, password: string, remember: boolean) => {
    if (!supabase) {
      const u = DEMO_USERS.find((d) => d.login === username.trim().toLowerCase() && d.password === password);
      if (!u) throw new Error('Wrong username or password');
      const { password: _p, ...safe } = u;
      (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(safe));
      setUser(safe);
      return;
    }
    const email = toEmail(username);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong username or password' : error.message);
    setUser(await loadProfile(data.user.id, data.user.email ?? email));
  };

  const logout = async () => {
    if (supabase) await supabase.auth.signOut();
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
  };

  return (
    <Ctx.Provider value={{ user, loading, isOwner: user?.role === 'owner', login, logout }}>
      {children}
    </Ctx.Provider>
  );
}
