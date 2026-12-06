import {
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  QrCode,
  ShieldCheck,
  Smartphone,
  Tag,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../api';
import type {
  Address,
  CartItem,
  Coupon,
  CustomerUser,
  Order,
  PaymentIntent,
  SiteSettings,
} from '../types';
import { FashionImage } from './BrandMark';
import { UpiPaymentModal } from './UpiPaymentModal';

interface CartCheckoutDrawerProps {
  open: boolean;
  items: CartItem[];
  buyNowItem: CartItem | null;
  customer: CustomerUser | null;
  customerToken: string | null;
  settings?: SiteSettings | null;
  onClose: () => void;
  onUpdateQty: (item: CartItem, nextQty: number) => void;
  onRemoveItem: (item: CartItem) => void;
  onRequireLogin: () => void;
  onOrderPlaced: (order: Order) => void;
  onPaymentVerified: () => void;
  onNotify: (msg: string) => void;
}

const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'UPI ID'] as const;

export function CartCheckoutDrawer({
  open,
  items,
  buyNowItem,
  customer,
  customerToken,
  settings,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onRequireLogin,
  onOrderPlaced,
  onPaymentVerified,
  onNotify,
}: CartCheckoutDrawerProps) {
  const [step, setStep] = useState<'bag' | 'checkout' | 'confirmed'>('bag');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | 'new'>('new');
  const [newAddress, setNewAddress] = useState({
    label: 'Home',
    full_name: '',
    mobile: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postal_code: '',
  });
  const [saveNewAddress, setSaveNewAddress] = useState(true);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    title: string;
    discount_amount: number;
  } | null>(null);
  const [availableCoupons, setAvailableCoupons] = useState<Coupon[]>([]);
  const [useWallet, setUseWallet] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'ONLINE' | 'WALLET'>('COD');
  const [upiApp, setUpiApp] = useState<string>('Google Pay');
  const [upiVpa, setUpiVpa] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [pendingUpiIntent, setPendingUpiIntent] = useState<PaymentIntent | null>(null);
  const [upiModalOpen, setUpiModalOpen] = useState(false);

  const freeThreshold = settings?.free_shipping_threshold ?? 999;
  const stdShippingFee = settings?.standard_shipping_fee ?? 79;

  const activeLines = buyNowItem ? [buyNowItem] : items;
  const subtotal = activeLines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const membershipEligible = Boolean(
    customer && customer.membership_active && customer.membership_is_valid_now !== false
  );
  const memberPct = membershipEligible && customer ? customer.membership_discount_pct : 0;
  const membershipDiscount = Number(((subtotal * memberPct) / 100).toFixed(2));
  const couponDiscount = appliedCoupon ? appliedCoupon.discount_amount : 0;
  const afterDiscounts = Math.max(0, subtotal - membershipDiscount - couponDiscount);
  const freeShippingTier =
    membershipEligible &&
    (customer?.membership_tier === 'Gold' || customer?.membership_tier === 'Obsidian');
  const shippingFee =
    activeLines.length === 0 ? 0 : afterDiscounts >= freeThreshold || freeShippingTier ? 0 : stdShippingFee;
  const orderTotal = Number((afterDiscounts + shippingFee).toFixed(2));
  const walletAvailable = customer?.wallet_balance || 0;
  const walletUsed = useWallet ? Number(Math.min(walletAvailable, orderTotal).toFixed(2)) : 0;
  const finalPayable = Number((orderTotal - walletUsed).toFixed(2));

  useEffect(() => {
    if (!open) return;
    if (buyNowItem) {
      setStep('checkout');
    } else if (step === 'confirmed' && !confirmedOrder) {
      setStep('bag');
    }
  }, [open, buyNowItem]);

  useEffect(() => {
    if (!open || !customerToken) return;
    apiFetch<{ addresses: Address[] }>('/api/addresses', { token: customerToken })
      .then((res) => {
        setAddresses(res.addresses);
        if (res.addresses.length > 0) {
          setSelectedAddressId(res.addresses[0].id);
        } else {
          setSelectedAddressId('new');
          setNewAddress((prev) => ({
            ...prev,
            full_name: customer?.name || '',
            mobile: customer?.mobile || '',
          }));
        }
      })
      .catch(() => {});

    apiFetch<{ coupons: Coupon[] }>('/api/customer/coupons', { token: customerToken })
      .then((res) => setAvailableCoupons(res.coupons.filter((c) => !c.redeemed_by_me)))
      .catch(() => {});
  }, [open, customerToken, customer?.name, customer?.mobile]);

  if (!open) return null;

  const handleApplyCoupon = async (codeOverride?: string) => {
    if (!customerToken) {
      onRequireLogin();
      return;
    }
    const code = (codeOverride ?? couponInput).trim().toUpperCase();
    if (!code) return;
    try {
      const res = await apiFetch<{
        coupon: { code: string; title: string; discount_amount: number };
      }>('/api/coupons/validate', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({ code, subtotal: subtotal - membershipDiscount }),
      });
      setAppliedCoupon(res.coupon);
      setCouponInput(res.coupon.code);
      onNotify(`Coupon ${res.coupon.code} applied (-${formatMoney(res.coupon.discount_amount)}).`);
    } catch (err) {
      setAppliedCoupon(null);
      onNotify(err instanceof Error ? err.message : 'Unable to apply coupon.');
    }
  };

  const handleProceedToCheckout = () => {
    if (!customerToken) {
      onRequireLogin();
      return;
    }
    setStep('checkout');
  };

  const handlePlaceOrder = async () => {
    if (!customerToken) {
      onRequireLogin();
      return;
    }

    let shippingAddress: Omit<Address, 'id' | 'is_default'>;
    if (selectedAddressId !== 'new') {
      const found = addresses.find((a) => a.id === selectedAddressId);
      if (!found) {
        onNotify('Please select a delivery address.');
        return;
      }
      shippingAddress = found;
    } else {
      if (
        !newAddress.full_name.trim() ||
        !newAddress.mobile.trim() ||
        !newAddress.line1.trim() ||
        !newAddress.city.trim() ||
        !newAddress.state.trim() ||
        !newAddress.postal_code.trim()
      ) {
        onNotify('Please complete all required delivery address fields.');
        return;
      }
      shippingAddress = newAddress;
      if (saveNewAddress) {
        await apiFetch('/api/addresses', {
          method: 'POST',
          token: customerToken,
          body: JSON.stringify({ ...newAddress, is_default: addresses.length === 0 }),
        }).catch(() => {});
      }
    }

    const effectiveMethod = finalPayable === 0 && useWallet ? 'WALLET' : paymentMethod;
    if (finalPayable > 0 && effectiveMethod === 'ONLINE' && upiApp === 'UPI ID' && !upiVpa.trim().includes('@')) {
      onNotify('Please enter a valid UPI ID (e.g. name@okaxis) or pick Google Pay, PhonePe, or Paytm.');
      return;
    }

    setPlacingOrder(true);
    try {
      const res = await apiFetch<{ order: Order; payment_intent?: PaymentIntent | null }>('/api/orders', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({
          payment_method: effectiveMethod,
          use_wallet: useWallet,
          upi_app: upiApp,
          upi_vpa: upiApp === 'UPI ID' ? upiVpa.trim() : '',
          coupon_code: appliedCoupon?.code || '',
          shipping_address: shippingAddress,
          buy_now_item: buyNowItem
            ? {
                product_id: buyNowItem.product_id,
                size: buyNowItem.size,
                color: buyNowItem.color,
                quantity: buyNowItem.quantity,
              }
            : null,
        }),
      });

      setConfirmedOrder(res.order);
      setPendingUpiIntent(res.payment_intent || null);
      if (res.payment_intent) {
        setUpiModalOpen(true);
      }
      setAppliedCoupon(null);
      setCouponInput('');
      setUseWallet(false);
      setStep('confirmed');
      onOrderPlaced(res.order);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setPlacingOrder(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex justify-end" role="dialog" aria-modal="true">
      <div className="bg-[#F1F3F6] w-full max-w-lg h-full flex flex-col border-l border-[#E4E7ED] shadow-2xl">
        <div className="px-5 py-4 bg-[#2874F0] text-white flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#DBEAFE]">NIMO FASHION</p>
            <h2 className="font-display text-xl font-bold">
              {step === 'bag' ? `Shopping Cart (${activeLines.length})` : step === 'checkout' ? 'Checkout & Payment' : 'Order Status'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setStep('bag');
              setConfirmedOrder(null);
              setPendingUpiIntent(null);
              onClose();
            }}
            aria-label="Close cart"
            className="w-9 h-9 flex items-center justify-center rounded-sm bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {step === 'confirmed' && confirmedOrder ? (
            <div className="bg-white border border-[#E4E7ED] rounded-md p-6 space-y-4">
              {confirmedOrder.payment_status === 'Pending' && confirmedOrder.payment_method === 'ONLINE' ? (
                <div className="flex items-center gap-3 text-[#D97706]">
                  <Clock className="w-8 h-8 shrink-0" />
                  <div>
                    <p className="text-xs uppercase tracking-wider font-bold">Payment Verification Pending</p>
                    <p className="font-mono-num text-lg font-bold text-[#212121]">{confirmedOrder.order_number}</p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 text-[#16A34A]">
                  <CheckCircle2 className="w-8 h-8 shrink-0" />
                  <div>
                    <p className="text-xs uppercase tracking-wider font-bold">Order Confirmed</p>
                    <p className="font-mono-num text-lg font-bold text-[#212121]">{confirmedOrder.order_number}</p>
                  </div>
                </div>
              )}

              <p className="text-xs sm:text-sm text-[#4B5563]">
                Estimated Delivery: <strong>{confirmedOrder.estimated_delivery_date}</strong> · Payment:{' '}
                <strong>{confirmedOrder.payment_method}</strong> ({confirmedOrder.payment_status})
              </p>

              {pendingUpiIntent && confirmedOrder.payment_status !== 'Paid' && (
                <div className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-sm text-xs space-y-2.5">
                  <div className="flex items-center gap-3">
                    <img
                      src={
                        pendingUpiIntent.merchant_qr_url ||
                        '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg'
                      }
                      alt="Order UPI QR"
                      className="w-16 h-16 rounded-sm border border-[#E4E7ED] bg-white object-contain shrink-0"
                    />
                    <p className="text-[#92400E] font-semibold">
                      Scan the Order QR or pay via {pendingUpiIntent.upi_app} (TXN {pendingUpiIntent.txn_id}).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUpiModalOpen(true)}
                    className="w-full py-2.5 bg-[#111111] text-[#FACC15] font-bold rounded-sm cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    <QrCode className="w-4 h-4" />
                    Open Order Payment QR Scanner & Verify
                  </button>
                </div>
              )}

              <div className="border-t border-[#F0F2F5] pt-3 space-y-2 text-xs sm:text-sm">
                {confirmedOrder.items.map((it) => (
                  <div key={it.id} className="flex justify-between gap-2">
                    <span className="text-[#4B5563]">
                      {it.product_name} ({it.size}, {it.color}) × {it.quantity}
                    </span>
                    <span className="font-mono-num font-medium text-[#212121]">
                      {formatMoney(it.unit_price * it.quantity)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between font-bold pt-2 border-t border-[#F0F2F5]">
                  <span>Order Total</span>
                  <span className="font-mono-num text-[#2874F0]">{formatMoney(confirmedOrder.total_amount)}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStep('bag');
                  setConfirmedOrder(null);
                  setPendingUpiIntent(null);
                  onClose();
                }}
                className="w-full py-3 bg-[#2874F0] text-white text-sm font-semibold rounded-sm cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          ) : activeLines.length === 0 ? (
            <div className="bg-white border border-[#E4E7ED] rounded-md py-16 px-6 text-center space-y-2">
              <p className="text-base font-semibold text-[#212121]">Your NIMO Shopping Cart is empty.</p>
              <p className="text-xs text-[#6B7280]">Browse shirts, jeans, sneakers, and accessories to add items.</p>
            </div>
          ) : step === 'bag' ? (
            <div className="space-y-3">
              {activeLines.map((item) => (
                <div
                  key={`${item.product_id}-${item.size}-${item.color}`}
                  className="flex gap-3.5 bg-white border border-[#E4E7ED] rounded-md p-3.5"
                >
                  <div className="w-20 h-20 bg-[#F1F3F6] rounded-sm shrink-0 overflow-hidden">
                    <FashionImage src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div className="flex justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-[#212121] line-clamp-1">{item.name}</h4>
                        <p className="text-xs text-[#6B7280]">
                          Size {item.size} · {item.color}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item)}
                        aria-label={`Remove ${item.name}`}
                        className="text-[#6B7280] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <div className="inline-flex items-center border border-[#D1D5DB] rounded-sm">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item, item.quantity - 1)}
                          className="w-7 h-7 text-xs font-bold hover:bg-[#F1F3F6] cursor-pointer"
                        >
                          −
                        </button>
                        <span className="w-8 text-center font-mono-num text-xs font-semibold">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item, item.quantity + 1)}
                          className="w-7 h-7 text-xs font-bold hover:bg-[#F1F3F6] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      <span className="font-mono-num text-sm font-bold text-[#212121]">
                        {formatMoney(item.price * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Delivery Address */}
              <div className="bg-white border border-[#E4E7ED] rounded-md p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2874F0]">
                  <MapPin className="w-4 h-4" />
                  Delivery Address
                </div>

                {addresses.length > 0 && (
                  <div className="space-y-2">
                    {addresses.map((addr) => (
                      <label
                        key={addr.id}
                        className={`flex items-start gap-2.5 p-3 border rounded-sm text-xs cursor-pointer ${
                          selectedAddressId === addr.id
                            ? 'border-[#2874F0] bg-[#EFF5FF]'
                            : 'border-[#E4E7ED]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="delivery_addr"
                          checked={selectedAddressId === addr.id}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-0.5 accent-[#2874F0]"
                        />
                        <div>
                          <p className="font-semibold text-[#212121]">
                            {addr.label} · {addr.full_name} ({addr.mobile})
                          </p>
                          <p className="text-[#4B5563]">
                            {addr.line1}
                            {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} {addr.postal_code}
                          </p>
                        </div>
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedAddressId('new')}
                      className="text-xs font-semibold text-[#2874F0] hover:underline cursor-pointer"
                    >
                      + Add a New Address
                    </button>
                  </div>
                )}

                {selectedAddressId === 'new' && (
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <input
                      placeholder="Full Name *"
                      value={newAddress.full_name}
                      onChange={(e) => setNewAddress({ ...newAddress, full_name: e.target.value })}
                      className="col-span-2 px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                    <input
                      placeholder="Mobile Number *"
                      value={newAddress.mobile}
                      onChange={(e) => setNewAddress({ ...newAddress, mobile: e.target.value })}
                      className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                    <input
                      placeholder="Label (Home / Work)"
                      value={newAddress.label}
                      onChange={(e) => setNewAddress({ ...newAddress, label: e.target.value })}
                      className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                    <input
                      placeholder="Street Address *"
                      value={newAddress.line1}
                      onChange={(e) => setNewAddress({ ...newAddress, line1: e.target.value })}
                      className="col-span-2 px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                    <input
                      placeholder="City *"
                      value={newAddress.city}
                      onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                      className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                    <input
                      placeholder="State *"
                      value={newAddress.state}
                      onChange={(e) => setNewAddress({ ...newAddress, state: e.target.value })}
                      className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                    <input
                      placeholder="PIN / Postal Code *"
                      value={newAddress.postal_code}
                      onChange={(e) => setNewAddress({ ...newAddress, postal_code: e.target.value })}
                      className="col-span-2 px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                    <label className="col-span-2 flex items-center gap-2 text-[#4B5563]">
                      <input
                        type="checkbox"
                        checked={saveNewAddress}
                        onChange={(e) => setSaveNewAddress(e.target.checked)}
                        className="accent-[#2874F0]"
                      />
                      Save this address to my profile
                    </label>
                  </div>
                )}
              </div>

              {/* Coupon Section */}
              <div className="bg-white border border-[#E4E7ED] rounded-md p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2874F0]">
                  <Tag className="w-4 h-4" />
                  Apply Coupon
                </div>
                <div className="flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter coupon code"
                    className="flex-1 px-3 py-2 text-xs font-mono-num border border-[#D1D5DB] rounded-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyCoupon()}
                    className="px-4 py-2 bg-[#2874F0] text-white text-xs font-semibold rounded-sm cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                {availableCoupons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {availableCoupons.slice(0, 4).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleApplyCoupon(c.code)}
                        className="px-2.5 py-1 text-[11px] font-mono-num border border-[#DBEAFE] bg-[#EFF5FF] text-[#2874F0] rounded-sm cursor-pointer"
                      >
                        {c.code} ({c.discount_type === 'percent' ? `${c.discount_value}%` : formatMoney(c.discount_value)})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Wallet & Payment Options */}
              <div className="bg-white border border-[#E4E7ED] rounded-md p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2874F0]">
                  <CreditCard className="w-4 h-4" />
                  Wallet & Payment Options
                </div>

                {walletAvailable > 0 && (
                  <label className="flex items-center justify-between p-3 bg-[#EFF5FF] border border-[#BFDBFE] rounded-sm text-xs cursor-pointer">
                    <span className="inline-flex items-center gap-2 font-semibold text-[#1E3A8A]">
                      <input
                        type="checkbox"
                        checked={useWallet}
                        onChange={(e) => setUseWallet(e.target.checked)}
                        className="accent-[#2874F0]"
                      />
                      <Wallet className="w-4 h-4 text-[#2874F0]" />
                      Pay with NIMO Wallet Balance
                    </span>
                    <span className="font-mono-num font-bold text-[#2874F0]">
                      {formatMoney(walletAvailable)}
                    </span>
                  </label>
                )}

                {finalPayable > 0 && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('COD')}
                        className={`p-3 border rounded-sm text-left space-y-1 cursor-pointer ${
                          paymentMethod === 'COD' ? 'border-[#2874F0] bg-[#EFF5FF]' : 'border-[#E4E7ED]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-[#212121]">
                          <Truck className="w-3.5 h-3.5 text-[#2874F0]" />
                          Cash on Delivery
                        </div>
                        <p className="text-[#6B7280]">Pay cash or UPI on doorstep</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('ONLINE')}
                        className={`p-3 border rounded-sm text-left space-y-1 cursor-pointer ${
                          paymentMethod === 'ONLINE' ? 'border-[#2874F0] bg-[#EFF5FF]' : 'border-[#E4E7ED]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-[#212121]">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#2874F0]" />
                          Online UPI Payment
                        </div>
                        <p className="text-[#6B7280]">GPay, PhonePe, Paytm, UPI ID</p>
                      </button>
                    </div>

                    {paymentMethod === 'ONLINE' && (
                      <div className="pt-1 space-y-3 text-xs bg-[#F8FAFC] p-3 border border-[#E4E7ED] rounded-sm">
                        <p className="font-semibold text-[#212121] inline-flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-[#2874F0]" />
                          Select UPI App or Scan Order QR
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {UPI_APPS.map((app) => (
                            <button
                              key={app}
                              type="button"
                              onClick={() => setUpiApp(app)}
                              className={`py-2 px-1.5 rounded-sm border font-semibold cursor-pointer ${
                                upiApp === app
                                  ? 'bg-[#111111] text-[#FACC15] border-[#111111]'
                                  : 'bg-white border-[#D1D5DB] text-[#4B5563]'
                              }`}
                            >
                              {app}
                            </button>
                          ))}
                        </div>
                        {upiApp === 'UPI ID' && (
                          <input
                            value={upiVpa}
                            onChange={(e) => setUpiVpa(e.target.value)}
                            placeholder="Enter your UPI ID (e.g. name@okaxis)"
                            className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                          />
                        )}
                        <div className="flex items-center gap-3 p-2.5 bg-white border border-[#E4E7ED] rounded-sm">
                          <img
                            src={
                              settings?.upi_qr_image_url ||
                              '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg'
                            }
                            alt="NIMO UPI QR Preview"
                            className="w-16 h-16 object-contain border border-[#E4E7ED] rounded-xs shrink-0"
                          />
                          <div className="space-y-0.5">
                            <p className="font-bold text-[#111111] flex items-center gap-1">
                              <QrCode className="w-3.5 h-3.5 text-[#2874F0]" /> Order QR Scanner Ready
                            </p>
                            <p className="text-[11px] text-[#6B7280]">
                              Clicking Pay opens the full-size PhonePe / UPI Order Scanner for {formatMoney(finalPayable)} & UTR verification.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {step !== 'confirmed' && activeLines.length > 0 && (
          <div className="border-t border-[#E4E7ED] bg-white p-4 space-y-3">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-[#4B5563]">
                <span>Price ({activeLines.reduce((s, l) => s + l.quantity, 0)} items)</span>
                <span className="font-mono-num">{formatMoney(subtotal)}</span>
              </div>
              {membershipDiscount > 0 ? (
                <div className="flex justify-between text-[#16A34A] font-medium">
                  <span>{customer?.membership_tier} Card Verified ({memberPct}% auto off)</span>
                  <span className="font-mono-num">−{formatMoney(membershipDiscount)}</span>
                </div>
              ) : customer && customer.membership_status_note ? (
                <div className="flex justify-between text-[#DC2626] text-[11px]">
                  <span>Membership Inactive: {customer.membership_status_note}</span>
                  <span>₹0</span>
                </div>
              ) : null}
              {couponDiscount > 0 && (
                <div className="flex justify-between text-[#16A34A] font-medium">
                  <span>Coupon ({appliedCoupon?.code})</span>
                  <span className="font-mono-num">−{formatMoney(couponDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#4B5563]">
                <span>Delivery Charges</span>
                <span className="font-mono-num text-[#16A34A]">
                  {shippingFee === 0 ? 'FREE' : formatMoney(shippingFee)}
                </span>
              </div>
              {walletUsed > 0 && (
                <div className="flex justify-between text-[#2874F0] font-medium">
                  <span>NIMO Wallet Applied</span>
                  <span className="font-mono-num">−{formatMoney(walletUsed)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-[#212121] pt-2 border-t border-[#F0F2F5]">
                <span>Total Payable</span>
                <span className="font-mono-num text-[#2874F0]">{formatMoney(finalPayable)}</span>
              </div>
            </div>

            {step === 'bag' ? (
              <button
                type="button"
                onClick={handleProceedToCheckout}
                className="w-full py-3 bg-[#FB641B] text-white text-sm font-bold rounded-sm hover:bg-[#EA580C] cursor-pointer"
              >
                {customerToken ? 'PLACE ORDER' : 'LOGIN TO CHECKOUT'}
              </button>
            ) : (
              <div className="flex gap-2">
                {!buyNowItem && (
                  <button
                    type="button"
                    onClick={() => setStep('bag')}
                    className="px-4 py-3 border border-[#D1D5DB] text-xs font-semibold rounded-sm cursor-pointer"
                  >
                    Back
                  </button>
                )}
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={handlePlaceOrder}
                  className="flex-1 py-3 bg-[#FB641B] text-white text-sm font-bold rounded-sm hover:bg-[#EA580C] disabled:opacity-50 cursor-pointer"
                >
                  {placingOrder
                    ? 'PROCESSING...'
                    : finalPayable > 0 && paymentMethod === 'ONLINE'
                    ? `PAY VIA ${upiApp.toUpperCase()} · ${formatMoney(finalPayable)}`
                    : `CONFIRM ORDER · ${formatMoney(finalPayable)}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {upiModalOpen && pendingUpiIntent && confirmedOrder && customerToken && (
        <UpiPaymentModal
          open={upiModalOpen}
          title={`Order ${confirmedOrder.order_number}`}
          referenceCode={confirmedOrder.order_number}
          customerToken={customerToken}
          paymentIntent={pendingUpiIntent}
          customerName={customer?.name}
          customerEmail={customer?.email || undefined}
          customerMobile={customer?.mobile || undefined}
          onClose={() => setUpiModalOpen(false)}
          onPaymentVerified={() => {
            setConfirmedOrder((prev) => (prev ? { ...prev, payment_status: 'Paid', status: 'Confirmed' } : prev));
            onPaymentVerified();
            onNotify(`UPI payment verified for Order ${confirmedOrder.order_number}!`);
          }}
          onRetryPayment={async (nextApp, nextVpa) => {
            const retryRes = await apiFetch<{ payment_intent: PaymentIntent }>(
              `/api/orders/${confirmedOrder.id}/retry-payment`,
              {
                method: 'POST',
                token: customerToken,
                body: JSON.stringify({ upi_app: nextApp, upi_vpa: nextVpa }),
              }
            );
            setPendingUpiIntent(retryRes.payment_intent);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
