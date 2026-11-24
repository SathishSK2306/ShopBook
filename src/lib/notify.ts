/**
 * Notifications.
 * Every enabled event (payment, dispatch, stock in, low stock, attendance, salary) is saved as a one-line
 * message in `notification_outbox`, so the owner can see it in the app (Notifications screen).
 * Sending to the registered WhatsApp number is NOT connected yet: rows stay 'pending' until an automatic
 * sender (e.g. a Supabase Edge Function) delivers them and marks them 'sent'.
 */

export interface NotifyConfig {
  /** The one WhatsApp number that will receive updates once automatic sending is connected. */
  whatsapp: string;
  events: Record<string, boolean>;
}

export const NOTIFY_EVENTS: { key: string; label: string; hint: string; example: string }[] = [
  { key: 'payment_received', label: 'Payment received', hint: 'When a customer payment is entered', example: 'Amount ₹5,00,000 has been received from KAVITHA.' },
  { key: 'goods_dispatched', label: 'Goods dispatched', hint: 'When a dispatch / stock out is saved', example: 'Goods worth ₹25,000 have been dispatched to KAVITHA.' },
  { key: 'stock_in', label: 'Goods received', hint: 'When new stock arrives', example: 'New stock received: Surf Excel (HUL) – 10 cases.' },
  { key: 'low_stock', label: 'Low stock alert', hint: 'When a product falls below its minimum cases', example: 'Low stock alert: Surf Excel (HUL) has only 3 cases left.' },
  { key: 'attendance_saved', label: 'Attendance saved', hint: 'Daily attendance summary', example: 'Attendance saved for 24 Nov 2026: 4 full day, 1 half day, 0 leave.' },
  { key: 'salary_paid', label: 'Salary paid', hint: 'When salary is marked as paid', example: 'Salary ₹14,250 has been paid to Ravi Kumar for Nov 2026.' },
  { key: 'daily_summary', label: 'Daily business summary', hint: 'Tap "Add today\'s summary" on the Notifications screen', example: "Today's summary (24 Nov 2026): ₹5,00,000 received, 12 cases dispatched, 10 cases received." },
];
export const EVENT_LABEL: Record<string, string> = Object.fromEntries(NOTIFY_EVENTS.map((e) => [e.key, e.label]));

export const defaultNotify: NotifyConfig = {
  whatsapp: '',
  events: Object.fromEntries(NOTIFY_EVENTS.map((e) => [e.key, true])),
};

export function readNotify(value: any): NotifyConfig {
  const v = value || {};
  return {
    whatsapp: String(v.whatsapp ?? v.numbers?.find((n: string) => n) ?? ''),
    events: { ...defaultNotify.events, ...(v.events || {}) },
  };
}

export const SHOP_DEFAULT = { name: 'My Shop', address: '', phone: '', gstin: '' };
export type ShopInfo = typeof SHOP_DEFAULT;
