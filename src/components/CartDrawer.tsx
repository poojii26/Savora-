import { useEffect, useState } from 'react';
import { AlertTriangle, Leaf, MapPin, Minus, Plus, ShieldCheck, Tag, Trash2, X } from 'lucide-react';
import type { CustomerProfile, Kitchen, MenuItem, PaymentMethod, SavedAddress } from '../types.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';

export interface CartEntry {
  menuItem: MenuItem;
  quantity: number;
}

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  kitchen: Kitchen | null;
  items: CartEntry[];
  profile: CustomerProfile;
  addresses: SavedAddress[];
  onUpdateQty: (menuItemId: number, delta: number) => void;
  onClearCart: () => void;
  onAddAddress: (payload: {
    label: string;
    recipientName: string;
    streetLine: string;
    locality: string;
    pinCode: string;
    landmark: string;
    isDefault: boolean;
  }) => Promise<void>;
  onPlaceOrder: (payload: {
    customerName: string;
    customerPhone: string;
    kitchenId: number;
    deliveryAddress: string;
    pinCode: string;
    allergyNotes: string;
    acknowledgeAllergenWarning: boolean;
    paymentMethod: PaymentMethod;
    couponCode: string | null;
    ecoDelivery: boolean;
    items: { menuItemId: number; quantity: number }[];
  }) => Promise<void>;
  onGoToPayment?: () => void;
}

function estimateCouponDiscount(
  codeRaw: string,
  subtotalInr: number
): { valid: boolean; normalized: string | null; discountInr: number; message: string } {
  const code = codeRaw.trim().toUpperCase();
  if (!code) {
    return { valid: true, normalized: null, discountInr: 0, message: '' };
  }
  if (code === 'SAVORA20') {
    const discountInr = Math.min(180, Math.round(subtotalInr * 0.2));
    return { valid: true, normalized: code, discountInr, message: '20% savings applied (up to ₹180).' };
  }
  if (code === 'FIRSTBITE') {
    if (subtotalInr < 250) {
      return { valid: false, normalized: null, discountInr: 0, message: 'Requires minimum ₹250 subtotal.' };
    }
    return { valid: true, normalized: code, discountInr: 120, message: '₹120 off applied.' };
  }
  if (code === 'ZEROWASTE') {
    if (subtotalInr < 200) {
      return { valid: false, normalized: null, discountInr: 0, message: 'Requires minimum ₹200 subtotal.' };
    }
    return { valid: true, normalized: code, discountInr: 50, message: '₹50 eco-packaging credit applied.' };
  }
  return { valid: false, normalized: null, discountInr: 0, message: 'Unrecognized code (try SAVORA20, FIRSTBITE, ZEROWASTE).' };
}

export function CartDrawer({
  open,
  onClose,
  kitchen,
  items,
  profile,
  addresses,
  onUpdateQty,
  onClearCart,
  onAddAddress,
  onPlaceOrder,
  onGoToPayment,
}: CartDrawerProps) {
  const defaultAddr = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(defaultAddr?.id ?? null);
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newStreet, setNewStreet] = useState('');
  const [newLocality, setNewLocality] = useState('Indiranagar');
  const [newPin, setNewPin] = useState('560038');
  const [newLandmark, setNewLandmark] = useState('');
  const [allergyNotes, setAllergyNotes] = useState('');
  const [ackWarning, setAckWarning] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [couponInput, setCouponInput] = useState('');
  const [ecoDelivery, setEcoDelivery] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (addresses.length > 0 && !addresses.some((a) => a.id === selectedAddressId)) {
      const nextDefault = addresses.find((a) => a.isDefault) ?? addresses[0];
      setSelectedAddressId(nextDefault.id);
    }
  }, [addresses, selectedAddressId]);

  if (!open) return null;

  const subtotal = items.reduce((sum, entry) => sum + entry.menuItem.priceInr * entry.quantity, 0);
  const deliveryFee = items.length === 0 ? 0 : subtotal >= 600 ? 0 : 35;
  const couponPreview = estimateCouponDiscount(couponInput, subtotal);
  const discountInr = couponPreview.valid ? couponPreview.discountInr : 0;
  const total = Math.max(0, subtotal + deliveryFee - discountInr);

  const userAllergies = new Set(profile.allergies.map((a) => a.toLowerCase()));
  const conflicts = items
    .map((entry) => ({
      name: entry.menuItem.name,
      matched: entry.menuItem.allergens.filter((a) => userAllergies.has(a.toLowerCase())),
    }))
    .filter((c) => c.matched.length > 0);

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId) ?? null;

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await onAddAddress({
        label: newLabel || 'Bengaluru Address',
        recipientName: profile.fullName,
        streetLine: newStreet,
        locality: newLocality,
        pinCode: newPin,
        landmark: newLandmark,
        isDefault: true,
      });
      setNewLabel('');
      setNewStreet('');
      setNewLandmark('');
      setShowNewAddress(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save address.');
    }
  };

  const handleCheckout = async () => {
    if (!kitchen || items.length === 0) return;
    if (!selectedAddress) {
      setErrorMsg('Please select or add a Bengaluru delivery address.');
      return;
    }
    if (conflicts.length > 0 && profile.strictGuardrail && !ackWarning) {
      setErrorMsg('Please review and acknowledge the allergy guardrail warning below.');
      return;
    }
    if (couponInput.trim() && !couponPreview.valid) {
      setErrorMsg(couponPreview.message);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onPlaceOrder({
        customerName: selectedAddress.recipientName || profile.fullName,
        customerPhone: profile.phone,
        kitchenId: kitchen.id,
        deliveryAddress: `${selectedAddress.streetLine}, ${selectedAddress.locality}${
          selectedAddress.landmark ? ` (${selectedAddress.landmark})` : ''
        }`,
        pinCode: selectedAddress.pinCode,
        allergyNotes:
          allergyNotes ||
          (profile.allergies.length > 0 ? `Guardrail: avoid ${profile.allergies.join(', ')}` : ''),
        acknowledgeAllergenWarning: ackWarning,
        paymentMethod,
        couponCode: couponPreview.normalized,
        ecoDelivery,
        items: items.map((i) => ({ menuItemId: i.menuItem.id, quantity: i.quantity })),
      });
      setAckWarning(false);
      setAllergyNotes('');
      setCouponInput('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div
        className="w-full max-w-lg bg-white dark:bg-[#151513] h-full flex flex-col border-l border-[#E4E2DA] dark:border-[#272623] shadow-2xl"
        role="dialog"
        aria-label="Order Bag and Checkout"
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#E4E2DA] dark:border-[#272623]">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Your Order Bag
            </h2>
            <p className="text-xs text-[#61605A] dark:text-[#A4A29A] mt-0.5">
              {kitchen ? `${kitchen.name} · ${kitchen.locality}` : 'No active kitchen selected'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md border border-[#E4E2DA] dark:border-[#272623] text-[#141412] dark:text-[#F3F2EC] hover:bg-[#F6F5F0] dark:hover:bg-[#1E1D1B] transition-colors cursor-pointer"
            aria-label="Close bag"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {items.length === 0 ? (
            <div className="py-16 text-center border border-dashed border-[#DFDDD4] dark:border-[#2C2B27] rounded-xl px-6">
              <p className="text-sm font-medium text-[#141412] dark:text-[#F3F2EC]">
                Your bag is empty
              </p>
              <p className="text-xs text-[#61605A] dark:text-[#A4A29A] mt-1">
                Select a Bengaluru artisan kitchen and add dishes to review allergy checks and place an
                order.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wide text-[#52524E] dark:text-[#A4A29A]">
                    Itemized Selection ({items.reduce((s, i) => s + i.quantity, 0)})
                  </span>
                  <button
                    type="button"
                    onClick={onClearCart}
                    className="inline-flex items-center gap-1.5 text-xs text-[#61605A] dark:text-[#A4A29A] hover:text-[#DC2626] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Bag</span>
                  </button>
                </div>

                <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623] border border-[#E4E2DA] dark:border-[#272623] rounded-xl bg-[#FAF9F5] dark:bg-[#1A1917]">
                  {items.map(({ menuItem, quantity }) => {
                    const matched = menuItem.allergens.filter((a) =>
                      userAllergies.has(a.toLowerCase())
                    );
                    return (
                      <div key={menuItem.id} className="p-4 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#ECEAE2] dark:bg-[#1E1D1B] border border-[#E4E2DA] dark:border-[#272623] shrink-0">
                            <ImageWithFallback
                              src={menuItem.imageUrl}
                              alt={menuItem.name}
                              title={menuItem.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#141412] dark:text-[#F3F2EC]">
                              {menuItem.name}
                            </p>
                            <p className="text-xs font-mono tabular-nums text-[#52524E] dark:text-[#A4A29A] mt-0.5">
                              ₹{menuItem.priceInr} each
                            </p>
                            {matched.length > 0 && (
                              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>Contains saved allergen: {matched.join(', ')}</span>
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(menuItem.id, -1)}
                            className="w-8 h-8 flex items-center justify-center rounded border border-[#DFDDD4] dark:border-[#2C2B27] bg-white dark:bg-[#151513] hover:bg-[#F6F5F0] dark:hover:bg-[#272623] text-[#141412] dark:text-[#F3F2EC] cursor-pointer"
                            aria-label={`Decrease ${menuItem.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center text-sm font-mono tabular-nums font-medium text-[#141412] dark:text-[#F3F2EC]">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(menuItem.id, 1)}
                            className="w-8 h-8 flex items-center justify-center rounded border border-[#DFDDD4] dark:border-[#2C2B27] bg-white dark:bg-[#151513] hover:bg-[#F6F5F0] dark:hover:bg-[#272623] text-[#141412] dark:text-[#F3F2EC] cursor-pointer"
                            aria-label={`Increase ${menuItem.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {conflicts.length > 0 ? (
                <div className="p-4 rounded-xl border border-[#FCA5A5] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2B1515] space-y-2">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#DC2626] dark:text-[#F87171] shrink-0 mt-0.5" />
                    <div className="text-xs text-[#7F1D1D] dark:text-[#FECACA] space-y-1">
                      <p className="font-semibold">Allergy Guardrail Notice</p>
                      <p>
                        {conflicts.map((c) => `${c.name} (${c.matched.join(', ')})`).join('; ')}.
                      </p>
                    </div>
                  </div>
                  {profile.strictGuardrail && (
                    <label className="flex items-center gap-2 text-xs text-[#7F1D1D] dark:text-[#FECACA] pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackWarning}
                        onChange={(e) => setAckWarning(e.target.checked)}
                        className="rounded border-[#FCA5A5] text-[#C84B16]"
                      />
                      <span>I acknowledge this allergen conflict and still want to order</span>
                    </label>
                  )}
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-[#BBF7D0] dark:border-[#14532D] bg-[#F0FDF4] dark:bg-[#112619] flex items-center gap-2.5 text-xs text-[#166534] dark:text-[#86EFAC]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Allergy Guardrail cleared against your profile (
                    {profile.allergies.length > 0
                      ? profile.allergies.join(', ')
                      : 'No restricted allergens'}
                    ).
                  </span>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#52524E] dark:text-[#A4A29A]">
                    Bengaluru Delivery Address
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewAddress(!showNewAddress)}
                    className="text-xs font-medium text-[#C84B16] dark:text-[#E96832] hover:underline cursor-pointer"
                  >
                    {showNewAddress ? 'Cancel New Address' : '+ Add Address'}
                  </button>
                </div>

                {showNewAddress ? (
                  <form
                    onSubmit={handleSaveAddress}
                    className="p-4 rounded-xl border border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] space-y-3"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="Label (e.g. Office)"
                        className="px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                      />
                      <input
                        type="text"
                        required
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value)}
                        placeholder="PIN (560038)"
                        pattern="560[0-9]{3}"
                        className="px-3 py-2 text-xs font-mono bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                      />
                    </div>
                    <input
                      type="text"
                      required
                      value={newStreet}
                      onChange={(e) => setNewStreet(e.target.value)}
                      placeholder="Flat, building, street"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={newLocality}
                        onChange={(e) => setNewLocality(e.target.value)}
                        className="px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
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
                        value={newLandmark}
                        onChange={(e) => setNewLandmark(e.target.value)}
                        placeholder="Landmark (optional)"
                        className="px-3 py-2 text-xs bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2 text-xs font-semibold text-white bg-[#141412] dark:bg-[#F3F2EC] dark:text-[#141412] rounded-md cursor-pointer"
                    >
                      Save Address
                    </button>
                  </form>
                ) : (
                  <div className="space-y-2">
                    {addresses.map((addr) => (
                      <label
                        key={addr.id}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                          selectedAddressId === addr.id
                            ? 'border-[#141412] dark:border-[#F3F2EC] bg-[#F6F5F0] dark:bg-[#1E1D1B]'
                            : 'border-[#E4E2DA] dark:border-[#272623] bg-white dark:bg-[#151513] hover:bg-[#FAF9F5] dark:hover:bg-[#1A1917]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="deliveryAddress"
                          checked={selectedAddressId === addr.id}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-1 text-[#C84B16]"
                        />
                        <div className="text-xs space-y-0.5">
                          <div className="flex items-center gap-2 font-semibold text-[#141412] dark:text-[#F3F2EC]">
                            <MapPin className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
                            <span>{addr.label}</span>
                            <span className="font-mono text-[#61605A] dark:text-[#A4A29A]">
                              PIN {addr.pinCode}
                            </span>
                          </div>
                          <p className="text-[#52524E] dark:text-[#B8B6AE]">
                            {addr.streetLine}, {addr.locality}
                            {addr.landmark ? ` · ${addr.landmark}` : ''}
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment Method, Promo Coupon & Eco Packaging */}
              <div className="grid grid-cols-1 gap-3 pt-1">
                <div>
                  <span className="block text-xs font-semibold text-[#52524E] dark:text-[#A4A29A] mb-1.5">
                    Payment Verification Mode
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['UPI', 'COD'] as PaymentMethod[]).map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`py-2 px-3 text-xs font-medium rounded-md border text-center cursor-pointer transition-colors ${
                          paymentMethod === method
                            ? 'border-[#141412] dark:border-[#F3F2EC] bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412]'
                            : 'border-[#DFDDD4] dark:border-[#2C2B27] bg-white dark:bg-[#1E1D1B] text-[#52524E] dark:text-[#B8B6AE]'
                        }`}
                      >
                        {method === 'UPI' ? 'UPI Instant Verify' : 'Cash on Delivery (COD)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    className="flex items-center justify-between text-xs font-semibold text-[#52524E] dark:text-[#A4A29A]"
                    htmlFor="cart-coupon-code"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
                      <span>Promo Code</span>
                    </span>
                    <span className="font-mono font-normal text-[11px] text-[#61605A] dark:text-[#A4A29A]">
                      SAVORA20 · FIRSTBITE · ZEROWASTE
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="cart-coupon-code"
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="Enter promo code"
                      className="flex-1 px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                    />
                    {couponInput && (
                      <button
                        type="button"
                        onClick={() => setCouponInput('')}
                        className="px-3 py-2 text-xs border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#52524E] dark:text-[#A4A29A] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {couponInput.trim() && (
                    <p
                      className={`text-xs ${
                        couponPreview.valid
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : 'text-[#DC2626] dark:text-[#F87171]'
                      }`}
                    >
                      {couponPreview.message}
                    </p>
                  )}
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ecoDelivery}
                    onChange={(e) => setEcoDelivery(e.target.checked)}
                    className="mt-0.5 rounded border-[#DFDDD4] text-[#15803D]"
                  />
                  <div className="text-xs">
                    <p className="font-medium text-[#141412] dark:text-[#F3F2EC] inline-flex items-center gap-1.5">
                      <Leaf className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                      <span>Eco-Courier &amp; Bagasse Packaging</span>
                    </p>
                    <p className="text-[#61605A] dark:text-[#A4A29A] mt-0.5">
                      Prefer EV scooter dispatch and zero-plastic sugarcane fiber containers.
                    </p>
                  </div>
                </label>
              </div>

              <div className="space-y-2">
                <label
                  className="block text-xs font-semibold text-[#52524E] dark:text-[#A4A29A]"
                  htmlFor="kitchen-allergy-note"
                >
                  Kitchen Prep &amp; Cross-Contact Notes
                </label>
                <textarea
                  id="kitchen-allergy-note"
                  rows={2}
                  value={allergyNotes}
                  onChange={(e) => setAllergyNotes(e.target.value)}
                  placeholder="Optional instructions (e.g. separate pan, omit garnish nuts)"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC] focus:outline-none focus:border-[#141412] dark:focus:border-[#F3F2EC]"
                />
              </div>
            </>
          )}

          {errorMsg && (
            <div className="p-3 rounded-md border border-[#FCA5A5] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2B1515] text-xs text-[#991B1B] dark:text-[#FECACA]">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="px-6 py-5 border-t border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] space-y-4">
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-[#52524E] dark:text-[#A4A29A]">
              <span>Dish Subtotal</span>
              <span className="font-mono tabular-nums">₹{subtotal}</span>
            </div>
            <div className="flex justify-between text-[#52524E] dark:text-[#A4A29A]">
              <span>
                Bengaluru Courier Fee {subtotal >= 600 && items.length > 0 ? '(Free above ₹600)' : ''}
              </span>
              <span className="font-mono tabular-nums">
                {deliveryFee === 0 ? 'Free' : `₹${deliveryFee}`}
              </span>
            </div>
            {discountInr > 0 && (
              <div className="flex justify-between text-[#15803D] dark:text-[#4ADE80]">
                <span>Promo ({couponPreview.normalized})</span>
                <span className="font-mono tabular-nums">-₹{discountInr}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold text-[#141412] dark:text-[#F3F2EC] pt-2 border-t border-[#E4E2DA] dark:border-[#272623]">
              <span>Total Payable ({paymentMethod})</span>
              <span className="font-mono tabular-nums">₹{total}</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={items.length === 0 || submitting}
              onClick={handleCheckout}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:bg-[#AA3E11] dark:hover:bg-[#D15824] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {submitting ? 'Confirming Kitchen Ticket...' : `Place Order · ₹${total}`}
            </button>
            {onGoToPayment && items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToPayment();
                }}
                className="w-full py-2 px-4 text-xs font-medium text-[#141412] dark:text-[#F3F2EC] bg-white dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md hover:border-[#C84B16] dark:hover:border-[#E96832] transition-colors cursor-pointer"
              >
                Open Full Payment View →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
