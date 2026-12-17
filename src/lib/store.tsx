import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { deleteRow, insertRow, listAll, updateRow, upsertRows } from './db';
import { useAuth } from './auth';
import { DEMO } from './supabase';
import { readNotify, SHOP_DEFAULT, type NotifyConfig, type ShopInfo } from './notify';
import { seedDemo } from './seed';
import { TABLES, type DB, type Row, type Table } from './types';

const empty = (): DB => ({
  products: [], stock_movements: [], customers: [], ledger_entries: [], employees: [],
  attendance: [], salary_payments: [], salary_advances: [], settings: [], notification_outbox: [],
});

interface Store {
  db: DB;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  create: <T extends Table>(t: T, row: Partial<Row<T>>) => Promise<Row<T>>;
  patch: <T extends Table>(t: T, id: string, p: Partial<Row<T>>) => Promise<Row<T>>;
  remove: (t: Table, id: string) => Promise<void>;
  upsert: <T extends Table>(t: T, rows: Partial<Row<T>>[], keys: string[]) => Promise<void>;
  setting: (key: string) => any;
  saveSetting: (key: string, value: any) => Promise<void>;
  notify: (event: string, message: string) => Promise<void>;
  /** Notifications created since the Notifications screen was last opened on this device. */
  unread: number;
  markNotificationsSeen: () => void;
  shop: ShopInfo;
  notifyCfg: NotifyConfig;
}

const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

const SEEN_KEY = 'shopbook-notifications-seen';
const idOf = (t: Table, r: any) => (t === 'settings' ? r.key : r.id);

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [db, setDb] = useState<DB>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (DEMO) seedDemo();
      // Tables added by a later database update load as empty until that update is run, so the app still opens.
      const OPTIONAL: Table[] = ['salary_advances'];
      const lists = await Promise.all(TABLES.map((t) => (OPTIONAL.includes(t) ? listAll(t).catch(() => []) : listAll(t))));
      const next = empty() as any;
      TABLES.forEach((t, i) => (next[t] = lists[i]));
      setDb(next);
    } catch (e: any) {
      setError(e?.message || 'Could not load data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (user) reload(); else setDb(empty()); }, [user, reload]);

  const create: Store['create'] = async (t, row) => {
    const r = await insertRow(t, row);
    setDb((d) => ({ ...d, [t]: [...d[t], r] }));
    return r;
  };
  const patch: Store['patch'] = async (t, id, p) => {
    const r = await updateRow(t, id, p);
    setDb((d) => ({ ...d, [t]: (d[t] as any[]).map((x) => (idOf(t, x) === id ? r : x)) }));
    return r;
  };
  const remove: Store['remove'] = async (t, id) => {
    await deleteRow(t, id);
    setDb((d) => ({ ...d, [t]: (d[t] as any[]).filter((x) => idOf(t, x) !== id) }));
  };
  const upsert: Store['upsert'] = async (t, rows, keys) => {
    const saved = await upsertRows(t, rows, keys);
    setDb((d) => {
      const list = [...(d[t] as any[])];
      for (const s of saved as any[]) {
        const i = list.findIndex((x) => keys.every((k) => x[k] === s[k]));
        if (i >= 0) list[i] = s; else list.push(s);
      }
      return { ...d, [t]: list };
    });
  };

  const setting = useCallback((key: string) => db.settings.find((s) => s.key === key)?.value, [db.settings]);
  const saveSetting = async (key: string, value: any) => { await upsert('settings', [{ key, value }], ['key']); };

  const shop = useMemo<ShopInfo>(() => ({ ...SHOP_DEFAULT, ...(setting('shop') || {}) }), [setting]);
  const notifyCfg = useMemo(() => readNotify(setting('notifications')), [setting]);

  /** Record a one-line notification; it shows on the Notifications screen (status 'pending' until an automatic sender delivers it). */
  const notify = async (event: string, message: string) => {
    const cfg = notifyCfg;
    if (!cfg.events[event]) return;
    const to = cfg.whatsapp.trim();
    try {
      await create('notification_outbox', { event, message, recipients: to ? [to] : [], status: 'pending' });
    } catch { /* never block the main action because of a notification */ }
  };

  const [seenAt, setSeenAt] = useState(() => { try { return localStorage.getItem(SEEN_KEY) || ''; } catch { return ''; } });
  const unread = useMemo(() => db.notification_outbox.filter((n) => (n.created_at ?? '') > seenAt).length, [db.notification_outbox, seenAt]);
  const markNotificationsSeen = useCallback(() => {
    const now = new Date().toISOString();
    try { localStorage.setItem(SEEN_KEY, now); } catch { /* private mode */ }
    setSeenAt(now);
  }, []);

  return (
    <Ctx.Provider value={{ db, loading, error, reload, create, patch, remove, upsert, setting, saveSetting, notify, unread, markNotificationsSeen, shop, notifyCfg }}>
      {children}
    </Ctx.Provider>
  );
}
