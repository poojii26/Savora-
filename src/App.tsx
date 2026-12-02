import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, LogOut, ShieldCheck, ShoppingBag } from 'lucide-react';
import { api } from './api.ts';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';
import { BackendHistoryPage } from './components/BackendHistoryPage.tsx';
import { CartDrawer, type CartEntry } from './components/CartDrawer.tsx';
import { GroupOrderDrawer } from './components/GroupOrderDrawer.tsx';
import { KitchenOpsView } from './components/KitchenOpsView.tsx';
import { KitchenStorefront } from './components/KitchenStorefront.tsx';
import { PaymentView } from './components/PaymentView.tsx';
import { RoleLoginPanel } from './components/RoleLoginPanel.tsx';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { TrackOrderView } from './components/TrackOrderView.tsx';
import type {
  BootstrapPayload,
  CapacityStatus,
  Kitchen,
  MenuItem,
  OrderRecord,
  OrderStatus,
  SplitMode,
} from './types.ts';

type ActiveTab = 'menu' | 'login' | 'payment' | 'orders' | 'admin';

export default function App() {
  if (typeof window !== 'undefined') {
    const normalizedPath = decodeURIComponent(window.location.pathname).trim().replace(/\/+$/, '');
    const pageParam = new URLSearchParams(window.location.search).get('page');
    if (
      normalizedPath === '/backend-history' ||
      pageParam === 'backend-history' ||
      window.location.hash === '#backend-history'
    ) {
      return <BackendHistoryPage />;
    }
  }

  return <SavoraMainApp />;
}

function SavoraMainApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('menu');
  const [adminSubView, setAdminSubView] = useState<'platform' | 'kitchen-ops'>('platform');
  const [cartOpen, setCartOpen] = useState(false);
  const [cartKitchenId, setCartKitchenId] = useState<number | null>(null);
  const [cartItems, setCartItems] = useState<CartEntry[]>([]);
  const [groupDrawerOpen, setGroupDrawerOpen] = useState(false);
  const [groupDraftKitchenId, setGroupDraftKitchenId] = useState<number | null>(null);
  const [sessionOrders, setSessionOrders] = useState<OrderRecord[]>([]);
  const [activePlacedOrderId, setActivePlacedOrderId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 4000);
  };

  const refreshData = useCallback(async () => {
    try {
      const payload = await api.bootstrap();
      setData(payload);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to Savora server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleLogout = async () => {
    await api.logout();
    await refreshData();
    showToast('Signed out.');
  };

  const handleAddToCart = (kitchen: Kitchen, item: MenuItem) => {
    if (cartKitchenId !== null && cartKitchenId !== kitchen.id) {
      setCartKitchenId(kitchen.id);
      setCartItems([{ menuItem: item, quantity: 1 }]);
      showToast(`Started new bag for ${kitchen.name}.`);
      return;
    }

    setCartKitchenId(kitchen.id);
    setCartItems((prev) => {
      const existing = prev.find((e) => e.menuItem.id === item.id);
      if (existing) {
        return prev.map((e) =>
          e.menuItem.id === item.id ? { ...e, quantity: Math.min(25, e.quantity + 1) } : e
        );
      }
      return [...prev, { menuItem: item, quantity: 1 }];
    });
    showToast(`Added ${item.name} to bag.`);
  };

  const handleUpdateQty = (menuItemId: number, delta: number) => {
    setCartItems((prev) => {
      const next = prev
        .map((e) => (e.menuItem.id === menuItemId ? { ...e, quantity: e.quantity + delta } : e))
        .filter((e) => e.quantity > 0);
      if (next.length === 0) {
        setCartKitchenId(null);
      }
      return next;
    });
  };

  const handleClearCart = () => {
    setCartItems([]);
    setCartKitchenId(null);
  };

  const recordPlacedOrder = (order: OrderRecord) => {
    setSessionOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
    setActivePlacedOrderId(order.id);
    setActiveTab('orders');
  };

  const cartKitchen = data?.kitchens.find((k) => k.id === cartKitchenId) ?? null;
  const totalBagCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const currentUser = data?.currentUser ?? null;

  const combinedOrders: OrderRecord[] = (() => {
    const dbOrders = data?.orders ?? [];
    const dbMap = new Map(dbOrders.map((o) => [o.id, o]));
    const mergedSession = sessionOrders.map((o) => dbMap.get(o.id) ?? o);
    const sessionIds = new Set(sessionOrders.map((o) => o.id));
    return [...mergedSession, ...dbOrders.filter((o) => !sessionIds.has(o.id))];
  })();

  const latestPlacedOrder: OrderRecord | null =
    sessionOrders.length > 0
      ? combinedOrders.find((o) => o.id === sessionOrders[0].id) ?? sessionOrders[0]
      : null;

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'menu', label: 'Menu' },
    { id: 'login', label: 'Login' },
    { id: 'payment', label: 'Payment' },
    { id: 'orders', label: `Orders (${combinedOrders.length})` },
    { id: 'admin', label: 'Admin' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F0] dark:bg-[#0B0B0A] text-[#141412] dark:text-[#F3F2EC] transition-colors duration-200">
      {/* Strict 3-Zone Top Bar matching original Savora format */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#141412]/95 backdrop-blur border-b border-[#E4E2DA] dark:border-[#272623]">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className="font-display text-2xl font-bold tracking-tight text-[#141412] dark:text-[#F3F2EC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Savora
          </button>

          {/* Zone 2: 5 concise single-line dashboard entities */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer font-sans ${
                  activeTab === nav.id
                    ? 'border-[#C84B16] dark:border-[#E96832] text-[#141412] dark:text-[#F3F2EC] font-semibold'
                    : 'border-transparent text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
                }`}
              >
                <span className="tabular-nums">{nav.label}</span>
              </button>
            ))}
          </nav>

          {/* Zone 3: Session indicator (when signed in) + Bag CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            {currentUser && (
              <div className="hidden sm:flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-md border border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className="font-medium text-[#141412] dark:text-[#F3F2EC] hover:text-[#C84B16] dark:hover:text-[#E96832] whitespace-nowrap cursor-pointer"
                >
                  {currentUser.fullName.split(' ')[0]} ·{' '}
                  <span className="capitalize text-[#61605A] dark:text-[#A4A29A]">
                    {currentUser.role.replace('_', ' ')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="p-1 rounded text-[#61605A] dark:text-[#A4A29A] hover:text-[#DC2626] dark:hover:text-[#F87171] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white dark:text-[#141412] bg-[#141412] dark:bg-[#F3F2EC] rounded-md hover:bg-[#C84B16] dark:hover:bg-[#E96832] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">Bag ({totalBagCount})</span>
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="md:hidden border-t border-[#E4E2DA] dark:border-[#272623] px-4 py-2 flex items-center gap-5 overflow-x-auto text-xs font-medium">
          {navItems.map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setActiveTab(nav.id)}
              className={`py-1 whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === nav.id
                  ? 'text-[#C84B16] dark:text-[#E96832] font-semibold'
                  : 'text-[#61605A] dark:text-[#A4A29A]'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] text-xs font-medium rounded-md shadow-lg">
          {toast}
        </div>
      )}

      <main className="flex-1">
        {loading ? (
          <div className="max-w-[1360px] mx-auto px-6 py-16 space-y-6">
            <div className="h-72 bg-[#EAE8E1] dark:bg-[#1B1A18] rounded-2xl animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="h-64 bg-[#EAE8E1] dark:bg-[#1B1A18] rounded-2xl animate-pulse" />
              <div className="h-64 bg-[#EAE8E1] dark:bg-[#1B1A18] rounded-2xl animate-pulse" />
              <div className="h-64 bg-[#EAE8E1] dark:bg-[#1B1A18] rounded-2xl animate-pulse" />
            </div>
          </div>
        ) : loadError || !data ? (
          <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Unable to Load Savora Kitchens
            </h1>
            <p className="text-sm text-[#52524E] dark:text-[#A4A29A]">{loadError}</p>
            <button
              type="button"
              onClick={refreshData}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#C84B16] rounded-md cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'menu' && (
              <KitchenStorefront
                kitchens={data.kitchens}
                profile={data.profile}
                addresses={data.addresses}
                favoriteKitchenIds={data.favoriteKitchenIds}
                activeCartKitchenId={cartKitchenId}
                latestPlacedOrder={latestPlacedOrder}
                theme={theme}
                onThemeChange={setTheme}
                onOpenPlacedOrder={(orderId) => {
                  setActivePlacedOrderId(orderId);
                  setActiveTab('orders');
                }}
                onSaveProfile={async (payload) => {
                  await api.updateProfile(payload);
                  await refreshData();
                }}
                onAddAddress={async (payload) => {
                  await api.createAddress(payload);
                  await refreshData();
                }}
                onSetDefaultAddress={async (id) => {
                  await api.setDefaultAddress(id);
                  await refreshData();
                }}
                onDeleteAddress={async (id) => {
                  await api.deleteAddress(id);
                  await refreshData();
                }}
                onToggleFavorite={async (kitchenId) => {
                  await api.toggleFavorite(kitchenId);
                  await refreshData();
                }}
                onAddToCart={handleAddToCart}
                onStartGroupOrderForKitchen={(kitchenId) => {
                  setGroupDraftKitchenId(kitchenId);
                  setGroupDrawerOpen(true);
                }}
              />
            )}

            {activeTab === 'login' && (
              <div className="max-w-[1360px] mx-auto px-6 py-10 space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#272623] pb-5">
                  <div>
                    <h1 className="font-display text-3xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                      Dashboard Login &amp; Registration
                    </h1>
                    <p className="text-sm text-[#52524E] dark:text-[#A4A29A] mt-1">
                      Unified sign-in, password activation, and new account registration for Customer,
                      Kitchen Staff, and Platform Admin roles.
                    </p>
                  </div>
                  <ThemeToggle theme={theme} onChange={setTheme} />
                </div>

                {currentUser && (
                  <div className="max-w-xl mx-auto p-5 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#15803D] dark:text-[#4ADE80] inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Active Dashboard Session</span>
                      </p>
                      <p className="text-sm font-semibold text-[#141412] dark:text-[#F3F2EC]">
                        {currentUser.fullName}{' '}
                        <span className="font-normal capitalize text-[#61605A] dark:text-[#A4A29A]">
                          ({currentUser.role.replace('_', ' ')})
                        </span>
                      </p>
                      <p className="text-xs font-mono text-[#61605A] dark:text-[#A4A29A]">
                        {currentUser.email}
                        {currentUser.assignedKitchenName
                          ? ` · ${currentUser.assignedKitchenName}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(currentUser.role === 'admin' || currentUser.role === 'kitchen_staff') && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('admin')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md cursor-pointer"
                        >
                          {currentUser.role === 'kitchen_staff' ? 'Open Kitchen Ops' : 'Open Admin'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#DC2626] dark:text-[#F87171] border border-[#FCA5A5] dark:border-[#7F1D1D] rounded-md hover:bg-[#FEF2F2] dark:hover:bg-[#2B1515] cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}

                <RoleLoginPanel
                  initialRole={currentUser?.role ?? 'customer'}
                  title="Login & Registration"
                  subtitle="Sign in with an existing Customer, Kitchen Staff, or Admin account, or switch to Register New Account above."
                  currentUser={currentUser}
                  kitchens={data.kitchens}
                  onAuthenticated={refreshData}
                  onLogout={handleLogout}
                />
              </div>
            )}

            {activeTab === 'payment' && (
              <PaymentView
                kitchen={cartKitchen}
                items={cartItems}
                profile={data.profile}
                addresses={data.addresses}
                theme={theme}
                onThemeChange={setTheme}
                onBrowseMenu={() => setActiveTab('menu')}
                onOpenGroupSplit={() => {
                  setGroupDraftKitchenId(cartKitchenId ?? data.kitchens[0]?.id ?? 1);
                  setGroupDrawerOpen(true);
                }}
                onUpdateQty={handleUpdateQty}
                onClearCart={handleClearCart}
                onAddAddress={async (payload) => {
                  await api.createAddress(payload);
                  await refreshData();
                }}
                onPlaceOrder={async (payload) => {
                  const res = await api.placeOrder(payload);
                  handleClearCart();
                  await refreshData();
                  showToast(`Order ${res.order.orderCode} placed — live status updated in Orders.`);
                  recordPlacedOrder(res.order);
                }}
              />
            )}

            {activeTab === 'orders' && (
              <TrackOrderView
                orders={combinedOrders}
                initialOrderId={activePlacedOrderId}
                isAuthenticated={Boolean(currentUser)}
                theme={theme}
                onThemeChange={setTheme}
                onBackToKitchens={() => setActiveTab('menu')}
                onOpenLogin={() => setActiveTab('login')}
                onSubmitFeedback={async (orderId, rating, feedbackText) => {
                  await api.submitFeedback(orderId, rating, feedbackText);
                  await refreshData();
                  showToast('Thank you for your feedback.');
                }}
                onCancelOrder={async (orderId) => {
                  await api.cancelOrder(orderId);
                  await refreshData();
                  showToast('Order cancelled per pre-dispatch policy.');
                }}
              />
            )}

            {activeTab === 'admin' &&
              (currentUser?.role === 'admin' ? (
                <div>
                  <div className="max-w-[1360px] mx-auto px-6 pt-6 flex items-center justify-between gap-4">
                    <div className="inline-flex items-center gap-1 p-1 bg-[#EAE8E1] dark:bg-[#1C1B19] rounded-lg text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => setAdminSubView('platform')}
                        className={`px-3.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                          adminSubView === 'platform'
                            ? 'bg-white dark:bg-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] shadow-sm font-semibold'
                            : 'text-[#61605A] dark:text-[#A4A29A]'
                        }`}
                      >
                        Platform Admin Console
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminSubView('kitchen-ops')}
                        className={`px-3.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                          adminSubView === 'kitchen-ops'
                            ? 'bg-white dark:bg-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] shadow-sm font-semibold'
                            : 'text-[#61605A] dark:text-[#A4A29A]'
                        }`}
                      >
                        Kitchen Operations
                      </button>
                    </div>
                  </div>

                  {adminSubView === 'platform' ? (
                    <AdminConsoleView
                      metrics={data.metrics}
                      orders={data.orders}
                      kitchens={data.kitchens}
                      accounts={data.accounts}
                      theme={theme}
                      onThemeChange={setTheme}
                      onUpdateOrderStatus={async (orderId, status: OrderStatus) => {
                        await api.updateOrderStatus(orderId, status);
                        await refreshData();
                        showToast(`Order status updated to ${status.replace(/_/g, ' ')}.`);
                      }}
                      onOnboardKitchen={async (payload) => {
                        await api.onboardKitchen(payload);
                        await refreshData();
                        showToast('Partner kitchen onboarded.');
                      }}
                      onUpdateKitchen={async (kitchenId, payload) => {
                        await api.updateKitchen(kitchenId, payload);
                        await refreshData();
                        showToast('Partner restaurant details updated.');
                      }}
                      onUpdateAccount={async (accountId, payload) => {
                        await api.updateAccount(accountId, payload);
                        await refreshData();
                        showToast('Account access updated.');
                      }}
                    />
                  ) : (
                    <KitchenOpsView
                      kitchens={data.kitchens}
                      orders={data.orders}
                      assignedKitchenName={null}
                      theme={theme}
                      onThemeChange={setTheme}
                      onUpdateCapacity={async (kitchenId, capacityStatus: CapacityStatus) => {
                        await api.updateKitchenCapacity(kitchenId, capacityStatus);
                        await refreshData();
                        showToast('Kitchen capacity updated.');
                      }}
                      onAdvanceOrder={async (orderId, status: OrderStatus) => {
                        await api.updateOrderStatus(orderId, status);
                        await refreshData();
                        showToast(`Order updated to ${status.replace(/_/g, ' ')}.`);
                      }}
                      onToggleAvailability={async (itemId, isAvailable) => {
                        await api.toggleMenuItemAvailability(itemId, isAvailable);
                        await refreshData();
                      }}
                      onAddMenuItem={async (kitchenId, payload) => {
                        await api.addMenuItem(kitchenId, payload);
                        await refreshData();
                        showToast('New dish published to menu.');
                      }}
                      onUpdateMenuItem={async (itemId, payload) => {
                        await api.updateMenuItem(itemId, payload);
                        await refreshData();
                        showToast('Menu item updated.');
                      }}
                      onDeleteMenuItem={async (itemId) => {
                        await api.deleteMenuItem(itemId);
                        await refreshData();
                        showToast('Menu item removed.');
                      }}
                    />
                  )}
                </div>
              ) : currentUser?.role === 'kitchen_staff' ? (
                <KitchenOpsView
                  kitchens={data.kitchens}
                  orders={data.orders}
                  assignedKitchenName={currentUser.assignedKitchenName}
                  theme={theme}
                  onThemeChange={setTheme}
                  onUpdateCapacity={async (kitchenId, capacityStatus: CapacityStatus) => {
                    await api.updateKitchenCapacity(kitchenId, capacityStatus);
                    await refreshData();
                    showToast('Kitchen capacity updated.');
                  }}
                  onAdvanceOrder={async (orderId, status: OrderStatus) => {
                    await api.updateOrderStatus(orderId, status);
                    await refreshData();
                    showToast(`Order updated to ${status.replace(/_/g, ' ')}.`);
                  }}
                  onToggleAvailability={async (itemId, isAvailable) => {
                    await api.toggleMenuItemAvailability(itemId, isAvailable);
                    await refreshData();
                  }}
                  onAddMenuItem={async (kitchenId, payload) => {
                    await api.addMenuItem(kitchenId, payload);
                    await refreshData();
                    showToast('New dish published to menu.');
                  }}
                  onUpdateMenuItem={async (itemId, payload) => {
                    await api.updateMenuItem(itemId, payload);
                    await refreshData();
                    showToast('Menu item updated.');
                  }}
                  onDeleteMenuItem={async (itemId) => {
                    await api.deleteMenuItem(itemId);
                    await refreshData();
                    showToast('Menu item removed.');
                  }}
                />
              ) : (
                <div className="max-w-[1360px] mx-auto px-6 py-12">
                  <RoleLoginPanel
                    initialRole="admin"
                    requiredRoles={['admin', 'kitchen_staff']}
                    title="Admin & Kitchen Staff Login & Registration"
                    subtitle="Sign in with a Platform Admin or Restaurant Staff account to manage partner kitchens, live tickets, revenue metrics, and access controls."
                    currentUser={currentUser}
                    kitchens={data.kitchens}
                    onAuthenticated={refreshData}
                    onLogout={handleLogout}
                  />
                </div>
              ))}
          </>
        )}
      </main>

      {data && (
        <>
          <CartDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            kitchen={cartKitchen}
            items={cartItems}
            profile={data.profile}
            addresses={data.addresses}
            onUpdateQty={handleUpdateQty}
            onClearCart={handleClearCart}
            onGoToPayment={() => setActiveTab('payment')}
            onAddAddress={async (payload) => {
              await api.createAddress(payload);
              await refreshData();
            }}
            onPlaceOrder={async (payload) => {
              const res = await api.placeOrder(payload);
              handleClearCart();
              await refreshData();
              showToast(`Order ${res.order.orderCode} placed — view live status in Orders.`);
              recordPlacedOrder(res.order);
            }}
          />

          <GroupOrderDrawer
            open={groupDrawerOpen}
            onClose={() => setGroupDrawerOpen(false)}
            kitchens={data.kitchens}
            groupOrders={data.groupOrders}
            profile={data.profile}
            addresses={data.addresses}
            initialKitchenId={groupDraftKitchenId}
            onCreateGroupOrder={async (payload) => {
              const res = await api.createGroupOrder(payload);
              await refreshData();
              showToast(`Created group split ${res.groupOrder.code}.`);
              return res.groupOrder;
            }}
            onAddGroupItem={async (code, payload) => {
              await api.addGroupItem(code, payload);
              await refreshData();
            }}
            onRemoveGroupItem={async (code, itemId) => {
              await api.removeGroupItem(code, itemId);
              await refreshData();
            }}
            onUpdateSplitMode={async (code, splitMode: SplitMode) => {
              await api.updateGroupSplit(code, splitMode);
              await refreshData();
            }}
            onCheckoutGroup={async (code, payload) => {
              const res = await api.checkoutGroupOrder(code, payload);
              await refreshData();
              showToast(`Group order ${res.order.orderCode} placed — view live status in Orders.`);
              recordPlacedOrder(res.order);
            }}
          />
        </>
      )}

      <footer className="border-t border-[#E4E2DA] dark:border-[#272623] bg-white dark:bg-[#141412] mt-16">
        <div className="max-w-[1360px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#61605A] dark:text-[#A4A29A]">
          <span>Savora FDMS — Bengaluru Artisan Food Delivery &amp; Kitchen Operations</span>
          <div className="flex flex-wrap items-center gap-6">
            {navItems.map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className="hover:text-[#141412] dark:hover:text-[#F3F2EC] cursor-pointer tabular-nums"
              >
                {nav.label}
              </button>
            ))}
            <a
              href="/?page=backend-history"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#C84B16] dark:hover:text-[#E96832]"
            >
              <span>Backend History</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <ThemeToggle theme={theme} onChange={setTheme} />
          </div>
        </div>
      </footer>
    </div>
  );
}
