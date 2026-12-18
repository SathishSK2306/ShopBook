export type Category = 'local' | 'north' | 'factory';
export type MoveType = 'in' | 'out';
/** dispatch = goods sold to a customer, purchase = goods bought from a factory / supplier, payment = money paid / received. */
export type LedgerType = 'dispatch' | 'purchase' | 'payment';
export type PayType = 'monthly' | 'daily';
export type AttStatus = 'full' | 'half' | 'leave';

export interface Product {
  id: string;
  name: string;
  company: string;
  items_per_case: number;
  opening_cases: number;
  low_stock_cases: number;
  created_at?: string;
}

export interface StockMovement {
  id: string;
  date: string; // YYYY-MM-DD
  product_id: string;
  type: MoveType;
  cases: number;
  items_per_case: number;
  quantity: number;
  amount: number;
  discount?: number; // discount on a walk-in sale / purchase (with an account it is on the account entry)
  party: string; // supplier (in) or customer / order details (out)
  notes: string;
  room_no?: string; // typed in manually on Stock Inward / Outward
  customer_id: string | null;
  ledger_entry_id: string | null;
  created_at?: string;
}

export interface Customer {
  id: string;
  name: string;
  category: Category;
  phone: string;
  address: string;
  opening_balance: number;
  created_at?: string;
}

export interface LedgerEntry {
  id: string;
  customer_id: string;
  date: string;
  type: LedgerType;
  amount: number;
  mode: string; // Cash / UPI / Bank / Cheque (payments)
  reference: string; // invoice / bill no.
  description: string;
  /** Dispatch / purchase only. GST and packing are added to the balance; commission and discount are deducted. */
  gst?: number;
  packing?: number;
  commission?: number;
  discount?: number;
  created_at?: string;
}

export interface Employee {
  id: string;
  name: string;
  phone: string;
  pay_type: PayType;
  salary: number; // monthly salary OR daily wage
  active: boolean;
  joined_on: string | null;
  created_at?: string;
}

export interface Attendance {
  id: string;
  employee_id: string;
  date: string;
  status: AttStatus;
  created_at?: string;
}

export interface SalaryPayment {
  id: string;
  employee_id: string;
  month: string; // YYYY-MM
  amount: number;
  paid_on: string;
  notes: string;
  created_at?: string;
}

/** Advance money given to an employee, and amounts taken back (usually from salary). */
export interface SalaryAdvance {
  id: string;
  employee_id: string;
  date: string;
  type: 'given' | 'deducted';
  amount: number;
  notes: string;
  salary_payment_id: string | null; // set when deducted while paying a salary
  created_at?: string;
}

export interface Setting {
  key: string;
  value: any;
}

export interface OutboxItem {
  id: string;
  event: string;
  message: string;
  recipients: string[];
  status: 'pending' | 'sent' | 'failed';
  created_at?: string;
}

export interface DB {
  products: Product[];
  stock_movements: StockMovement[];
  customers: Customer[];
  ledger_entries: LedgerEntry[];
  employees: Employee[];
  attendance: Attendance[];
  salary_payments: SalaryPayment[];
  salary_advances: SalaryAdvance[];
  settings: Setting[];
  notification_outbox: OutboxItem[];
}
export type Table = keyof DB;
export type Row<T extends Table> = DB[T][number];
export const TABLES: Table[] = [
  'products', 'stock_movements', 'customers', 'ledger_entries', 'employees',
  'attendance', 'salary_payments', 'salary_advances', 'settings', 'notification_outbox',
];

export const CATEGORY_LABEL: Record<Category, string> = { local: 'Local', north: 'North', factory: 'Factory' };
