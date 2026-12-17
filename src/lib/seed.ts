/** Sample data for DEMO mode only (runs once per browser). Never used with Supabase. */
import { addDays, todayStr, uid } from './format';

const FLAG = 'shopbook:seeded';
const put = (t: string, rows: any[]) => localStorage.setItem('shopbook:' + t, JSON.stringify(rows));

export function seedDemo(force = false) {
  if (!force && localStorage.getItem(FLAG)) return;
  const today = todayStr();
  const d = (n: number) => addDays(today, -n);
  const now = new Date().toISOString();

  const products = [
    { name: 'Sunflower Oil 1L', company: 'Gold Drop', items_per_case: 12, opening_cases: 80, low_stock_cases: 10 },
    { name: 'Basmati Rice 5kg', company: 'India Gate', items_per_case: 4, opening_cases: 120, low_stock_cases: 15 },
    { name: 'Detergent Bar', company: 'Rin', items_per_case: 50, opening_cases: 190, low_stock_cases: 20 },
    { name: 'Toothpaste 150g', company: 'Colgate', items_per_case: 36, opening_cases: 20, low_stock_cases: 10 },
    { name: 'Tea Powder 500g', company: 'Tata', items_per_case: 24, opening_cases: 45, low_stock_cases: 8 },
    { name: 'Biscuits 100g', company: 'Britannia', items_per_case: 60, opening_cases: 70, low_stock_cases: 12 },
  ].map((p) => ({ id: uid(), created_at: now, ...p }));

  const customers = [
    { name: 'Sri Balaji Traders', category: 'local', phone: '9840012345', opening_balance: 45000 },
    { name: 'Krishna Stores', category: 'local', phone: '9840022222', opening_balance: 18000 },
    { name: 'Murugan Agencies', category: 'local', phone: '9840033333', opening_balance: 12000 },
    { name: 'Anand Retail Mart', category: 'local', phone: '9840044444', opening_balance: 82000 },
    { name: 'Vel Supermarket', category: 'local', phone: '9840055555', opening_balance: 20000 },
    { name: 'Delhi Wholesale Co', category: 'north', phone: '9810066666', opening_balance: 150000 },
    { name: 'Jaipur Distributors', category: 'north', phone: '9810077777', opening_balance: 64000 },
    { name: 'Sakthi Factory Canteen', category: 'factory', phone: '9840088888', opening_balance: 30000 },
    { name: 'TVS Unit 2 Canteen', category: 'factory', phone: '9840099999', opening_balance: 0 },
  ].map((c) => ({ id: uid(), created_at: now, address: '', ...c }));

  const L: any[] = [];
  const led = (ci: number, ago: number, type: string, amount: number, mode: string, reference: string, description: string) =>
    L.push({ id: uid(), created_at: now, customer_id: customers[ci].id, date: d(ago), type, amount, mode, reference, description });
  led(0, 17, 'dispatch', 68000, '', 'Inv #1139', 'Goods dispatched');
  led(0, 12, 'payment', 55000, 'Cash', '', 'Payment received');
  led(0, 6, 'dispatch', 52500, '', 'Inv #1182', 'Goods dispatched');
  led(0, 3, 'payment', 40000, 'UPI', '', 'Payment received');
  led(1, 9, 'dispatch', 21300, '', 'Inv #1160', 'Goods dispatched');
  led(1, 1, 'payment', 15000, 'UPI', '', 'Payment received');
  led(2, 8, 'dispatch', 18000, '', 'Inv #1158', 'Goods dispatched');
  led(2, 0, 'payment', 30000, 'Cash', '', 'Payment received');
  led(3, 19, 'payment', 25000, 'Bank', '', 'Payment received');
  led(3, 5, 'dispatch', 55900, '', 'Inv #1190', 'Goods dispatched');
  led(4, 6, 'payment', 10000, 'Cash', '', 'Payment received');
  led(4, 2, 'dispatch', 28650, '', 'Inv #1201', 'Goods dispatched');
  led(5, 14, 'dispatch', 96000, '', 'Inv #1150', 'Goods dispatched');
  led(5, 0, 'payment', 20000, 'Bank', '', 'Payment received');
  led(6, 4, 'payment', 12500, 'UPI', '', 'Payment received');
  led(7, 10, 'dispatch', 14200, '', 'Inv #1162', 'Goods dispatched');

  const M: any[] = [];
  const mv = (pi: number, ago: number, type: string, cases: number, amount: number, party: string) => {
    const p = products[pi];
    M.push({ id: uid(), created_at: now, date: d(ago), product_id: p.id, type, cases, items_per_case: p.items_per_case,
      quantity: cases * p.items_per_case, amount, party, notes: '', customer_id: null, ledger_entry_id: null });
  };
  for (let i = 13; i >= 0; i--) {
    mv(i % 6, i, 'in', 8 + (i % 5) * 3, 12000 + i * 900, 'Distributor');
    mv((i + 2) % 6, i, 'out', 5 + (i % 4) * 2, 0, 'Counter sales');
  }
  mv(2, 0, 'in', 10, 25000, 'HUL Distributor · Bill #4521');
  mv(0, 0, 'in', 20, 28800, 'Gold Drop agency');
  mv(1, 0, 'out', 15, 0, 'Sri Balaji Traders');
  mv(3, 0, 'out', 12, 0, 'Krishna Stores');

  const employees = [
    { name: 'Ravi Kumar', phone: '9876500001', pay_type: 'monthly', salary: 15000 },
    { name: 'Murugesan S', phone: '9876500002', pay_type: 'daily', salary: 600 },
    { name: 'Priya L', phone: '9876500003', pay_type: 'monthly', salary: 12000 },
    { name: 'Arjun J', phone: '9876500004', pay_type: 'daily', salary: 550 },
    { name: 'Selvi K', phone: '9876500005', pay_type: 'daily', salary: 500 },
  ].map((e) => ({ id: uid(), created_at: now, active: true, joined_on: null, ...e }));

  const A: any[] = [];
  const first = today.slice(0, 8) + '01';
  for (let day = first; day <= today; day = addDays(day, 1)) {
    employees.forEach((e, i) => {
      const r = (day.charCodeAt(9) * 7 + i * 13) % 20;
      const status = r < 2 ? 'leave' : r < 4 ? 'half' : 'full';
      A.push({ id: uid(), created_at: now, employee_id: e.id, date: day, status });
    });
  }

  put('products', products);
  put('customers', customers);
  put('ledger_entries', L);
  put('stock_movements', M);
  put('employees', employees);
  put('attendance', A);
  put('salary_payments', []);
  put('salary_advances', []);
  put('settings', [{ key: 'shop', value: { name: 'Sri Lakshmi Agencies', address: 'Chennai', phone: '98765 43210', gstin: '' } }]);
  put('notification_outbox', []);
  localStorage.setItem(FLAG, '1');
}
