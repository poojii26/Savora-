import { useState } from 'react';
import { Check, Download, Edit3, ExternalLink, Plus, Printer, Search, X } from 'lucide-react';
import type {
  AccountRecord,
  AccountRole,
  AccountStatus,
  BootstrapPayload,
  CapacityStatus,
  Kitchen,
  OrderStatus,
} from '../types.ts';
import { ThemeToggle } from './ThemeToggle.tsx';

type AdminSubTab = 'oversight' | 'delivery' | 'restaurants' | 'accounts';

interface AdminConsoleViewProps {
  metrics: BootstrapPayload['metrics'];
  orders: BootstrapPayload['orders'];
  kitchens: Kitchen[];
  accounts: AccountRecord[];
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
  onUpdateOrderStatus: (orderId: number, status: OrderStatus) => Promise<void>;
  onOnboardKitchen: (payload: {
    name: string;
    locality: string;
    pinCode: string;
    cuisine: string;
    description: string;
    prepMinutes: number;
  }) => Promise<void>;
  onUpdateKitchen: (
    kitchenId: number,
    payload: {
      name: string;
      locality: string;
      pinCode: string;
      cuisine: string;
      description: string;
      prepMinutes: number;
      capacityStatus: CapacityStatus;
    }
  ) => Promise<void>;
  onUpdateAccount: (
    accountId: number,
    payload: { role: AccountRole; status: AccountStatus; assignedKitchenName: string | null }
  ) => Promise<void>;
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number | boolean | null)[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminConsoleView({
  metrics,
  orders,
  kitchens,
  accounts,
  theme,
  onThemeChange,
  onUpdateOrderStatus,
  onOnboardKitchen,
  onUpdateKitchen,
  onUpdateAccount,
}: AdminConsoleViewProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('oversight');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showOnboard, setShowOnboard] = useState(false);

  const [kName, setKName] = useState('');
  const [kLocality, setKLocality] = useState('Indiranagar');
  const [kPin, setKPin] = useState('560038');
  const [kCuisine, setKCuisine] = useState('');
  const [kDesc, setKDesc] = useState('');
  const [kPrep, setKPrep] = useState(25);

  const [editingKitchenId, setEditingKitchenId] = useState<number | null>(null);
  const [ekName, setEkName] = useState('');
  const [ekLocality, setEkLocality] = useState('Indiranagar');
  const [ekPin, setEkPin] = useState('560038');
  const [ekCuisine, setEkCuisine] = useState('');
  const [ekDesc, setEkDesc] = useState('');
  const [ekPrep, setEkPrep] = useState(25);
  const [ekCap, setEkCap] = useState<CapacityStatus>('open');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const maxKitchenRev = Math.max(1, ...metrics.kitchenMetrics.map((m) => m.grossRevenueInr));
  const recentOrderTrend = [...orders].reverse().slice(-8);
  const maxTrendOrder = Math.max(1, ...recentOrderTrend.map((o) => o.totalInr));

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await onOnboardKitchen({
        name: kName,
        locality: kLocality,
        pinCode: kPin,
        cuisine: kCuisine,
        description: kDesc,
        prepMinutes: kPrep,
      });
      setKName('');
      setKCuisine('');
      setKDesc('');
      setShowOnboard(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to onboard partner kitchen.');
    }
  };

  const startEditKitchen = (k: Kitchen) => {
    setEditingKitchenId(k.id);
    setEkName(k.name);
    setEkLocality(k.locality);
    setEkPin(k.pinCode);
    setEkCuisine(k.cuisine);
    setEkDesc(k.description);
    setEkPrep(k.prepMinutes);
    setEkCap(k.capacityStatus);
    setErrorMsg(null);
  };

  const handleSaveKitchen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKitchenId) return;
    setErrorMsg(null);
    try {
      await onUpdateKitchen(editingKitchenId, {
        name: ekName,
        locality: ekLocality,
        pinCode: ekPin,
        cuisine: ekCuisine,
        description: ekDesc,
        prepMinutes: ekPrep,
        capacityStatus: ekCap,
      });
      setEditingKitchenId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update partner kitchen.');
    }
  };

  const handleExportOrdersCsv = () => {
    downloadCsv(
      'savora-orders.csv',
      ['Order Code', 'Customer', 'Phone', 'Kitchen', 'Locality', 'PIN', 'Status', 'Payment', 'Coupon', 'Eco Delivery', 'Subtotal INR', 'Discount INR', 'Total INR', 'Created At'],
      orders.map((o) => [
        o.orderCode,
        o.customerName,
        o.customerPhone,
        o.kitchenName,
        o.locality,
        o.pinCode,
        o.status,
        o.paymentMethod,
        o.couponCode ?? '',
        o.ecoDelivery ? 'Yes' : 'No',
        o.subtotalInr,
        o.discountInr,
        o.totalInr,
        o.createdAt,
      ])
    );
  };

  const handleExportSalesCsv = () => {
    downloadCsv(
      'savora-kitchen-sales.csv',
      ['Kitchen', 'Locality', 'Capacity', 'Order Count', 'Rating', 'Gross Revenue INR'],
      metrics.kitchenMetrics.map((k) => [
        k.kitchenName,
        k.locality,
        k.capacityStatus,
        k.orderCount,
        k.rating.toFixed(2),
        k.grossRevenueInr,
      ])
    );
  };

  const handleExportPaymentsCsv = () => {
    downloadCsv(
      'savora-payments.csv',
      ['Order Code', 'Payment Method', 'Subtotal INR', 'Delivery Fee INR', 'Coupon Code', 'Discount INR', 'Net Collected INR', 'Order Status'],
      orders.map((o) => [
        o.orderCode,
        o.paymentMethod,
        o.subtotalInr,
        o.deliveryFeeInr,
        o.couponCode ?? '',
        o.discountInr,
        o.status === 'cancelled' ? 0 : o.totalInr,
        o.status,
      ])
    );
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#272623] pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
            Admin Console — Oversight, Partners &amp; Accounts
          </h1>
          <p className="text-sm text-[#52524E] dark:text-[#A4A29A] mt-1">
            Platform revenue trends, kitchen volume reporting, CSV/PDF exports, partner restaurant
            management, and customer/staff account controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/?page=backend-history"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141412] dark:text-[#F3F2EC] bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md hover:border-[#C84B16] dark:hover:border-[#E96832] whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
            <span>Backend History Page</span>
          </a>
          <button
            type="button"
            onClick={() => {
              setSubTab('restaurants');
              setShowOnboard(!showOnboard);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showOnboard ? 'Close Onboarding' : 'Add Restaurant'}</span>
          </button>
          <ThemeToggle theme={theme} onChange={onThemeChange} />
        </div>
      </div>

      {/* Admin Sub-Tab Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E4E2DA] dark:border-[#272623] pb-3">
        {(
          [
            { id: 'oversight', label: 'Oversight & Reports' },
            { id: 'delivery', label: `Delivery Status Control (${orders.length})` },
            { id: 'restaurants', label: `Partner Restaurants (${kitchens.length})` },
            { id: 'accounts', label: `Customer & Staff Accounts (${accounts.length})` },
          ] as { id: AdminSubTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] font-semibold'
                : 'bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] text-[#52524E] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-md border border-[#FCA5A5] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2B1515] text-xs text-[#991B1B] dark:text-[#FECACA]">
          {errorMsg}
        </div>
      )}

      {/* Oversight & Reports Tab */}
      {subTab === 'oversight' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Gross Revenue</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
                ₹{metrics.grossRevenueInr.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Orders Placed</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
                {metrics.totalOrders}
              </p>
            </div>
            <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">In-Flight Orders</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#C84B16] dark:text-[#E96832] mt-1">
                {metrics.activeOrders}
              </p>
            </div>
            <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Eco-Courier Orders</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#15803D] dark:text-[#4ADE80] mt-1">
                {metrics.ecoOrdersCount}
              </p>
            </div>
            <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Allergy-Flagged</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#DC2626] dark:text-[#F87171] mt-1">
                {metrics.allergyFlaggedCount}
              </p>
            </div>
            <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Partner Kitchens</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
                {metrics.kitchenMetrics.length}
              </p>
            </div>
          </div>

          {/* Export Toolbar */}
          <div className="p-5 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
                Operational Exports &amp; Financial Ledger
              </h2>
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                Download structured Bengaluru order, kitchen sales, and payment verification ledgers.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportOrdersCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#FAF9F5] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC] hover:border-[#141412] dark:hover:border-[#F3F2EC] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Orders CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportSalesCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#FAF9F5] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC] hover:border-[#141412] dark:hover:border-[#F3F2EC] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Sales CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportPaymentsCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#FAF9F5] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC] hover:border-[#141412] dark:hover:border-[#F3F2EC] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Payments CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#141412] dark:bg-[#F3F2EC] dark:text-[#141412] rounded-md hover:bg-[#C84B16] dark:hover:bg-[#E96832] dark:hover:text-white cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Report (PDF)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Order Revenue Trend Bars */}
            <div className="lg:col-span-5 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
                  Order Revenue Trend
                </h2>
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                  Recent ticket gross totals (INR) across Bengaluru zones
                </p>
              </div>
              {recentOrderTrend.length === 0 ? (
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A] py-8 text-center">
                  No order trend data yet.
                </p>
              ) : (
                <div className="h-44 flex items-end gap-2 pt-4">
                  {recentOrderTrend.map((ord) => {
                    const pct = Math.max(14, Math.round((ord.totalInr / maxTrendOrder) * 100));
                    return (
                      <div key={ord.id} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                        <span className="font-mono tabular-nums text-[10px] text-[#52524E] dark:text-[#A4A29A]">
                          ₹{ord.totalInr}
                        </span>
                        <div className="w-full h-28 flex items-end bg-[#FAF9F5] dark:bg-[#1E1D1B] rounded-t overflow-hidden">
                          <div
                            className={`w-full rounded-t transition-all ${
                              ord.status === 'cancelled'
                                ? 'bg-[#D6D3C9] dark:bg-[#3A3833]'
                                : 'bg-[#C84B16] dark:bg-[#E96832]'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-[#61605A] dark:text-[#A4A29A] truncate max-w-full">
                          {ord.orderCode.replace('SAV-', '')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Kitchen-by-kitchen Order Volume & Gross Revenue */}
            <div className="lg:col-span-7 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
                  Kitchen-by-Kitchen Order Volume, Ratings &amp; Revenue
                </h2>
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                  Normalized gross revenue share by Bengaluru partner kitchen
                </p>
              </div>
              <div className="space-y-3.5">
                {metrics.kitchenMetrics.map((row) => {
                  const widthPct = Math.round((row.grossRevenueInr / maxKitchenRev) * 100);
                  return (
                    <div key={row.kitchenId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-[#141412] dark:text-[#F3F2EC] truncate">
                            {row.kitchenName}
                          </span>
                          <span className="text-[#61605A] dark:text-[#A4A29A]">
                            {row.locality} · {row.rating.toFixed(1)} ★
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-[#141412] dark:text-[#F3F2EC] shrink-0">
                          {row.orderCount} orders · ₹{row.grossRevenueInr.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="h-2 bg-[#EAE8E1] dark:bg-[#1E1D1B] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#141412] dark:bg-[#F3F2EC] rounded-full"
                          style={{ width: `${Math.max(4, widthPct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Status Control Tab */}
      {subTab === 'delivery' && (
        <div className="bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-[#E4E2DA] dark:border-[#272623] flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#FAF9F5] dark:bg-[#1A1917]">
            <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Admin Delivery Status Control
            </h2>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#61605A] dark:text-[#A4A29A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search order ID, kitchen, locality..."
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
                  <th className="py-3 px-5 font-medium">Order</th>
                  <th className="py-3 px-5 font-medium">Kitchen</th>
                  <th className="py-3 px-5 font-medium">Customer &amp; PIN</th>
                  <th className="py-3 px-5 font-medium">Payment &amp; Eco</th>
                  <th className="py-3 px-5 font-medium text-right">Total</th>
                  <th className="py-3 px-5 font-medium">Stage Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2DA] dark:divide-[#272623] text-xs">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-[#FAF9F5] dark:hover:bg-[#1A1917]">
                    <td className="py-3.5 px-5 font-mono tabular-nums font-semibold text-[#141412] dark:text-[#F3F2EC]">
                      <p>{order.orderCode}</p>
                      {order.allergyNotes && (
                        <p className="font-sans font-normal text-[11px] text-[#DC2626] dark:text-[#F87171] mt-0.5">
                          Allergy flagged
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-5">
                      <p className="font-medium text-[#141412] dark:text-[#F3F2EC]">
                        {order.kitchenName}
                      </p>
                      <p className="text-[#61605A] dark:text-[#A4A29A]">{order.locality}</p>
                    </td>
                    <td className="py-3.5 px-5">
                      <p className="font-medium text-[#141412] dark:text-[#F3F2EC]">
                        {order.customerName}
                      </p>
                      <p className="text-[#61605A] dark:text-[#A4A29A] font-mono tabular-nums">
                        PIN {order.pinCode}
                      </p>
                    </td>
                    <td className="py-3.5 px-5 text-[#52524E] dark:text-[#A4A29A]">
                      <span className="font-mono font-medium text-[#141412] dark:text-[#F3F2EC]">
                        {order.paymentMethod}
                      </span>
                      {order.couponCode ? ` · ${order.couponCode}` : ''}
                      {order.ecoDelivery ? ' · Eco' : ''}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-[#141412] dark:text-[#F3F2EC]">
                      ₹{order.totalInr}
                    </td>
                    <td className="py-3.5 px-5">
                      <select
                        value={order.status}
                        onChange={(e) =>
                          onUpdateOrderStatus(order.id, e.target.value as OrderStatus)
                        }
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                      >
                        <option value="placed">Placed</option>
                        <option value="accepted">Accepted</option>
                        <option value="preparing">Preparing</option>
                        <option value="out_for_delivery">Out for Delivery</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Partner Restaurants Tab */}
      {subTab === 'restaurants' && (
        <div className="space-y-6">
          {showOnboard && (
            <form
              onSubmit={handleOnboard}
              className="p-6 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl space-y-4"
            >
              <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                Onboard New Bengaluru Partner Restaurant
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={kName}
                  onChange={(e) => setKName(e.target.value)}
                  placeholder="Kitchen Name"
                  className="px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
                <select
                  value={kLocality}
                  onChange={(e) => setKLocality(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                >
                  <option>Indiranagar</option>
                  <option>Koramangala</option>
                  <option>Jayanagar</option>
                  <option>HSR Layout</option>
                  <option>Malleshwaram</option>
                  <option>MG Road</option>
                </select>
                <input
                  type="text"
                  required
                  value={kPin}
                  onChange={(e) => setKPin(e.target.value)}
                  placeholder="PIN (560038)"
                  className="px-3 py-2 text-xs font-mono bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
                <input
                  type="text"
                  required
                  value={kCuisine}
                  onChange={(e) => setKCuisine(e.target.value)}
                  placeholder="Cuisine focus"
                  className="px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
                <input
                  type="number"
                  min={10}
                  max={90}
                  value={kPrep}
                  onChange={(e) => setKPrep(Number(e.target.value))}
                  placeholder="Avg prep mins"
                  className="px-3 py-2 text-xs font-mono bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
                <input
                  type="text"
                  required
                  value={kDesc}
                  onChange={(e) => setKDesc(e.target.value)}
                  placeholder="Short kitchen description"
                  className="md:col-span-3 px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-[#141412] dark:bg-[#F3F2EC] dark:text-[#141412] rounded-md hover:bg-[#C84B16] dark:hover:bg-[#E96832] dark:hover:text-white cursor-pointer"
              >
                Create Partner Restaurant
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                Partner Restaurants Directory ({kitchens.length})
              </h2>
              <span className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                Edit locality, PIN, prep SLA, and capacity
              </span>
            </div>

            <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623]">
              {kitchens.map((k) => (
                <div key={k.id} className="p-5">
                  {editingKitchenId === k.id ? (
                    <form onSubmit={handleSaveKitchen} className="space-y-3 bg-[#FAF9F5] dark:bg-[#1A1917] p-4 rounded-xl border border-[#E4E2DA] dark:border-[#272623]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                          Edit Restaurant Details
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingKitchenId(null)}
                          className="text-xs text-[#61605A] dark:text-[#A4A29A] cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          value={ekName}
                          onChange={(e) => setEkName(e.target.value)}
                          className="px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        />
                        <input
                          type="text"
                          required
                          value={ekLocality}
                          onChange={(e) => setEkLocality(e.target.value)}
                          className="px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        />
                        <input
                          type="text"
                          required
                          value={ekPin}
                          onChange={(e) => setEkPin(e.target.value)}
                          className="px-3 py-2 text-xs font-mono bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        />
                        <input
                          type="text"
                          required
                          value={ekCuisine}
                          onChange={(e) => setEkCuisine(e.target.value)}
                          className="px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        />
                        <input
                          type="number"
                          required
                          min={10}
                          max={90}
                          value={ekPrep}
                          onChange={(e) => setEkPrep(Number(e.target.value))}
                          className="px-3 py-2 text-xs font-mono bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        />
                        <select
                          value={ekCap}
                          onChange={(e) => setEkCap(e.target.value as CapacityStatus)}
                          className="px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        >
                          <option value="open">Open</option>
                          <option value="busy">Busy</option>
                          <option value="paused">Paused</option>
                        </select>
                        <input
                          type="text"
                          required
                          value={ekDesc}
                          onChange={(e) => setEkDesc(e.target.value)}
                          className="md:col-span-3 px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        />
                      </div>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save Restaurant</span>
                      </button>
                    </form>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-sm font-semibold text-[#141412] dark:text-[#F3F2EC]">
                            {k.name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#52524E] dark:text-[#A4A29A]">
                            {k.locality} (PIN <span className="font-mono">{k.pinCode}</span>)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize font-medium text-[#C84B16] dark:text-[#E96832]">
                            {k.capacityStatus}
                          </span>
                        </div>
                        <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                          {k.cuisine} · {k.prepMinutes} mins avg · {k.menuItems.length} dishes ·{' '}
                          {k.rating.toFixed(1)} ★ ({k.reviewCount})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => startEditKitchen(k)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FAF9F5] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC] hover:border-[#141412] dark:hover:border-[#F3F2EC] shrink-0 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Restaurant</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Customer & Restaurant Staff Accounts Tab */}
      {subTab === 'accounts' && (
        <div className="bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Customer &amp; Restaurant Staff Accounts
            </h2>
            <span className="text-xs text-[#61605A] dark:text-[#A4A29A]">
              Manage platform roles, status, and partner kitchen assignments
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E2DA] dark:border-[#272623] text-xs text-[#61605A] dark:text-[#A4A29A] bg-[#FAF9F5] dark:bg-[#1A1917]">
                  <th className="py-3 px-5 font-medium">Name &amp; Email</th>
                  <th className="py-3 px-5 font-medium">Phone</th>
                  <th className="py-3 px-5 font-medium">Role</th>
                  <th className="py-3 px-5 font-medium">Assigned Kitchen</th>
                  <th className="py-3 px-5 font-medium">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2DA] dark:divide-[#272623] text-xs">
                {accounts.map((acc) => (
                  <tr key={acc.id} className="hover:bg-[#FAF9F5] dark:hover:bg-[#1A1917]">
                    <td className="py-3.5 px-5">
                      <p className="font-semibold text-[#141412] dark:text-[#F3F2EC]">
                        {acc.fullName}
                      </p>
                      <p className="text-[#61605A] dark:text-[#A4A29A]">{acc.email}</p>
                    </td>
                    <td className="py-3.5 px-5 font-mono text-[#52524E] dark:text-[#A4A29A]">
                      {acc.phone}
                    </td>
                    <td className="py-3.5 px-5">
                      <select
                        value={acc.role}
                        onChange={(e) => {
                          const nextRole = e.target.value as AccountRole;
                          onUpdateAccount(acc.id, {
                            role: nextRole,
                            status: acc.status,
                            assignedKitchenName:
                              nextRole === 'kitchen_staff'
                                ? acc.assignedKitchenName || kitchens[0]?.name || null
                                : null,
                          });
                        }}
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                      >
                        <option value="customer">Customer</option>
                        <option value="kitchen_staff">Restaurant Staff</option>
                        <option value="admin">Platform Admin</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-5">
                      {acc.role === 'kitchen_staff' ? (
                        <select
                          value={acc.assignedKitchenName ?? kitchens[0]?.name ?? ''}
                          onChange={(e) =>
                            onUpdateAccount(acc.id, {
                              role: acc.role,
                              status: acc.status,
                              assignedKitchenName: e.target.value || null,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                        >
                          {kitchens.map((k) => (
                            <option key={k.id} value={k.name}>
                              {k.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[#8C8C84] dark:text-[#6B6961]">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5">
                      <select
                        value={acc.status}
                        onChange={(e) =>
                          onUpdateAccount(acc.id, {
                            role: acc.role,
                            status: e.target.value as AccountStatus,
                            assignedKitchenName: acc.assignedKitchenName,
                          })
                        }
                        className={`px-2.5 py-1.5 text-xs rounded-md border ${
                          acc.status === 'active'
                            ? 'bg-[#F0FDF4] dark:bg-[#112619] text-[#166534] dark:text-[#86EFAC] border-[#BBF7D0] dark:border-[#14532D]'
                            : 'bg-[#FEF2F2] dark:bg-[#2B1515] text-[#991B1B] dark:text-[#FECACA] border-[#FCA5A5] dark:border-[#7F1D1D]'
                        }`}
                      >
                        <option value="active">Active</option>
                        <option value="suspended">Suspended</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
