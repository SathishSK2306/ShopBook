/**
 * Data access layer. Uses Supabase when configured, otherwise browser localStorage (demo mode).
 * Every screen goes through these functions, so switching to Supabase needs no UI changes.
 */
import { supabase } from './supabase';
import { uid } from './format';
import type { Row, Table } from './types';

const LS = 'shopbook:';
const lsGet = (t: Table): any[] => { try { return JSON.parse(localStorage.getItem(LS + t) || '[]'); } catch { return []; } };
const lsSet = (t: Table, rows: any[]) => localStorage.setItem(LS + t, JSON.stringify(rows));
const keyOf = (t: Table) => (t === 'settings' ? 'key' : 'id');

export async function listAll<T extends Table>(t: T): Promise<Row<T>[]> {
  if (!supabase) return lsGet(t);
  const out: Row<T>[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase.from(t).select('*').order(keyOf(t)).range(from, from + page - 1);
    if (error) throw error;
    out.push(...((data ?? []) as Row<T>[]));
    if (!data || data.length < page) break;
  }
  return out;
}

export async function insertRow<T extends Table>(t: T, row: Partial<Row<T>>): Promise<Row<T>> {
  const full: any = t === 'settings' ? { ...row } : { id: uid(), created_at: new Date().toISOString(), ...row };
  if (!supabase) { const rows = lsGet(t); rows.push(full); lsSet(t, rows); return full; }
  const { data, error } = await supabase.from(t).insert(full).select().single();
  if (error) throw error;
  return data as Row<T>;
}

export async function updateRow<T extends Table>(t: T, id: string, patch: Partial<Row<T>>): Promise<Row<T>> {
  const k = keyOf(t);
  if (!supabase) {
    const rows = lsGet(t);
    const i = rows.findIndex((r) => r[k] === id);
    if (i < 0) throw new Error('Record not found');
    rows[i] = { ...rows[i], ...patch };
    lsSet(t, rows);
    return rows[i];
  }
  const { data, error } = await supabase.from(t).update(patch as any).eq(k, id).select().single();
  if (error) throw error;
  return data as Row<T>;
}

export async function deleteRow(t: Table, id: string): Promise<void> {
  const k = keyOf(t);
  if (!supabase) { lsSet(t, lsGet(t).filter((r) => r[k] !== id)); return; }
  const { error } = await supabase.from(t).delete().eq(k, id);
  if (error) throw error;
}

/** Insert or update rows matched on `keys` (e.g. attendance on employee_id + date). */
export async function upsertRows<T extends Table>(t: T, rows: Partial<Row<T>>[], keys: string[]): Promise<Row<T>[]> {
  if (!rows.length) return [];
  if (!supabase) {
    const all = lsGet(t);
    const result: any[] = [];
    for (const r of rows as any[]) {
      const i = all.findIndex((x) => keys.every((k) => x[k] === r[k]));
      if (i >= 0) { all[i] = { ...all[i], ...r, id: all[i].id ?? r.id }; result.push(all[i]); }
      else {
        const n = t === 'settings' ? { ...r } : { id: uid(), created_at: new Date().toISOString(), ...r };
        all.push(n); result.push(n);
      }
    }
    lsSet(t, all);
    return result;
  }
  const { data, error } = await supabase.from(t).upsert(rows as any[], { onConflict: keys.join(',') }).select();
  if (error) throw error;
  return (data ?? []) as Row<T>[];
}

export function clearLocal() {
  Object.keys(localStorage).filter((k) => k.startsWith(LS)).forEach((k) => localStorage.removeItem(k));
}
