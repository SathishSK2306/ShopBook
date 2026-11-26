import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { DataProvider } from './lib/store';
import Layout from './components/Layout';
import { Spinner, Toaster } from './components/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Stock from './pages/Stock';
import StockEntry from './pages/StockEntry';
import ProductDetail from './pages/ProductDetail';
import Accounts from './pages/Accounts';
import CustomerLedger from './pages/CustomerLedger';
import Staff from './pages/Staff';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import Notifications from './pages/Notifications';
import Warehouse from './pages/Warehouse';

function Gate() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Login />;
  return (
    <DataProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="stock" element={<Stock />} />
          <Route path="stock/in" element={<StockEntry type="in" />} />
          <Route path="stock/out" element={<StockEntry type="out" />} />
          <Route path="stock/product/:id" element={<ProductDetail />} />
          <Route path="warehouse" element={<Warehouse />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="accounts/:id" element={<CustomerLedger />} />
          <Route path="staff" element={<Staff />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </DataProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Gate />
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  );
}
