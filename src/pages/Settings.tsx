import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell, CloudDownload, CloudUpload, Database, LogOut, Store, UserCircle2 } from 'lucide-react';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { DEMO } from '../lib/supabase';
import { clearLocal, upsertRows } from '../lib/db';
import { seedDemo } from '../lib/seed';
import { fmtDate, todayStr } from '../lib/format';
import { MAX_NUMBERS, NOTIFY_EVENTS, type NotifyConfig } from '../lib/notify';
import { TABLES, type Table } from '../lib/types';
import { Badge, Button, Card, Field, PageHeader, cx, errToast, toast, useBusy } from '../components/ui';

const Section = ({ id, icon, title, children, right }: { id?: string; icon: ReactNode; title: string; children: ReactNode; right?: ReactNode }) => (
  <Card className="scroll-mt-6 p-5 md:p-6"><div id={id} />
    <div className="mb-4 flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">{icon}</div>
      <h2 className="flex-1 text-lg font-black">{title}</h2>
      {right}
    </div>
    {children}
  </Card>
);

export default function Settings() {
  const { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); }, [hash]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Settings" />
      <AccountSection />
      <ShopSection />
      <NotificationSection />
      <BackupSection />
      {!DEMO && (
        <Section icon={<Database size={20} />} title="Users">
          <p className="text-sm text-slate-600">
            Add another login in <b>Supabase → Authentication → Users → Add user</b> with email <code>&lt;mobile or username&gt;@shopbook.local</code> and a password.
            Every login has full owner access.
          </p>
        </Section>
      )}
    </div>
  );
}

function AccountSection() {
  const { user, logout, updateName } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [busy, run] = useBusy();
  useEffect(() => setName(user?.name ?? ''), [user?.name]);
  const changed = name.trim() !== (user?.name ?? '') && !!name.trim();
  return (
    <Section icon={<UserCircle2 size={20} />} title="My account"
      right={<Button variant="outline" size="sm" icon={<LogOut size={16} />} onClick={logout}>Logout</Button>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Owner name" hint="Shown in the app menu and on the dashboard.">
          <input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        </Field>
        <Field label="Login username" hint="Change the login or password in Supabase → Authentication → Users.">
          <input className="field bg-slate-50 text-slate-500" value={user?.login ?? ''} readOnly />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button loading={busy} disabled={!changed} onClick={() => run(async () => { await updateName(name); toast('Name updated'); })}>Save name</Button>
        <span className="text-xs text-slate-400">Owner · full access to add, edit and delete all entries.</span>
      </div>
    </Section>
  );
}

function ShopSection() {
  const { shop, saveSetting } = useStore();
  const [f, setF] = useState(shop);
  const [busy, run] = useBusy();
  useEffect(() => setF(shop), [shop]);
  return (
    <Section icon={<Store size={20} />} title="Shop details (printed on PDFs)">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Shop name"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone"><input className="field" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Address"><input className="field" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="GSTIN (optional)"><input className="field" value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value })} /></Field>
      </div>
      <Button className="mt-4" loading={busy} onClick={() => run(async () => { await saveSetting('shop', f); toast('Shop details saved'); })}>Save</Button>
    </Section>
  );
}

function NotificationSection() {
  const { notifyCfg, saveSetting, db } = useStore();
  const [f, setF] = useState<NotifyConfig>(notifyCfg);
  const [busy, run] = useBusy();
  useEffect(() => setF(notifyCfg), [notifyCfg]);
  const recent = [...db.notification_outbox].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, 8);

  const save = () => run(async () => {
    const numbers = f.numbers.map((n) => n.replace(/\D/g, ''));
    if (numbers.some((n) => n && n.length !== 10 && n.length !== 12)) throw new Error('Enter a valid 10-digit mobile number');
    await saveSetting('notifications', { ...f, numbers });
    toast('Notification settings saved');
  });

  return (
    <Section id="notifications" icon={<Bell size={20} />} title="Notifications" right={<Badge tone="warn">Setup pending</Badge>}>
      <div className="mb-4 rounded-xl bg-warn-soft p-3 text-sm text-[#9a520c]">
        The sending channel (SMS / WhatsApp) is not connected yet. Events are <b>recorded</b> now and will be delivered once the channel is set up.
      </div>
      <label className="mb-4 flex items-center gap-3 font-bold">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
        Enable notifications
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: MAX_NUMBERS }, (_, i) => (
          <Field key={i} label={`Registered mobile ${i + 1}`}>
            <input className="field" inputMode="tel" placeholder="98765 43210" value={f.numbers[i] ?? ''}
              onChange={(e) => { const n = [...f.numbers]; n[i] = e.target.value; setF({ ...f, numbers: n }); }} />
          </Field>
        ))}
      </div>
      <div className="mt-4 grid gap-2 md:grid-cols-2">
        {NOTIFY_EVENTS.map((ev) => (
          <label key={ev.key} className="flex cursor-pointer items-start gap-3 rounded-xl bg-page p-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={!!f.events[ev.key]}
              onChange={(e) => setF({ ...f, events: { ...f.events, [ev.key]: e.target.checked } })} />
            <span><span className="block text-sm font-black">{ev.label}</span><span className="text-xs text-slate-500">{ev.hint}</span></span>
          </label>
        ))}
      </div>
      <Button className="mt-4" loading={busy} onClick={save}>Save notification settings</Button>
      {recent.length > 0 && (
        <div className="mt-5">
          <div className="label">Recent queued notifications</div>
          <div className="divide-y divide-slate-100 rounded-xl bg-page px-3">
            {recent.map((n) => (
              <div key={n.id} className="flex items-start gap-3 py-2.5 text-sm">
                <div className="flex-1">{n.message}<div className="text-xs text-slate-400">{n.created_at ? new Date(n.created_at).toLocaleString('en-IN') : ''} · to {n.recipients.join(', ')}</div></div>
                <Badge tone={n.status === 'sent' ? 'good' : n.status === 'failed' ? 'bad' : 'slate'}>{n.status}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

function BackupSection() {
  const { db, setting, saveSetting, reload } = useStore();
  const [busy, run] = useBusy();
  const fileRef = useRef<HTMLInputElement>(null);
  const last = setting('backup')?.last_at as string | undefined;

  const exportAll = () => run(async () => {
    const payload = { app: 'shopbook', version: 1, exported_at: new Date().toISOString(), data: db };
    const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `shopbook_backup_${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    await saveSetting('backup', { last_at: new Date().toISOString() });
    toast('Backup downloaded');
  });

  const importFile = (file: File) => run(async () => {
    const json = JSON.parse(await file.text());
    if (json?.app !== 'shopbook' || !json.data) throw new Error('This is not a ShopBook backup file');
    if (!confirm(`Restore backup from ${fmtDate(String(json.exported_at).slice(0, 10))}? Records in the backup will be added / overwritten.`)) return;
    // Order matters for foreign keys.
    const order: Table[] = ['products', 'customers', 'ledger_entries', 'stock_movements', 'employees', 'attendance', 'salary_payments', 'settings', 'notification_outbox'];
    for (const t of order.filter((t) => TABLES.includes(t))) {
      const rows = json.data[t] as any[] | undefined;
      if (!rows?.length) continue;
      for (let i = 0; i < rows.length; i += 500) await upsertRows(t, rows.slice(i, i + 500), [t === 'settings' ? 'key' : 'id']);
    }
    await reload();
    toast('Backup restored');
  });

  return (
    <Section id="backup" icon={<CloudUpload size={20} />} title="Backup & restore">
      <p className="text-sm text-slate-600">
        {DEMO ? 'Demo mode keeps data in this browser. Download a backup regularly.' : 'Your data is stored safely in Supabase (cloud database). Also download a backup file regularly for extra safety.'}
        <br />Last backup: <b className={cx(last ? 'text-good' : 'text-warn')}>{last ? new Date(last).toLocaleString('en-IN') : 'Never'}</b>
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button icon={<CloudDownload size={18} />} loading={busy} onClick={exportAll}>Download backup</Button>
        <>
          <Button variant="outline" icon={<CloudUpload size={18} />} disabled={busy} onClick={() => fileRef.current?.click()}>Restore from file</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
        </>
        {DEMO && (
          <>
            <Button variant="ghost" onClick={() => { if (confirm('Reset demo data to the sample data?')) { clearLocal(); seedDemo(true); reload().then(() => toast('Sample data loaded')).catch(errToast); } }}>Reset sample data</Button>
            <Button variant="ghost" className="text-bad" onClick={() => {
              if (confirm('Delete ALL data in this browser and start empty?')) { clearLocal(); localStorage.setItem('shopbook:seeded', '1'); reload().then(() => toast('All data cleared')).catch(errToast); }
            }}>Start empty</Button>
          </>
        )}
      </div>
    </Section>
  );
}
