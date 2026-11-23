# ShopBook — Shop Management Web App

Replaces the notebook for **Stock**, **Customer Accounts** and **Staff Attendance & Salary**.
Works on mobile and desktop browsers. React + Vite + Tailwind, with **Supabase** as the database.

## Modules

| Module | What it does |
| --- | --- |
| Dashboard | Today received / dispatched, available stock, total outstanding (Local · North · Factory), payments today, attendance summary, low-stock alerts, backup status |
| Stock | Products (name, company, items per case, opening stock), Stock In / Stock Out with auto quantity (cases × items/case), auto closing stock, product history, low-stock filter, group by company |
| Accounts | Customers under Local / North / Factory, ledger (opening + goods − payments = balance), running balance, PDF statement, WhatsApp share. A Stock Out to a customer can post the goods value to their ledger automatically |
| Staff | Daily attendance (Full / Half / Leave), monthly & daily-wage salary calculation, payslip PDF, mark as paid, salary history |
| Reports | Stock, Accounts/Outstanding, Transactions, Attendance & Salary. Daily / weekly / monthly / yearly, with PDF download |
| Settings | Shop details for PDFs, notification numbers (max 2, placeholder), backup download / restore |

### Calculation rules
- **Stock:** Opening + Received − Dispatched = Closing (cases and pieces).
- **Accounts:** Opening balance + Goods dispatched − Amount received = Closing balance.
- **Monthly salary:** day rate = salary ÷ days in month. Payable = salary − (leave × day rate) − (half days × day rate ÷ 2).
- **Daily wage:** Payable = (full days × wage) + (half days × wage ÷ 2). Leave days are not paid.

### Access control
- **Owner:** can do everything, including editing and deleting entries, changing settings and restoring backups.
- **Staff:** can view and add entries. Editing and deleting are blocked in the UI and by Supabase Row Level Security.

## Run locally

```powershell
npm install
npm run dev
```
Open http://localhost:5173. Because it runs with `--host`, phones on the same Wi-Fi can open the Network URL that Vite prints.

Without Supabase keys the app runs in **demo mode**: data stays in the browser and sample data is loaded.
Demo logins are `owner / owner123` and `staff / staff123`.

## Connect Supabase
1. Create a project at supabase.com.
2. Open **SQL Editor**, paste [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
3. Go to **Authentication → Providers → Email**, turn off "Confirm email", and turn off public sign-ups (only the owner adds users).
4. Go to **Authentication → Users → Add user**. Use the email `<mobile-or-username>@shopbook.local`, for example `9876543210@shopbook.local`, and set a password. **The first user becomes the Owner.** Users added after that are Staff.
5. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (from **Project Settings → API**).
6. Restart `npm run dev`. Users log in with their mobile number or username and password.

## Notifications (pending client confirmation)
Every notifiable event (payment received, dispatch, stock in, low stock, attendance, salary paid) is queued in the
`notification_outbox` table for the registered numbers (max 2, set in Settings) once notifications are enabled.
After the channel is chosen (SMS through MSG91/Fast2SMS, or the WhatsApp Cloud API), add a Supabase Edge Function or
Database Webhook that sends the `pending` rows and marks them `sent`. No UI changes are needed.

## Build for production
```powershell
npm run build
```
This outputs a static site in `dist/`, which can be deployed to Vercel, Netlify or Cloudflare Pages. Set the two `VITE_SUPABASE_*` environment variables there.

## Project structure
```
src/lib/       types, db (Supabase / local), calc (all formulas), pdf, auth, store, notify, seed
src/pages/     Login, Dashboard, Stock, StockEntry, ProductDetail, Accounts, CustomerLedger, Staff, Reports, Settings
src/components ui primitives + Layout (sidebar on desktop, bottom nav on mobile)
supabase/      schema.sql (tables, indexes, RLS policies, owner/staff roles)
```
