import {
  BarChart3,
  Bell,
  CheckCircle2,
  CreditCard,
  Crown,
  Film,
  Headset,
  ImagePlus,
  LogOut,
  MessageSquareText,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  ShoppingBag,
  Tag,
  Ticket,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, formatMoney, formatShortDate, STUDIO_IMAGE_PRESETS, uploadWithProgress } from '../api';
import type {
  AdminUser,
  AutoCouponRule,
  Category,
  Coupon,
  CustomerUser,
  DeliveryApplication,
  DeliveryUser,
  LuckyWheelSegmentConfig,
  MembershipPlan,
  Offer,
  Order,
  PaymentTransaction,
  Product,
  ProductColor,
  ReelItem,
  ReturnRequest,
  Review,
  SiteSettings,
  SupportTicket,
} from '../types';
import { FashionImage, NimoLogo, NimoWordmark } from './BrandMark';

interface AdminPortalViewProps {
  adminToken: string | null;
  adminUser: AdminUser | null;
  onAdminAuth: (token: string, user: AdminUser) => void;
  onAdminLogout: () => void;
  onStorefrontDataChanged: () => void;
  onNotify: (msg: string) => void;
}

interface DashboardReport {
  summary: {
    total_orders: number;
    gross_revenue: number;
    collected_revenue: number;
    delivered_orders: number;
    cancelled_orders: number;
    total_customers: number;
    active_products: number;
    open_returns: number;
    open_tickets: number;
  };
  low_stock: { id: number; name: string; stock: number; price: number }[];
  status_breakdown: { status: string; count: number; revenue: number }[];
  category_sales: { category_name: string; units_sold: number; revenue: number }[];
}

const COLOR_HEX_MAP: Record<string, string> = {
  black: '#111111',
  obsidian: '#18181B',
  white: '#F8FAFC',
  ivory: '#F5F5F0',
  yellow: '#FACC15',
  gold: '#D97706',
  navy: '#1E3A8A',
  blue: '#2563EB',
  indigo: '#312E81',
  olive: '#4D5D3B',
  green: '#16A34A',
  grey: '#6B7280',
  gray: '#6B7280',
  beige: '#D6C7B2',
  sand: '#D4B483',
  brown: '#78350F',
  tan: '#B45309',
  red: '#DC2626',
  maroon: '#7F1D1D',
};

function parseColorsInput(raw: string): ProductColor[] {
  const names = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (names.length === 0) return [{ name: 'Black', hex: '#111111' }];
  return names.map((name) => ({
    name,
    hex: COLOR_HEX_MAP[name.toLowerCase()] || '#334155',
  }));
}

export function AdminPortalView({
  adminToken,
  adminUser,
  onAdminAuth,
  onAdminLogout,
  onStorefrontDataChanged,
  onNotify,
}: AdminPortalViewProps) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [setupName, setSetupName] = useState('NIMO Store Admin');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [section, setSection] = useState<
    | 'reports'
    | 'products'
    | 'orders'
    | 'payments'
    | 'returns'
    | 'customers'
    | 'offers'
    | 'delivery'
    | 'reels'
    | 'community'
    | 'settings'
  >('reports');

  const [report, setReport] = useState<DashboardReport | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'Pending' | 'Paid' | 'Failed'>('ALL');
  const [paymentAdminNote, setPaymentAdminNote] = useState<Record<string, string>>({});
  const [returnsList, setReturnsList] = useState<ReturnRequest[]>([]);
  const [customers, setCustomers] = useState<CustomerUser[]>([]);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [autoCouponRules, setAutoCouponRules] = useState<AutoCouponRule[]>([]);
  const [wheelSegments, setWheelSegments] = useState<LuckyWheelSegmentConfig[]>([]);
  const [deliveryBoys, setDeliveryBoys] = useState<DeliveryUser[]>([]);
  const [deliveryApps, setDeliveryApps] = useState<DeliveryApplication[]>([]);
  const [appRejectReason, setAppRejectReason] = useState<Record<number, string>>({});
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>({
    store_name: 'NIMO FASHION',
    support_email: 'support@nimofashion.com',
    support_phone: '+91 1800 419 6466',
    free_shipping_threshold: 999,
    standard_shipping_fee: 79,
    upi_merchant_vpa: 'nimofashion@okaxis',
    upi_merchant_name: 'NIMO FASHION',
    upi_qr_image_url: '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
    app_logo_url: '',
    allow_customer_reels: true,
  });

  // Add New Product state with multi-photo gallery upload
  const [newProduct, setNewProduct] = useState({
    name: '',
    brand: 'NIMO Studio',
    category_id: 1,
    description: '',
    price: '',
    compare_at_price: '',
    stock: '20',
    sizes: 'S,M,L,XL',
    colors: 'Black, White, Yellow',
    gallery: [STUDIO_IMAGE_PRESETS[1].url] as string[],
    is_featured: true,
    is_new_arrival: true,
    is_trending: true,
    is_best_seller: false,
  });
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [photoUploadPct, setPhotoUploadPct] = useState(0);

  // Edit Product modal state
  const [editingProduct, setEditingProduct] = useState<{
    id: number;
    name: string;
    brand: string;
    category_id: number;
    description: string;
    price: string;
    compare_at_price: string;
    stock: string;
    sizes: string;
    colors: string;
    gallery: string[];
    is_featured: boolean;
    is_new_arrival: boolean;
    is_trending: boolean;
    is_best_seller: boolean;
    is_active: boolean;
  } | null>(null);
  const [editPhotoUploadPct, setEditPhotoUploadPct] = useState(0);
  const [editUploadingPhotos, setEditUploadingPhotos] = useState(false);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newOffer, setNewOffer] = useState({
    title: '',
    subtitle: '',
    badge_text: 'SEASONAL SALE',
    discount_pct: '20',
    category_slug: '',
    banner_image: STUDIO_IMAGE_PRESETS[0].url,
  });
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    title: '',
    discount_type: 'percent' as 'percent' | 'flat' | 'wallet_cash',
    discount_value: '15',
    min_order_amount: '999',
  });
  const [vipCoupon, setVipCoupon] = useState({
    customer_id: '',
    title: 'Exclusive VIP Reward',
    discount_type: 'percent' as 'percent' | 'flat' | 'wallet_cash',
    discount_value: '20',
    min_order_amount: '799',
    max_discount: '500',
    expires_days: '14',
  });
  const [newPlan, setNewPlan] = useState({
    name: '',
    price: '499',
    discount_pct: '12',
    validity_days: '180',
    max_uses: '25',
    shipping_perk: 'Free shipping on all orders',
    description: 'Verified NIMO FASHION member discount card',
  });
  const [newBoy, setNewBoy] = useState({
    name: '',
    email: '',
    mobile: '',
    password: '',
    vehicle_info: '',
  });
  const [newReel, setNewReel] = useState({
    title: '',
    caption: '',
    media_url: STUDIO_IMAGE_PRESETS[5].url,
    product_id: '',
  });
  const [reelUploadPct, setReelUploadPct] = useState(0);
  const [reelUploading, setReelUploading] = useState(false);
  const [reelRejectReason, setReelRejectReason] = useState<Record<number, string>>({});
  const [broadcast, setBroadcast] = useState({ title: '', message: '', customer_id: '' });
  const [ticketReply, setTicketReply] = useState<Record<number, string>>({});

  useEffect(() => {
    apiFetch<{ configured: boolean }>('/api/admin/status')
      .then((res) => setConfigured(res.configured))
      .catch(() => setConfigured(true));
  }, []);

  const loadAllAdminData = async (token: string) => {
    try {
      const [
        rep,
        prod,
        cat,
        ord,
        pay,
        ret,
        cust,
        plans,
        off,
        coup,
        autoCoup,
        lw,
        boys,
        delApps,
        admReels,
        rev,
        sup,
        sett,
      ] = await Promise.all([
        apiFetch<DashboardReport>('/api/admin/dashboard', { token }),
        apiFetch<{ products: Product[] }>('/api/admin/products', { token }),
        apiFetch<{ categories: Category[] }>('/api/admin/categories', { token }),
        apiFetch<{ orders: Order[] }>('/api/admin/orders', { token }),
        apiFetch<{ transactions: PaymentTransaction[] }>('/api/admin/payments', { token }),
        apiFetch<{ returns: ReturnRequest[] }>('/api/admin/returns', { token }),
        apiFetch<{ customers: CustomerUser[] }>('/api/admin/customers', { token }),
        apiFetch<{ plans: MembershipPlan[] }>('/api/admin/membership-plans', { token }),
        apiFetch<{ offers: Offer[] }>('/api/admin/offers', { token }),
        apiFetch<{ coupons: Coupon[] }>('/api/admin/coupons', { token }),
        apiFetch<{ rules: AutoCouponRule[] }>('/api/admin/auto-coupons', { token }),
        apiFetch<{ segments: LuckyWheelSegmentConfig[] }>('/api/admin/lucky-wheel', { token }),
        apiFetch<{ delivery_boys: DeliveryUser[] }>('/api/admin/delivery-boys', { token }),
        apiFetch<{ applications: DeliveryApplication[] }>('/api/admin/delivery-applications', { token }),
        apiFetch<{ reels: ReelItem[] }>('/api/admin/reels', { token }),
        apiFetch<{ reviews: Review[] }>('/api/admin/reviews', { token }),
        apiFetch<{ tickets: SupportTicket[] }>('/api/admin/support', { token }),
        apiFetch<{ settings: SiteSettings }>('/api/admin/settings', { token }),
      ]);

      setReport(rep);
      setProducts(prod.products);
      setCategories(cat.categories);
      if (cat.categories[0]) {
        setNewProduct((p) => ({
          ...p,
          category_id: cat.categories.some((c) => c.id === p.category_id) ? p.category_id : cat.categories[0].id,
        }));
      }
      setOrders(ord.orders);
      setPayments(pay.transactions);
      setReturnsList(ret.returns);
      setCustomers(cust.customers);
      if (cust.customers[0]) {
        setVipCoupon((v) => (v.customer_id ? v : { ...v, customer_id: String(cust.customers[0].id) }));
      }
      setMembershipPlans(plans.plans);
      setOffers(off.offers);
      setCoupons(coup.coupons);
      setAutoCouponRules(autoCoup.rules || []);
      setWheelSegments(lw.segments);
      setDeliveryBoys(boys.delivery_boys);
      setDeliveryApps(delApps.applications || []);
      setReels(admReels.reels);
      setReviews(rev.reviews);
      setTickets(sup.tickets);
      setSiteSettings(sett.settings);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load admin data.');
    }
  };

  useEffect(() => {
    if (adminToken) loadAllAdminData(adminToken);
  }, [adminToken]);

  const handleAdminBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: AdminUser }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ name: setupName, email: authEmail, password: authPassword }),
      });
      setConfigured(true);
      onAdminAuth(res.token, res.user);
      onNotify('Admin account claimed and signed in.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Bootstrap failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: AdminUser }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: authEmail, password: authPassword }),
      });
      onAdminAuth(res.token, res.user);
      onNotify('Admin Console unlocked.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid admin credentials.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleMultiPhotoUpload = async (
    files: FileList | null,
    target: 'new' | 'edit'
  ) => {
    if (!files || files.length === 0 || !adminToken) return;
    const validFiles = Array.from(files).slice(0, 8);
    const fd = new FormData();
    validFiles.forEach((f) => fd.append('files', f));

    if (target === 'new') {
      setUploadingPhotos(true);
      setPhotoUploadPct(0);
    } else {
      setEditUploadingPhotos(true);
      setEditPhotoUploadPct(0);
    }

    try {
      const res = await uploadWithProgress<{ urls: string[] }>(
        '/api/admin/upload',
        fd,
        adminToken,
        (pct) => (target === 'new' ? setPhotoUploadPct(pct) : setEditPhotoUploadPct(pct))
      );
      if (target === 'new') {
        setNewProduct((prev) => ({
          ...prev,
          gallery: Array.from(new Set([...prev.gallery, ...res.urls])),
        }));
      } else {
        setEditingProduct((prev) =>
          prev
            ? {
                ...prev,
                gallery: Array.from(new Set([...prev.gallery, ...res.urls])),
              }
            : null
        );
      }
      onNotify(`${res.urls.length} photo(s) uploaded.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhotos(false);
      setEditUploadingPhotos(false);
    }
  };

  const handleAdminReelFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !adminToken) return;
    const file = files[0];
    const fd = new FormData();
    fd.append('files', file);
    setReelUploading(true);
    setReelUploadPct(0);
    try {
      const res = await uploadWithProgress<{ urls: string[] }>(
        '/api/admin/upload?type=reel',
        fd,
        adminToken,
        setReelUploadPct
      );
      if (res.urls[0]) {
        setNewReel((prev) => ({ ...prev, media_url: res.urls[0] }));
        onNotify('Reel video/media uploaded. Complete title & publish.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reel upload failed.');
    } finally {
      setReelUploading(false);
    }
  };

  if (!adminToken || !adminUser) {
    return (
      <section className="max-w-md mx-auto px-4 py-10">
        <div className="bg-white border border-[#E4E7ED] rounded-lg overflow-hidden shadow-xs">
          <div className="bg-[#111111] text-white p-6 space-y-3 border-b-2 border-[#FACC15]">
            <div className="flex items-center justify-between gap-2">
              <NimoWordmark compact variant="light" />
              <span className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-[#FACC15] font-semibold">
                <Shield className="w-3.5 h-3.5" /> Admin
              </span>
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold">
                {configured === false ? 'Claim Admin Account' : 'Admin Console Login'}
              </h1>
              <p className="text-xs text-[#D4D4D8] mt-1">
                {configured === false
                  ? 'Set your Admin Gmail and password (min 8 characters).'
                  : 'Sign in with your configured Admin Gmail and password without OTP.'}
              </p>
            </div>
          </div>

          <form onSubmit={configured === false ? handleAdminBootstrap : handleAdminLogin} className="p-6 space-y-4">
            {authError && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] rounded-sm">
                {authError}
              </div>
            )}
            {configured === false && (
              <div className="space-y-1">
                <label className="text-xs font-semibold">Admin Name</label>
                <input
                  required
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-sm"
                />
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-semibold">Admin Gmail</label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="admin@gmail.com"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">Password</label>
              <input
                type="password"
                required
                minLength={configured === false ? 8 : 1}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 bg-[#111111] text-[#FACC15] text-sm font-bold rounded-sm hover:bg-[#18181B] cursor-pointer"
            >
              {authBusy ? 'Verifying...' : configured === false ? 'Claim & Enter Admin Panel' : 'Sign In to Admin Panel'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  const pendingPaymentsCount = payments.filter((p) => p.status === 'Pending').length;
  const pendingReelsCount = reels.filter((r) => r.status === 'pending').length;
  const pendingDeliveryAppsCount = deliveryApps.filter((a) => a.status === 'PENDING').length;
  const filteredPayments =
    paymentFilter === 'ALL' ? payments : payments.filter((p) => p.status === paymentFilter);

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-5">
      <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <NimoLogo className="w-11 h-11 shrink-0" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2874F0]">
              NIMO FASHION Admin ({adminUser.email})
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#212121]">Store Operations Dashboard</h1>
          </div>
        </div>
        <button
          type="button"
          onClick={onAdminLogout}
          className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#D1D5DB] text-xs font-semibold rounded-sm hover:border-[#DC2626] hover:text-[#DC2626] cursor-pointer self-start"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out Admin
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'reports', label: 'Analytics', icon: BarChart3 },
          { id: 'products', label: 'Products & Categories', icon: ShoppingBag },
          { id: 'orders', label: `Orders (${orders.length})`, icon: Package },
          {
            id: 'payments',
            label: pendingPaymentsCount > 0 ? `UPI Payments (${pendingPaymentsCount} Pending)` : 'UPI Payments',
            icon: CreditCard,
          },
          { id: 'returns', label: `Returns (${returnsList.length})`, icon: RotateCcw },
          { id: 'customers', label: `Customers & Plans (${customers.length})`, icon: Users },
          { id: 'offers', label: 'Banners, Coupons & Wheel', icon: Tag },
          {
            id: 'delivery',
            label:
              pendingDeliveryAppsCount > 0 ? `Delivery (${pendingDeliveryAppsCount} Pending)` : 'Delivery Boys',
            icon: Truck,
          },
          {
            id: 'reels',
            label: pendingReelsCount > 0 ? `Reels (${pendingReelsCount} Pending)` : `Reels (${reels.length})`,
            icon: Film,
          },
          { id: 'community', label: 'Reviews, Alerts & Support', icon: Headset },
          { id: 'settings', label: 'Settings', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id as typeof section)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                section === item.id ? 'bg-[#111111] text-[#FACC15]' : 'bg-white border border-[#E4E7ED] text-[#4B5563]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 1. Analytics */}
      {section === 'reports' && report && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Gross Revenue', value: formatMoney(report.summary.gross_revenue) },
              { label: 'Collected Revenue', value: formatMoney(report.summary.collected_revenue) },
              { label: 'Total Orders', value: String(report.summary.total_orders) },
              { label: 'Customers', value: String(report.summary.total_customers) },
              {
                label: 'Open Returns / Tickets',
                value: `${report.summary.open_returns} / ${report.summary.open_tickets}`,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-[#E4E7ED] rounded-lg p-4 space-y-1">
                <p className="text-xs text-[#6B7280]">{kpi.label}</p>
                <p className="font-mono-num text-xl font-bold text-[#212121]">{kpi.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#212121]">Category Sales Breakdown</h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#F0F2F5] text-left text-[#6B7280]">
                    <th className="py-2">Category</th>
                    <th className="py-2 text-right">Units</th>
                    <th className="py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F8FAFC]">
                  {report.category_sales.map((c) => (
                    <tr key={c.category_name}>
                      <td className="py-2.5 font-medium">{c.category_name}</td>
                      <td className="py-2.5 text-right font-mono-num">{c.units_sold}</td>
                      <td className="py-2.5 text-right font-mono-num font-semibold">{formatMoney(c.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#212121]">Low Stock Alerts</h3>
              {report.low_stock.length === 0 ? (
                <p className="text-xs text-[#6B7280]">All items have healthy stock levels.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#F0F2F5] text-left text-[#6B7280]">
                      <th className="py-2">Product</th>
                      <th className="py-2 text-right">Price</th>
                      <th className="py-2 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F8FAFC]">
                    {report.low_stock.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 font-medium">{item.name}</td>
                        <td className="py-2.5 text-right font-mono-num">{formatMoney(item.price)}</td>
                        <td className="py-2.5 text-right font-mono-num text-[#DC2626] font-bold">{item.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Products & Categories */}
      {section === 'products' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-5">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newProduct.gallery.length === 0) {
                  onNotify('Please upload or add at least one product photo.');
                  return;
                }
                try {
                  await apiFetch('/api/admin/products', {
                    method: 'POST',
                    token: adminToken,
                    body: JSON.stringify({
                      name: newProduct.name,
                      brand: newProduct.brand,
                      category_id: Number(newProduct.category_id),
                      description: newProduct.description,
                      price: Number(newProduct.price),
                      compare_at_price: newProduct.compare_at_price ? Number(newProduct.compare_at_price) : null,
                      stock: Number(newProduct.stock),
                      sizes: newProduct.sizes
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                      colors: parseColorsInput(newProduct.colors),
                      image_url: newProduct.gallery[0],
                      gallery: newProduct.gallery,
                      is_featured: newProduct.is_featured,
                      is_new_arrival: newProduct.is_new_arrival,
                      is_trending: newProduct.is_trending,
                      is_best_seller: newProduct.is_best_seller,
                    }),
                  });
                  setNewProduct((prev) => ({
                    ...prev,
                    name: '',
                    description: '',
                    price: '',
                    compare_at_price: '',
                    gallery: [STUDIO_IMAGE_PRESETS[1].url],
                  }));
                  onNotify('Product published.');
                  loadAllAdminData(adminToken);
                  onStorefrontDataChanged();
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Unable to create product.');
                }
              }}
              className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs"
            >
              <h3 className="text-sm font-bold text-[#212121] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#2874F0]" /> Add New Product
              </h3>
              <input
                required
                placeholder="Product Name *"
                value={newProduct.name}
                onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Brand"
                  value={newProduct.brand}
                  onChange={(e) => setNewProduct({ ...newProduct, brand: e.target.value })}
                  className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <select
                  value={newProduct.category_id}
                  onChange={(e) => setNewProduct({ ...newProduct, category_id: Number(e.target.value) })}
                  className="px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={2}
                placeholder="Description *"
                value={newProduct.description}
                onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="Price (₹) *"
                  value={newProduct.price}
                  onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="MRP (₹)"
                  value={newProduct.compare_at_price}
                  onChange={(e) => setNewProduct({ ...newProduct, compare_at_price: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  required
                  type="number"
                  placeholder="Stock *"
                  value={newProduct.stock}
                  onChange={(e) => setNewProduct({ ...newProduct, stock: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Sizes (S,M,L,XL)"
                  value={newProduct.sizes}
                  onChange={(e) => setNewProduct({ ...newProduct, sizes: e.target.value })}
                  className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  placeholder="Colors (Black, White)"
                  value={newProduct.colors}
                  onChange={(e) => setNewProduct({ ...newProduct, colors: e.target.value })}
                  className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>

              {/* Multi-Photo Upload Section */}
              <div className="border border-dashed border-[#CBD5E1] rounded-md p-3 space-y-2.5 bg-[#F8FAFC]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#212121] flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5 text-[#2874F0]" /> Product Photos ({newProduct.gallery.length})
                  </span>
                  <label className="px-2.5 py-1 bg-[#111111] text-[#FACC15] font-semibold rounded-sm cursor-pointer">
                    + Upload Photos
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleMultiPhotoUpload(e.target.files, 'new');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {uploadingPhotos && (
                  <div className="space-y-1">
                    <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                      <div className="h-full bg-[#2874F0]" style={{ width: `${photoUploadPct}%` }} />
                    </div>
                    <p className="text-[11px] text-[#2874F0]">Uploading photos ({photoUploadPct}%)...</p>
                  </div>
                )}

                <div className="grid grid-cols-4 gap-2">
                  {newProduct.gallery.map((imgUrl, idx) => (
                    <div key={`${imgUrl}-${idx}`} className="relative group border border-[#E4E7ED] rounded-sm overflow-hidden bg-white">
                      <FashionImage src={imgUrl} alt={`Photo ${idx + 1}`} className="w-full aspect-square object-cover" />
                      {idx === 0 && (
                        <span className="absolute bottom-0 inset-x-0 bg-[#111111]/85 text-[#FACC15] text-[9px] text-center py-0.5 font-bold">
                          Primary
                        </span>
                      )}
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewProduct((prev) => ({
                              ...prev,
                              gallery: [imgUrl, ...prev.gallery.filter((_, i) => i !== idx)],
                            }))
                          }
                          className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] text-center py-0.5 opacity-0 group-hover:opacity-100 cursor-pointer"
                        >
                          Make Primary
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setNewProduct((prev) => ({
                            ...prev,
                            gallery: prev.gallery.filter((_, i) => i !== idx),
                          }))
                        }
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-[#DC2626] text-white flex items-center justify-center cursor-pointer"
                        aria-label="Remove photo"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <select
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setNewProduct((prev) => ({
                      ...prev,
                      gallery: Array.from(new Set([...prev.gallery, e.target.value])),
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm bg-white text-[11px]"
                >
                  <option value="">+ Add Studio Preset Image...</option>
                  {STUDIO_IMAGE_PRESETS.map((img) => (
                    <option key={img.url} value={img.url}>
                      {img.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-3 text-[11px]">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newProduct.is_featured}
                    onChange={(e) => setNewProduct({ ...newProduct, is_featured: e.target.checked })}
                  />
                  Featured
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newProduct.is_new_arrival}
                    onChange={(e) => setNewProduct({ ...newProduct, is_new_arrival: e.target.checked })}
                  />
                  New Arrival
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newProduct.is_trending}
                    onChange={(e) => setNewProduct({ ...newProduct, is_trending: e.target.checked })}
                  />
                  Trending
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newProduct.is_best_seller}
                    onChange={(e) => setNewProduct({ ...newProduct, is_best_seller: e.target.checked })}
                  />
                  Best Seller
                </label>
              </div>
              <button type="submit" className="w-full py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
                Publish Product
              </button>
            </form>

            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#212121]">Categories ({categories.length})</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch('/api/admin/categories', {
                      method: 'POST',
                      token: adminToken,
                      body: JSON.stringify({ name: newCategoryName }),
                    });
                    setNewCategoryName('');
                    onNotify('Category added.');
                    loadAllAdminData(adminToken);
                    onStorefrontDataChanged();
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Failed to add category.');
                  }
                }}
                className="flex gap-2"
              >
                <input
                  required
                  placeholder="New category name"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="flex-1 px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <button type="submit" className="px-4 py-2 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
                  Add
                </button>
              </form>
              <div className="divide-y divide-[#F0F2F5] max-h-48 overflow-y-auto">
                {categories.map((cat) => (
                  <div key={cat.id} className="py-1.5 flex items-center justify-between">
                    <span className="font-medium text-[#212121]">{cat.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/admin/categories/${cat.id}`, { method: 'DELETE', token: adminToken });
                          onNotify('Category deleted.');
                          loadAllAdminData(adminToken);
                          onStorefrontDataChanged();
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Cannot delete category with active products.');
                        }
                      }}
                      className="text-[#DC2626] hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-[#E4E7ED] rounded-lg p-5 overflow-x-auto">
            <h3 className="text-sm font-bold text-[#212121] mb-3">Catalog Inventory ({products.length})</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#F0F2F5] text-left text-[#6B7280]">
                  <th className="py-2">Product</th>
                  <th className="py-2">Price (₹)</th>
                  <th className="py-2">Stock</th>
                  <th className="py-2">Flags</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F8FAFC]">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <FashionImage
                          src={p.image_url}
                          alt={p.name}
                          className="w-10 h-10 rounded-sm object-cover shrink-0 border border-[#E4E7ED]"
                        />
                        <div>
                          <p className="font-semibold text-[#212121]">{p.name}</p>
                          <p className="text-[11px] text-[#6B7280]">
                            {p.brand} · {p.category_name} · {p.gallery.length} photo{p.gallery.length === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        defaultValue={p.price}
                        onBlur={async (e) => {
                          const val = Number(e.target.value);
                          if (val > 0 && val !== p.price) {
                            await apiFetch(`/api/admin/products/${p.id}`, {
                              method: 'PUT',
                              token: adminToken,
                              body: JSON.stringify({ price: val }),
                            });
                            onStorefrontDataChanged();
                          }
                        }}
                        className="w-20 px-2 py-1 font-mono-num border border-[#D1D5DB] rounded-sm"
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        defaultValue={p.stock}
                        onBlur={async (e) => {
                          const val = Number(e.target.value);
                          if (val >= 0 && val !== p.stock) {
                            await apiFetch(`/api/admin/products/${p.id}`, {
                              method: 'PUT',
                              token: adminToken,
                              body: JSON.stringify({ stock: val }),
                            });
                            onStorefrontDataChanged();
                          }
                        }}
                        className="w-16 px-2 py-1 font-mono-num border border-[#D1D5DB] rounded-sm"
                      />
                    </td>
                    <td className="py-2.5 pr-3 space-x-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/products/${p.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ is_trending: !p.is_trending }),
                          });
                          loadAllAdminData(adminToken);
                          onStorefrontDataChanged();
                        }}
                        className={`px-2 py-0.5 border rounded-sm cursor-pointer ${
                          p.is_trending ? 'border-[#2874F0] text-[#2874F0] bg-[#EFF5FF]' : 'border-[#D1D5DB] text-[#6B7280]'
                        }`}
                      >
                        Trending
                      </button>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct({
                              id: p.id,
                              name: p.name,
                              brand: p.brand,
                              category_id: p.category_id,
                              description: p.description,
                              price: String(p.price),
                              compare_at_price: p.compare_at_price ? String(p.compare_at_price) : '',
                              stock: String(p.stock),
                              sizes: p.sizes.join(','),
                              colors: p.colors.map((c) => c.name).join(', '),
                              gallery: p.gallery.length ? [...p.gallery] : [p.image_url],
                              is_featured: p.is_featured,
                              is_new_arrival: p.is_new_arrival,
                              is_trending: p.is_trending,
                              is_best_seller: p.is_best_seller,
                              is_active: p.is_active,
                            })
                          }
                          className="p-1.5 border border-[#D1D5DB] rounded-sm text-[#2874F0] hover:bg-[#EFF5FF] cursor-pointer"
                          title="Edit product details & photos"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/products/${p.id}`, {
                              method: 'PUT',
                              token: adminToken,
                              body: JSON.stringify({ is_active: !p.is_active }),
                            });
                            loadAllAdminData(adminToken);
                            onStorefrontDataChanged();
                          }}
                          className={`px-2 py-1 border rounded-sm cursor-pointer ${
                            p.is_active ? 'border-[#16A34A] text-[#16A34A]' : 'border-[#DC2626] text-[#DC2626]'
                          }`}
                        >
                          {p.is_active ? 'Active' : 'Archived'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await apiFetch<{ ok: boolean; archived_instead?: boolean }>(
                              `/api/admin/products/${p.id}?hard=true`,
                              { method: 'DELETE', token: adminToken }
                            );
                            onNotify(
                              res.archived_instead
                                ? 'Product has existing order history so it was archived instead.'
                                : 'Product deleted permanently.'
                            );
                            loadAllAdminData(adminToken);
                            onStorefrontDataChanged();
                          }}
                          className="p-1.5 border border-[#FECACA] text-[#DC2626] rounded-sm hover:bg-[#FEF2F2] cursor-pointer"
                          title="Delete product"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Orders & Dispatch */}
      {section === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white border border-[#E4E7ED] rounded-lg p-10 text-center text-sm text-[#6B7280]">
              No customer orders yet.
            </div>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0F2F5] pb-3">
                  <div>
                    <p className="font-mono-num text-sm font-bold text-[#212121]">
                      {order.order_number} · {formatMoney(order.total_amount)}
                    </p>
                    <p className="text-[#6B7280]">
                      {order.customer_name} ({order.customer_email || order.customer_mobile}) · {order.payment_method} (
                      {order.payment_status}) {order.payment_txn_id ? `· ${order.payment_txn_id}` : ''} ·{' '}
                      {formatShortDate(order.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={order.status}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/orders/${order.id}`, {
                          method: 'PATCH',
                          token: adminToken,
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        onNotify(`Order ${order.order_number} updated.`);
                        loadAllAdminData(adminToken);
                      }}
                      className="px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm bg-white font-semibold"
                    >
                      {['Placed', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].map(
                        (st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        )
                      )}
                    </select>
                    <select
                      value={order.payment_status}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/orders/${order.id}`, {
                          method: 'PATCH',
                          token: adminToken,
                          body: JSON.stringify({ payment_status: e.target.value }),
                        });
                        loadAllAdminData(adminToken);
                      }}
                      className="px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm bg-white"
                    >
                      {['Pending', 'Paid', 'Failed', 'Refunded'].map((ps) => (
                        <option key={ps} value={ps}>
                          Pay: {ps}
                        </option>
                      ))}
                    </select>
                    <select
                      value={order.delivery_boy_id ?? ''}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/orders/${order.id}`, {
                          method: 'PATCH',
                          token: adminToken,
                          body: JSON.stringify({
                            delivery_boy_id: e.target.value ? Number(e.target.value) : null,
                          }),
                        });
                        onNotify('Delivery partner assigned.');
                        loadAllAdminData(adminToken);
                      }}
                      className="px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm bg-white"
                    >
                      <option value="">Assign Delivery Boy...</option>
                      {deliveryBoys.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.delivery_boy_code ? `${b.delivery_boy_code} · ` : ''}
                          {b.name} ({b.mobile})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="text-[#4B5563]">
                  Deliver to: {order.shipping_address.full_name}, {order.shipping_address.line1},{' '}
                  {order.shipping_address.city}, {order.shipping_address.state} {order.shipping_address.postal_code}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* 4. UPI Payments Verification Desk */}
      {section === 'payments' && (
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0F2F5] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#212121]">UPI Payment Verification & Gateway Ledger</h3>
              <p className="text-[#6B7280]">
                Verify pending UPI transfers for customer orders and membership card purchases, or inspect gateway settlements.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(['ALL', 'Pending', 'Paid', 'Failed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPaymentFilter(st)}
                  className={`px-3 py-1.5 rounded-sm font-semibold cursor-pointer ${
                    paymentFilter === st
                      ? 'bg-[#111111] text-[#FACC15]'
                      : 'border border-[#E4E7ED] text-[#4B5563]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {filteredPayments.length === 0 ? (
            <p className="text-[#6B7280] py-6 text-center">No payment transactions matching filter.</p>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {filteredPayments.map((txn) => (
                <div key={txn.id} className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num font-bold text-sm text-[#212121]">{txn.txn_id}</span>
                      <span className="font-mono-num text-[#2874F0] font-semibold">
                        {txn.reference_type.toUpperCase()} · {txn.reference_code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-sm font-bold ${
                          txn.status === 'Paid'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : txn.status === 'Failed'
                            ? 'bg-[#FEE2E2] text-[#B91C1C]'
                            : 'bg-[#FEF9C3] text-[#854D0E]'
                        }`}
                      >
                        {txn.status}
                      </span>
                    </div>
                    <p className="text-[#4B5563]">
                      Customer: <strong>{txn.customer_name}</strong> ({txn.customer_email || txn.customer_mobile}) ·{' '}
                      {txn.upi_app} {txn.upi_vpa ? `(${txn.upi_vpa})` : ''} · {txn.gateway_name} ·{' '}
                      <strong className="font-mono-num text-[#212121]">{formatMoney(txn.amount)}</strong>
                    </p>
                    <p className="text-[11px] text-[#6B7280]">
                      Created {formatShortDate(txn.created_at)}
                      {txn.gateway_payment_id ? ` · UTR / Payment Ref: ${txn.gateway_payment_id}` : ''}
                      {txn.verified_by ? ` · Verified by ${txn.verified_by}` : ''}
                      {txn.failure_reason ? ` · Failure: ${txn.failure_reason}` : ''}
                    </p>
                  </div>

                  {txn.status !== 'Paid' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        placeholder="Verification / UTR note (optional)"
                        value={paymentAdminNote[txn.txn_id] ?? ''}
                        onChange={(e) =>
                          setPaymentAdminNote((prev) => ({ ...prev, [txn.txn_id]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm w-48"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/payments/${encodeURIComponent(txn.txn_id)}/verify`, {
                            method: 'POST',
                            token: adminToken,
                            body: JSON.stringify({
                              action: 'approve',
                              note: paymentAdminNote[txn.txn_id] || 'Verified via Admin UPI Desk',
                            }),
                          });
                          onNotify(`Payment ${txn.txn_id} verified & marked Paid.`);
                          loadAllAdminData(adminToken);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#16A34A] text-white font-semibold rounded-sm cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verify & Mark Paid
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/payments/${encodeURIComponent(txn.txn_id)}/verify`, {
                            method: 'POST',
                            token: adminToken,
                            body: JSON.stringify({
                              action: 'fail',
                              note: paymentAdminNote[txn.txn_id] || 'Payment could not be reconciled.',
                            }),
                          });
                          onNotify(`Payment ${txn.txn_id} marked Failed.`);
                          loadAllAdminData(adminToken);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#FECACA] text-[#DC2626] font-semibold rounded-sm cursor-pointer hover:bg-[#FEF2F2]"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Mark Failed
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. Returns & Refunds */}
      {section === 'returns' && (
        <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-[#212121]">Returns & Refund Requests ({returnsList.length})</h3>
          {returnsList.length === 0 ? (
            <p className="text-[#6B7280]">No return requests submitted yet.</p>
          ) : (
            <div className="divide-y divide-[#F0F2F5]">
              {returnsList.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-mono-num font-bold text-[#212121]">
                      {r.order_number} · {r.customer_name} · {formatMoney(r.refund_amount)}
                    </p>
                    <p className="text-[#4B5563]">
                      Reason: {r.reason} · Preferred: {r.resolution.replace('_', ' ')}
                    </p>
                  </div>
                  <select
                    value={r.status}
                    onChange={async (e) => {
                      await apiFetch(`/api/admin/returns/${r.id}`, {
                        method: 'PATCH',
                        token: adminToken,
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      onNotify(`Return updated to ${e.target.value}.`);
                      loadAllAdminData(adminToken);
                    }}
                    className="px-3 py-1.5 border border-[#D1D5DB] rounded-sm bg-white font-semibold"
                  >
                    {['Requested', 'Approved', 'Picked Up', 'Refunded', 'Rejected'].map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. Customers, Membership Plans & One-Time VIP Coupons */}
      {section === 'customers' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Membership Plans CRUD */}
            <div className="lg:col-span-7 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#212121] flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-[#FACC15]" /> Membership Plans ({membershipPlans.length})
                </h3>
                <span className="text-[11px] font-semibold text-[#6B7280]">
                  Lowest plan price: ₹151 (Online Payment + Admin Verification Required)
                </span>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (Number(newPlan.price) < 151) {
                    onNotify('Minimum membership plan price is ₹151. Free memberships are disabled.');
                    return;
                  }
                  try {
                    await apiFetch('/api/admin/membership-plans', {
                      method: 'POST',
                      token: adminToken,
                      body: JSON.stringify({
                        name: newPlan.name,
                        price: Number(newPlan.price),
                        discount_pct: Number(newPlan.discount_pct),
                        validity_days: Number(newPlan.validity_days),
                        max_uses: Number(newPlan.max_uses),
                        shipping_perk: newPlan.shipping_perk,
                        description: newPlan.description,
                      }),
                    });
                    setNewPlan((prev) => ({ ...prev, name: '' }));
                    onNotify('Membership plan created.');
                    loadAllAdminData(adminToken);
                    onStorefrontDataChanged();
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Unable to create membership plan.');
                  }
                }}
                className="grid grid-cols-2 sm:grid-cols-6 gap-2 border-b border-[#F0F2F5] pb-4"
              >
                <input
                  required
                  placeholder="Plan Name (e.g. Platinum)"
                  value={newPlan.name}
                  onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
                  className="col-span-2 px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  required
                  type="number"
                  min={151}
                  placeholder="Price ₹ (min 151)"
                  value={newPlan.price}
                  onChange={(e) => setNewPlan({ ...newPlan, price: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  required
                  type="number"
                  placeholder="Disc %"
                  value={newPlan.discount_pct}
                  onChange={(e) => setNewPlan({ ...newPlan, discount_pct: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  required
                  type="number"
                  placeholder="Days"
                  value={newPlan.validity_days}
                  onChange={(e) => setNewPlan({ ...newPlan, validity_days: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  required
                  type="number"
                  placeholder="Max Uses"
                  value={newPlan.max_uses}
                  onChange={(e) => setNewPlan({ ...newPlan, max_uses: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  placeholder="Shipping perk"
                  value={newPlan.shipping_perk}
                  onChange={(e) => setNewPlan({ ...newPlan, shipping_perk: e.target.value })}
                  className="col-span-2 sm:col-span-4 px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <button
                  type="submit"
                  className="col-span-2 py-2 bg-[#111111] text-[#FACC15] font-bold rounded-sm cursor-pointer"
                >
                  + Add Plan
                </button>
              </form>

              <div className="divide-y divide-[#F0F2F5]">
                {membershipPlans.map((plan) => (
                  <div key={plan.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#212121]">{plan.name}</p>
                      <p className="text-[11px] text-[#6B7280]">{plan.shipping_perk || plan.description}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="text-[11px] text-[#6B7280]">₹</label>
                      <input
                        type="number"
                        min={151}
                        defaultValue={plan.price}
                        onBlur={async (e) => {
                          const val = Number(e.target.value);
                          if (val < 151) {
                            onNotify('Minimum membership plan price is ₹151.');
                            e.target.value = String(plan.price);
                            return;
                          }
                          if (val !== plan.price) {
                            try {
                              await apiFetch(`/api/admin/membership-plans/${plan.id}`, {
                                method: 'PUT',
                                token: adminToken,
                                body: JSON.stringify({ price: val }),
                              });
                              loadAllAdminData(adminToken);
                              onStorefrontDataChanged();
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Unable to update plan price.');
                              e.target.value = String(plan.price);
                            }
                          }
                        }}
                        className="w-16 px-1.5 py-1 border border-[#D1D5DB] rounded-sm font-mono-num"
                      />
                      <label className="text-[11px] text-[#6B7280]">%</label>
                      <input
                        type="number"
                        defaultValue={plan.discount_pct}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/membership-plans/${plan.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ discount_pct: Number(e.target.value) }),
                          });
                          onStorefrontDataChanged();
                        }}
                        className="w-12 px-1.5 py-1 border border-[#D1D5DB] rounded-sm font-mono-num"
                      />
                      <label className="text-[11px] text-[#6B7280]">Days</label>
                      <input
                        type="number"
                        defaultValue={plan.validity_days}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/membership-plans/${plan.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ validity_days: Number(e.target.value) }),
                          });
                        }}
                        className="w-14 px-1.5 py-1 border border-[#D1D5DB] rounded-sm font-mono-num"
                      />
                      <label className="text-[11px] text-[#6B7280]">Uses</label>
                      <input
                        type="number"
                        defaultValue={plan.max_uses}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/membership-plans/${plan.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ max_uses: Number(e.target.value) }),
                          });
                        }}
                        className="w-12 px-1.5 py-1 border border-[#D1D5DB] rounded-sm font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/membership-plans/${plan.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ is_active: !plan.is_active }),
                          });
                          loadAllAdminData(adminToken);
                          onStorefrontDataChanged();
                        }}
                        className={`px-2 py-1 border rounded-sm cursor-pointer ${
                          plan.is_active ? 'border-[#16A34A] text-[#16A34A]' : 'border-[#DC2626] text-[#DC2626]'
                        }`}
                      >
                        {plan.is_active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/membership-plans/${plan.id}`, {
                            method: 'DELETE',
                            token: adminToken,
                          });
                          onNotify('Membership plan removed.');
                          loadAllAdminData(adminToken);
                          onStorefrontDataChanged();
                        }}
                        className="text-[#DC2626] p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Issue One-Time VIP Coupon to Selected Customer */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!vipCoupon.customer_id) {
                  onNotify('Select a customer first.');
                  return;
                }
                try {
                  const res = await apiFetch<{ coupon: Coupon }>('/api/admin/coupons/issue', {
                    method: 'POST',
                    token: adminToken,
                    body: JSON.stringify({
                      customer_id: Number(vipCoupon.customer_id),
                      title: vipCoupon.title,
                      discount_type: vipCoupon.discount_type,
                      discount_value: Number(vipCoupon.discount_value),
                      min_order_amount: Number(vipCoupon.min_order_amount),
                      max_discount: vipCoupon.max_discount ? Number(vipCoupon.max_discount) : null,
                      expires_days: Number(vipCoupon.expires_days),
                    }),
                  });
                  onNotify(`One-time coupon ${res.coupon.code} issued & sent to customer.`);
                  loadAllAdminData(adminToken);
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Unable to issue coupon.');
                }
              }}
              className="lg:col-span-5 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs"
            >
              <h3 className="text-sm font-bold text-[#212121] flex items-center gap-1.5">
                <Ticket className="w-4 h-4 text-[#2874F0]" /> Issue One-Time Coupon to Customer
              </h3>
              <p className="text-[11px] text-[#6B7280]">
                Generates a personal single-use coupon code locked to the selected customer&apos;s account and invalidates automatically once redeemed.
              </p>
              <select
                required
                value={vipCoupon.customer_id}
                onChange={(e) => setVipCoupon({ ...vipCoupon, customer_id: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
              >
                <option value="">Select Customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.email || c.mobile})
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Coupon Title"
                value={vipCoupon.title}
                onChange={(e) => setVipCoupon({ ...vipCoupon, title: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={vipCoupon.discount_type}
                  onChange={(e) =>
                    setVipCoupon({ ...vipCoupon, discount_type: e.target.value as 'percent' | 'flat' | 'wallet_cash' })
                  }
                  className="px-2 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                >
                  <option value="percent">Percent %</option>
                  <option value="flat">Flat ₹</option>
                  <option value="wallet_cash">Wallet Win Money ₹</option>
                </select>
                <input
                  required
                  type="number"
                  placeholder="Value"
                  value={vipCoupon.discount_value}
                  onChange={(e) => setVipCoupon({ ...vipCoupon, discount_value: e.target.value })}
                  className="px-2 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  type="number"
                  placeholder="Min Order"
                  value={vipCoupon.min_order_amount}
                  onChange={(e) => setVipCoupon({ ...vipCoupon, min_order_amount: e.target.value })}
                  className="px-2 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Max Discount ₹"
                  value={vipCoupon.max_discount}
                  onChange={(e) => setVipCoupon({ ...vipCoupon, max_discount: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  type="number"
                  placeholder="Expires (Days)"
                  value={vipCoupon.expires_days}
                  onChange={(e) => setVipCoupon({ ...vipCoupon, expires_days: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer"
              >
                Issue One-Time VIP Coupon
              </button>
            </form>
          </div>

          <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 overflow-x-auto">
            <h3 className="text-sm font-bold text-[#212121] mb-3">Registered Customers ({customers.length})</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#F0F2F5] text-left text-[#6B7280]">
                  <th className="py-2">Customer</th>
                  <th className="py-2">Contact</th>
                  <th className="py-2">Tier & Card</th>
                  <th className="py-2">Discount %</th>
                  <th className="py-2">Wallet</th>
                  <th className="py-2 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F8FAFC]">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 font-semibold pr-3">
                      {c.name}
                      <p className="text-[11px] font-normal text-[#6B7280]">
                        Orders: {c.orders_count || 0} · {formatMoney(c.total_spent || 0)}
                      </p>
                    </td>
                    <td className="py-2.5 text-[#4B5563] pr-3">{c.email || c.mobile}</td>
                    <td className="py-2.5 pr-3 space-y-1">
                      <select
                        value={c.membership_tier}
                        onChange={async (e) => {
                          await apiFetch(`/api/admin/customers/${c.id}`, {
                            method: 'PATCH',
                            token: adminToken,
                            body: JSON.stringify({ membership_tier: e.target.value }),
                          });
                          loadAllAdminData(adminToken);
                        }}
                        className="px-2 py-1 border border-[#D1D5DB] rounded-sm bg-white"
                      >
                        {Array.from(
                          new Set(['Standard', 'Silver', 'Gold', 'Obsidian', ...membershipPlans.map((p) => p.name)])
                        ).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] font-mono-num text-[#6B7280]">
                        {c.membership_card_number || 'No card'}
                        {c.membership_expires_at ? ` · Exp ${formatShortDate(c.membership_expires_at)}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        type="number"
                        min={0}
                        max={50}
                        defaultValue={c.membership_discount_pct}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/customers/${c.id}`, {
                            method: 'PATCH',
                            token: adminToken,
                            body: JSON.stringify({ membership_discount_pct: Number(e.target.value) }),
                          });
                        }}
                        className="w-16 px-2 py-1 font-mono-num border border-[#D1D5DB] rounded-sm"
                      />
                    </td>
                    <td className="py-2.5 font-mono-num pr-3">{formatMoney(c.wallet_balance)}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/customers/${c.id}`, {
                            method: 'PATCH',
                            token: adminToken,
                            body: JSON.stringify({ is_blocked: !c.is_blocked }),
                          });
                          loadAllAdminData(adminToken);
                        }}
                        className={`px-2.5 py-1 border rounded-sm cursor-pointer ${
                          c.is_blocked ? 'border-[#DC2626] text-[#DC2626]' : 'border-[#16A34A] text-[#16A34A]'
                        }`}
                      >
                        {c.is_blocked ? 'Blocked' : 'Active'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. Banners, Coupons & Lucky Wheel */}
      {section === 'offers' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4 text-xs">
              <h3 className="text-sm font-bold text-[#212121]">Promotional Banners & Offers</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/offers', {
                    method: 'POST',
                    token: adminToken,
                    body: JSON.stringify({ ...newOffer, discount_pct: Number(newOffer.discount_pct) }),
                  });
                  setNewOffer({ ...newOffer, title: '', subtitle: '' });
                  onNotify('Banner offer published.');
                  loadAllAdminData(adminToken);
                  onStorefrontDataChanged();
                }}
                className="space-y-2.5 border-b border-[#F0F2F5] pb-4"
              >
                <input
                  required
                  placeholder="Banner Title *"
                  value={newOffer.title}
                  onChange={(e) => setNewOffer({ ...newOffer, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  required
                  placeholder="Subtitle *"
                  value={newOffer.subtitle}
                  onChange={(e) => setNewOffer({ ...newOffer, subtitle: e.target.value })}
                  className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder="Kicker (e.g. FLASH SALE)"
                    value={newOffer.badge_text}
                    onChange={(e) => setNewOffer({ ...newOffer, badge_text: e.target.value })}
                    className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                  />
                  <input
                    type="number"
                    placeholder="Discount %"
                    value={newOffer.discount_pct}
                    onChange={(e) => setNewOffer({ ...newOffer, discount_pct: e.target.value })}
                    className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <select
                  value={newOffer.banner_image}
                  onChange={(e) => setNewOffer({ ...newOffer, banner_image: e.target.value })}
                  className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                >
                  {STUDIO_IMAGE_PRESETS.map((img) => (
                    <option key={img.url} value={img.url}>
                      Banner: {img.label}
                    </option>
                  ))}
                </select>
                <button type="submit" className="px-4 py-2 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
                  Publish Banner
                </button>
              </form>

              <div className="divide-y divide-[#F0F2F5]">
                {offers.map((o) => (
                  <div key={o.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#212121]">{o.title}</p>
                      <p className="text-[#6B7280]">
                        {o.badge_text} · {o.discount_pct}% off
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/offers/${o.id}`, { method: 'DELETE', token: adminToken });
                        loadAllAdminData(adminToken);
                        onStorefrontDataChanged();
                      }}
                      className="text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-4 text-xs">
              <h3 className="text-sm font-bold text-[#212121]">Coupons & One-Time Codes</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/admin/coupons', {
                    method: 'POST',
                    token: adminToken,
                    body: JSON.stringify({
                      ...newCoupon,
                      discount_value: Number(newCoupon.discount_value),
                      min_order_amount: Number(newCoupon.min_order_amount),
                    }),
                  });
                  setNewCoupon({ ...newCoupon, code: '', title: '' });
                  onNotify('Coupon created.');
                  loadAllAdminData(adminToken);
                  onStorefrontDataChanged();
                }}
                className="space-y-2.5 border-b border-[#F0F2F5] pb-4"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    placeholder="Code (NIMO25) *"
                    value={newCoupon.code}
                    onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                    className="px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num"
                  />
                  <input
                    required
                    placeholder="Title *"
                    value={newCoupon.title}
                    onChange={(e) => setNewCoupon({ ...newCoupon, title: e.target.value })}
                    className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newCoupon.discount_type}
                    onChange={(e) =>
                      setNewCoupon({ ...newCoupon, discount_type: e.target.value as 'percent' | 'flat' | 'wallet_cash' })
                    }
                    className="px-2 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                  >
                    <option value="percent">Percent %</option>
                    <option value="flat">Flat ₹</option>
                    <option value="wallet_cash">Wallet Win Money ₹</option>
                  </select>
                  <input
                    required
                    type="number"
                    placeholder="Value"
                    value={newCoupon.discount_value}
                    onChange={(e) => setNewCoupon({ ...newCoupon, discount_value: e.target.value })}
                    className="px-2 py-2 border border-[#D1D5DB] rounded-sm"
                  />
                  <input
                    type="number"
                    placeholder="Min Order"
                    value={newCoupon.min_order_amount}
                    onChange={(e) => setNewCoupon({ ...newCoupon, min_order_amount: e.target.value })}
                    className="px-2 py-2 border border-[#D1D5DB] rounded-sm"
                  />
                </div>
                <button type="submit" className="px-4 py-2 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
                  Create Coupon
                </button>
              </form>

              <div className="divide-y divide-[#F0F2F5] max-h-64 overflow-y-auto">
                {coupons.map((c) => (
                  <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono-num font-bold text-[#2874F0]">
                        {c.code}{' '}
                        {c.owner_customer_id ? (
                          <span className="text-[10px] text-[#854D0E] bg-[#FEF9C3] px-1.5 py-0.5 rounded-sm">
                            Customer #{c.owner_customer_id}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[#6B7280]">
                        {c.title} · Used {c.redemptions_count || 0}×
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/coupons/${c.id}`, { method: 'DELETE', token: adminToken });
                        loadAllAdminData(adminToken);
                      }}
                      className="text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#212121]">Automatic Coupon Creation (Admin Permission)</h3>
                <p className="text-[11px] text-[#6B7280]">
                  Approve or pause automatic customer reward rules and run on-demand batch coupon issuance.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {autoCouponRules.map((rule) => (
                <div key={rule.id} className="border border-[#E4E7ED] rounded-md p-3.5 space-y-2.5 bg-[#FAFAFA]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#212121]">{rule.name}</p>
                      <p className="text-[11px] font-mono-num text-[#6B7280]">
                        Trigger: {rule.trigger_event} · Issued: {rule.total_issued}
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.is_enabled}
                        onChange={async (e) => {
                          await apiFetch(`/api/admin/auto-coupons/${rule.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ is_enabled: e.target.checked }),
                          });
                          onNotify(
                            `Admin permission ${e.target.checked ? 'granted' : 'revoked'} for ${rule.name}.`
                          );
                          loadAllAdminData(adminToken);
                        }}
                      />
                      Admin Permission
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={rule.discount_type}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/auto-coupons/${rule.id}`, {
                          method: 'PUT',
                          token: adminToken,
                          body: JSON.stringify({ discount_type: e.target.value }),
                        });
                        loadAllAdminData(adminToken);
                      }}
                      className="px-2 py-1.5 border border-[#D1D5DB] rounded-sm bg-white"
                    >
                      <option value="percent">Percent %</option>
                      <option value="flat">Flat ₹</option>
                      <option value="wallet_cash">Wallet Win Money ₹</option>
                    </select>
                    <input
                      type="number"
                      defaultValue={rule.discount_value}
                      onBlur={async (e) => {
                        const val = Number(e.target.value);
                        if (val > 0 && val !== rule.discount_value) {
                          await apiFetch(`/api/admin/auto-coupons/${rule.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ discount_value: val }),
                          });
                          loadAllAdminData(adminToken);
                        }
                      }}
                      className="px-2 py-1.5 border border-[#D1D5DB] rounded-sm font-mono-num"
                      title="Discount / Win Money Value"
                    />
                    <input
                      type="number"
                      defaultValue={rule.min_order_amount}
                      onBlur={async (e) => {
                        const val = Number(e.target.value);
                        if (val >= 0 && val !== rule.min_order_amount) {
                          await apiFetch(`/api/admin/auto-coupons/${rule.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ min_order_amount: val }),
                          });
                          loadAllAdminData(adminToken);
                        }
                      }}
                      className="px-2 py-1.5 border border-[#D1D5DB] rounded-sm font-mono-num"
                      title="Min Order ₹"
                    />
                    <input
                      type="number"
                      defaultValue={rule.validity_days}
                      onBlur={async (e) => {
                        const val = Number(e.target.value);
                        if (val >= 1 && val !== rule.validity_days) {
                          await apiFetch(`/api/admin/auto-coupons/${rule.id}`, {
                            method: 'PUT',
                            token: adminToken,
                            body: JSON.stringify({ validity_days: val }),
                          });
                          loadAllAdminData(adminToken);
                        }
                      }}
                      className="px-2 py-1.5 border border-[#D1D5DB] rounded-sm font-mono-num"
                      title="Validity Days"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!rule.is_enabled}
                    onClick={async () => {
                      try {
                        const res = await apiFetch<{ ok: boolean; issued_count: number }>(
                          `/api/admin/auto-coupons/${rule.id}/run`,
                          { method: 'POST', token: adminToken }
                        );
                        onNotify(`Auto-issued ${res.issued_count} customer coupon(s) for ${rule.name}.`);
                        loadAllAdminData(adminToken);
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Unable to run auto-coupon rule.');
                      }
                    }}
                    className="w-full py-2 bg-[#111111] text-[#FACC15] font-bold rounded-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    Run Auto-Issue Now
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#212121]">Lucky Wheel Segments & Probabilities</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {wheelSegments.map((seg) => (
                <div key={seg.id} className="border border-[#E4E7ED] rounded-sm p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      defaultValue={seg.label}
                      onBlur={async (e) => {
                        await apiFetch(`/api/admin/lucky-wheel/${seg.id}`, {
                          method: 'PUT',
                          token: adminToken,
                          body: JSON.stringify({ ...seg, label: e.target.value }),
                        });
                        onNotify('Lucky Wheel segment updated.');
                      }}
                      className="font-bold text-[#2874F0] border border-[#D1D5DB] px-2 py-1 rounded-sm w-32"
                    />
                    <span className="text-[#6B7280] font-mono-num">Weight: {seg.weight}</span>
                  </div>
                  <p className="text-[#4B5563]">
                    {seg.discount_type === 'wallet_cash'
                      ? `Wallet Win Money: ${formatMoney(seg.discount_value)}`
                      : seg.discount_type === 'percent'
                      ? `${seg.discount_value}% off · Min ${formatMoney(seg.min_order_amount)}`
                      : `${formatMoney(seg.discount_value)} off · Min ${formatMoney(seg.min_order_amount)}`}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. Delivery Boys & Customer Applications */}
      {section === 'delivery' && (
        <div className="space-y-5">
          {/* Customer Delivery Boy Applications */}
          <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F2F5] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#212121]">
                  Customer Delivery Boy Applications ({deliveryApps.length})
                </h3>
                <p className="text-[11px] text-[#6B7280]">
                  Unique Delivery Boy IDs (NIMO-DB-XXXXXX) are generated automatically and atomically ONLY upon Admin approval. Manual ID entry or editing is disabled.
                </p>
              </div>
              {pendingDeliveryAppsCount > 0 && (
                <span className="px-2.5 py-1 bg-[#FEF9C3] text-[#854D0E] font-bold rounded-sm">
                  {pendingDeliveryAppsCount} Pending Approval
                </span>
              )}
            </div>

            {deliveryApps.length === 0 ? (
              <p className="text-[#6B7280] py-4 text-center">No customer delivery partner applications submitted yet.</p>
            ) : (
              <div className="divide-y divide-[#F0F2F5]">
                {deliveryApps.map((app) => (
                  <div key={app.id} className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#212121] text-sm">{app.full_name}</span>
                        {app.customer_code && (
                          <span className="px-2 py-0.5 bg-[#F1F5F9] text-[#334155] font-mono-num font-semibold rounded-sm">
                            {app.customer_code}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 font-bold rounded-sm ${
                            app.status === 'APPROVED'
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : app.status === 'REJECTED'
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : 'bg-[#FEF9C3] text-[#854D0E]'
                          }`}
                        >
                          {app.status}
                        </span>
                        {app.delivery_boy_code && (
                          <span className="px-2 py-0.5 bg-[#111111] text-[#FACC15] font-mono-num font-bold rounded-sm">
                            {app.delivery_boy_code}
                          </span>
                        )}
                      </div>
                      <p className="text-[#4B5563]">
                        {app.mobile} · {app.email} · City: <strong>{app.city}</strong> · Vehicle:{' '}
                        {app.vehicle_type} {app.vehicle_info ? `(${app.vehicle_info})` : ''}
                        {app.license_number ? ` · License: ${app.license_number}` : ''}
                      </p>
                      {app.notes && <p className="text-[#6B7280]">Notes: {app.notes}</p>}
                      {app.rejection_reason && (
                        <p className="text-[#DC2626] font-medium">Rejected: {app.rejection_reason}</p>
                      )}
                    </div>

                    {app.status === 'PENDING' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await apiFetch<{
                                ok: boolean;
                                delivery_boy_code: string;
                                application: DeliveryApplication;
                              }>(`/api/admin/delivery-applications/${app.id}/approve`, {
                                method: 'POST',
                                token: adminToken,
                              });
                              onNotify(
                                `Approved! Generated Delivery Boy ID ${res.delivery_boy_code} and unlocked customer's Delivery Dashboard.`
                              );
                              loadAllAdminData(adminToken);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Unable to approve application.');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#16A34A] text-white font-semibold rounded-sm cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Auto-Generate ID
                        </button>
                        <input
                          placeholder="Rejection reason (optional)"
                          value={appRejectReason[app.id] ?? ''}
                          onChange={(e) => setAppRejectReason((p) => ({ ...p, [app.id]: e.target.value }))}
                          className="px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm w-44"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/admin/delivery-applications/${app.id}/reject`, {
                                method: 'POST',
                                token: adminToken,
                                body: JSON.stringify({
                                  reason:
                                    appRejectReason[app.id] ||
                                    'Application did not meet delivery partner verification requirements.',
                                }),
                              });
                              onNotify('Delivery partner application rejected without ID.');
                              loadAllAdminData(adminToken);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Unable to reject application.');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#FECACA] text-[#DC2626] font-semibold rounded-sm cursor-pointer hover:bg-[#FEF2F2]"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/admin/delivery-boys', {
                    method: 'POST',
                    token: adminToken,
                    body: JSON.stringify(newBoy),
                  });
                  setNewBoy({ name: '', email: '', mobile: '', password: '', vehicle_info: '' });
                  onNotify('Delivery partner created.');
                  loadAllAdminData(adminToken);
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Unable to create delivery partner.');
                }
              }}
              className="lg:col-span-4 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs"
            >
              <h3 className="text-sm font-bold text-[#212121]">Create Delivery Partner Account</h3>
              <input
                required
                placeholder="Full Name *"
                value={newBoy.name}
                onChange={(e) => setNewBoy({ ...newBoy, name: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <input
                required
                type="email"
                placeholder="Email *"
                value={newBoy.email}
                onChange={(e) => setNewBoy({ ...newBoy, email: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <input
                required
                placeholder="Mobile Number *"
                value={newBoy.mobile}
                onChange={(e) => setNewBoy({ ...newBoy, mobile: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <input
                required
                type="password"
                minLength={6}
                placeholder="Password (min 6 chars) *"
                value={newBoy.password}
                onChange={(e) => setNewBoy({ ...newBoy, password: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <input
                placeholder="Vehicle Info"
                value={newBoy.vehicle_info}
                onChange={(e) => setNewBoy({ ...newBoy, vehicle_info: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
              <button type="submit" className="w-full py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
                Create Partner
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#E4E7ED] rounded-lg p-5 overflow-x-auto">
              <h3 className="text-sm font-bold text-[#212121] mb-3">Delivery Fleet ({deliveryBoys.length})</h3>
              {deliveryBoys.length === 0 ? (
                <p className="text-xs text-[#6B7280]">No delivery partners created yet.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#F0F2F5] text-left text-[#6B7280]">
                      <th className="py-2">Partner &amp; ID</th>
                      <th className="py-2">Contact</th>
                      <th className="py-2">Vehicle</th>
                      <th className="py-2 text-right">Active Orders</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F8FAFC]">
                    {deliveryBoys.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2.5 font-semibold">
                          <div>{b.name}</div>
                          {b.delivery_boy_code && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 bg-[#111111] text-[#FACC15] text-[10px] font-mono-num rounded-sm">
                              {b.delivery_boy_code}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-[#4B5563]">
                          {b.mobile} · {b.email}
                        </td>
                        <td className="py-2.5 text-[#6B7280]">{b.vehicle_info || '—'}</td>
                        <td className="py-2.5 text-right font-mono-num">{b.active_orders || 0}</td>
                        <td className="py-2.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/delivery-boys/${b.id}`, {
                                method: 'PATCH',
                                token: adminToken,
                                body: JSON.stringify({ is_active: !b.is_active }),
                              });
                              loadAllAdminData(adminToken);
                            }}
                            className={`px-2.5 py-1 border rounded-sm cursor-pointer ${
                              b.is_active ? 'border-[#16A34A] text-[#16A34A]' : 'border-[#DC2626] text-[#DC2626]'
                            }`}
                          >
                            {b.is_active ? 'Active' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/delivery-boys/${b.id}`, {
                                method: 'DELETE',
                                token: adminToken,
                              });
                              onNotify('Delivery partner removed.');
                              loadAllAdminData(adminToken);
                            }}
                            className="text-[#DC2626] cursor-pointer align-middle"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 9. Reels Upload & Customer Video Moderation */}
      {section === 'reels' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/reels', {
                method: 'POST',
                token: adminToken,
                body: JSON.stringify({
                  ...newReel,
                  product_id: newReel.product_id ? Number(newReel.product_id) : null,
                }),
              });
              setNewReel({ ...newReel, title: '', caption: '' });
              onNotify('Reel published.');
              loadAllAdminData(adminToken);
              onStorefrontDataChanged();
            }}
            className="lg:col-span-4 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-[#212121]">Upload Official Product Reel</h3>
            <input
              required
              placeholder="Reel Title *"
              value={newReel.title}
              onChange={(e) => setNewReel({ ...newReel, title: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <textarea
              required
              rows={2}
              placeholder="Caption *"
              value={newReel.caption}
              onChange={(e) => setNewReel({ ...newReel, caption: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <div className="border border-dashed border-[#CBD5E1] rounded-sm p-3 bg-[#F8FAFC] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#212121]">Video / Media File</span>
                <label className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#111111] text-[#FACC15] rounded-sm font-semibold cursor-pointer">
                  <Upload className="w-3 h-3" /> Select Video
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      handleAdminReelFileUpload(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {reelUploading && (
                <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                  <div className="h-full bg-[#2874F0]" style={{ width: `${reelUploadPct}%` }} />
                </div>
              )}
              <input
                required
                placeholder="Or paste media URL *"
                value={newReel.media_url}
                onChange={(e) => setNewReel({ ...newReel, media_url: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm bg-white"
              />
            </div>
            <select
              value={newReel.product_id}
              onChange={(e) => setNewReel({ ...newReel, product_id: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
            >
              <option value="">Link Product (Optional)</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button type="submit" className="w-full py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
              Publish Official Reel
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#212121]">
              Reels & Customer Video Moderation ({reels.length})
            </h3>
            <div className="divide-y divide-[#F0F2F5]">
              {reels.map((r) => {
                const isVideo = r.media_type === 'video' || /\.(mp4|webm|mov)(\?.*)?$/i.test(r.media_url);
                return (
                  <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-16 h-20 rounded-sm overflow-hidden bg-black shrink-0 border border-[#E4E7ED]">
                        {isVideo ? (
                          <video src={r.media_url} className="w-full h-full object-cover" controls muted playsInline />
                        ) : (
                          <FashionImage src={r.media_url} alt={r.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-[#212121]">{r.title}</p>
                          <span
                            className={`px-2 py-0.5 rounded-sm font-bold text-[10px] uppercase ${
                              r.status === 'approved'
                                ? 'bg-[#DCFCE7] text-[#15803D]'
                                : r.status === 'rejected'
                                ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                : 'bg-[#FEF9C3] text-[#854D0E]'
                            }`}
                          >
                            {r.status || 'approved'}
                          </span>
                        </div>
                        <p className="text-[#4B5563] line-clamp-2">{r.caption}</p>
                        <p className="text-[#6B7280]">
                          {r.uploader_name ? `By ${r.uploader_name} (${r.uploader_email || 'Customer'}) · ` : 'Official · '}
                          {r.likes_count} likes · {r.shares_count} shares
                          {r.product_name ? ` · ${r.product_name}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/reels/${r.id}/moderate`, {
                              method: 'PATCH',
                              token: adminToken,
                              body: JSON.stringify({ status: 'approved' }),
                            });
                            onNotify('Reel approved & live on storefront.');
                            loadAllAdminData(adminToken);
                            onStorefrontDataChanged();
                          }}
                          className="px-2.5 py-1.5 bg-[#16A34A] text-white font-semibold rounded-sm cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {r.status !== 'rejected' && (
                        <div className="flex items-center gap-1">
                          <input
                            placeholder="Rejection reason"
                            value={reelRejectReason[r.id] ?? ''}
                            onChange={(e) => setReelRejectReason((p) => ({ ...p, [r.id]: e.target.value }))}
                            className="w-28 px-2 py-1 border border-[#D1D5DB] rounded-sm"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/reels/${r.id}/moderate`, {
                                method: 'PATCH',
                                token: adminToken,
                                body: JSON.stringify({
                                  status: 'rejected',
                                  rejection_reason: reelRejectReason[r.id] || 'Does not meet lookbook guidelines.',
                                }),
                              });
                              onNotify('Reel rejected.');
                              loadAllAdminData(adminToken);
                              onStorefrontDataChanged();
                            }}
                            className="px-2.5 py-1.5 border border-[#FECACA] text-[#DC2626] font-semibold rounded-sm cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/reels/${r.id}`, { method: 'DELETE', token: adminToken });
                          onNotify('Reel deleted.');
                          loadAllAdminData(adminToken);
                          onStorefrontDataChanged();
                        }}
                        className="p-1.5 text-[#DC2626] cursor-pointer"
                        title="Delete reel"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 10. Reviews, Broadcast Notifications & Support Tickets */}
      {section === 'community' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/notifications/broadcast', {
                method: 'POST',
                token: adminToken,
                body: JSON.stringify({
                  title: broadcast.title,
                  message: broadcast.message,
                  customer_id: broadcast.customer_id ? Number(broadcast.customer_id) : null,
                }),
              });
              setBroadcast({ title: '', message: '', customer_id: '' });
              onNotify('Notification dispatched.');
            }}
            className="lg:col-span-4 bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-[#212121] flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-[#2874F0]" /> Send Customer Notification
            </h3>
            <select
              value={broadcast.customer_id}
              onChange={(e) => setBroadcast({ ...broadcast, customer_id: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm bg-white"
            >
              <option value="">All Registered Customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email || c.mobile})
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Alert Title *"
              value={broadcast.title}
              onChange={(e) => setBroadcast({ ...broadcast, title: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <textarea
              required
              rows={3}
              placeholder="Announcement or offer details *"
              value={broadcast.message}
              onChange={(e) => setBroadcast({ ...broadcast, message: e.target.value })}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
            />
            <button type="submit" className="w-full py-2.5 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer">
              Send Notification
            </button>
          </form>

          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#212121] flex items-center gap-1.5">
                <Headset className="w-4 h-4 text-[#2874F0]" /> Customer Support Tickets ({tickets.length})
              </h3>
              {tickets.length === 0 ? (
                <p className="text-[#6B7280]">No open support tickets.</p>
              ) : (
                <div className="divide-y divide-[#F0F2F5]">
                  {tickets.map((t) => (
                    <div key={t.id} className="py-3 space-y-2">
                      <div className="flex justify-between gap-2">
                        <span className="font-bold text-[#212121]">
                          {t.subject} — {t.customer_name}
                        </span>
                        <span className="font-semibold text-[#2874F0]">{t.status}</span>
                      </div>
                      <p className="text-[#4B5563]">{t.message}</p>
                      <div className="flex gap-2">
                        <input
                          placeholder="Write reply..."
                          value={ticketReply[t.id] ?? t.admin_reply}
                          onChange={(e) => setTicketReply({ ...ticketReply, [t.id]: e.target.value })}
                          className="flex-1 px-3 py-1.5 border border-[#D1D5DB] rounded-sm"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/support/${t.id}`, {
                              method: 'PATCH',
                              token: adminToken,
                              body: JSON.stringify({
                                status: 'Resolved',
                                admin_reply: ticketReply[t.id] ?? t.admin_reply,
                              }),
                            });
                            onNotify('Ticket resolved & customer notified.');
                            loadAllAdminData(adminToken);
                          }}
                          className="px-3 py-1.5 bg-[#16A34A] text-white font-semibold rounded-sm cursor-pointer"
                        >
                          Reply & Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#212121] flex items-center gap-1.5">
                <MessageSquareText className="w-4 h-4 text-[#2874F0]" /> Product Reviews ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <p className="text-[#6B7280]">No customer reviews submitted yet.</p>
              ) : (
                <div className="divide-y divide-[#F0F2F5]">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#212121]">
                          {rev.product_name} · {rev.rating}★ by {rev.customer_name}
                        </p>
                        <p className="text-[#4B5563]">{rev.comment}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/reviews/${rev.id}`, { method: 'DELETE', token: adminToken });
                          loadAllAdminData(adminToken);
                        }}
                        className="text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 11. Website & Payment Gateway Settings */}
      {section === 'settings' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const res = await apiFetch<{ settings: SiteSettings }>('/api/admin/settings', {
                method: 'PUT',
                token: adminToken,
                body: JSON.stringify(siteSettings),
              });
              setSiteSettings(res.settings);
              onNotify('Storefront & UPI settings updated.');
              onStorefrontDataChanged();
            } catch (err) {
              onNotify(err instanceof Error ? err.message : 'Unable to save settings.');
            }
          }}
          className="bg-white border border-[#E4E7ED] rounded-lg p-6 max-w-2xl space-y-4 text-xs"
        >
          <h3 className="text-base font-bold text-[#212121]">Storefront, Shipping & UPI Merchant Settings</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="font-semibold text-[#4B5563]">Store Display Name</label>
              <input
                required
                value={siteSettings.store_name}
                onChange={(e) => setSiteSettings({ ...siteSettings, store_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-[#4B5563]">Support Email</label>
              <input
                type="email"
                required
                value={siteSettings.support_email}
                onChange={(e) => setSiteSettings({ ...siteSettings, support_email: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-[#4B5563]">Support Phone</label>
              <input
                required
                value={siteSettings.support_phone}
                onChange={(e) => setSiteSettings({ ...siteSettings, support_phone: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-[#4B5563]">Merchant UPI VPA</label>
              <input
                required
                value={siteSettings.upi_merchant_vpa}
                onChange={(e) => setSiteSettings({ ...siteSettings, upi_merchant_vpa: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-[#4B5563]">UPI Merchant Payee Name</label>
              <input
                required
                value={siteSettings.upi_merchant_name}
                onChange={(e) => setSiteSettings({ ...siteSettings, upi_merchant_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-[#4B5563]">Free Shipping Threshold (₹)</label>
              <input
                type="number"
                min={0}
                required
                value={siteSettings.free_shipping_threshold}
                onChange={(e) =>
                  setSiteSettings({ ...siteSettings, free_shipping_threshold: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-[#4B5563]">Standard Delivery Fee (₹)</label>
              <input
                type="number"
                min={0}
                required
                value={siteSettings.standard_shipping_fee}
                onChange={(e) =>
                  setSiteSettings({ ...siteSettings, standard_shipping_fee: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num"
              />
            </div>
            <div className="flex items-center gap-2 pt-4">
              <input
                id="allow-reels-toggle"
                type="checkbox"
                checked={siteSettings.allow_customer_reels}
                onChange={(e) =>
                  setSiteSettings({ ...siteSettings, allow_customer_reels: e.target.checked })
                }
              />
              <label htmlFor="allow-reels-toggle" className="font-semibold text-[#212121]">
                Allow Customers to Upload Reels
              </label>
            </div>
            <div className="sm:col-span-2 border border-dashed border-[#CBD5E1] rounded-md p-3.5 bg-[#F8FAFC] flex flex-wrap items-center gap-4">
              <NimoLogo
                className="w-16 h-16 shrink-0 border border-[#E4E7ED] rounded-lg"
                overrideUrl={siteSettings.app_logo_url}
              />
              <div className="flex-1 min-w-[200px] space-y-2">
                <p className="font-bold text-[#212121]">App Logo Editor (Admin Edit)</p>
                <p className="text-[11px] text-[#6B7280]">
                  Customize the NIMO FASHION brand emblem shown across header, splash screen, footer, and partner portals.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 bg-[#111111] text-[#FACC15] font-semibold rounded-sm cursor-pointer">
                    Upload App Logo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !adminToken) return;
                        const fd = new FormData();
                        fd.append('files', file);
                        try {
                          const up = await uploadWithProgress<{ urls: string[] }>(
                            '/api/admin/upload',
                            fd,
                            adminToken
                          );
                          if (up.urls[0]) {
                            setSiteSettings((s) => ({ ...s, app_logo_url: up.urls[0] }));
                            onNotify('App logo uploaded. Click Save Storefront Settings to publish.');
                          }
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Unable to upload app logo.');
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setSiteSettings((s) => ({ ...s, app_logo_url: '' }))}
                    className="px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm font-semibold text-[#4B5563] cursor-pointer"
                  >
                    Reset to Default NIMO Logo
                  </button>
                </div>
                <input
                  placeholder="Or paste custom logo URL (leave blank for default NIMO mark)"
                  value={siteSettings.app_logo_url || ''}
                  onChange={(e) => setSiteSettings((s) => ({ ...s, app_logo_url: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm bg-white font-mono-num"
                />
              </div>
            </div>
            <div className="sm:col-span-2 border border-dashed border-[#CBD5E1] rounded-md p-3.5 bg-[#F8FAFC] flex flex-wrap items-center gap-4">
              <img
                src={
                  siteSettings.upi_qr_image_url ||
                  '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg'
                }
                alt="Merchant UPI QR Scanner"
                className="w-20 h-20 object-contain border border-[#E4E7ED] bg-white rounded-sm shrink-0"
              />
              <div className="flex-1 min-w-[200px] space-y-2">
                <p className="font-bold text-[#212121]">Order Payment QR Scanner Image</p>
                <p className="text-[11px] text-[#6B7280]">
                  Shown to customers inside the Online Payment Order Scanner modal during checkout and membership purchases.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 bg-[#111111] text-[#FACC15] font-semibold rounded-sm cursor-pointer">
                    Upload New QR Image
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !adminToken) return;
                        const fd = new FormData();
                        fd.append('files', file);
                        try {
                          const up = await uploadWithProgress<{ urls: string[] }>(
                            '/api/admin/upload',
                            fd,
                            adminToken
                          );
                          if (up.urls[0]) {
                            setSiteSettings((s) => ({ ...s, upi_qr_image_url: up.urls[0] }));
                            onNotify('New QR scanner uploaded. Click Save Storefront Settings to apply.');
                          }
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Unable to upload QR image.');
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSiteSettings((s) => ({
                        ...s,
                        upi_qr_image_url:
                          '/assets/aistudio/Screenshot_2026-12-03-20-05-25-419_com.phonepe.app-edit_d3e23532.jpg',
                      }))
                    }
                    className="px-2.5 py-1.5 border border-[#D1D5DB] rounded-sm font-semibold text-[#4B5563] cursor-pointer"
                  >
                    Use Default PhonePe QR
                  </button>
                </div>
              </div>
            </div>
          </div>
          <button
            type="submit"
            className="px-6 py-2.5 bg-[#111111] text-[#FACC15] font-bold rounded-sm cursor-pointer"
          >
            Save Storefront Settings
          </button>
        </form>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-lg max-w-2xl w-full p-5 sm:p-6 space-y-4 text-xs shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-[#F0F2F5] pb-3">
              <h3 className="font-display text-lg font-bold text-[#212121]">
                Edit Product #{editingProduct.id}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1 text-[#6B7280] hover:text-[#111111] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (editingProduct.gallery.length === 0) {
                  onNotify('Keep at least one product image.');
                  return;
                }
                try {
                  await apiFetch(`/api/admin/products/${editingProduct.id}`, {
                    method: 'PUT',
                    token: adminToken,
                    body: JSON.stringify({
                      name: editingProduct.name,
                      brand: editingProduct.brand,
                      category_id: Number(editingProduct.category_id),
                      description: editingProduct.description,
                      price: Number(editingProduct.price),
                      compare_at_price: editingProduct.compare_at_price
                        ? Number(editingProduct.compare_at_price)
                        : null,
                      stock: Number(editingProduct.stock),
                      sizes: editingProduct.sizes
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                      colors: parseColorsInput(editingProduct.colors),
                      image_url: editingProduct.gallery[0],
                      gallery: editingProduct.gallery,
                      is_featured: editingProduct.is_featured,
                      is_new_arrival: editingProduct.is_new_arrival,
                      is_trending: editingProduct.is_trending,
                      is_best_seller: editingProduct.is_best_seller,
                      is_active: editingProduct.is_active,
                    }),
                  });
                  setEditingProduct(null);
                  onNotify('Product changes saved.');
                  loadAllAdminData(adminToken);
                  onStorefrontDataChanged();
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Unable to update product.');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Product Name"
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  placeholder="Brand"
                  value={editingProduct.brand}
                  onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })}
                  className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={editingProduct.category_id}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, category_id: Number(e.target.value) })
                  }
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="Price (₹)"
                  value={editingProduct.price}
                  onChange={(e) => setEditingProduct({ ...editingProduct, price: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="MRP (₹)"
                  value={editingProduct.compare_at_price}
                  onChange={(e) => setEditingProduct({ ...editingProduct, compare_at_price: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  required
                  type="number"
                  placeholder="Stock"
                  value={editingProduct.stock}
                  onChange={(e) => setEditingProduct({ ...editingProduct, stock: e.target.value })}
                  className="px-2.5 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>

              <textarea
                required
                rows={3}
                value={editingProduct.description}
                onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                className="w-full px-3 py-2 border border-[#D1D5DB] rounded-sm"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Sizes (S,M,L,XL)"
                  value={editingProduct.sizes}
                  onChange={(e) => setEditingProduct({ ...editingProduct, sizes: e.target.value })}
                  className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
                <input
                  placeholder="Colors (Black, White)"
                  value={editingProduct.colors}
                  onChange={(e) => setEditingProduct({ ...editingProduct, colors: e.target.value })}
                  className="px-3 py-2 border border-[#D1D5DB] rounded-sm"
                />
              </div>

              {/* Multi-photo gallery editor */}
              <div className="border border-dashed border-[#CBD5E1] rounded-sm p-3 bg-[#F8FAFC] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#212121]">
                    Product Photos ({editingProduct.gallery.length})
                  </span>
                  <label className="px-2.5 py-1 bg-[#111111] text-[#FACC15] font-semibold rounded-sm cursor-pointer">
                    + Upload More Photos
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleMultiPhotoUpload(e.target.files, 'edit');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                {editUploadingPhotos && (
                  <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                    <div className="h-full bg-[#2874F0]" style={{ width: `${editPhotoUploadPct}%` }} />
                  </div>
                )}
                <div className="grid grid-cols-5 gap-2">
                  {editingProduct.gallery.map((imgUrl, idx) => (
                    <div key={`${imgUrl}-${idx}`} className="relative group border border-[#E4E7ED] rounded-sm overflow-hidden bg-white">
                      <FashionImage src={imgUrl} alt={`Edit Photo ${idx + 1}`} className="w-full aspect-square object-cover" />
                      {idx === 0 ? (
                        <span className="absolute bottom-0 inset-x-0 bg-[#111111]/85 text-[#FACC15] text-[9px] text-center py-0.5 font-bold">
                          Primary
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct((prev) =>
                              prev
                                ? { ...prev, gallery: [imgUrl, ...prev.gallery.filter((_, i) => i !== idx)] }
                                : null
                            )
                          }
                          className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] text-center py-0.5 opacity-0 group-hover:opacity-100 cursor-pointer"
                        >
                          Primary
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEditingProduct((prev) =>
                            prev ? { ...prev, gallery: prev.gallery.filter((_, i) => i !== idx) } : null
                          )
                        }
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-[#DC2626] text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-[11px]">
                {[
                  { key: 'is_featured', label: 'Featured' },
                  { key: 'is_new_arrival', label: 'New Arrival' },
                  { key: 'is_trending', label: 'Trending' },
                  { key: 'is_best_seller', label: 'Best Seller' },
                  { key: 'is_active', label: 'Active in Storefront' },
                ].map((flag) => (
                  <label key={flag.key} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(editingProduct[flag.key as keyof typeof editingProduct])}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, [flag.key]: e.target.checked })
                      }
                    />
                    {flag.label}
                  </label>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#F0F2F5]">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 border border-[#D1D5DB] rounded-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#2874F0] text-white font-semibold rounded-sm cursor-pointer"
                >
                  Save Product Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
