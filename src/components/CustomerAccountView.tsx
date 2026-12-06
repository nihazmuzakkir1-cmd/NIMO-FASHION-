import {
  ArrowLeft,
  Award,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Headset,
  Heart,
  KeyRound,
  LogOut,
  MapPin,
  Package,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Tag,
  ThumbsUp,
  Trash2,
  Truck,
  User as UserIcon,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, formatMoney, formatShortDate } from '../api';
import type {
  Address,
  Coupon,
  CustomerUser,
  DeliveryApplication,
  NotificationItem,
  Order,
  PaymentIntent,
  PaymentTransaction,
  Product,
  ReturnRequest,
  SupportTicket,
  WalletTransaction,
} from '../types';
import { FashionImage, NimoLogo, NimoWordmark } from './BrandMark';
import { UpiPaymentModal } from './UpiPaymentModal';

export type AccountSection =
  | 'orders'
  | 'returns'
  | 'wallet'
  | 'payments'
  | 'wishlist'
  | 'liked'
  | 'addresses'
  | 'notifications'
  | 'coupons'
  | 'delivery'
  | 'support'
  | 'profile';

interface CustomerAccountViewProps {
  customer: CustomerUser | null;
  customerToken: string | null;
  wishlistProducts: Product[];
  initialTab?: AccountSection;
  onAuthSuccess: (token: string, user: CustomerUser) => void;
  onUpdateCustomer: (user: CustomerUser) => void;
  onRefreshCustomer?: () => Promise<void> | void;
  onLogout: () => void;
  onQuickAddToCart: (product: Product) => void;
  onToggleWishlist: (productId: number) => void;
  onToggleProductLike: (productId: number) => Promise<void> | void;
  onSelectProduct: (product: Product) => void;
  onNavigateTab: (tab: 'membership' | 'wheel') => void;
  onOpenDeliveryDashboard?: () => void;
  onShareApp?: () => void;
  onNotify: (msg: string) => void;
  onUnreadCountChange: (count: number) => void;
}

const ORDER_STEPS = [
  'Placed',
  'Confirmed',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
] as const;

export function CustomerAccountView({
  customer,
  customerToken,
  wishlistProducts,
  initialTab = 'orders',
  onAuthSuccess,
  onUpdateCustomer,
  onRefreshCustomer,
  onLogout,
  onQuickAddToCart,
  onToggleWishlist,
  onToggleProductLike,
  onSelectProduct,
  onNavigateTab,
  onOpenDeliveryDashboard,
  onShareApp,
  onNotify,
  onUnreadCountChange,
}: CustomerAccountViewProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AccountSection>(initialTab);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [cancelTargetOrder, setCancelTargetOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('Ordered by mistake / changing item');
  const [returnsList, setReturnsList] = useState<ReturnRequest[]>([]);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletTx, setWalletTx] = useState<WalletTransaction[]>([]);
  const [walletCouponCode, setWalletCouponCode] = useState('');
  const [redeemingWalletCoupon, setRedeemingWalletCoupon] = useState(false);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [likedProducts, setLikedProducts] = useState<Product[]>([]);
  const [paymentTxns, setPaymentTxns] = useState<PaymentTransaction[]>([]);
  const [deliveryAppStatus, setDeliveryAppStatus] = useState<{
    customer_code: string;
    delivery_approved: boolean;
    delivery_boy_code: string | null;
    application: DeliveryApplication | null;
  } | null>(null);
  const [deliveryAppForm, setDeliveryAppForm] = useState({
    full_name: '',
    mobile: '',
    email: '',
    city: '',
    vehicle_type: 'Bike',
    vehicle_info: '',
    license_number: '',
    notes: '',
  });
  const [submittingDeliveryApp, setSubmittingDeliveryApp] = useState(false);
  const [retryModal, setRetryModal] = useState<{ order: Order; intent: PaymentIntent } | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  const [returnTargetOrder, setReturnTargetOrder] = useState<Order | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnResolution, setReturnResolution] = useState<'refund_wallet' | 'refund_original' | 'replacement'>(
    'refund_wallet'
  );

  const [newAddress, setNewAddress] = useState({
    label: 'Home',
    full_name: '',
    mobile: '',
    line1: '',
    city: '',
    state: '',
    postal_code: '',
  });
  const [ticketForm, setTicketForm] = useState({
    subject: '',
    category: 'Order Issue',
    order_number: '',
    message: '',
  });
  const [profileForm, setProfileForm] = useState({ name: '', email: '', mobile: '' });
  const [settingsSubView, setSettingsSubView] = useState<'menu' | 'edit-profile' | 'change-password'>('menu');
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    setTab(initialTab);
    if (initialTab === 'profile') {
      setSettingsSubView('menu');
    }
  }, [initialTab]);

  const loadAccountData = async (token: string) => {
    try {
      const [ordRes, retRes, walRes, addrRes, notifRes, coupRes, supRes, likedRes, payRes, delAppRes] = await Promise.all([
        apiFetch<{ orders: Order[] }>('/api/orders', { token }),
        apiFetch<{ returns: ReturnRequest[] }>('/api/returns', { token }),
        apiFetch<{ wallet_balance: number; transactions: WalletTransaction[] }>('/api/wallet', { token }),
        apiFetch<{ addresses: Address[] }>('/api/addresses', { token }),
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications', { token }),
        apiFetch<{ coupons: Coupon[] }>('/api/customer/coupons', { token }),
        apiFetch<{ tickets: SupportTicket[] }>('/api/support', { token }),
        apiFetch<{ products: Product[] }>('/api/customer/likes', { token }),
        apiFetch<{ transactions: PaymentTransaction[] }>('/api/payments/history', { token }),
        apiFetch<{
          customer_code: string;
          delivery_approved: boolean;
          delivery_boy_code: string | null;
          application: DeliveryApplication | null;
        }>('/api/customer/delivery-application', { token }),
      ]);
      setOrders(ordRes.orders);
      setReturnsList(retRes.returns);
      setWalletBalance(walRes.wallet_balance);
      setWalletTx(walRes.transactions);
      setAddresses(addrRes.addresses);
      setNotifications(notifRes.notifications);
      setCoupons(coupRes.coupons);
      setTickets(supRes.tickets);
      setLikedProducts(likedRes.products || []);
      setPaymentTxns(payRes.transactions || []);
      setDeliveryAppStatus(delAppRes);
      onUnreadCountChange(notifRes.notifications.filter((n) => !n.is_read).length);
    } catch {
      // keep UI stable
    }
  };

  useEffect(() => {
    if (customer && customerToken) {
      setProfileForm({
        name: customer.name,
        email: customer.email || '',
        mobile: customer.mobile || '',
      });
      setDeliveryAppForm((prev) => ({
        ...prev,
        full_name: prev.full_name || customer.name,
        mobile: prev.mobile || customer.mobile || '',
        email: prev.email || customer.email || '',
      }));
      loadAccountData(customerToken);
    }
  }, [customer?.id, customerToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: CustomerUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginIdentifier, password: loginPassword }),
      });
      onAuthSuccess(res.token, res.user);
      onNotify(`Welcome back, ${res.user.name}.`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: CustomerUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          email: regEmail.trim() || undefined,
          mobile: regMobile.trim() || undefined,
          password: regPassword,
        }),
      });
      onAuthSuccess(res.token, res.user);
      onNotify(`Account created! Customer ID: ${res.user.customer_code || `CUST-${res.user.id}`}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken || !cancelTargetOrder) return;
    try {
      await apiFetch(`/api/orders/${cancelTargetOrder.id}/cancel`, {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({ reason: cancelReason.trim() || 'Cancelled by customer' }),
      });
      setCancelTargetOrder(null);
      onNotify('Order cancelled. Eligible refunds were credited to your NIMO Wallet.');
      await loadAccountData(customerToken);
      await onRefreshCustomer?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to cancel order.');
    }
  };

  const handleRequestReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken || !returnTargetOrder) return;
    try {
      await apiFetch(`/api/orders/${returnTargetOrder.id}/return`, {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({ reason: returnReason, resolution: returnResolution }),
      });
      setReturnTargetOrder(null);
      setReturnReason('');
      onNotify('Return & refund request submitted.');
      loadAccountData(customerToken);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit return.');
    }
  };

  const handleRedeemWalletCoupon = async (codeInput?: string) => {
    if (!customerToken) return;
    const code = (codeInput ?? walletCouponCode).trim().toUpperCase();
    if (!code) {
      onNotify('Enter a reward coupon code to claim into your wallet.');
      return;
    }
    setRedeemingWalletCoupon(true);
    try {
      const res = await apiFetch<{
        credited: number;
        wallet_balance: number;
        transactions: WalletTransaction[];
      }>('/api/wallet/redeem-coupon', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({ code }),
      });
      setWalletBalance(res.wallet_balance);
      setWalletTx(res.transactions);
      setWalletCouponCode('');
      if (customer) onUpdateCustomer({ ...customer, wallet_balance: res.wallet_balance });
      onNotify(`${formatMoney(res.credited)} Win Money added to your NIMO Wallet!`);
      loadAccountData(customerToken);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to redeem coupon to wallet.');
    } finally {
      setRedeemingWalletCoupon(false);
    }
  };

  const handleSubmitDeliveryApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setSubmittingDeliveryApp(true);
    try {
      await apiFetch('/api/customer/delivery-application', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify(deliveryAppForm),
      });
      onNotify('Delivery Partner application submitted! Status is PENDING Admin approval.');
      await loadAccountData(customerToken);
      await onRefreshCustomer?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit Delivery Boy application.');
    } finally {
      setSubmittingDeliveryApp(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    try {
      await apiFetch('/api/addresses', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify(newAddress),
      });
      setNewAddress({ label: 'Home', full_name: '', mobile: '', line1: '', city: '', state: '', postal_code: '' });
      onNotify('Delivery address saved.');
      loadAccountData(customerToken);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save address.');
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    try {
      await apiFetch('/api/support', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify(ticketForm),
      });
      setTicketForm({ subject: '', category: 'Order Issue', order_number: '', message: '' });
      onNotify('Support ticket submitted. Our team will respond shortly.');
      loadAccountData(customerToken);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit ticket.');
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    try {
      const res = await apiFetch<{ user: CustomerUser }>('/api/customer/profile', {
        method: 'PUT',
        token: customerToken,
        body: JSON.stringify({
          name: profileForm.name,
          email: profileForm.email.trim() || null,
          mobile: profileForm.mobile.trim() || null,
        }),
      });
      onUpdateCustomer(res.user);
      onNotify('Profile updated.');
      setSettingsSubView('menu');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    if (passwordForm.new_password.length < 6) {
      onNotify('New password must be at least 6 characters long.');
      return;
    }
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      onNotify('New password and confirm password do not match.');
      return;
    }
    setChangingPassword(true);
    try {
      await apiFetch<{ ok: boolean }>('/api/customer/change-password', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({
          current_password: passwordForm.current_password,
          new_password: passwordForm.new_password,
        }),
      });
      setPasswordForm({ current_password: '', new_password: '', confirm_password: '' });
      setSettingsSubView('menu');
      onNotify('Password updated successfully.');
      await loadAccountData(customerToken);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setChangingPassword(false);
    }
  };

  if (!customer || !customerToken) {
    return (
      <section className="max-w-lg mx-auto px-4 py-10">
        <div className="bg-white border border-[#E4E7ED] rounded-lg overflow-hidden shadow-xs">
          <div className="bg-[#111111] text-white p-6 space-y-2 border-b-2 border-[#FACC15]">
            <NimoWordmark compact variant="light" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FACC15] pt-1">Customer Portal</p>
            <h1 className="font-display text-2xl font-bold">
              {authMode === 'login' ? 'Sign In to Shop' : 'Create Your Account'}
            </h1>
            <p className="text-xs text-[#D4D4D8]">
              {authMode === 'login'
                ? 'Access orders, wallet, Delivery Partner status, wishlist & personalized deals. No OTP needed.'
                : 'One unique account per Gmail & mobile number with an assigned Customer ID.'}
            </p>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-2 bg-[#F1F3F6] p-1 rounded-sm">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                }}
                className={`py-2 text-xs font-bold rounded-sm cursor-pointer ${
                  authMode === 'login' ? 'bg-white text-[#2874F0] shadow-xs' : 'text-[#4B5563]'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                }}
                className={`py-2 text-xs font-bold rounded-sm cursor-pointer ${
                  authMode === 'register' ? 'bg-white text-[#2874F0] shadow-xs' : 'text-[#4B5563]'
                }`}
              >
                Register
              </button>
            </div>

            {authError && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] rounded-sm">
                {authError}
              </div>
            )}

            {authMode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#212121]">Gmail or Mobile Number</label>
                  <input
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="you@gmail.com or 9876543210"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-sm focus:outline-none focus:border-[#2874F0]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#212121]">Password</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-sm focus:outline-none focus:border-[#2874F0]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 bg-[#FB641B] text-white text-sm font-bold rounded-sm hover:bg-[#EA580C] disabled:opacity-50 cursor-pointer"
                >
                  {authBusy ? 'Signing In...' : 'LOGIN'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#212121]">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#212121]">Gmail Address</label>
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#212121]">Mobile Number</label>
                  <input
                    type="tel"
                    value={regMobile}
                    onChange={(e) => setRegMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#212121]">Password (min 6 chars) *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create password"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 bg-[#FB641B] text-white text-sm font-bold rounded-sm hover:bg-[#EA580C] disabled:opacity-50 cursor-pointer"
                >
                  {authBusy ? 'Creating Account...' : 'CREATE CUSTOMER ACCOUNT'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const customerCodeDisplay =
    customer.customer_code || deliveryAppStatus?.customer_code || `CUST-${String(customer.id).padStart(5, '0')}`;
  const deliveryCodeDisplay = customer.delivery_boy_code || deliveryAppStatus?.delivery_boy_code || null;
  const isDeliveryApproved = Boolean(customer.delivery_approved && deliveryCodeDisplay);

  const filteredOrders = orders.filter((o) => {
    if (orderFilter === 'active' && (o.status === 'Delivered' || o.status === 'Cancelled')) return false;
    if (orderFilter === 'delivered' && o.status !== 'Delivered') return false;
    if (orderFilter === 'cancelled' && o.status !== 'Cancelled') return false;
    const q = orderSearch.trim().toLowerCase();
    if (q) {
      const hay = `${o.order_number} ${o.status} ${o.items.map((i) => i.product_name).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const claimableWalletCoupons = coupons.filter(
    (c) => c.discount_type === 'wallet_cash' && !c.redeemed_by_me
  );

  const deliveryStatusText = isDeliveryApproved
    ? 'Approved'
    : deliveryAppStatus?.application?.status === 'APPROVED'
    ? 'Approved'
    : deliveryAppStatus?.application?.status === 'PENDING'
    ? 'Pending'
    : deliveryAppStatus?.application?.status === 'REJECTED'
    ? 'Rejected'
    : 'Not Applied';

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-5 overflow-x-hidden">
      {/* Account Summary Header */}
      <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <NimoLogo className="w-11 h-11 shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono-num font-bold text-[#212121] bg-[#F1F3F6] px-2 py-0.5 rounded-xs">
                Customer ID: {customerCodeDisplay}
              </span>
              {isDeliveryApproved && deliveryCodeDisplay && (
                <span className="font-mono-num font-bold bg-[#111111] text-[#FACC15] px-2 py-0.5 rounded-xs">
                  Delivery Boy ID: {deliveryCodeDisplay}
                </span>
              )}
              <span className="font-semibold text-[#2874F0]">
                {customer.membership_active && customer.membership_card_number
                  ? `${customer.membership_tier} · ${customer.membership_card_number}`
                  : 'Standard Account (Paid Card From ₹151)'}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#212121] mt-1 truncate">{customer.name}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isDeliveryApproved && onOpenDeliveryDashboard && (
            <button
              type="button"
              onClick={onOpenDeliveryDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#111111] text-[#FACC15] text-xs font-bold rounded-sm cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" /> Delivery Dashboard
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateTab('membership')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EFF5FF] text-[#2874F0] text-xs font-semibold rounded-sm cursor-pointer"
          >
            <Award className="w-3.5 h-3.5" /> {customer.reward_points} pts
          </button>
          <button
            type="button"
            onClick={() => setTab('wallet')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EFF5FF] text-[#2874F0] text-xs font-semibold rounded-sm cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5" /> Wallet: {formatMoney(walletBalance)}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#D1D5DB] text-xs font-semibold rounded-sm hover:border-[#DC2626] hover:text-[#DC2626] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'orders', label: `Orders (${orders.length})`, icon: Package },
          { id: 'delivery', label: isDeliveryApproved ? `Delivery Partner (${deliveryCodeDisplay})` : 'Delivery Partner', icon: Truck },
          { id: 'liked', label: `Liked (${likedProducts.length})`, icon: ThumbsUp },
          { id: 'wishlist', label: `Wishlist (${wishlistProducts.length})`, icon: Heart },
          { id: 'payments', label: `Payments (${paymentTxns.length})`, icon: Receipt },
          { id: 'returns', label: `Returns (${returnsList.length})`, icon: RotateCcw },
          { id: 'wallet', label: 'Wallet', icon: Wallet },
          { id: 'addresses', label: `Addresses (${addresses.length})`, icon: MapPin },
          { id: 'notifications', label: `Alerts${unreadCount ? ` (${unreadCount})` : ''}`, icon: Bell },
          { id: 'coupons', label: 'Coupons', icon: Tag },
          { id: 'support', label: 'Support', icon: Headset },
          { id: 'profile', label: 'Settings', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id as AccountSection);
                if (item.id === 'profile') {
                  setSettingsSubView('menu');
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'bg-[#2874F0] text-white' : 'bg-white border border-[#E4E7ED] text-[#4B5563] hover:text-[#2874F0]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Orders & 6-Step Flipkart Tracking + Search & Status Filters */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E4E7ED] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: 'all', label: `All Orders (${orders.length})` },
                { id: 'active', label: `In Progress (${orders.filter((o) => o.status !== 'Delivered' && o.status !== 'Cancelled').length})` },
                { id: 'delivered', label: `Delivered (${orders.filter((o) => o.status === 'Delivered').length})` },
                { id: 'cancelled', label: `Cancelled (${orders.filter((o) => o.status === 'Cancelled').length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOrderFilter(f.id as typeof orderFilter)}
                  className={`px-3 py-1.5 rounded-sm font-semibold cursor-pointer ${
                    orderFilter === f.id
                      ? 'bg-[#2874F0] text-white'
                      : 'bg-[#F1F3F6] text-[#4B5563] hover:text-[#212121]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order ID or item..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#D1D5DB] rounded-sm focus:outline-none focus:border-[#2874F0]"
              />
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-[#E4E7ED] rounded-lg p-12 text-center text-sm text-[#6B7280]">
              {orders.length === 0
                ? 'You have not placed any orders yet.'
                : 'No orders match the selected status filter or search query.'}
            </div>
          ) : (
            filteredOrders.map((order) => {
              const stepIdx = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
              const canCancel = ['Placed', 'Confirmed', 'Packed'].includes(order.status);
              const canReturn = order.status === 'Delivered' && !order.return_request;
              const needsUpiPayment =
                order.payment_method === 'ONLINE' &&
                (order.payment_status === 'Pending' || order.payment_status === 'Failed') &&
                order.status !== 'Cancelled';

              return (
                <div key={order.id} className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0F2F5] pb-3">
                    <div>
                      <p className="font-mono-num text-sm font-bold text-[#212121]">{order.order_number}</p>
                      <p className="text-xs text-[#6B7280]">
                        Ordered {formatShortDate(order.created_at)} · {order.payment_method} (
                        <span
                          className={
                            order.payment_status === 'Paid'
                              ? 'text-[#16A34A] font-semibold'
                              : order.payment_status === 'Failed'
                              ? 'text-[#DC2626] font-semibold'
                              : 'text-[#D97706] font-semibold'
                          }
                        >
                          {order.payment_status === 'Pending' && order.payment_method === 'ONLINE'
                            ? 'Payment Verification Pending'
                            : order.payment_status}
                        </span>
                        )
                        {order.estimated_delivery_date ? ` · Est. Delivery ${order.estimated_delivery_date}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono-num text-base font-bold text-[#2874F0]">
                        {formatMoney(order.total_amount)}
                      </span>
                      {needsUpiPayment && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await apiFetch<{ payment_intent: PaymentIntent }>(
                                `/api/orders/${order.id}/retry-payment`,
                                {
                                  method: 'POST',
                                  token: customerToken,
                                  body: JSON.stringify({ upi_app: 'Google Pay' }),
                                }
                              );
                              setRetryModal({ order, intent: res.payment_intent });
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Unable to start UPI payment.');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#111111] text-[#FACC15] text-xs font-bold rounded-sm cursor-pointer"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          {order.payment_status === 'Failed' ? 'Retry UPI Payment' : 'Pay / Verify UPI'}
                        </button>
                      )}
                      {order.payment_status === 'Paid' && (
                        <button
                          type="button"
                          onClick={() => setReceiptOrder(order)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E4E7ED] text-[#212121] text-xs font-semibold rounded-sm hover:border-[#2874F0] cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#2874F0]" /> Receipt
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTargetOrder(order);
                            setCancelReason('Ordered by mistake / changing item');
                          }}
                          className="px-3 py-1.5 border border-[#DC2626] text-[#DC2626] text-xs font-semibold rounded-sm hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          Cancel Order
                        </button>
                      )}
                      {canReturn && (
                        <button
                          type="button"
                          onClick={() => setReturnTargetOrder(order)}
                          className="px-3 py-1.5 border border-[#2874F0] text-[#2874F0] text-xs font-semibold rounded-sm hover:bg-[#EFF5FF] cursor-pointer"
                        >
                          Return / Refund
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 6-Step Visual Progress Tracker */}
                  {order.status === 'Cancelled' ? (
                    <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-sm text-xs text-[#991B1B] space-y-0.5">
                      <p className="font-bold">Cancelled — {order.tracking_note}</p>
                      {order.cancellation_reason && (
                        <p className="text-[11px]">Reason: {order.cancellation_reason}</p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5 bg-[#F8FAFC] p-3.5 rounded-md border border-[#E4E7ED]">
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {ORDER_STEPS.map((st, idx) => {
                          const active = idx <= stepIdx;
                          return (
                            <div key={st} className="space-y-1">
                              <div className={`h-2 rounded-full ${active ? 'bg-[#16A34A]' : 'bg-[#E5E7EB]'}`} />
                              <p
                                className={`text-[11px] truncate ${
                                  active ? 'font-bold text-[#16A34A]' : 'text-[#6B7280]'
                                }`}
                              >
                                {st === 'Placed' ? 'Order Placed' : st}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-xs text-[#374151] flex flex-wrap items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-[#2874F0]" />
                        <span>{order.tracking_note}</span>
                        {order.delivery_boy_name && (
                          <span className="font-semibold text-[#212121]">
                            · Delivery Partner: {order.delivery_boy_name} ({order.delivery_boy_mobile})
                          </span>
                        )}
                      </p>
                    </div>
                  )}

                  {order.return_request && (
                    <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-sm text-xs text-[#92400E]">
                      Return Request Status: <strong>{order.return_request.status}</strong> ({order.return_request.reason})
                    </div>
                  )}

                  <div className="text-xs text-[#4B5563]">
                    Deliver to: <strong>{order.shipping_address.full_name}</strong> ({order.shipping_address.mobile}) —{' '}
                    {order.shipping_address.line1}, {order.shipping_address.city}, {order.shipping_address.state}{' '}
                    {order.shipping_address.postal_code}
                  </div>

                  <div className="divide-y divide-[#F0F2F5]">
                    {order.items.map((item) => (
                      <div key={item.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 bg-[#F1F3F6] rounded-sm shrink-0 overflow-hidden">
                            <FashionImage src={item.product_image} alt={item.product_name} className="w-full h-full object-cover" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#212121] truncate">{item.product_name}</p>
                            <p className="text-[#6B7280]">
                              Size {item.size} · {item.color} · Qty {item.quantity}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-num font-bold text-[#212121]">
                          {formatMoney(item.unit_price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}

          {/* Cancel Order Confirmation Modal */}
          {cancelTargetOrder && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
              <form
                onSubmit={handleConfirmCancelOrder}
                className="bg-white border border-[#E4E7ED] rounded-lg w-full max-w-md p-6 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-[#212121]">
                    Cancel Order — {cancelTargetOrder.order_number}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setCancelTargetOrder(null)}
                    className="p-1 text-[#6B7280] hover:text-[#111111] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-[#4B5563]">
                  Paid/wallet amounts ({formatMoney(cancelTargetOrder.total_amount)}) will be refunded automatically to
                  your NIMO Wallet if already paid.
                </p>
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#212121]">Reason for Cancellation</label>
                  <select
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                  >
                    <option value="Ordered by mistake / changing item">Ordered by mistake / changing item</option>
                    <option value="Change delivery address or size">Change delivery address or size</option>
                    <option value="Found a better price">Found a better price</option>
                    <option value="Delivery timeline too long">Delivery timeline too long</option>
                    <option value="Other personal reason">Other personal reason</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCancelTargetOrder(null)}
                    className="px-4 py-2 border border-[#D1D5DB] rounded-sm font-semibold cursor-pointer"
                  >
                    Keep Order
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#DC2626] text-white font-semibold rounded-sm cursor-pointer"
                  >
                    Confirm Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Return Modal */}
          {returnTargetOrder && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <form
                onSubmit={handleRequestReturn}
                className="bg-white border border-[#E4E7ED] rounded-lg w-full max-w-md p-6 space-y-4 text-xs"
              >
                <h3 className="font-display text-lg font-bold text-[#212121]">
                  Request Return — {returnTargetOrder.order_number}
                </h3>
                <div className="space-y-1">
                  <label className="font-semibold">Reason for Return *</label>
                  <textarea
                    required
                    rows={3}
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder="Size mismatch, fabric preference, or damaged packaging..."
                    className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold">Preferred Resolution</label>
                  <select
                    value={returnResolution}
                    onChange={(e) => setReturnResolution(e.target.value as typeof returnResolution)}
                    className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                  >
                    <option value="refund_wallet">Instant NIMO Wallet Refund ({formatMoney(returnTargetOrder.total_amount)})</option>
                    <option value="refund_original">Refund to Original Payment Method</option>
                    <option value="replacement">Free Size / Item Replacement</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReturnTargetOrder(null)}
                    className="px-4 py-2 border border-[#D1D5DB] rounded-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
                    Submit Return
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Returns & Refunds */}
      {tab === 'returns' && (
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3">
          <h2 className="font-display text-lg font-bold text-[#212121]">Returns & Refund Status</h2>
          {returnsList.length === 0 ? (
            <p className="text-sm text-[#6B7280]">No return requests submitted.</p>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {returnsList.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-mono-num font-bold text-[#212121]">
                      {r.order_number} · {r.status}
                    </p>
                    <p className="text-[#4B5563]">
                      {r.reason} · Resolution: {r.resolution.replace('_', ' ')}
                    </p>
                    {r.admin_note && <p className="text-[#2874F0] mt-0.5">Note: {r.admin_note}</p>}
                  </div>
                  <span className="font-mono-num font-bold text-[#16A34A]">{formatMoney(r.refund_amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Wallet — Genuine Coupon Win & Lucky Wheel Win Money Only */}
      {tab === 'wallet' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-[#E4E7ED] rounded-lg p-6 space-y-4">
            <div className="bg-gradient-to-br from-[#2874F0] to-[#1D5FD1] text-white p-5 rounded-lg space-y-1">
              <p className="text-xs uppercase tracking-wider text-[#DBEAFE]">Available NIMO Wallet Balance</p>
              <p className="font-mono-num text-3xl font-bold">{formatMoney(walletBalance)}</p>
              <p className="text-[11px] text-[#E0ECFF] pt-1">
                Verified balance only — fake/manual additions are disabled. Earn via Coupon Win, Lucky Wheel Win Money &amp; refunds.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRedeemWalletCoupon();
              }}
              className="space-y-2.5 text-xs"
            >
              <label className="block font-semibold text-[#212121]">Claim Coupon Win Money to Wallet</label>
              <div className="flex gap-2">
                <input
                  value={walletCouponCode}
                  onChange={(e) => setWalletCouponCode(e.target.value.toUpperCase())}
                  placeholder="Enter wallet reward code (e.g. NIMO-WIN...)"
                  className="flex-1 px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num"
                />
                <button
                  type="submit"
                  disabled={redeemingWalletCoupon}
                  className="px-4 py-2 bg-[#16A34A] text-white font-semibold rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {redeemingWalletCoupon ? 'Claiming...' : 'Claim Win'}
                </button>
              </div>
            </form>

            {claimableWalletCoupons.length > 0 && (
              <div className="space-y-2 border-t border-[#F0F2F5] pt-3 text-xs">
                <p className="font-bold text-[#212121]">Ready-to-Claim Wallet Coupons</p>
                {claimableWalletCoupons.map((wc) => (
                  <div
                    key={wc.id}
                    className="flex items-center justify-between gap-2 p-2.5 bg-[#ECFDF5] border border-[#A7F3D0] rounded-sm"
                  >
                    <div>
                      <p className="font-mono-num font-bold text-[#065F46]">{wc.code}</p>
                      <p className="text-[11px] text-[#047857]">
                        +{formatMoney(wc.discount_value)} · {wc.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={redeemingWalletCoupon}
                      onClick={() => handleRedeemWalletCoupon(wc.code)}
                      className="px-3 py-1.5 bg-[#16A34A] text-white font-semibold rounded-sm cursor-pointer"
                    >
                      Add to Wallet
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigateTab('wheel')}
              className="w-full py-2.5 bg-[#111111] text-[#FACC15] text-xs font-bold rounded-sm cursor-pointer"
            >
              Spin Lucky Wheel to Win Money →
            </button>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3">
            <h3 className="font-display text-lg font-bold text-[#212121]">Wallet Transactions</h3>
            {walletTx.length === 0 ? (
              <p className="text-xs text-[#6B7280]">No wallet transactions yet.</p>
            ) : (
              <div className="divide-y divide-[#F0F2F5]">
                {walletTx.map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#212121]">{tx.description}</p>
                      <p className="text-[#6B7280]">{formatShortDate(tx.created_at)} · {tx.reference_id}</p>
                    </div>
                    <span
                      className={`font-mono-num font-bold ${
                        tx.type === 'credit' ? 'text-[#16A34A]' : 'text-[#DC2626]'
                      }`}
                    >
                      {tx.type === 'credit' ? '+' : '−'}
                      {formatMoney(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Wishlist */}
      {tab === 'wishlist' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {wishlistProducts.length === 0 ? (
            <div className="col-span-full bg-white border border-[#E4E7ED] rounded-lg p-10 text-center text-sm text-[#6B7280]">
              Your wishlist is empty.
            </div>
          ) : (
            wishlistProducts.map((p) => (
              <div key={p.id} className="bg-white border border-[#E4E7ED] rounded-lg p-4 flex flex-col justify-between gap-3">
                <div className="flex gap-3">
                  <div className="w-20 h-20 bg-[#F1F3F6] rounded-sm shrink-0 overflow-hidden">
                    <FashionImage src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(p)}
                      className="text-sm font-bold text-[#212121] text-left hover:text-[#2874F0] cursor-pointer"
                    >
                      {p.name}
                    </button>
                    <p className="font-mono-num text-xs font-bold text-[#2874F0] mt-1">{formatMoney(p.price)}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onQuickAddToCart(p)}
                    className="flex-1 py-2 bg-[#2874F0] text-white text-xs font-semibold rounded-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" /> Move to Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(p.id)}
                    className="px-3 py-2 border border-[#D1D5DB] text-xs rounded-sm cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Liked Products */}
      {tab === 'liked' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {likedProducts.length === 0 ? (
            <div className="col-span-full bg-white border border-[#E4E7ED] rounded-lg p-10 text-center text-sm text-[#6B7280]">
              You have not liked any products yet. Tap the Like button on any item in the store!
            </div>
          ) : (
            likedProducts.map((p) => (
              <div key={p.id} className="bg-white border border-[#E4E7ED] rounded-lg p-4 flex flex-col justify-between gap-3">
                <div className="flex gap-3">
                  <div className="w-20 h-20 bg-[#F1F3F6] rounded-sm shrink-0 overflow-hidden">
                    <FashionImage src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(p)}
                      className="text-sm font-bold text-[#212121] text-left hover:text-[#2874F0] cursor-pointer"
                    >
                      {p.name}
                    </button>
                    <p className="font-mono-num text-xs font-bold text-[#2874F0] mt-1">{formatMoney(p.price)}</p>
                    <p className="text-[11px] text-[#6B7280] mt-0.5">{p.likes_count || 0} total likes</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onQuickAddToCart(p)}
                    className="flex-1 py-2 bg-[#2874F0] text-white text-xs font-semibold rounded-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" /> Add to Cart
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onToggleProductLike(p.id);
                      await loadAccountData(customerToken);
                    }}
                    className="px-3 py-2 border border-[#D1D5DB] text-xs rounded-sm hover:border-[#DC2626] hover:text-[#DC2626] cursor-pointer"
                  >
                    Unlike
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* UPI Payments & Receipts */}
      {tab === 'payments' && (
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#212121]">UPI Transactions & Payment Verification</h2>
            <button
              type="button"
              onClick={() => loadAccountData(customerToken)}
              className="text-xs font-semibold text-[#2874F0] hover:underline cursor-pointer"
            >
              Refresh Status
            </button>
          </div>
          {paymentTxns.length === 0 ? (
            <p className="text-sm text-[#6B7280]">No online UPI transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {paymentTxns.map((tx) => (
                <div key={tx.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-mono-num font-bold text-[#212121]">
                      {tx.txn_id} · {tx.reference_code}
                    </p>
                    <p className="text-[#4B5563]">
                      {tx.reference_type === 'membership' ? 'Membership Purchase' : 'Order Payment'} · {tx.upi_app} ·{' '}
                      {formatShortDate(tx.created_at)}
                    </p>
                    {tx.failure_reason && <p className="text-[#DC2626]">{tx.failure_reason}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num font-bold text-sm text-[#212121]">{formatMoney(tx.amount)}</span>
                    <span
                      className={`px-2 py-0.5 rounded-xs font-bold uppercase text-[10px] ${
                        tx.status === 'Paid'
                          ? 'bg-[#DCFCE7] text-[#166534]'
                          : tx.status === 'Failed'
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#FEF9C3] text-[#854D0E]'
                      }`}
                    >
                      {tx.status === 'Pending' ? 'Verification Pending' : tx.status}
                    </span>
                    {tx.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await apiFetch<{ verified: boolean; status: string; message?: string }>(
                              '/api/payments/verify',
                              {
                                method: 'POST',
                                token: customerToken,
                                body: JSON.stringify({ txn_id: tx.txn_id }),
                              }
                            );
                            onNotify(res.verified ? 'Payment Verified!' : res.message || 'Verification Pending.');
                            await loadAccountData(customerToken);
                            await onRefreshCustomer?.();
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : 'Unable to check status.');
                          }
                        }}
                        className="px-2.5 py-1 border border-[#2874F0] text-[#2874F0] font-semibold rounded-sm cursor-pointer"
                      >
                        Check Status
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Addresses */}
      {tab === 'addresses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            {addresses.length === 0 ? (
              <div className="bg-white border border-[#E4E7ED] rounded-lg p-8 text-sm text-[#6B7280]">
                No saved addresses yet.
              </div>
            ) : (
              addresses.map((addr) => (
                <div key={addr.id} className="bg-white border border-[#E4E7ED] rounded-lg p-4 flex justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-[#212121]">
                      {addr.label} · {addr.full_name} ({addr.mobile})
                    </p>
                    <p className="text-[#4B5563]">
                      {addr.line1}, {addr.city}, {addr.state} {addr.postal_code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/addresses/${addr.id}`, { method: 'DELETE', token: customerToken });
                      loadAccountData(customerToken);
                    }}
                    aria-label="Delete address"
                    className="text-[#6B7280] hover:text-[#DC2626] cursor-pointer self-start"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddAddress} className="lg:col-span-5 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
            <h3 className="font-bold text-sm text-[#212121] flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#2874F0]" /> Add New Address
            </h3>
            <input
              required
              placeholder="Label (Home / Work)"
              value={newAddress.label}
              onChange={(e) => setNewAddress({ ...newAddress, label: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <input
              required
              placeholder="Recipient Name *"
              value={newAddress.full_name}
              onChange={(e) => setNewAddress({ ...newAddress, full_name: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <input
              required
              placeholder="Mobile Number *"
              value={newAddress.mobile}
              onChange={(e) => setNewAddress({ ...newAddress, mobile: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <input
              required
              placeholder="Street Address *"
              value={newAddress.line1}
              onChange={(e) => setNewAddress({ ...newAddress, line1: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="City *"
                value={newAddress.city}
                onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <input
                required
                placeholder="State *"
                value={newAddress.state}
                onChange={(e) => setNewAddress({ ...newAddress, state: e.target.value })}
                className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <input
              required
              placeholder="PIN / Postal Code *"
              value={newAddress.postal_code}
              onChange={(e) => setNewAddress({ ...newAddress, postal_code: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <button type="submit" className="w-full py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
              Save Address
            </button>
          </form>
        </div>
      )}

      {/* Notifications */}
      {tab === 'notifications' && (
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#212121]">Notifications & Delivery Alerts</h3>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/notifications/read-all', { method: 'POST', token: customerToken });
                  setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
                  onUnreadCountChange(0);
                }}
                className="text-xs font-semibold text-[#2874F0] hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-[#6B7280]">No notifications yet.</p>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {notifications.map((n) => (
                <div key={n.id} className="py-3 flex justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className={`text-sm ${n.is_read ? 'font-medium text-[#4B5563]' : 'font-bold text-[#212121]'}`}>
                      {n.title}
                    </p>
                    <p className="text-xs text-[#6B7280]">{n.message}</p>
                  </div>
                  <span className="text-[11px] text-[#9CA3AF] whitespace-nowrap">{formatShortDate(n.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Delivery Boy Application & Auto-Generated ID */}
      {tab === 'delivery' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-[#E4E7ED] rounded-lg p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#2874F0]" />
              <h3 className="font-display text-lg font-bold text-[#212121]">NIMO Delivery Partner</h3>
            </div>

            <div className="p-4 bg-[#F8FAFC] border border-[#E4E7ED] rounded-md space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#6B7280]">Customer ID</span>
                <span className="font-mono-num font-bold text-[#212121]">{customerCodeDisplay}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6B7280]">Application Status</span>
                <span
                  className={`px-2 py-0.5 rounded-xs font-bold text-[11px] ${
                    isDeliveryApproved || deliveryAppStatus?.application?.status === 'APPROVED'
                      ? 'bg-[#DCFCE7] text-[#166534]'
                      : deliveryAppStatus?.application?.status === 'PENDING'
                      ? 'bg-[#FEF9C3] text-[#854D0E]'
                      : deliveryAppStatus?.application?.status === 'REJECTED'
                      ? 'bg-[#FEE2E2] text-[#991B1B]'
                      : 'bg-[#E5E7EB] text-[#374151]'
                  }`}
                >
                  {deliveryStatusText}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6B7280]">Delivery Boy ID</span>
                <span className="font-mono-num font-bold text-[#2874F0]">
                  {isDeliveryApproved && deliveryCodeDisplay ? deliveryCodeDisplay : 'Generated only on Admin approval'}
                </span>
              </div>
            </div>

            {isDeliveryApproved && deliveryCodeDisplay ? (
              <div className="p-4 bg-[#111111] text-white rounded-md border-2 border-[#FACC15] space-y-3">
                <div className="flex items-center gap-2 text-[#FACC15] font-bold">
                  <CheckCircle2 className="w-4 h-4" /> Approved Delivery Partner Account
                </div>
                <p className="text-[#D4D4D8] leading-relaxed">
                  Your unique Delivery Boy ID <strong className="text-white font-mono-num">{deliveryCodeDisplay}</strong>{' '}
                  is permanently linked to <strong className="text-white font-mono-num">{customerCodeDisplay}</strong>.
                  Access assigned deliveries directly with your existing customer login.
                </p>
                {onOpenDeliveryDashboard && (
                  <button
                    type="button"
                    onClick={onOpenDeliveryDashboard}
                    className="w-full py-2.5 bg-[#FACC15] text-[#111111] font-bold rounded-sm cursor-pointer"
                  >
                    Open Delivery Boy Dashboard →
                  </button>
                )}
              </div>
            ) : deliveryAppStatus?.application?.status === 'PENDING' ? (
              <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-md text-[#92400E] space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> Application Under Admin Review
                </p>
                <p>
                  No Delivery Boy ID is created while status is PENDING. Once approved by Store Admin, a unique ID
                  (e.g. NIMO-DB-000001) will be automatically generated and permanently linked to your account.
                </p>
              </div>
            ) : (
              <p className="text-[#4B5563] leading-relaxed">
                Want to deliver NIMO FASHION orders? Submit your application form. Upon Admin approval, the system
                automatically assigns your unique Delivery Boy ID and unlocks the Delivery Dashboard on your existing
                customer account.
              </p>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E4E7ED] rounded-lg p-6 text-xs">
            {isDeliveryApproved && deliveryCodeDisplay ? (
              <div className="space-y-3">
                <h4 className="font-display text-lg font-bold text-[#212121]">Approved Partner Details</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F8FAFC] p-4 rounded-md border border-[#E4E7ED]">
                  <div>
                    <p className="text-[#6B7280]">Customer ID</p>
                    <p className="font-mono-num font-bold text-sm text-[#212121]">{customerCodeDisplay}</p>
                  </div>
                  <div>
                    <p className="text-[#6B7280]">Delivery Boy ID</p>
                    <p className="font-mono-num font-bold text-sm text-[#16A34A]">{deliveryCodeDisplay}</p>
                  </div>
                  <div>
                    <p className="text-[#6B7280]">City &amp; Vehicle</p>
                    <p className="font-semibold text-[#212121]">
                      {deliveryAppStatus?.application?.city || 'Verified'} ·{' '}
                      {deliveryAppStatus?.application?.vehicle_type || 'Bike'}{' '}
                      {deliveryAppStatus?.application?.vehicle_info || ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B7280]">Permission Status</p>
                    <p className="font-semibold text-[#16A34A]">Active (Existing Login Enabled)</p>
                  </div>
                </div>
              </div>
            ) : deliveryAppStatus?.application?.status === 'PENDING' ? (
              <div className="space-y-3">
                <h4 className="font-display text-lg font-bold text-[#212121]">Submitted Application Summary</h4>
                <div className="grid grid-cols-2 gap-3 bg-[#F8FAFC] p-4 rounded-md border border-[#E4E7ED]">
                  <div>
                    <p className="text-[#6B7280]">Applicant Name</p>
                    <p className="font-semibold">{deliveryAppStatus.application.full_name}</p>
                  </div>
                  <div>
                    <p className="text-[#6B7280]">Mobile</p>
                    <p className="font-semibold">{deliveryAppStatus.application.mobile}</p>
                  </div>
                  <div>
                    <p className="text-[#6B7280]">City</p>
                    <p className="font-semibold">{deliveryAppStatus.application.city}</p>
                  </div>
                  <div>
                    <p className="text-[#6B7280]">Vehicle</p>
                    <p className="font-semibold">
                      {deliveryAppStatus.application.vehicle_type} · {deliveryAppStatus.application.vehicle_info}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitDeliveryApplication} className="space-y-3">
                <h4 className="font-display text-lg font-bold text-[#212121]">Apply to Become a Delivery Boy</h4>
                {deliveryAppStatus?.application?.status === 'REJECTED' && (
                  <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-sm flex items-start gap-2">
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Previous application was REJECTED (No ID generated)</p>
                      {deliveryAppStatus.application.rejection_reason && (
                        <p>{deliveryAppStatus.application.rejection_reason}</p>
                      )}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Full Name *</label>
                    <input
                      required
                      value={deliveryAppForm.full_name}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, full_name: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Mobile Number *</label>
                    <input
                      required
                      value={deliveryAppForm.mobile}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, mobile: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Email / Gmail</label>
                    <input
                      type="email"
                      value={deliveryAppForm.email}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, email: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Delivery City *</label>
                    <input
                      required
                      placeholder="e.g. Bengaluru"
                      value={deliveryAppForm.city}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, city: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Vehicle Type *</label>
                    <select
                      value={deliveryAppForm.vehicle_type}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, vehicle_type: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                    >
                      <option value="Bike">Motorbike / Scooter</option>
                      <option value="EV Scooter">Electric Two-Wheeler</option>
                      <option value="Bicycle">Bicycle</option>
                      <option value="Van">Delivery Van</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Vehicle Registration / Model *</label>
                    <input
                      required
                      placeholder="e.g. KA-01-NM-4421"
                      value={deliveryAppForm.vehicle_info}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, vehicle_info: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Driving License Number (Optional)</label>
                    <input
                      value={deliveryAppForm.license_number}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, license_number: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[#212121]">Experience / Area Note</label>
                    <input
                      placeholder="Preferred delivery zones or availability"
                      value={deliveryAppForm.notes}
                      onChange={(e) => setDeliveryAppForm({ ...deliveryAppForm, notes: e.target.value })}
                      className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                    />
                  </div>
                </div>
                <div className="p-2.5 bg-[#EFF5FF] border border-[#BFDBFE] rounded-sm text-[#1E3A8A] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Uses your existing Customer ID ({customerCodeDisplay}) — no OTP required. Unique Delivery Boy ID is
                    generated automatically only after Admin approval.
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={submittingDeliveryApp}
                  className="px-6 py-2.5 bg-[#2874F0] text-white font-bold rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {submittingDeliveryApp ? 'Submitting Application...' : 'Submit Delivery Partner Application'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Coupons */}
      {tab === 'coupons' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {coupons.map((c) => (
            <div key={c.id} className="bg-white border border-[#E4E7ED] rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-sm font-bold text-[#2874F0]">{c.code}</span>
                <span className={`text-xs font-semibold ${c.redeemed_by_me ? 'text-[#6B7280]' : 'text-[#16A34A]'}`}>
                  {c.redeemed_by_me ? 'Redeemed' : c.discount_type === 'wallet_cash' ? 'Claim in Wallet' : 'Available'}
                </span>
              </div>
              <p className="text-xs text-[#374151]">{c.title}</p>
              <p className="text-[11px] text-[#6B7280]">
                {c.discount_type === 'wallet_cash'
                  ? `Adds ${formatMoney(c.discount_value)} to Wallet`
                  : `Min order ${formatMoney(c.min_order_amount)} · One-time redemption`}
              </p>
              {c.discount_type === 'wallet_cash' && !c.redeemed_by_me && (
                <button
                  type="button"
                  onClick={() => {
                    setTab('wallet');
                    handleRedeemWalletCoupon(c.code);
                  }}
                  className="px-3 py-1 bg-[#16A34A] text-white text-[11px] font-semibold rounded-sm cursor-pointer"
                >
                  Claim to Wallet →
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Customer Support */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSubmitTicket} className="lg:col-span-5 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
            <h3 className="font-display text-lg font-bold text-[#212121]">24×7 Customer Support</h3>
            <input
              required
              placeholder="Subject *"
              value={ticketForm.subject}
              onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={ticketForm.category}
                onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                className="px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
              >
                <option value="Order Issue">Order Issue</option>
                <option value="Delivery & Tracking">Delivery & Tracking</option>
                <option value="Return & Refund">Return & Refund</option>
                <option value="Payment & Wallet">Payment & Wallet</option>
              </select>
              <input
                placeholder="Order ID (optional)"
                value={ticketForm.order_number}
                onChange={(e) => setTicketForm({ ...ticketForm, order_number: e.target.value })}
                className="px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num"
              />
            </div>
            <textarea
              required
              rows={3}
              placeholder="Describe how we can help *"
              value={ticketForm.message}
              onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <button type="submit" className="w-full py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
              Submit Support Ticket
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3">
            <h3 className="font-display text-lg font-bold text-[#212121]">Your Support Tickets</h3>
            {tickets.length === 0 ? (
              <p className="text-xs text-[#6B7280]">No support tickets raised yet.</p>
            ) : (
              <div className="divide-y divide-[#F0F2F5]">
                {tickets.map((t) => (
                  <div key={t.id} className="py-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#212121]">{t.subject}</span>
                      <span className="font-semibold text-[#2874F0]">{t.status}</span>
                    </div>
                    <p className="text-[#4B5563]">{t.message}</p>
                    {t.admin_reply && (
                      <p className="bg-[#EFF5FF] text-[#1E3A8A] p-2 rounded-sm mt-1">
                        <strong>Support Reply:</strong> {t.admin_reply}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Settings (Vertical Scrollable List + Sub-Views) */}
      {tab === 'profile' && (
        <div className="max-w-2xl mx-auto">
          {settingsSubView === 'menu' ? (
            <div className="bg-white border border-[#E4E7ED] rounded-lg overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-[#E4E7ED] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-md bg-[#EFF5FF] text-[#2874F0] flex items-center justify-center shrink-0">
                    <Settings className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold text-[#212121]">Account Settings</h2>
                    <p className="text-xs text-[#6B7280] truncate">
                      {customerCodeDisplay} · {customer.name}
                    </p>
                  </div>
                </div>
                {isDeliveryApproved && deliveryCodeDisplay && (
                  <span className="font-mono-num text-[11px] font-bold bg-[#111111] text-[#FACC15] px-2 py-1 rounded-xs shrink-0">
                    {deliveryCodeDisplay}
                  </span>
                )}
              </div>

              <div className="max-h-[68vh] sm:max-h-none overflow-y-auto divide-y divide-[#F0F2F5]">
                {[
                  {
                    id: 'my-orders',
                    title: 'My Orders',
                    subtitle: `${orders.length} order${orders.length === 1 ? '' : 's'} · Track packages & cancellations`,
                    icon: Package,
                    onClick: () => setTab('orders'),
                  },
                  {
                    id: 'edit-profile',
                    title: 'Edit Profile',
                    subtitle: `${customer.name} · ${customer.email || customer.mobile || 'Update personal details'}`,
                    icon: UserIcon,
                    onClick: () => setSettingsSubView('edit-profile'),
                  },
                  {
                    id: 'manage-addresses',
                    title: 'Manage Addresses',
                    subtitle: `${addresses.length} saved delivery address${addresses.length === 1 ? '' : 'es'}`,
                    icon: MapPin,
                    onClick: () => setTab('addresses'),
                  },
                  {
                    id: 'change-password',
                    title: 'Change Password',
                    subtitle: 'Update your account login password',
                    icon: KeyRound,
                    onClick: () => setSettingsSubView('change-password'),
                  },
                  {
                    id: 'membership-card',
                    title: 'My Membership Card',
                    subtitle:
                      customer.membership_active && customer.membership_card_number
                        ? `${customer.membership_tier} (${customer.membership_discount_pct}% off) · ${customer.membership_card_number}`
                        : 'Activate official membership from ₹151',
                    icon: Crown,
                    onClick: () => onNavigateTab('membership'),
                  },
                  {
                    id: 'my-wallet',
                    title: 'My Wallet',
                    subtitle: `Available balance: ${formatMoney(walletBalance)}`,
                    icon: Wallet,
                    onClick: () => setTab('wallet'),
                  },
                  {
                    id: 'my-wishlist',
                    title: 'My Wishlist',
                    subtitle: `${wishlistProducts.length} saved fashion item${wishlistProducts.length === 1 ? '' : 's'}`,
                    icon: Heart,
                    onClick: () => setTab('wishlist'),
                  },
                  {
                    id: 'apply-delivery-boy',
                    title: 'Apply for Delivery Boy',
                    subtitle:
                      isDeliveryApproved && deliveryCodeDisplay
                        ? `Status: Approved · ID ${deliveryCodeDisplay}`
                        : `Status: ${deliveryStatusText} · Uses ${customerCodeDisplay} (No OTP)`,
                    icon: Truck,
                    onClick: () => setTab('delivery'),
                  },
                  ...(isDeliveryApproved && deliveryCodeDisplay
                    ? [
                        {
                          id: 'delivery-dashboard',
                          title: 'Delivery Partner Dashboard',
                          subtitle: `Registered Delivery ID: ${deliveryCodeDisplay}`,
                          icon: ShieldCheck,
                          highlight: true,
                          onClick: () => (onOpenDeliveryDashboard ? onOpenDeliveryDashboard() : setTab('delivery')),
                        },
                      ]
                    : []),
                  {
                    id: 'payment-history',
                    title: 'Payment History',
                    subtitle: `${paymentTxns.length} transaction${paymentTxns.length === 1 ? '' : 's'} · Receipts & UPI logs`,
                    icon: Receipt,
                    onClick: () => setTab('payments'),
                  },
                  {
                    id: 'notifications',
                    title: 'Notifications',
                    subtitle: unreadCount > 0 ? `${unreadCount} unread alert${unreadCount === 1 ? '' : 's'}` : 'Order, delivery & offer updates',
                    icon: Bell,
                    onClick: () => setTab('notifications'),
                  },
                  {
                    id: 'help-support',
                    title: 'Help and Support',
                    subtitle: '24×7 customer care & support tickets',
                    icon: Headset,
                    onClick: () => setTab('support'),
                  },
                  ...(onShareApp
                    ? [
                        {
                          id: 'share-app',
                          title: 'Share NIMO App',
                          subtitle: 'Invite friends to NIMO FASHION',
                          icon: Share2,
                          onClick: onShareApp,
                        },
                      ]
                    : []),
                  {
                    id: 'logout',
                    title: 'Logout',
                    subtitle: 'Sign out safely from this device',
                    icon: LogOut,
                    danger: true,
                    onClick: onLogout,
                  },
                ].map((row) => {
                  const RowIcon = row.icon;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={row.onClick}
                      className={`w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        row.danger
                          ? 'hover:bg-[#FEF2F2] active:bg-[#FEE2E2]'
                          : row.highlight
                          ? 'bg-[#FFFBEB] hover:bg-[#FEF3C7]'
                          : 'hover:bg-[#F8FAFC] active:bg-[#F1F5F9]'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                            row.danger
                              ? 'bg-[#FEE2E2] text-[#DC2626]'
                              : row.highlight
                              ? 'bg-[#111111] text-[#FACC15]'
                              : 'bg-[#F1F3F6] text-[#2874F0]'
                          }`}
                        >
                          <RowIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-semibold ${
                              row.danger ? 'text-[#DC2626]' : 'text-[#212121]'
                            }`}
                          >
                            {row.title}
                          </p>
                          <p className="text-xs text-[#6B7280] truncate">{row.subtitle}</p>
                        </div>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 ${
                          row.danger ? 'text-[#DC2626]' : 'text-[#9CA3AF]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : settingsSubView === 'edit-profile' ? (
            <form
              onSubmit={handleUpdateProfile}
              className="bg-white border border-[#E4E7ED] rounded-lg p-5 sm:p-6 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#F0F2F5] pb-3">
                <button
                  type="button"
                  onClick={() => setSettingsSubView('menu')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2874F0] hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" /> Back to Settings
                </button>
                <span className="font-mono-num text-[11px] text-[#6B7280]">{customerCodeDisplay}</span>
              </div>

              <h3 className="font-display text-lg font-bold text-[#212121] flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-[#2874F0]" /> Edit Profile
              </h3>

              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Full Name</label>
                <input
                  required
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  className="w-full px-3 py-2.5 border border-[#D1D5DB] rounded-sm text-sm focus:outline-none focus:border-[#2874F0]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Gmail Address</label>
                <input
                  type="email"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  className="w-full px-3 py-2.5 border border-[#D1D5DB] rounded-sm text-sm focus:outline-none focus:border-[#2874F0]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Mobile Number</label>
                <input
                  type="tel"
                  value={profileForm.mobile}
                  onChange={(e) => setProfileForm({ ...profileForm, mobile: e.target.value })}
                  className="w-full px-3 py-2.5 border border-[#D1D5DB] rounded-sm text-sm focus:outline-none focus:border-[#2874F0]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer"
                >
                  Save Profile
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsSubView('menu')}
                  className="px-4 py-2.5 border border-[#D1D5DB] text-[#374151] font-semibold rounded-sm cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleChangePassword}
              className="bg-white border border-[#E4E7ED] rounded-lg p-5 sm:p-6 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#F0F2F5] pb-3">
                <button
                  type="button"
                  onClick={() => setSettingsSubView('menu')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2874F0] hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" /> Back to Settings
                </button>
                <span className="font-mono-num text-[11px] text-[#6B7280]">{customerCodeDisplay}</span>
              </div>

              <h3 className="font-display text-lg font-bold text-[#212121] flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#2874F0]" /> Change Password
              </h3>

              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Current Password</label>
                <input
                  type="password"
                  required
                  value={passwordForm.current_password}
                  onChange={(e) => setPasswordForm({ ...passwordForm, current_password: e.target.value })}
                  placeholder="Enter current password"
                  className="w-full px-3 py-2.5 border border-[#D1D5DB] rounded-sm text-sm focus:outline-none focus:border-[#2874F0]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">New Password (min 6 characters)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passwordForm.new_password}
                  onChange={(e) => setPasswordForm({ ...passwordForm, new_password: e.target.value })}
                  placeholder="Enter new password"
                  className="w-full px-3 py-2.5 border border-[#D1D5DB] rounded-sm text-sm focus:outline-none focus:border-[#2874F0]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-[#212121]">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passwordForm.confirm_password}
                  onChange={(e) => setPasswordForm({ ...passwordForm, confirm_password: e.target.value })}
                  placeholder="Re-enter new password"
                  className="w-full px-3 py-2.5 border border-[#D1D5DB] rounded-sm text-sm focus:outline-none focus:border-[#2874F0]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="px-5 py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {changingPassword ? 'Updating...' : 'Update Password'}
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsSubView('menu')}
                  className="px-4 py-2.5 border border-[#D1D5DB] text-[#374151] font-semibold rounded-sm cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {retryModal && (
        <UpiPaymentModal
          open
          title={`Order ${retryModal.order.order_number}`}
          referenceCode={retryModal.order.order_number}
          customerToken={customerToken}
          paymentIntent={retryModal.intent}
          customerName={customer.name}
          customerEmail={customer.email || undefined}
          customerMobile={customer.mobile || undefined}
          onClose={() => setRetryModal(null)}
          onPaymentVerified={async () => {
            await loadAccountData(customerToken);
            await onRefreshCustomer?.();
            onNotify(`Payment verified for Order ${retryModal.order.order_number}!`);
          }}
          onRetryPayment={async (nextApp, nextVpa) => {
            const res = await apiFetch<{ payment_intent: PaymentIntent }>(
              `/api/orders/${retryModal.order.id}/retry-payment`,
              {
                method: 'POST',
                token: customerToken,
                body: JSON.stringify({ upi_app: nextApp, upi_vpa: nextVpa }),
              }
            );
            setRetryModal({ order: retryModal.order, intent: res.payment_intent });
          }}
          onNotify={onNotify}
        />
      )}

      {receiptOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E4E7ED] rounded-xl w-full max-w-md overflow-hidden shadow-2xl text-xs">
            <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#FACC15]">
              <div className="flex items-center gap-2.5">
                <NimoLogo className="w-7 h-7" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#FACC15]">Tax & Payment Receipt</p>
                  <p className="font-mono-num font-bold text-sm">{receiptOrder.order_number}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiptOrder(null)}
                className="w-8 h-8 rounded-sm bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Customer</span>
                <span className="font-semibold text-[#212121]">{customer.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Payment Method</span>
                <span className="font-semibold">
                  {receiptOrder.payment_method} ({receiptOrder.payment_status})
                </span>
              </div>
              {receiptOrder.payment_txn_id && (
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Transaction ID</span>
                  <span className="font-mono-num font-semibold">{receiptOrder.payment_txn_id}</span>
                </div>
              )}
              <div className="border-t border-[#F0F2F5] pt-2 space-y-1">
                {receiptOrder.items.map((it) => (
                  <div key={it.id} className="flex justify-between">
                    <span className="text-[#4B5563]">
                      {it.product_name} ({it.size}) × {it.quantity}
                    </span>
                    <span className="font-mono-num font-semibold">{formatMoney(it.unit_price * it.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-[#F0F2F5] pt-2 space-y-1">
                <div className="flex justify-between text-[#4B5563]">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{formatMoney(receiptOrder.subtotal)}</span>
                </div>
                {receiptOrder.membership_discount > 0 && (
                  <div className="flex justify-between text-[#16A34A]">
                    <span>Membership Discount</span>
                    <span className="font-mono-num">−{formatMoney(receiptOrder.membership_discount)}</span>
                  </div>
                )}
                {receiptOrder.coupon_discount > 0 && (
                  <div className="flex justify-between text-[#16A34A]">
                    <span>Coupon ({receiptOrder.coupon_code})</span>
                    <span className="font-mono-num">−{formatMoney(receiptOrder.coupon_discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-[#F0F2F5]">
                  <span>Total Paid</span>
                  <span className="font-mono-num text-[#111111]">{formatMoney(receiptOrder.total_amount)}</span>
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2.5 border border-[#D1D5DB] font-semibold rounded-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print Receipt
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptOrder(null)}
                  className="flex-1 py-2.5 bg-[#111111] text-[#FACC15] font-bold rounded-sm cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
