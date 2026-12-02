import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  ExternalLink,
  Leaf,
  LogIn,
  MapPin,
  ShieldCheck,
  Star,
  XCircle,
} from 'lucide-react';
import type { OrderRecord, OrderStatus } from '../types.ts';
import { ThemeToggle } from './ThemeToggle.tsx';

const STAGES: { key: OrderStatus; label: string }[] = [
  { key: 'placed', label: 'Order Placed' },
  { key: 'accepted', label: 'Kitchen Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

interface TrackOrderViewProps {
  orders: OrderRecord[];
  initialOrderId?: number | null;
  isAuthenticated?: boolean;
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
  onBackToKitchens?: () => void;
  onOpenLogin?: () => void;
  onSubmitFeedback: (orderId: number, rating: number, feedbackText: string) => Promise<void>;
  onCancelOrder: (orderId: number) => Promise<void>;
}

export function TrackOrderView({
  orders,
  initialOrderId,
  isAuthenticated = true,
  theme,
  onThemeChange,
  onBackToKitchens,
  onOpenLogin,
  onSubmitFeedback,
  onCancelOrder,
}: TrackOrderViewProps) {
  const [selectedOrderId, setSelectedOrderId] = useState<number>(
    initialOrderId ?? orders[0]?.id ?? 0
  );
  const [ratingDraft, setRatingDraft] = useState<number>(5);
  const [feedbackDraft, setFeedbackDraft] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (initialOrderId) {
      setSelectedOrderId(initialOrderId);
    }
  }, [initialOrderId]);

  const activeOrder = orders.find((o) => o.id === selectedOrderId) ?? orders[0] ?? null;

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await onSubmitFeedback(activeOrder.id, ratingDraft, feedbackDraft);
      setFeedbackDraft('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeOrder) return;
    setCancelling(true);
    setActionError(null);
    try {
      await onCancelOrder(activeOrder.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#272623] pb-5">
        <div>
          {onBackToKitchens && (
            <button
              type="button"
              onClick={onBackToKitchens}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C84B16] dark:text-[#E96832] hover:underline mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Menu</span>
            </button>
          )}
          <h1 className="font-display text-3xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
            Orders &amp; Delivery Status
          </h1>
          <p className="text-sm text-[#52524E] dark:text-[#A4A29A] mt-1">
            Follow live kitchen stages, view your 4-digit handover PIN, manage pre-dispatch
            cancellation, and rate your Bengaluru delivery.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <a
            href="/?page=backend-history"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#52524E] dark:text-[#B8B6AE] bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-md hover:border-[#C84B16] dark:hover:border-[#E96832] whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
            <span>History Page</span>
          </a>
          <ThemeToggle theme={theme} onChange={onThemeChange} />
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl space-y-4">
          <p className="text-sm font-medium text-[#141412] dark:text-[#F3F2EC]">
            No placed orders to display yet.
          </p>
          <p className="text-xs text-[#61605A] dark:text-[#A4A29A] max-w-md mx-auto">
            Place an order from Menu &amp; Payment or sign in via Login to view your Bengaluru order
            history and delivery stages.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {onBackToKitchens && (
              <button
                type="button"
                onClick={onBackToKitchens}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md cursor-pointer"
              >
                Browse Menu
              </button>
            )}
            {!isAuthenticated && onOpenLogin && (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#141412] dark:text-[#F3F2EC] bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
                <span>Open Login</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl divide-y divide-[#E4E2DA] dark:divide-[#272623] overflow-hidden">
            <div className="px-5 py-3.5 text-xs font-semibold text-[#52524E] dark:text-[#A4A29A]">
              Placed Orders ({orders.length})
            </div>
            {orders.map((ord) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => {
                  setSelectedOrderId(ord.id);
                  setActionError(null);
                }}
                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                  activeOrder?.id === ord.id
                    ? 'bg-[#F6F5F0] dark:bg-[#1E1D1B]'
                    : 'hover:bg-[#FAF9F5] dark:hover:bg-[#1A1917]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                    {ord.orderCode}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                    ₹{ord.totalInr}
                  </span>
                </div>
                <p className="text-sm font-medium text-[#141412] dark:text-[#F3F2EC] mt-1">
                  {ord.kitchenName}
                </p>
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A] mt-0.5 capitalize">
                  {ord.status.replace(/_/g, ' ')} · {ord.paymentMethod} · {ord.locality}
                </p>
              </button>
            ))}
          </div>

          {activeOrder && (
            <div className="lg:col-span-8 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
              <div className="p-6 lg:p-8 border-b border-[#E4E2DA] dark:border-[#272623] bg-[#FAF9F5] dark:bg-[#1A1917] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#61605A] dark:text-[#A4A29A]">
                    <span className="font-mono font-semibold text-[#141412] dark:text-[#F3F2EC]">
                      {activeOrder.orderCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeOrder.kitchenName}</span>
                    <span aria-hidden="true">·</span>
                    <span>Payment: {activeOrder.paymentMethod}</span>
                    {activeOrder.ecoDelivery && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#4ADE80]">
                          <Leaf className="w-3 h-3" />
                          <span>Eco-Courier</span>
                        </span>
                      </>
                    )}
                    {activeOrder.groupOrderCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Group {activeOrder.groupOrderCode}</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
                    {activeOrder.status === 'delivered'
                      ? 'Delivered to Bengaluru Address'
                      : activeOrder.status === 'cancelled'
                      ? 'Order Cancelled'
                      : `Estimated Arrival in ${activeOrder.estimatedMinutes} min`}
                  </h2>
                </div>

                <div className="px-4 py-2.5 rounded-lg bg-[#141412] dark:bg-[#272623] text-white shrink-0">
                  <p className="text-[11px] text-neutral-300">Handover Verification PIN</p>
                  <p className="font-mono tabular-nums text-xl font-semibold tracking-widest">
                    {activeOrder.deliveryPin}
                  </p>
                </div>
              </div>

              {activeOrder.status !== 'cancelled' && (
                <div className="p-6 lg:p-8 border-b border-[#E4E2DA] dark:border-[#272623] space-y-5">
                  <div className="grid grid-cols-5 gap-2">
                    {STAGES.map((stage, idx) => {
                      const activeIdx = STAGES.findIndex((s) => s.key === activeOrder.status);
                      const completed = idx <= activeIdx;
                      const isCurrent = idx === activeIdx;
                      return (
                        <div key={stage.key} className="space-y-2">
                          <div
                            className={`h-1.5 rounded-full ${
                              completed
                                ? 'bg-[#C84B16] dark:bg-[#E96832]'
                                : 'bg-[#E4E2DA] dark:bg-[#272623]'
                            }`}
                          />
                          <div className="flex items-center gap-1.5">
                            {completed ? (
                              <Check className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832] shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 text-[#A1A19A] dark:text-[#6B6961] shrink-0" />
                            )}
                            <span
                              className={`text-xs ${
                                isCurrent
                                  ? 'font-semibold text-[#141412] dark:text-[#F3F2EC]'
                                  : completed
                                  ? 'font-medium text-[#52524E] dark:text-[#B8B6AE]'
                                  : 'text-[#8C8C84] dark:text-[#6B6961]'
                              }`}
                            >
                              {stage.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E2DA] dark:border-[#272623]">
                    {activeOrder.status === 'placed' || activeOrder.status === 'accepted' ? (
                      <>
                        <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                          Pre-dispatch cancellation is open before chef preparation begins.
                        </p>
                        {isAuthenticated ? (
                          <button
                            type="button"
                            disabled={cancelling}
                            onClick={handleCancel}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#DC2626] dark:text-[#F87171] border border-[#FCA5A5] dark:border-[#7F1D1D] rounded-md hover:bg-[#FEF2F2] dark:hover:bg-[#2B1515] transition-colors cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{cancelling ? 'Cancelling...' : 'Cancel Order'}</span>
                          </button>
                        ) : (
                          onOpenLogin && (
                            <button
                              type="button"
                              onClick={onOpenLogin}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#141412] dark:text-[#F3F2EC] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md hover:border-[#C84B16] dark:hover:border-[#E96832] transition-colors cursor-pointer"
                            >
                              <LogIn className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
                              <span>Sign in to Cancel</span>
                            </button>
                          )
                        )}
                      </>
                    ) : activeOrder.status !== 'delivered' ? (
                      <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">
                        Cancellation policy: order is already in preparation or transit and cannot be
                        cancelled.
                      </p>
                    ) : null}
                  </div>
                </div>
              )}

              <div className="p-6 lg:p-8 grid grid-cols-1 md:grid-cols-2 gap-6 border-b border-[#E4E2DA] dark:border-[#272623]">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#52524E] dark:text-[#A4A29A] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
                    <span>Delivery Destination</span>
                  </p>
                  <p className="text-sm font-medium text-[#141412] dark:text-[#F3F2EC]">
                    {activeOrder.customerName}
                  </p>
                  <p className="text-xs text-[#52524E] dark:text-[#B8B6AE]">
                    {activeOrder.deliveryAddress} · PIN{' '}
                    <span className="font-mono">{activeOrder.pinCode}</span>
                  </p>
                  <p className="text-xs font-mono text-[#61605A] dark:text-[#A4A29A]">
                    {activeOrder.customerPhone}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#52524E] dark:text-[#A4A29A] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                    <span>Allergy &amp; Kitchen Ticket Notes</span>
                  </p>
                  <p className="text-xs text-[#141412] dark:text-[#F3F2EC] leading-relaxed">
                    {activeOrder.allergyNotes || 'Standard allergen labeling verified at dispatch.'}
                  </p>
                </div>
              </div>

              <div className="p-6 lg:p-8 space-y-3 border-b border-[#E4E2DA] dark:border-[#272623]">
                <p className="text-xs font-semibold text-[#52524E] dark:text-[#A4A29A]">
                  Itemized Receipt
                </p>
                <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623]">
                  {activeOrder.items.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-mono text-xs text-[#61605A] dark:text-[#A4A29A] mr-2">
                          {item.quantity}x
                        </span>
                        <span className="font-medium text-[#141412] dark:text-[#F3F2EC]">
                          {item.itemName}
                        </span>
                        {item.participantName && (
                          <span className="text-xs text-[#61605A] dark:text-[#A4A29A] ml-2">
                            ({item.participantName})
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums font-medium text-[#141412] dark:text-[#F3F2EC]">
                        ₹{item.unitPriceInr * item.quantity}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-3 border-t border-[#E4E2DA] dark:border-[#272623] space-y-1 text-xs text-[#52524E] dark:text-[#A4A29A]">
                  <div className="flex justify-between">
                    <span>Subtotal &amp; Delivery (₹{activeOrder.deliveryFeeInr})</span>
                    <span className="font-mono tabular-nums">
                      ₹{activeOrder.subtotalInr + activeOrder.deliveryFeeInr}
                    </span>
                  </div>
                  {activeOrder.discountInr > 0 && (
                    <div className="flex justify-between text-[#15803D] dark:text-[#4ADE80]">
                      <span>Coupon Discount ({activeOrder.couponCode})</span>
                      <span className="font-mono tabular-nums">-₹{activeOrder.discountInr}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-sm font-semibold text-[#141412] dark:text-[#F3F2EC] pt-1">
                    <span>Total Paid ({activeOrder.paymentMethod})</span>
                    <span className="font-mono tabular-nums">₹{activeOrder.totalInr}</span>
                  </div>
                </div>
              </div>

              <div className="p-6 lg:p-8 bg-[#FAF9F5] dark:bg-[#1A1917]">
                {actionError && (
                  <p className="text-xs text-[#DC2626] dark:text-[#F87171] mb-3">{actionError}</p>
                )}
                {activeOrder.rating !== null ? (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#52524E] dark:text-[#A4A29A]">
                      Verified Delivery Rating
                    </p>
                    <div className="flex items-center gap-1 text-[#C84B16] dark:text-[#E96832]">
                      {Array.from({ length: activeOrder.rating }).map((_, idx) => (
                        <Star
                          key={idx}
                          className="w-4 h-4 fill-[#C84B16] dark:fill-[#E96832]"
                        />
                      ))}
                      <span className="ml-2 text-xs font-mono text-[#141412] dark:text-[#F3F2EC]">
                        {activeOrder.rating}/5
                      </span>
                    </div>
                    {activeOrder.feedbackText && (
                      <p className="text-xs text-[#52524E] dark:text-[#B8B6AE] pt-1">
                        "{activeOrder.feedbackText}"
                      </p>
                    )}
                  </div>
                ) : !isAuthenticated ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-[#52524E] dark:text-[#B8B6AE]">
                      Sign in with your Customer account to submit a verified delivery rating.
                    </p>
                    {onOpenLogin && (
                      <button
                        type="button"
                        onClick={onOpenLogin}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 cursor-pointer"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Open Login &amp; Registration</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleFeedback} className="space-y-3">
                    <p className="text-xs font-semibold text-[#141412] dark:text-[#F3F2EC]">
                      Rate Delivery &amp; Allergen Accuracy
                    </p>
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setRatingDraft(num)}
                          className={`px-3 py-1.5 text-xs font-mono rounded-md border cursor-pointer ${
                            ratingDraft === num
                              ? 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] border-[#141412] dark:border-[#F3F2EC]'
                              : 'bg-white dark:bg-[#1E1D1B] text-[#52524E] dark:text-[#B8B6AE] border-[#DFDDD4] dark:border-[#2C2B27]'
                          }`}
                        >
                          {num} ★
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={feedbackDraft}
                        onChange={(e) => setFeedbackDraft(e.target.value)}
                        placeholder="Share packaging temperature, taste, or allergen care feedback..."
                        className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {submitting ? 'Submitting...' : 'Submit Rating'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
