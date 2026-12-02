import { useState } from 'react';
import { AlertTriangle, Check, Edit3, Leaf, Plus, Trash2, X } from 'lucide-react';
import type { CapacityStatus, Kitchen, MenuItem, OrderRecord, OrderStatus } from '../types.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

const ALL_ALLERGENS = ['Peanuts', 'Tree Nuts', 'Dairy', 'Gluten', 'Shellfish', 'Soy', 'Sesame'];

const NEXT_STAGE: Partial<Record<OrderStatus, { next: OrderStatus; label: string }>> = {
  placed: { next: 'accepted', label: 'Accept Ticket' },
  accepted: { next: 'preparing', label: 'Start Preparing' },
  preparing: { next: 'out_for_delivery', label: 'Dispatch Rider' },
  out_for_delivery: { next: 'delivered', label: 'Mark Delivered' },
};

interface KitchenOpsViewProps {
  kitchens: Kitchen[];
  orders: OrderRecord[];
  assignedKitchenName?: string | null;
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
  onUpdateCapacity: (kitchenId: number, capacityStatus: CapacityStatus) => Promise<void>;
  onAdvanceOrder: (orderId: number, status: OrderStatus) => Promise<void>;
  onToggleAvailability: (itemId: number, isAvailable: boolean) => Promise<void>;
  onAddMenuItem: (
    kitchenId: number,
    payload: {
      name: string;
      category: string;
      description: string;
      priceInr: number;
      allergens: string[];
      dietaryTags: string[];
      prepMinutes: number;
      imageUrl?: string;
    }
  ) => Promise<void>;
  onUpdateMenuItem: (
    itemId: number,
    payload: {
      name: string;
      category: string;
      description: string;
      priceInr: number;
      allergens: string[];
      prepMinutes: number;
      isAvailable: boolean;
      imageUrl?: string;
    }
  ) => Promise<void>;
  onDeleteMenuItem: (itemId: number) => Promise<void>;
}

export function KitchenOpsView({
  kitchens,
  orders,
  assignedKitchenName,
  theme,
  onThemeChange,
  onUpdateCapacity,
  onAdvanceOrder,
  onToggleAvailability,
  onAddMenuItem,
  onUpdateMenuItem,
  onDeleteMenuItem,
}: KitchenOpsViewProps) {
  const visibleKitchens = assignedKitchenName
    ? kitchens.filter((k) => k.name === assignedKitchenName)
    : kitchens;
  const scopedKitchens = visibleKitchens.length > 0 ? visibleKitchens : kitchens;

  const [kitchenId, setKitchenId] = useState<number>(scopedKitchens[0]?.id ?? 1);
  const [dishName, setDishName] = useState('');
  const [dishCategory, setDishCategory] = useState('Chef Specials');
  const [dishDesc, setDishDesc] = useState('');
  const [dishPrice, setDishPrice] = useState(280);
  const [dishPrep, setDishPrep] = useState(20);
  const [dishImageUrl, setDishImageUrl] = useState('');
  const [dishAllergens, setDishAllergens] = useState<string[]>([]);
  const [savingDish, setSavingDish] = useState(false);

  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrice, setEditPrice] = useState(200);
  const [editPrep, setEditPrep] = useState(20);
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editAvailable, setEditAvailable] = useState(true);
  const [editAllergens, setEditAllergens] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [opError, setOpError] = useState<string | null>(null);

  const kitchen = scopedKitchens.find((k) => k.id === kitchenId) ?? scopedKitchens[0] ?? null;
  const kitchenOrders = orders.filter((o) => o.kitchenId === kitchen?.id);

  const activePrepCount = kitchenOrders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled'
  ).length;
  const completedCount = kitchenOrders.filter((o) => o.status === 'delivered').length;
  const allergyWatchCount = kitchenOrders.filter(
    (o) => o.status !== 'cancelled' && o.allergyNotes.trim().length > 0
  ).length;
  const ecoTicketsCount = kitchenOrders.filter(
    (o) => o.status !== 'cancelled' && o.ecoDelivery
  ).length;

  const startEditItem = (item: MenuItem) => {
    setEditingItemId(item.id);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditDesc(item.description);
    setEditPrice(item.priceInr);
    setEditPrep(item.prepMinutes);
    setEditImageUrl(item.imageUrl || '');
    setEditAvailable(item.isAvailable);
    setEditAllergens(item.allergens);
    setConfirmDeleteId(null);
    setOpError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItemId) return;
    setOpError(null);
    try {
      await onUpdateMenuItem(editingItemId, {
        name: editName,
        category: editCategory,
        description: editDesc,
        priceInr: editPrice,
        allergens: editAllergens,
        prepMinutes: editPrep,
        isAvailable: editAvailable,
        imageUrl: editImageUrl.trim() || undefined,
      });
      setEditingItemId(null);
    } catch (err) {
      setOpError(err instanceof Error ? err.message : 'Unable to update menu item.');
    }
  };

  const handleDeleteItem = async (itemId: number) => {
    setOpError(null);
    try {
      await onDeleteMenuItem(itemId);
      setConfirmDeleteId(null);
      if (editingItemId === itemId) setEditingItemId(null);
    } catch (err) {
      setOpError(err instanceof Error ? err.message : 'Unable to remove menu item.');
    }
  };

  const handleAddDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kitchen) return;
    setSavingDish(true);
    setOpError(null);
    try {
      await onAddMenuItem(kitchen.id, {
        name: dishName,
        category: dishCategory,
        description: dishDesc,
        priceInr: dishPrice,
        allergens: dishAllergens,
        dietaryTags: [],
        prepMinutes: dishPrep,
        imageUrl: dishImageUrl.trim() || undefined,
      });
      setDishName('');
      setDishDesc('');
      setDishImageUrl('');
      setDishAllergens([]);
    } catch (err) {
      setOpError(err instanceof Error ? err.message : 'Unable to add menu item.');
    } finally {
      setSavingDish(false);
    }
  };

  if (!kitchen) return null;

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#272623] pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
            Kitchen Portal &amp; Menu Studio
          </h1>
          <p className="text-sm text-[#52524E] dark:text-[#A4A29A] mt-1">
            Monitor active prep &amp; dispatch tickets, verify Allergy Watch alerts, and create,
            edit, or stock-toggle dishes for {kitchen.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={kitchen.id}
            onChange={(e) => {
              setKitchenId(Number(e.target.value));
              setEditingItemId(null);
              setConfirmDeleteId(null);
            }}
            className="px-3.5 py-2 text-sm font-medium bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
          >
            {scopedKitchens.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} · {k.locality}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-[#EAE8E1] dark:bg-[#1C1B19] rounded-lg">
            {(['open', 'busy', 'paused'] as CapacityStatus[]).map((cap) => (
              <button
                key={cap}
                type="button"
                onClick={() => onUpdateCapacity(kitchen.id, cap)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                  kitchen.capacityStatus === cap
                    ? 'bg-white dark:bg-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] shadow-sm'
                    : 'text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
                }`}
              >
                {cap}
              </button>
            ))}
          </div>

          <ThemeToggle theme={theme} onChange={onThemeChange} />
        </div>
      </div>

      {/* Operational Portal Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
          <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Active Prep &amp; Dispatch</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#C84B16] dark:text-[#E96832] mt-1">
            {activePrepCount}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
          <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Delivered Tickets</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
            {completedCount}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
          <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Allergy Watch Alerts</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#DC2626] dark:text-[#F87171] mt-1">
            {allergyWatchCount}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
          <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Eco-Courier &amp; Bagasse</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#15803D] dark:text-[#4ADE80] mt-1">
            {ecoTicketsCount}
          </p>
        </div>
      </div>

      {opError && (
        <div className="p-3 rounded-md border border-[#FCA5A5] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2B1515] text-xs text-[#991B1B] dark:text-[#FECACA]">
          {opError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Active Preparation &amp; Ticket Queue ({kitchenOrders.length})
            </h2>
            <span className="text-xs font-mono text-[#61605A] dark:text-[#A4A29A]">
              PIN {kitchen.pinCode} · Est. {kitchen.prepMinutes}m
            </span>
          </div>

          <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623]">
            {kitchenOrders.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#61605A] dark:text-[#A4A29A]">
                No orders queued for {kitchen.name} yet.
              </div>
            ) : (
              kitchenOrders.map((order) => {
                const transition = NEXT_STAGE[order.status];
                return (
                  <div
                    key={order.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#141412] dark:text-[#F3F2EC]">
                          {order.orderCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize font-semibold text-[#C84B16] dark:text-[#E96832]">
                          {order.status.replace(/_/g, ' ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#141412] dark:text-[#F3F2EC]">
                          ₹{order.totalInr} ({order.paymentMethod})
                        </span>
                        {order.ecoDelivery && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#4ADE80]">
                              <Leaf className="w-3 h-3" />
                              <span>Eco Pack</span>
                            </span>
                          </>
                        )}
                        {order.groupOrderCode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#52524E] dark:text-[#A4A29A]">
                              Group {order.groupOrderCode}
                            </span>
                          </>
                        )}
                      </div>

                      <p className="text-sm font-medium text-[#141412] dark:text-[#F3F2EC]">
                        {order.items.map((i) => `${i.quantity}x ${i.itemName}`).join(', ')}
                      </p>

                      <p className="text-xs text-[#52524E] dark:text-[#A4A29A]">
                        {order.customerName} · {order.deliveryAddress}
                      </p>

                      {order.allergyNotes && (
                        <div className="mt-1 p-2.5 rounded-md border border-[#FCA5A5] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2B1515] flex items-start gap-2 text-xs text-[#991B1B] dark:text-[#FECACA]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            <strong>Allergy Watch:</strong> {order.allergyNotes}
                          </span>
                        </div>
                      )}
                    </div>

                    {transition && (
                      <button
                        type="button"
                        onClick={() => onAdvanceOrder(order.id, transition.next)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#141412] dark:bg-[#F3F2EC] dark:text-[#141412] rounded-md hover:bg-[#C84B16] dark:hover:bg-[#E96832] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {transition.label}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
                Menu Studio ({kitchen.menuItems.length} Dishes)
              </h2>
              <span className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                Edit, Toggle, or Remove
              </span>
            </div>

            <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623] max-h-[460px] overflow-y-auto">
              {kitchen.menuItems.map((item) => (
                <div key={item.id} className="px-5 py-3.5 space-y-3">
                  {editingItemId === item.id ? (
                    <form onSubmit={handleSaveEdit} className="space-y-2.5 bg-[#FAF9F5] dark:bg-[#1A1917] p-3 rounded-lg border border-[#E4E2DA] dark:border-[#272623]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                          Edit Menu Item
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingItemId(null)}
                          className="text-xs text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Dish name"
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          required
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value)}
                          placeholder="Category"
                          className="col-span-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                        />
                        <input
                          type="number"
                          required
                          min={40}
                          max={5000}
                          value={editPrice}
                          onChange={(e) => setEditPrice(Number(e.target.value))}
                          className="col-span-1 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                        />
                        <input
                          type="number"
                          required
                          min={5}
                          max={90}
                          value={editPrep}
                          onChange={(e) => setEditPrep(Number(e.target.value))}
                          className="col-span-1 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                        />
                      </div>
                      <textarea
                        rows={2}
                        required
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                      />
                      <input
                        type="text"
                        value={editImageUrl}
                        onChange={(e) => setEditImageUrl(e.target.value)}
                        placeholder="Image URL (optional, /src/assets/... or https://...)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                      />
                      <div className="flex flex-wrap gap-1">
                        {ALL_ALLERGENS.map((allergen) => {
                          const active = editAllergens.includes(allergen);
                          return (
                            <button
                              key={allergen}
                              type="button"
                              onClick={() =>
                                setEditAllergens((prev) =>
                                  prev.includes(allergen)
                                    ? prev.filter((a) => a !== allergen)
                                    : [...prev, allergen]
                                )
                              }
                              className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${
                                active
                                  ? 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] border-[#141412] dark:border-[#F3F2EC]'
                                  : 'bg-white dark:bg-[#151513] text-[#52524E] dark:text-[#B8B6AE] border-[#DFDDD4] dark:border-[#2C2B27]'
                              }`}
                            >
                              {allergen}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#52524E] dark:text-[#A4A29A] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editAvailable}
                            onChange={(e) => setEditAvailable(e.target.checked)}
                          />
                          <span>Available</span>
                        </label>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Save Changes</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#ECEAE2] dark:bg-[#1E1D1B] border border-[#E4E2DA] dark:border-[#272623] shrink-0">
                          <ImageWithFallback
                            src={item.imageUrl}
                            alt={item.name}
                            title={item.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#141412] dark:text-[#F3F2EC] truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-[#61605A] dark:text-[#A4A29A] mt-0.5 truncate">
                            <span className="font-mono tabular-nums">₹{item.priceInr}</span> ·{' '}
                            {item.category} · {item.prepMinutes}m ·{' '}
                            {item.allergens.length > 0 ? item.allergens.join(', ') : 'Allergen-free'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleAvailability(item.id, !item.isAvailable)}
                          className={`px-2.5 py-1 text-xs font-medium rounded border whitespace-nowrap cursor-pointer ${
                            item.isAvailable
                              ? 'bg-[#F0FDF4] dark:bg-[#112619] text-[#166534] dark:text-[#86EFAC] border-[#BBF7D0] dark:border-[#14532D]'
                              : 'bg-[#FEF2F2] dark:bg-[#2B1515] text-[#991B1B] dark:text-[#FECACA] border-[#FCA5A5] dark:border-[#7F1D1D]'
                          }`}
                        >
                          {item.isAvailable ? 'In Stock' : 'Sold Out'}
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditItem(item)}
                          aria-label={`Edit ${item.name}`}
                          className="p-1.5 rounded border border-[#DFDDD4] dark:border-[#2C2B27] text-[#52524E] dark:text-[#B8B6AE] hover:text-[#141412] dark:hover:text-[#F3F2EC] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        {confirmDeleteId === item.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item.id)}
                            className="px-2 py-1 text-[11px] font-semibold text-white bg-[#DC2626] rounded cursor-pointer"
                          >
                            Remove?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete ${item.name}`}
                            className="p-1.5 rounded border border-[#DFDDD4] dark:border-[#2C2B27] text-[#61605A] dark:text-[#A4A29A] hover:text-[#DC2626] dark:hover:text-[#F87171] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleAddDish}
            className="p-6 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Add Dish to {kitchen.name}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                placeholder="Dish name"
                className="col-span-2 px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
              />
              <input
                type="text"
                required
                value={dishCategory}
                onChange={(e) => setDishCategory(e.target.value)}
                placeholder="Category"
                className="px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
              />
              <input
                type="number"
                required
                min={40}
                max={5000}
                value={dishPrice}
                onChange={(e) => setDishPrice(Number(e.target.value))}
                placeholder="Price INR"
                className="px-3 py-2 text-xs font-mono bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
              />
              <textarea
                required
                rows={2}
                value={dishDesc}
                onChange={(e) => setDishDesc(e.target.value)}
                placeholder="Ingredients & preparation notes"
                className="col-span-2 px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
              />
              <input
                type="text"
                value={dishImageUrl}
                onChange={(e) => setDishImageUrl(e.target.value)}
                placeholder="Image URL (optional, /src/assets/... or https://...)"
                className="col-span-2 px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
              />
              <div className="col-span-2">
                <label className="block text-xs font-medium text-[#52524E] dark:text-[#A4A29A] mb-1">
                  Declared Allergens
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_ALLERGENS.map((allergen) => {
                    const active = dishAllergens.includes(allergen);
                    return (
                      <button
                        key={allergen}
                        type="button"
                        onClick={() =>
                          setDishAllergens((prev) =>
                            prev.includes(allergen)
                              ? prev.filter((a) => a !== allergen)
                              : [...prev, allergen]
                          )
                        }
                        className={`px-2.5 py-1 text-xs rounded border cursor-pointer ${
                          active
                            ? 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] border-[#141412] dark:border-[#F3F2EC]'
                            : 'bg-white dark:bg-[#1E1D1B] text-[#52524E] dark:text-[#B8B6AE] border-[#DFDDD4] dark:border-[#2C2B27]'
                        }`}
                      >
                        {allergen}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-3">
                <label className="text-xs text-[#52524E] dark:text-[#A4A29A]">
                  Prep mins:{' '}
                  <input
                    type="number"
                    min={5}
                    max={90}
                    value={dishPrep}
                    onChange={(e) => setDishPrep(Number(e.target.value))}
                    className="w-16 ml-1 px-2 py-1 font-mono bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={savingDish}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{savingDish ? 'Adding...' : 'Publish Dish'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
