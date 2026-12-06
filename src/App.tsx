import {
  Award,
  BadgePercent,
  Bell,
  Clapperboard,
  Clock,
  Headset,
  Heart,
  Home,
  LayoutGrid,
  MapPin,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch, formatMoney } from './api';
import { AdminPortalView } from './components/AdminPortalView';
import { BrandLogoProvider, FashionImage, NimoLogo, NimoSplashScreen, NimoWordmark } from './components/BrandMark';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { type AccountSection, CustomerAccountView } from './components/CustomerAccountView';
import { DeliveryPortalView } from './components/DeliveryPortalView';
import { LuckyWheelView } from './components/LuckyWheelView';
import { MembershipView } from './components/MembershipView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ReelsView } from './components/ReelsView';
import { StorefrontView } from './components/StorefrontView';
import type {
  AdminUser,
  CartItem,
  Category,
  Coupon,
  CustomerUser,
  DeliveryUser,
  Offer,
  PincodeInfo,
  Product,
  ReelItem,
  SiteSettings,
} from './types';

type ActiveTab =
  | 'shop'
  | 'categories'
  | 'reels'
  | 'wheel'
  | 'membership'
  | 'account'
  | 'admin'
  | 'delivery';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('shop');
  const [accountInitialSection, setAccountInitialSection] = useState<AccountSection>('orders');
  const [showSplash, setShowSplash] = useState(true);

  // Storefront data
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [loadingStorefront, setLoadingStorefront] = useState(true);

  // Search, suggestions & history
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);

  // Location PIN serviceability
  const [locationOpen, setLocationOpen] = useState(false);
  const [pincodeInput, setPincodeInput] = useState('560001');
  const [pincodeInfo, setPincodeInfo] = useState<PincodeInfo | null>(null);
  const [pincodeError, setPincodeError] = useState('');

  // Separate in-memory auth sessions per role
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerUser | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [deliveryToken, setDeliveryToken] = useState<string | null>(null);
  const [deliveryUser, setDeliveryUser] = useState<DeliveryUser | null>(null);

  // Shopping & personalization state
  const [guestCart, setGuestCart] = useState<CartItem[]>([]);
  const [serverCart, setServerCart] = useState<CartItem[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [guestRecentlyViewed, setGuestRecentlyViewed] = useState<Product[]>([]);
  const [serverRecentlyViewed, setServerRecentlyViewed] = useState<Product[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Modals & Drawers
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [buyNowItem, setBuyNowItem] = useState<CartItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 900);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadStorefront = useCallback(async (custToken?: string | null) => {
    try {
      const data = await apiFetch<{
        categories: Category[];
        products: Product[];
        offers: Offer[];
        coupons: Coupon[];
        reels: ReelItem[];
        recently_viewed?: Product[];
        search_history?: string[];
        settings?: SiteSettings;
      }>('/api/storefront', { token: custToken ?? null });
      setCategories(data.categories);
      setProducts(data.products);
      setOffers(data.offers);
      setCoupons(data.coupons);
      setReels(data.reels);
      if (data.settings) setSettings(data.settings);
      if (data.recently_viewed) setServerRecentlyViewed(data.recently_viewed);
      if (data.search_history) setSearchHistory(data.search_history);

      const params = new URLSearchParams(window.location.search);
      const sharedSlug = params.get('product');
      if (sharedSlug) {
        const match = data.products.find((p) => p.slug === sharedSlug);
        if (match) setSelectedProduct(match);
      }
    } catch {
      // ignore transient
    } finally {
      setLoadingStorefront(false);
    }
  }, []);

  useEffect(() => {
    loadStorefront(customerToken);
  }, [loadStorefront, customerToken]);

  useEffect(() => {
    apiFetch<PincodeInfo>('/api/pincode/560001')
      .then((info) => setPincodeInfo(info))
      .catch(() => {});
  }, []);

  const loadCustomerBagAndWishlist = useCallback(async (token: string) => {
    try {
      const [cartRes, wishRes] = await Promise.all([
        apiFetch<{ items: CartItem[] }>('/api/cart', { token }),
        apiFetch<{ products: Product[] }>('/api/wishlist', { token }),
      ]);
      setServerCart(cartRes.items);
      setWishlistProducts(wishRes.products);
    } catch {
      // ignore
    }
  }, []);

  const activeCart = customerToken ? serverCart : guestCart;
  const cartCount = activeCart.reduce((sum, i) => sum + i.quantity, 0);
  const wishlistIds = useMemo(() => new Set(wishlistProducts.map((p) => p.id)), [wishlistProducts]);
  const recentlyViewed = customerToken ? serverRecentlyViewed : guestRecentlyViewed;

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => `${p.name} ${p.brand} ${p.category_name}`.toLowerCase().includes(q))
      .slice(0, 5);
  }, [products, searchQuery]);

  const recordSearchTerm = async (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    if (customerToken) {
      const res = await apiFetch<{ search_history: string[] }>('/api/search-history', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({ query: clean }),
      }).catch(() => null);
      if (res?.search_history) setSearchHistory(res.search_history);
    } else {
      setSearchHistory((prev) => [clean, ...prev.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 6));
    }
  };

  const handleOpenProduct = (product: Product) => {
    setSelectedProduct(product);
    if (customerToken) {
      setServerRecentlyViewed((prev) => [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 8));
    } else {
      setGuestRecentlyViewed((prev) => [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 8));
    }
  };

  const handleCustomerAuthSuccess = async (token: string, user: CustomerUser) => {
    setCustomerToken(token);
    setCustomer(user);
    if (guestCart.length > 0) {
      await apiFetch('/api/cart', {
        method: 'POST',
        token,
        body: JSON.stringify({
          items: guestCart.map((g) => ({
            product_id: g.product_id,
            size: g.size,
            color: g.color,
            quantity: g.quantity,
          })),
        }),
      }).catch(() => {});
      setGuestCart([]);
    }
    await loadCustomerBagAndWishlist(token);
  };

  const handleCustomerLogout = () => {
    setCustomerToken(null);
    setCustomer(null);
    setServerCart([]);
    setWishlistProducts([]);
    setServerRecentlyViewed([]);
    setUnreadNotifications(0);
    showToast('Signed out of customer account.');
  };

  const handleAddToCart = async (
    product: Product,
    size = product.sizes[0] || 'M',
    color = product.colors[0]?.name || 'Default',
    quantity = 1
  ) => {
    if (product.stock <= 0) return;

    if (customerToken) {
      try {
        const res = await apiFetch<{ items: CartItem[] }>('/api/cart', {
          method: 'POST',
          token: customerToken,
          body: JSON.stringify({ product_id: product.id, size, color, quantity }),
        });
        setServerCart(res.items);
        setBuyNowItem(null);
        setBagOpen(true);
        showToast(`${product.name} added to cart.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to add item.');
      }
      return;
    }

    setGuestCart((prev) => {
      const idx = prev.findIndex((i) => i.product_id === product.id && i.size === size && i.color === color);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: Math.min(product.stock, copy[idx].quantity + quantity) };
        return copy;
      }
      return [
        ...prev,
        {
          product_id: product.id,
          name: product.name,
          slug: product.slug,
          brand: product.brand,
          price: product.price,
          compare_at_price: product.compare_at_price,
          image_url: product.image_url,
          stock: product.stock,
          size,
          color,
          quantity: Math.min(product.stock, quantity),
        },
      ];
    });
    setBuyNowItem(null);
    setBagOpen(true);
    showToast(`${product.name} added to cart.`);
  };

  const handleBuyNow = (product: Product, size: string, color: string, quantity: number) => {
    setSelectedProduct(null);
    setBuyNowItem({
      product_id: product.id,
      name: product.name,
      slug: product.slug,
      brand: product.brand,
      price: product.price,
      compare_at_price: product.compare_at_price,
      image_url: product.image_url,
      stock: product.stock,
      size,
      color,
      quantity,
    });
    setBagOpen(true);
  };

  const handleUpdateCartQty = async (item: CartItem, nextQty: number) => {
    if (customerToken && item.id) {
      if (nextQty < 1) {
        await apiFetch(`/api/cart/${item.id}`, { method: 'DELETE', token: customerToken });
      } else {
        await apiFetch(`/api/cart/${item.id}`, {
          method: 'PATCH',
          token: customerToken,
          body: JSON.stringify({ quantity: nextQty }),
        });
      }
      await loadCustomerBagAndWishlist(customerToken);
      return;
    }

    setGuestCart((prev) =>
      nextQty < 1
        ? prev.filter((i) => !(i.product_id === item.product_id && i.size === item.size && i.color === item.color))
        : prev.map((i) =>
            i.product_id === item.product_id && i.size === item.size && i.color === item.color
              ? { ...i, quantity: Math.min(i.stock, nextQty) }
              : i
          )
    );
  };

  const handleToggleWishlist = async (productId: number) => {
    if (!customerToken) {
      setAccountInitialSection('wishlist');
      setActiveTab('account');
      showToast('Sign in to save items to your wishlist.');
      return;
    }
    try {
      const res = await apiFetch<{ wishlisted: boolean }>('/api/wishlist/toggle', {
        method: 'POST',
        token: customerToken,
        body: JSON.stringify({ product_id: productId }),
      });
      await loadCustomerBagAndWishlist(customerToken);
      showToast(res.wishlisted ? 'Saved to wishlist.' : 'Removed from wishlist.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update wishlist.');
    }
  };

  const handleToggleProductLike = async (productId: number) => {
    if (!customerToken) {
      setAccountInitialSection('liked');
      setActiveTab('account');
      showToast('Sign in to like products.');
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likes_count: number }>(`/api/products/${productId}/like`, {
        method: 'POST',
        token: customerToken,
      });
      const patch = (p: Product) =>
        p.id === productId ? { ...p, liked_by_me: res.liked, likes_count: res.likes_count } : p;
      setProducts((prev) => prev.map(patch));
      setWishlistProducts((prev) => prev.map(patch));
      setServerRecentlyViewed((prev) => prev.map(patch));
      setGuestRecentlyViewed((prev) => prev.map(patch));
      setSelectedProduct((prev) => (prev && prev.id === productId ? patch(prev) : prev));
      showToast(res.liked ? 'Product liked!' : 'Like removed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update product like.');
    }
  };

  const refreshCustomerProfile = useCallback(async () => {
    if (!customerToken) return;
    const me = await apiFetch<{ user: CustomerUser }>('/api/auth/me', { token: customerToken }).catch(() => null);
    if (me?.user) setCustomer(me.user);
    await loadCustomerBagAndWishlist(customerToken);
    loadStorefront(customerToken);
  }, [customerToken, loadCustomerBagAndWishlist, loadStorefront]);

  const navigateTab = (tab: ActiveTab, accountSection?: AccountSection) => {
    if (accountSection) setAccountInitialSection(accountSection);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePincodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPincodeError('');
    try {
      const info = await apiFetch<PincodeInfo>(`/api/pincode/${encodeURIComponent(pincodeInput)}`);
      setPincodeInfo(info);
      setLocationOpen(false);
      showToast(`Delivering to ${info.pincode} by ${info.estimated_date}.`);
    } catch (err) {
      setPincodeError(err instanceof Error ? err.message : 'Invalid PIN code.');
    }
  };

  const handleShareApp = useCallback(async () => {
    const shareUrl = window.location.origin;
    const shareText = `Shop curated fashion, Reels & exclusive rewards on ${settings?.store_name || 'NIMO FASHION'}!`;
    if (navigator.share) {
      try {
        await navigator.share({ title: settings?.store_name || 'NIMO FASHION', text: shareText, url: shareUrl });
        showToast('NIMO FASHION app link shared!');
        return;
      } catch {
        // user cancelled native share or fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('NIMO FASHION app link copied to clipboard!');
    } catch {
      showToast(`Share link: ${shareUrl}`);
    }
  }, [settings?.store_name, showToast]);

  return (
    <BrandLogoProvider logoUrl={settings?.app_logo_url || ''}>
    <div className="min-h-screen flex flex-col bg-[#F1F3F6] text-[#212121] pb-16 md:pb-0">
      {showSplash && <NimoSplashScreen onSkip={() => setShowSplash(false)} />}
      {/* Blue Flipkart-Style Top Header */}
      <header className="sticky top-0 z-40 bg-[#2874F0] text-white shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3 sm:gap-5">
          {/* Logo + Location */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigateTab('shop')}
              className="inline-flex items-center whitespace-nowrap cursor-pointer"
            >
              <NimoWordmark compact variant="light" />
            </button>

            <button
              type="button"
              onClick={() => setLocationOpen(true)}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm bg-white/15 hover:bg-white/25 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#FF9F00]" />
              <span>{pincodeInfo ? `PIN ${pincodeInfo.pincode}` : 'Set PIN'}</span>
            </button>
          </div>

          {/* Desktop Search Bar with Suggestions & History */}
          <div className="hidden md:block relative flex-1 max-w-xl">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearchFocused(false);
                recordSearchTerm(searchQuery);
                navigateTab('shop');
              }}
              className="flex items-center bg-white rounded-sm overflow-hidden shadow-xs"
            >
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search for shirts, t-shirts, jeans, shoes and brands..."
                aria-label="Search products"
                className="w-full px-3.5 py-2 text-xs sm:text-sm text-[#212121] placeholder-[#6B7280] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Submit search"
                className="px-3.5 py-2 text-[#2874F0] hover:bg-[#EFF5FF] cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>

            {searchFocused && (searchSuggestions.length > 0 || searchHistory.length > 0) && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white text-[#212121] border border-[#E4E7ED] rounded-sm shadow-lg z-50 overflow-hidden text-xs">
                {searchSuggestions.length > 0 && (
                  <div className="divide-y divide-[#F0F2F5]">
                    {searchSuggestions.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onMouseDown={() => {
                          setSearchFocused(false);
                          recordSearchTerm(p.name);
                          handleOpenProduct(p);
                        }}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#EFF5FF] text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Search className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                          <span className="font-medium truncate">{p.name}</span>
                          <span className="text-[#6B7280] shrink-0">in {p.category_name}</span>
                        </div>
                        <span className="font-mono-num font-bold text-[#2874F0]">{formatMoney(p.price)}</span>
                      </button>
                    ))}
                  </div>
                )}

                {searchHistory.length > 0 && (
                  <div className="bg-[#F8FAFC] border-t border-[#E4E7ED] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#6B7280] px-1">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3 h-3" /> Recent Searches
                      </span>
                      <button
                        type="button"
                        onMouseDown={async () => {
                          setSearchHistory([]);
                          if (customerToken) {
                            await apiFetch('/api/search-history', { method: 'DELETE', token: customerToken }).catch(() => {});
                          }
                        }}
                        className="inline-flex items-center gap-1 hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {searchHistory.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onMouseDown={() => {
                            setSearchQuery(term);
                            setSearchFocused(false);
                            navigateTab('shop');
                          }}
                          className="px-2.5 py-1 bg-white border border-[#E4E7ED] rounded-sm hover:border-[#2874F0] cursor-pointer"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setLocationOpen(true)}
              aria-label="Set delivery PIN code"
              className="sm:hidden w-10 h-10 flex items-center justify-center rounded-sm hover:bg-white/15 cursor-pointer"
            >
              <MapPin className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => navigateTab('account', 'notifications')}
              aria-label="Notifications"
              className="relative w-10 h-10 flex items-center justify-center rounded-sm hover:bg-white/15 cursor-pointer"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF9F00] text-[#111827] text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateTab('account', 'orders')}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white text-[#2874F0] text-xs font-bold rounded-sm hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span>{customer ? customer.name.split(' ')[0] : 'Login'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setBuyNowItem(null);
                setBagOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-sm hover:bg-white/15 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              <div className="relative">
                <ShoppingCart className="w-5 h-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF9F00] text-[#111827] text-[10px] font-bold flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </div>
              <span className="hidden sm:inline">Cart</span>
            </button>
          </div>
        </div>

        {/* Desktop Secondary Quick Nav Strip */}
        <div className="hidden md:block bg-white text-[#212121] border-b border-[#E4E7ED]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-10 flex items-center justify-between text-xs font-semibold">
            <div className="flex items-center gap-6">
              {[
                { id: 'shop', label: 'Home' },
                { id: 'categories', label: 'Categories' },
                { id: 'reels', label: 'Reels Video Shop' },
                { id: 'wheel', label: 'Lucky Wheel' },
                { id: 'membership', label: 'Membership' },
              ].map((nav) => (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => navigateTab(nav.id as ActiveTab)}
                  className={`whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === nav.id ? 'text-[#2874F0]' : 'text-[#4B5563] hover:text-[#2874F0]'
                  }`}
                >
                  {nav.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigateTab('account', 'wishlist')}
                className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#2874F0] cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" /> Wishlist ({wishlistProducts.length})
              </button>
              <button
                type="button"
                onClick={() => navigateTab('account', 'support')}
                className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#2874F0] cursor-pointer"
              >
                <Headset className="w-3.5 h-3.5" /> 24×7 Support
              </button>
            </div>

            <div className="flex items-center gap-4 text-[#4B5563]">
              <button
                type="button"
                onClick={handleShareApp}
                className="inline-flex items-center gap-1 hover:text-[#2874F0] cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" /> Share App
              </button>
              <button
                type="button"
                onClick={() => navigateTab('account', 'orders')}
                className="inline-flex items-center gap-1 hover:text-[#2874F0] cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" /> Track Order
              </button>
              <button
                type="button"
                onClick={() => navigateTab('admin')}
                className="hover:text-[#2874F0] cursor-pointer"
              >
                Admin Panel
              </button>
              <button
                type="button"
                onClick={() => navigateTab('delivery')}
                className="hover:text-[#2874F0] cursor-pointer"
              >
                Delivery App
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Non-Sticky Search Input Bar */}
      <div className="md:hidden bg-[#2874F0] px-3 pb-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            recordSearchTerm(searchQuery);
            navigateTab('shop');
          }}
          className="flex items-center bg-white rounded-sm overflow-hidden"
        >
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search shirts, jeans, shoes..."
            aria-label="Mobile product search"
            className="w-full px-3 py-2 text-xs text-[#212121] placeholder-[#6B7280] focus:outline-none"
          />
          <button type="submit" aria-label="Search" className="px-3 py-2 text-[#2874F0]">
            <Search className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {loadingStorefront && activeTab === 'shop' ? (
          <div className="max-w-7xl mx-auto px-4 py-8 space-y-4">
            <div className="h-64 bg-white border border-[#E4E7ED] rounded-lg animate-pulse" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-64 bg-white border border-[#E4E7ED] rounded-lg animate-pulse" />
              ))}
            </div>
          </div>
        ) : activeTab === 'shop' ? (
          <StorefrontView
            categories={categories}
            products={products}
            offers={offers}
            coupons={coupons}
            recentlyViewed={recentlyViewed}
            wishlistIds={wishlistIds}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            pincodeInfo={pincodeInfo}
            onSelectCategory={setSelectedCategory}
            onClearSearch={() => setSearchQuery('')}
            onSelectProduct={handleOpenProduct}
            onQuickAddToCart={(p) => handleAddToCart(p)}
            onToggleWishlist={handleToggleWishlist}
            onToggleProductLike={handleToggleProductLike}
            onNavigateTab={(t) => {
              if (t === 'support') navigateTab('account', 'support');
              else navigateTab(t);
            }}
            onOpenLocationModal={() => setLocationOpen(true)}
            onNotify={showToast}
          />
        ) : activeTab === 'categories' ? (
          <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-5">
            <div className="bg-white border border-[#E4E7ED] rounded-lg p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2874F0]">Browse Departments</p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#212121]">All Fashion Categories</h1>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {categories.map((cat) => {
                const count = products.filter((p) => p.category_slug === cat.slug).length;
                const sample = products.find((p) => p.category_slug === cat.slug);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.slug);
                      navigateTab('shop');
                    }}
                    className="bg-white border border-[#E4E7ED] rounded-lg overflow-hidden text-left hover:border-[#2874F0] transition-colors cursor-pointer"
                  >
                    <div className="aspect-[4/3] bg-[#F1F3F6]">
                      <FashionImage
                        src={sample?.image_url || '/src/assets/images/hero_nimo_editorial_1796476588953.jpg'}
                        alt={cat.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3.5 space-y-0.5">
                      <h2 className="font-display text-base font-bold text-[#212121]">{cat.name}</h2>
                      <p className="text-xs text-[#6B7280] line-clamp-1">{cat.description}</p>
                      <p className="text-xs font-semibold text-[#2874F0] pt-1">{count} items →</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="bg-white border border-[#E4E7ED] rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <button
                type="button"
                onClick={() => navigateTab('wheel')}
                className="p-3 bg-[#FFF7ED] border border-[#FED7AA] rounded-md font-bold text-[#9A3412] flex items-center gap-2 cursor-pointer"
              >
                <BadgePercent className="w-4 h-4 text-[#FB641B]" /> Lucky Wheel
              </button>
              <button
                type="button"
                onClick={() => navigateTab('membership')}
                className="p-3 bg-[#EFF5FF] border border-[#BFDBFE] rounded-md font-bold text-[#1E3A8A] flex items-center gap-2 cursor-pointer"
              >
                <Award className="w-4 h-4 text-[#2874F0]" /> Membership Card
              </button>
              <button
                type="button"
                onClick={() => navigateTab('account', 'support')}
                className="p-3 bg-[#F8FAFC] border border-[#E4E7ED] rounded-md font-bold text-[#212121] flex items-center gap-2 cursor-pointer"
              >
                <Headset className="w-4 h-4 text-[#2874F0]" /> Support
              </button>
              <button
                type="button"
                onClick={() => navigateTab('admin')}
                className="p-3 bg-[#F8FAFC] border border-[#E4E7ED] rounded-md font-bold text-[#212121] flex items-center gap-2 cursor-pointer"
              >
                Admin / Delivery
              </button>
            </div>
          </section>
        ) : activeTab === 'reels' ? (
          <ReelsView
            reels={reels}
            products={products}
            customerToken={customerToken}
            allowCustomerReels={settings?.allow_customer_reels !== false}
            onUpdateReels={setReels}
            onSelectProduct={handleOpenProduct}
            onAddToCart={(p) => handleAddToCart(p)}
            onBuyNow={(p) =>
              handleBuyNow(p, p.sizes[0] || 'M', p.colors[0]?.name || 'Default', 1)
            }
            onRequireLogin={() => {
              navigateTab('account', 'orders');
              showToast('Sign in to like or upload Reels.');
            }}
            onNotify={showToast}
          />
        ) : activeTab === 'wheel' ? (
          <LuckyWheelView
            customerToken={customerToken}
            onRequireLogin={() => {
              navigateTab('account', 'orders');
              showToast('Sign in to spin the Lucky Wheel.');
            }}
            onWalletCredited={refreshCustomerProfile}
            onNotify={showToast}
          />
        ) : activeTab === 'membership' ? (
          <MembershipView
            customer={customer}
            customerToken={customerToken}
            onRequireLogin={() => {
              navigateTab('account', 'orders');
              showToast('Sign in or register to purchase a paid Membership Card (starting ₹151).');
            }}
            onMembershipUpdated={refreshCustomerProfile}
            onNotify={showToast}
          />
        ) : activeTab === 'account' ? (
          <CustomerAccountView
            customer={customer}
            customerToken={customerToken}
            wishlistProducts={wishlistProducts}
            initialTab={accountInitialSection}
            onAuthSuccess={handleCustomerAuthSuccess}
            onUpdateCustomer={setCustomer}
            onRefreshCustomer={refreshCustomerProfile}
            onLogout={handleCustomerLogout}
            onQuickAddToCart={(p) => handleAddToCart(p)}
            onToggleWishlist={handleToggleWishlist}
            onToggleProductLike={handleToggleProductLike}
            onSelectProduct={handleOpenProduct}
            onNavigateTab={(t) => navigateTab(t)}
            onOpenDeliveryDashboard={() => navigateTab('delivery')}
            onShareApp={handleShareApp}
            onNotify={showToast}
            onUnreadCountChange={setUnreadNotifications}
          />
        ) : activeTab === 'admin' ? (
          <AdminPortalView
            adminToken={adminToken}
            adminUser={adminUser}
            onAdminAuth={(t, u) => {
              setAdminToken(t);
              setAdminUser(u);
            }}
            onAdminLogout={() => {
              setAdminToken(null);
              setAdminUser(null);
              showToast('Signed out of Admin Console.');
            }}
            onStorefrontDataChanged={() => loadStorefront(customerToken)}
            onNotify={showToast}
          />
        ) : (
          <DeliveryPortalView
            deliveryToken={deliveryToken}
            deliveryUser={deliveryUser}
            customer={customer}
            customerToken={customerToken}
            onOpenAccountDelivery={() => navigateTab('account', 'delivery')}
            onDeliveryAuth={(t, u) => {
              setDeliveryToken(t);
              setDeliveryUser(u);
            }}
            onDeliveryLogout={() => {
              setDeliveryToken(null);
              setDeliveryUser(null);
              showToast('Signed out of Delivery Portal.');
            }}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Dark Navy Flipkart-Inspired Footer */}
      <footer className="bg-[#172337] text-[#E5E7EB] mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <NimoWordmark compact variant="light" />
            <p className="text-xs text-[#9CA3AF]">
              Modern fashion e-commerce with PIN-code delivery tracking, wallet rewards & UPI verification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <button type="button" onClick={() => navigateTab('shop')} className="hover:text-white cursor-pointer">
              Home
            </button>
            <button type="button" onClick={() => navigateTab('categories')} className="hover:text-white cursor-pointer">
              Categories
            </button>
            <button type="button" onClick={() => navigateTab('reels')} className="hover:text-white cursor-pointer">
              Reels
            </button>
            <button type="button" onClick={() => navigateTab('wheel')} className="hover:text-white cursor-pointer">
              Lucky Wheel
            </button>
            <button type="button" onClick={() => navigateTab('membership')} className="hover:text-white cursor-pointer">
              Membership
            </button>
            <button type="button" onClick={handleShareApp} className="inline-flex items-center gap-1 text-[#FACC15] hover:underline cursor-pointer">
              <Share2 className="w-3.5 h-3.5" /> Share App
            </button>
            <button type="button" onClick={() => navigateTab('account', 'support')} className="hover:text-white cursor-pointer">
              Support
            </button>
            <button
              type="button"
              onClick={() => navigateTab('admin')}
              className="font-semibold text-[#93C5FD] hover:text-white cursor-pointer"
            >
              Admin Portal
            </button>
            <button
              type="button"
              onClick={() => navigateTab('delivery')}
              className="font-semibold text-[#93C5FD] hover:text-white cursor-pointer"
            >
              Delivery Portal
            </button>
          </div>
        </div>
      </footer>

      {/* Fixed Mobile Bottom Navigation Bar (Home, Categories, Reels, Account, Cart) */}
      <nav
        aria-label="Mobile primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white border-t border-[#E4E7ED] grid grid-cols-5 items-center"
      >
        {[
          { id: 'shop', label: 'Home', icon: Home },
          { id: 'categories', label: 'Categories', icon: LayoutGrid },
          { id: 'reels', label: 'Reels', icon: Clapperboard },
          { id: 'account', label: 'Account', icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTab(item.id as ActiveTab)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                active ? 'text-[#2874F0]' : 'text-[#4B5563]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setBuyNowItem(null);
            setBagOpen(true);
          }}
          className="h-full flex flex-col items-center justify-center gap-0.5 text-[#4B5563] relative cursor-pointer"
        >
          <div className="relative">
            <ShoppingCart className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#FB641B] text-white text-[9px] font-bold flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </div>
          <span className="text-[10px] font-semibold">Cart</span>
        </button>
      </nav>

      {/* Location PIN Code Modal */}
      {locationOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-[#E4E7ED] rounded-lg w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#212121]">Select Delivery Location</h3>
              <button
                type="button"
                onClick={() => setLocationOpen(false)}
                className="w-8 h-8 flex items-center justify-center border border-[#E4E7ED] rounded-sm cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handlePincodeSubmit} className="space-y-3 text-xs">
              <p className="text-[#4B5563]">
                Enter your 5 or 6 digit PIN / ZIP code to verify delivery speed and Cash on Delivery availability.
              </p>
              <div className="flex gap-2">
                <input
                  required
                  maxLength={6}
                  value={pincodeInput}
                  onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="e.g. 560001"
                  className="flex-1 px-3 py-2 border border-[#D1D5DB] rounded-sm font-mono-num text-sm"
                />
                <button type="submit" className="px-4 py-2 bg-[#2874F0] text-white font-bold rounded-sm cursor-pointer">
                  Apply
                </button>
              </div>
              {pincodeError && <p className="text-[#DC2626]">{pincodeError}</p>}
              {pincodeInfo && (
                <div className="p-3 bg-[#EFF5FF] rounded-sm text-[#1E3A8A] space-y-0.5">
                  <p className="font-bold">{pincodeInfo.city_zone}</p>
                  <p>Estimated Delivery: {pincodeInfo.estimated_date} · COD Available</p>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Product Detail Modal */}
      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          isWishlisted={wishlistIds.has(selectedProduct.id)}
          customerToken={customerToken}
          defaultPincode={pincodeInfo?.pincode || pincodeInput}
          onClose={() => setSelectedProduct(null)}
          onSelectProduct={handleOpenProduct}
          onAddToCart={(p, size, color, qty) => handleAddToCart(p, size, color, qty)}
          onBuyNow={handleBuyNow}
          onToggleWishlist={handleToggleWishlist}
          onToggleProductLike={handleToggleProductLike}
          onRequireLogin={() => {
            setSelectedProduct(null);
            navigateTab('account', 'orders');
            showToast('Sign in to post a review.');
          }}
          onNotify={showToast}
          onPincodeChecked={setPincodeInfo}
        />
      )}

      {/* Bag & Checkout Drawer */}
      <CartCheckoutDrawer
        open={bagOpen}
        items={activeCart}
        buyNowItem={buyNowItem}
        customer={customer}
        customerToken={customerToken}
        settings={settings}
        onClose={() => {
          setBagOpen(false);
          setBuyNowItem(null);
        }}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={(item) => handleUpdateCartQty(item, 0)}
        onRequireLogin={() => {
          setBagOpen(false);
          navigateTab('account', 'orders');
          showToast('Please login or register before completing checkout.');
        }}
        onOrderPlaced={async () => {
          if (customerToken) {
            await loadCustomerBagAndWishlist(customerToken);
            const me = await apiFetch<{ user: CustomerUser }>('/api/auth/me', { token: customerToken }).catch(() => null);
            if (me?.user) setCustomer(me.user);
          }
          setBuyNowItem(null);
          loadStorefront(customerToken);
          showToast('Order submitted! Check My Orders for live status & UPI verification.');
        }}
        onPaymentVerified={refreshCustomerProfile}
        onNotify={showToast}
      />

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#172337] text-white px-5 py-2.5 text-xs font-semibold rounded-sm shadow-lg max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}
    </div>
    </BrandLogoProvider>
  );
}
