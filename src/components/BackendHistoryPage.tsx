import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Database, Download, LogOut, Search, Star } from 'lucide-react';
import { api } from '../api.ts';
import type {
  AccountRecord,
  AuthUser,
  BootstrapPayload,
  GroupOrder,
  Kitchen,
  OrderRecord,
} from '../types.ts';
import { RoleLoginPanel } from './RoleLoginPanel.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

interface HistoryPayload {
  currentUser: AuthUser | null;
  storageDriver: 'sqlite' | 'supabase';
  orders: OrderRecord[];
  groupOrders: GroupOrder[];
  kitchens: Kitchen[];
  accounts: AccountRecord[];
  metrics: BootstrapPayload['metrics'];
}

export function BackendHistoryPage() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });
  const [data, setData] = useState<HistoryPayload | null>(null);
  const [kitchens, setKitchens] = useState<Kitchen[]>([]);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const boot = await api.bootstrap();
      setKitchens(boot.kitchens);
      if (!boot.currentUser) {
        setData(null);
        setAuthRequired(true);
        return;
      }
      const res = await api.getHistory();
      setData(res);
      setAuthRequired(false);
    } catch {
      setData(null);
      setAuthRequired(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleLogout = async () => {
    await api.logout();
    setData(null);
    setAuthRequired(true);
  };

  const orders = data?.orders ?? [];
  const filteredOrders = orders.filter((o) => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.kitchenName.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.locality.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const exportHistoryCsv = () => {
    const headers = [
      'Order Code',
      'Customer',
      'Kitchen',
      'Locality',
      'PIN',
      'Status',
      'Payment',
      'Coupon',
      'Eco',
      'Total INR',
      'Rating',
      'Created At',
    ];
    const rows = filteredOrders.map((o) => [
      o.orderCode,
      o.customerName,
      o.kitchenName,
      o.locality,
      o.pinCode,
      o.status,
      o.paymentMethod,
      o.couponCode ?? '',
      o.ecoDelivery ? 'Yes' : 'No',
      o.totalInr,
      o.rating ?? '',
      o.createdAt,
    ]);
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        r
          .map((cell) => {
            const s = String(cell ?? '');
            const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
            return safe.includes(',') || safe.includes('"') ? `"${safe.replace(/"/g, '""')}"` : safe;
          })
          .join(',')
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'savora-backend-history.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#F6F5F0] dark:bg-[#0B0B0A] text-[#141412] dark:text-[#F3F2EC]">
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#141412]/95 backdrop-blur border-b border-[#E4E2DA] dark:border-[#272623]">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <a
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C84B16] dark:text-[#E96832] hover:underline whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Savora Website</span>
            </a>
            <span className="text-[#DFDDD4] dark:text-[#2C2B27]" aria-hidden="true">
              |
            </span>
            <span className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Backend Persisted History Ledger
            </span>
          </div>

          <div className="flex items-center gap-3">
            {data?.currentUser && (
              <div className="hidden sm:flex items-center gap-2 text-xs text-[#61605A] dark:text-[#A4A29A]">
                <span className="font-medium text-[#141412] dark:text-[#F3F2EC]">
                  {data.currentUser.fullName}
                </span>
                <span>({data.currentUser.role.replace('_', ' ')})</span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC] hover:border-[#C84B16] cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
            <ThemeToggle theme={theme} onChange={setTheme} />
          </div>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-6 py-10 space-y-8">
        {loading ? (
          <div className="space-y-4">
            <div className="h-24 bg-[#EAE8E1] dark:bg-[#1B1A18] rounded-xl animate-pulse" />
            <div className="h-72 bg-[#EAE8E1] dark:bg-[#1B1A18] rounded-2xl animate-pulse" />
          </div>
        ) : authRequired || !data ? (
          <div className="py-8">
            <RoleLoginPanel
              initialRole="admin"
              title="Sign in to View Backend History"
              subtitle="Backend order records, feedback logs, and database audit trails are protected by role authentication and rendered separately from the storefront."
              currentUser={null}
              kitchens={kitchens}
              onAuthenticated={loadHistory}
            />
          </div>
        ) : (
          <>
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#272623] pb-5">
              <div>
                <p className="text-xs font-medium text-[#C84B16] dark:text-[#E96832] flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5" />
                  <span>
                    Active Storage Engine:{' '}
                    {data.storageDriver === 'supabase'
                      ? 'Supabase PostgreSQL'
                      : 'Local SQLite (data/savora.db)'}
                  </span>
                </p>
                <h1 className="font-display text-3xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
                  Database History &amp; Audit Archive
                </h1>
                <p className="text-sm text-[#52524E] dark:text-[#A4A29A] mt-1">
                  Showing persisted records scoped to{' '}
                  <strong>{data.currentUser?.fullName}</strong> (
                  {data.currentUser?.role.replace('_', ' ')}).
                </p>
              </div>

              <button
                type="button"
                onClick={exportHistoryCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#141412] dark:bg-[#F3F2EC] dark:text-[#141412] rounded-md hover:bg-[#C84B16] dark:hover:bg-[#E96832] dark:hover:text-white cursor-pointer w-fit"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export History CSV</span>
              </button>
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Total Stored Orders</p>
                <p className="font-mono tabular-nums text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
                  {data.orders.length}
                </p>
              </div>
              <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Gross Volume</p>
                <p className="font-mono tabular-nums text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
                  ₹{data.metrics.grossRevenueInr.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Group Split Logs</p>
                <p className="font-mono tabular-nums text-2xl font-semibold text-[#C84B16] dark:text-[#E96832] mt-1">
                  {data.groupOrders.length}
                </p>
              </div>
              <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Eco-Courier Records</p>
                <p className="font-mono tabular-nums text-2xl font-semibold text-[#15803D] dark:text-[#4ADE80] mt-1">
                  {data.metrics.ecoOrdersCount}
                </p>
              </div>
            </div>

            {/* Full Order & Transaction History Table */}
            <div className="bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                  Order &amp; Payment History ({filteredOrders.length})
                </h2>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#61605A] dark:text-[#A4A29A] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter by code, kitchen, locality..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md w-60 text-[#141412] dark:text-[#F3F2EC]"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                  >
                    <option value="all">All Statuses</option>
                    <option value="placed">Placed</option>
                    <option value="accepted">Accepted</option>
                    <option value="preparing">Preparing</option>
                    <option value="out_for_delivery">Out for Delivery</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E4E2DA] dark:border-[#272623] text-xs text-[#61605A] dark:text-[#A4A29A] bg-[#FAF9F5] dark:bg-[#1A1917]">
                      <th className="py-3 px-5 font-medium">Order Code &amp; Time</th>
                      <th className="py-3 px-5 font-medium">Kitchen &amp; Locality</th>
                      <th className="py-3 px-5 font-medium">Items Ordered</th>
                      <th className="py-3 px-5 font-medium">Allergy / Notes</th>
                      <th className="py-3 px-5 font-medium">Status &amp; Rating</th>
                      <th className="py-3 px-5 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E2DA] dark:divide-[#272623] text-xs">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-10 text-center text-[#61605A] dark:text-[#A4A29A]"
                        >
                          No historical records match your filter.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-[#FAF9F5] dark:hover:bg-[#1A1917]">
                          <td className="py-3.5 px-5 align-top">
                            <p className="font-mono tabular-nums font-semibold text-[#141412] dark:text-[#F3F2EC]">
                              {order.orderCode}
                            </p>
                            <p className="text-[11px] font-mono text-[#61605A] dark:text-[#A4A29A] mt-0.5">
                              {order.createdAt.slice(0, 16).replace('T', ' ')}
                            </p>
                          </td>
                          <td className="py-3.5 px-5 align-top">
                            <p className="font-medium text-[#141412] dark:text-[#F3F2EC]">
                              {order.kitchenName}
                            </p>
                            <p className="text-[#61605A] dark:text-[#A4A29A]">
                              {order.customerName} · {order.locality} ({order.pinCode})
                            </p>
                          </td>
                          <td className="py-3.5 px-5 align-top text-[#52524E] dark:text-[#B8B6AE]">
                            {order.items.map((i) => `${i.quantity}x ${i.itemName}`).join(', ')}
                          </td>
                          <td className="py-3.5 px-5 align-top">
                            <span className="text-[#52524E] dark:text-[#B8B6AE]">
                              {order.allergyNotes || 'Standard label'}
                            </span>
                            {order.feedbackText && (
                              <p className="text-[11px] italic text-[#61605A] dark:text-[#A4A29A] mt-0.5">
                                &ldquo;{order.feedbackText}&rdquo;
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-5 align-top">
                            <p className="capitalize font-semibold text-[#C84B16] dark:text-[#E96832]">
                              {order.status.replace(/_/g, ' ')}
                            </p>
                            {order.rating !== null && (
                              <p className="inline-flex items-center gap-1 text-[11px] font-mono text-[#141412] dark:text-[#F3F2EC] mt-0.5">
                                <Star className="w-3 h-3 fill-[#C84B16] text-[#C84B16] dark:fill-[#E96832] dark:text-[#E96832]" />
                                {order.rating}/5
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-5 align-top text-right">
                            <p className="font-mono tabular-nums font-semibold text-[#141412] dark:text-[#F3F2EC]">
                              ₹{order.totalInr}
                            </p>
                            <p className="text-[11px] font-mono text-[#61605A] dark:text-[#A4A29A]">
                              {order.paymentMethod}
                              {order.couponCode ? ` · ${order.couponCode}` : ''}
                            </p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Group Split Session Archive & Admin Accounts Snapshot */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917]">
                  <h2 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
                    Group Split Session Log ({data.groupOrders.length})
                  </h2>
                </div>
                <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623] text-xs">
                  {data.groupOrders.map((grp) => (
                    <div key={grp.code} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#141412] dark:text-[#F3F2EC] truncate">
                          {grp.code} · {grp.title}
                        </p>
                        <p className="text-[#61605A] dark:text-[#A4A29A]">
                          {grp.kitchenName} · Host {grp.hostName} · {grp.items.length} dishes (
                          {grp.splitMode})
                        </p>
                      </div>
                      <span className="capitalize font-medium text-[#C84B16] dark:text-[#E96832] shrink-0">
                        {grp.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {data.accounts.length > 0 && (
                <div className="bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917]">
                    <h2 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
                      Registered Accounts Registry ({data.accounts.length})
                    </h2>
                  </div>
                  <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623] text-xs">
                    {data.accounts.map((acc) => (
                      <div key={acc.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#141412] dark:text-[#F3F2EC] truncate">
                            {acc.fullName}
                          </p>
                          <p className="font-mono text-[#61605A] dark:text-[#A4A29A] truncate">
                            {acc.email}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="capitalize font-medium text-[#141412] dark:text-[#F3F2EC]">
                            {acc.role.replace('_', ' ')}
                          </p>
                          <p
                            className={`text-[11px] capitalize ${
                              acc.status === 'active'
                                ? 'text-[#15803D] dark:text-[#4ADE80]'
                                : 'text-[#DC2626] dark:text-[#F87171]'
                            }`}
                          >
                            {acc.status}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
