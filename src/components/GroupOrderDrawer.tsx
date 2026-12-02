import { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Trash2, Users, X } from 'lucide-react';
import type { CustomerProfile, GroupOrder, Kitchen, SavedAddress, SplitMode } from '../types.ts';

interface GroupOrderDrawerProps {
  open: boolean;
  onClose: () => void;
  kitchens: Kitchen[];
  groupOrders: GroupOrder[];
  profile: CustomerProfile;
  addresses: SavedAddress[];
  initialKitchenId: number | null;
  onCreateGroupOrder: (payload: {
    title: string;
    kitchenId: number;
    hostName: string;
    splitMode: SplitMode;
  }) => Promise<GroupOrder>;
  onAddGroupItem: (
    code: string,
    payload: { participantName: string; menuItemId: number; quantity: number; allergyNote: string }
  ) => Promise<void>;
  onRemoveGroupItem: (code: string, itemId: number) => Promise<void>;
  onUpdateSplitMode: (code: string, splitMode: SplitMode) => Promise<void>;
  onCheckoutGroup: (
    code: string,
    payload: { customerName: string; customerPhone: string; deliveryAddress: string; pinCode: string }
  ) => Promise<void>;
}

export function GroupOrderDrawer({
  open,
  onClose,
  kitchens,
  groupOrders,
  profile,
  addresses,
  initialKitchenId,
  onCreateGroupOrder,
  onAddGroupItem,
  onRemoveGroupItem,
  onUpdateSplitMode,
  onCheckoutGroup,
}: GroupOrderDrawerProps) {
  const [selectedCode, setSelectedCode] = useState<string>(groupOrders[0]?.code ?? '');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newKitchenId, setNewKitchenId] = useState<number>(initialKitchenId ?? kitchens[0]?.id ?? 1);
  const [newSplitMode, setNewSplitMode] = useState<SplitMode>('itemized');

  const [participantName, setParticipantName] = useState('');
  const [menuItemId, setMenuItemId] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(1);
  const [allergyNote, setAllergyNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialKitchenId) {
      setNewKitchenId(initialKitchenId);
      const matchingOpen = groupOrders.find(
        (g) => g.kitchenId === initialKitchenId && g.status === 'open'
      );
      if (matchingOpen) {
        setSelectedCode(matchingOpen.code);
      }
    }
  }, [initialKitchenId, groupOrders]);

  if (!open) return null;

  const activeGroup = groupOrders.find((g) => g.code === selectedCode) ?? groupOrders[0] ?? null;
  const activeKitchen = activeGroup
    ? kitchens.find((k) => k.id === activeGroup.kitchenId) ?? null
    : null;

  const availableDishes = activeKitchen?.menuItems.filter((m) => m.isAvailable) ?? [];
  const chosenDishId =
    menuItemId && availableDishes.some((d) => d.id === menuItemId)
      ? menuItemId
      : availableDishes[0]?.id ?? 0;

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const created = await onCreateGroupOrder({
        title: newTitle,
        kitchenId: newKitchenId,
        hostName: profile.fullName,
        splitMode: newSplitMode,
      });
      setSelectedCode(created.code);
      setNewTitle('');
      setShowNewForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start group order.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddParticipantDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !chosenDishId) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await onAddGroupItem(activeGroup.code, {
        participantName,
        menuItemId: chosenDishId,
        quantity,
        allergyNote,
      });
      setParticipantName('');
      setQuantity(1);
      setAllergyNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add dish.');
    } finally {
      setBusy(false);
    }
  };

  const handleGroupCheckout = async () => {
    if (!activeGroup) return;
    const defaultAddr = addresses.find((a) => a.isDefault) ?? addresses[0];
    if (!defaultAddr) {
      setErrorMsg('Save a Bengaluru delivery address on the storefront first.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await onCheckoutGroup(activeGroup.code, {
        customerName: profile.fullName,
        customerPhone: profile.phone,
        deliveryAddress: `${defaultAddr.streetLine}, ${defaultAddr.locality}`,
        pinCode: defaultAddr.pinCode,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to place group order.');
    } finally {
      setBusy(false);
    }
  };

  const subtotal = activeGroup
    ? activeGroup.items.reduce((sum, i) => sum + i.unitPriceInr * i.quantity, 0)
    : 0;
  const deliveryFee = activeGroup && activeGroup.items.length > 0 ? (subtotal >= 600 ? 0 : 35) : 0;
  const grandTotal = subtotal + deliveryFee;

  const participantTotals = new Map<string, number>();
  if (activeGroup) {
    for (const item of activeGroup.items) {
      const current = participantTotals.get(item.participantName) ?? 0;
      participantTotals.set(item.participantName, current + item.unitPriceInr * item.quantity);
    }
  }
  const participantNames = Array.from(participantTotals.keys());
  const perPersonEqual =
    participantNames.length > 0 ? Math.ceil(grandTotal / participantNames.length) : 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white dark:bg-[#141412] h-full flex flex-col border-l border-[#E4E2DA] dark:border-[#272623] shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E4E2DA] dark:border-[#272623] flex items-center justify-between bg-[#FAF9F5] dark:bg-[#1A1917]">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-[#C84B16] dark:text-[#E96832]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#141412] dark:text-[#F3F2EC]">
                Group Split Basket
              </h2>
              <p className="text-[11px] text-[#61605A] dark:text-[#A4A29A]">
                Compact multi-person order &amp; bill splitter
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(!showNewForm)}
              className="px-2.5 py-1 text-xs font-semibold text-[#C84B16] dark:text-[#E96832] border border-[#DFDDD4] dark:border-[#2C2B27] rounded hover:bg-white dark:hover:bg-[#1E1D1B] cursor-pointer"
            >
              {showNewForm ? 'Cancel' : '+ New Split'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close group split drawer"
              className="p-1.5 rounded-md text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-md border border-[#FCA5A5] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2B1515] text-xs text-[#991B1B] dark:text-[#FECACA]">
              {errorMsg}
            </div>
          )}

          {showNewForm && (
            <form
              onSubmit={handleCreateSession}
              className="p-4 rounded-xl border border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] space-y-3"
            >
              <p className="text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                Start Compact Group Session
              </p>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Session title (e.g. Studio Lunch)"
                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newKitchenId}
                  onChange={(e) => setNewKitchenId(Number(e.target.value))}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                >
                  {kitchens.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newSplitMode}
                  onChange={(e) => setNewSplitMode(e.target.value as SplitMode)}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                >
                  <option value="itemized">Itemized Split</option>
                  <option value="equal">Equal Split</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded hover:opacity-90 cursor-pointer"
              >
                Create Session
              </button>
            </form>
          )}

          {groupOrders.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#61605A] dark:text-[#A4A29A]">
                Active Group Session
              </label>
              <select
                value={activeGroup?.code ?? ''}
                onChange={(e) => setSelectedCode(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
              >
                {groupOrders.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.code} · {g.title} ({g.kitchenName}) [{g.status}]
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeGroup && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E2DA] dark:border-[#272623]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#141412] dark:text-[#F3F2EC] truncate">
                    {activeGroup.title}
                  </p>
                  <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                    {activeGroup.kitchenName} · Host {activeGroup.hostName}
                  </p>
                </div>
                <div className="flex items-center gap-1 p-0.5 bg-[#EAE8E1] dark:bg-[#1C1B19] rounded text-[11px] shrink-0">
                  <button
                    type="button"
                    disabled={activeGroup.status !== 'open'}
                    onClick={() => onUpdateSplitMode(activeGroup.code, 'itemized')}
                    className={`px-2 py-1 rounded cursor-pointer ${
                      activeGroup.splitMode === 'itemized'
                        ? 'bg-white dark:bg-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] font-semibold'
                        : 'text-[#61605A] dark:text-[#A4A29A]'
                    }`}
                  >
                    Itemized
                  </button>
                  <button
                    type="button"
                    disabled={activeGroup.status !== 'open'}
                    onClick={() => onUpdateSplitMode(activeGroup.code, 'equal')}
                    className={`px-2 py-1 rounded cursor-pointer ${
                      activeGroup.splitMode === 'equal'
                        ? 'bg-white dark:bg-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] font-semibold'
                        : 'text-[#61605A] dark:text-[#A4A29A]'
                    }`}
                  >
                    Equal
                  </button>
                </div>
              </div>

              {activeGroup.status === 'open' && (
                <form
                  onSubmit={handleAddParticipantDish}
                  className="p-3.5 rounded-xl border border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] space-y-2.5"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={participantName}
                      onChange={(e) => setParticipantName(e.target.value)}
                      placeholder="Participant (e.g. Rohan)"
                      className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                    />
                    <input
                      type="text"
                      value={allergyNote}
                      onChange={(e) => setAllergyNote(e.target.value)}
                      placeholder="Allergy note (optional)"
                      className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={chosenDishId}
                      onChange={(e) => setMenuItemId(Number(e.target.value))}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                    >
                      {availableDishes.map((dish) => (
                        <option key={dish.id} value={dish.id}>
                          {dish.name} (₹{dish.priceInr})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={quantity}
                      onChange={(e) => setQuantity(Number(e.target.value))}
                      className="w-14 px-2 py-1.5 text-xs font-mono bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded text-[#141412] dark:text-[#F3F2EC]"
                    />
                    <button
                      type="submit"
                      disabled={busy || availableDishes.length === 0}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#141412] dark:bg-[#F3F2EC] dark:text-[#141412] rounded hover:bg-[#C84B16] dark:hover:bg-[#E96832] dark:hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623] border border-[#E4E2DA] dark:border-[#272623] rounded-xl overflow-hidden">
                {activeGroup.items.length === 0 ? (
                  <p className="p-4 text-center text-xs text-[#61605A] dark:text-[#A4A29A]">
                    No items in this split yet.
                  </p>
                ) : (
                  activeGroup.items.map((item) => (
                    <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#141412] dark:text-[#F3F2EC] truncate">
                          <strong>{item.participantName}</strong> · {item.quantity}x {item.itemName}
                        </p>
                        {item.allergyNote && (
                          <p className="text-[11px] text-[#C84B16] dark:text-[#E96832]">
                            Note: {item.allergyNote}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                          ₹{item.unitPriceInr * item.quantity}
                        </span>
                        {activeGroup.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => onRemoveGroupItem(activeGroup.code, item.id)}
                            className="p-1 text-[#61605A] dark:text-[#A4A29A] hover:text-[#DC2626] cursor-pointer"
                            aria-label={`Remove ${item.itemName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {participantNames.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {participantNames.map((name) => {
                    const dishShare = participantTotals.get(name) ?? 0;
                    const feeShare =
                      activeGroup.splitMode === 'itemized'
                        ? Math.round(deliveryFee / participantNames.length)
                        : 0;
                    const owed =
                      activeGroup.splitMode === 'equal' ? perPersonEqual : dishShare + feeShare;
                    return (
                      <div
                        key={name}
                        className="px-3 py-2 rounded-lg border border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] flex items-center justify-between text-xs"
                      >
                        <span className="text-[#52524E] dark:text-[#A4A29A] truncate">{name}</span>
                        <span className="font-mono tabular-nums font-semibold text-[#141412] dark:text-[#F3F2EC]">
                          ₹{owed}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Checkout Action */}
        {activeGroup && (
          <div className="p-5 border-t border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] space-y-3">
            <div className="flex items-center justify-between text-xs text-[#52524E] dark:text-[#A4A29A]">
              <span>
                Subtotal ₹{subtotal} · Delivery {deliveryFee === 0 ? 'Free' : `₹${deliveryFee}`}
              </span>
              <span className="font-mono tabular-nums text-sm font-semibold text-[#141412] dark:text-[#F3F2EC]">
                ₹{grandTotal}
              </span>
            </div>

            {activeGroup.status === 'ordered' ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] dark:text-[#4ADE80]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Combined group order already placed</span>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy || activeGroup.items.length === 0}
                onClick={handleGroupCheckout}
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                Place Combined Group Order · ₹{grandTotal}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
