import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

/** null when no Supabase credentials are configured → the app runs in DEMO mode (browser storage). */
export const supabase: SupabaseClient | null = url && key
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;
export const DEMO = !supabase;

/**
 * The login token lasts about an hour and renews itself in the background. Browsers pause that timer
 * while the tab is hidden or the phone/laptop sleeps, so the first save after coming back can be sent
 * with an expired token ("JWT expired"). These helpers renew the token and retry once.
 */
const isExpired = (e: any) =>
  !!e && (/jwt expired|invalid jwt|jwt.*(expired|invalid)/i.test(String(e.message ?? '')) || e.code === 'PGRST301' || e.code === 'PGRST303');

let refreshing: Promise<boolean> | null = null;
/** Renew the token once, even if several requests fail at the same moment. */
function renewSession(): Promise<boolean> {
  refreshing ??= supabase!.auth.refreshSession()
    .then(({ data, error }) => !error && !!data.session)
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

/**
 * Run a Supabase query; on an expired token renew it and run the query again.
 * `query` must build a NEW request each time it is called.
 */
export async function sb<T>(query: () => PromiseLike<{ data: T; error: any }>): Promise<T> {
  let { data, error } = await query();
  if (isExpired(error)) {
    if (!(await renewSession())) {
      await supabase!.auth.signOut().catch(() => { /* already signed out */ });
      throw new Error('Your login has expired. Please log in again.');
    }
    ({ data, error } = await query());
  }
  if (error) {
    // A new field used before its database column was added (migration not run yet).
    // Also: a new type (e.g. Purchase) or table used before the update that allows it.
    if (/schema cache|column .* does not exist|relation .* does not exist|ledger_entries_type_check/i.test(String(error.message ?? '')))
      throw new Error('Database update needed: run the latest file in supabase/migrations in the Supabase SQL Editor.');
    throw new Error(error.message || 'Something went wrong');
  }
  return data;
}

// Renew the token as soon as the app is back on screen (after sleep / switching apps), before the next save.
if (supabase && typeof document !== 'undefined') {
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    supabase.auth.getSession().then(({ data }) => {
      const exp = data.session?.expires_at;
      if (exp && exp * 1000 - Date.now() < 5 * 60 * 1000) renewSession();
    }).catch(() => { /* next request will retry */ });
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
}
