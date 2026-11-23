/**
 * Notifications — PLACEHOLDER.
 * The client has not yet confirmed what kind of notification they want (SMS / WhatsApp / push).
 * For now the app records every notifiable event in the `notification_outbox` table with the
 * registered numbers (max 2). When the channel is decided, a Supabase Edge Function (or a DB
 * webhook) can read pending rows and send them through the chosen provider, then mark them `sent`.
 */
export interface NotifyConfig {
  enabled: boolean;
  numbers: string[]; // max 2 registered mobile numbers
  events: Record<string, boolean>;
}

export const NOTIFY_EVENTS: { key: string; label: string; hint: string }[] = [
  { key: 'payment_received', label: 'Payment received', hint: 'When a customer payment is entered' },
  { key: 'goods_dispatched', label: 'Goods dispatched', hint: 'When a dispatch / stock out is saved' },
  { key: 'stock_in', label: 'Goods received', hint: 'When new stock arrives' },
  { key: 'low_stock', label: 'Low stock alert', hint: 'When a product falls below its minimum cases' },
  { key: 'attendance_saved', label: 'Attendance saved', hint: 'Daily attendance summary' },
  { key: 'salary_paid', label: 'Salary paid', hint: 'When salary is marked as paid' },
  { key: 'daily_summary', label: 'Daily business summary', hint: 'End-of-day summary (needs scheduler)' },
];

export const MAX_NUMBERS = 2;

export const defaultNotify: NotifyConfig = {
  enabled: false,
  numbers: ['', ''],
  events: Object.fromEntries(NOTIFY_EVENTS.map((e) => [e.key, true])),
};

export function readNotify(value: any): NotifyConfig {
  const v = value || {};
  return {
    enabled: !!v.enabled,
    numbers: [...(v.numbers || []), '', ''].slice(0, MAX_NUMBERS),
    events: { ...defaultNotify.events, ...(v.events || {}) },
  };
}

export const SHOP_DEFAULT = { name: 'My Shop', address: '', phone: '', gstin: '' };
export type ShopInfo = typeof SHOP_DEFAULT;
