import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

/** ShopBook has a single access level: every login is an owner with full access. */
export interface AppUser { id: string; name: string; login: string }

interface AuthCtx {
  user: AppUser | null;
  loading: boolean;
  login: (username: string, password: string, remember: boolean) => Promise<void>;
  logout: () => Promise<void>;
  /** Change the display name shown in the app (sidebar, dashboard greeting, settings). */
  updateName: (name: string) => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

/** Demo-mode logins (only used when Supabase is not configured). */
export const DEMO_USERS: (AppUser & { password: string })[] = [
  { id: 'demo-owner', name: 'Owner', login: 'owner', password: 'owner123' },
];
const SESSION_KEY = 'shopbook-session';

/** Users type a mobile number or username; Supabase Auth needs an email, so map it. */
export const toEmail = (u: string) => (u.includes('@') ? u.trim().toLowerCase() : `${u.replace(/\s+/g, '').toLowerCase()}@shopbook.local`);

async function loadProfile(id: string, email: string): Promise<AppUser> {
  const { data } = await supabase!.from('profiles').select('full_name').eq('id', id).maybeSingle();
  const login = email.endsWith('@shopbook.local') ? email.replace('@shopbook.local', '') : email;
  return { id, login, name: data?.full_name || login };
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

  const updateName = async (name: string) => {
    const clean = name.trim();
    if (!clean) throw new Error('Enter a name');
    if (!user) return;
    if (!supabase) {
      const next = { ...user, name: clean };
      for (const store of [localStorage, sessionStorage]) if (store.getItem(SESSION_KEY)) store.setItem(SESSION_KEY, JSON.stringify(next));
      setUser(next);
      return;
    }
    const { data, error } = await supabase.from('profiles').update({ full_name: clean }).eq('id', user.id).select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('Could not update the name. Run supabase/migrations/002_owner_only.sql first.');
    setUser({ ...user, name: clean });
  };

  return (
    <Ctx.Provider value={{ user, loading, login, logout, updateName }}>
      {children}
    </Ctx.Provider>
  );
}
